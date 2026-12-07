// The board's core: every write to a card or to the board's data goes through here, from the server's buttons
// (serve.mjs) and from `zenboard` (cli.mjs), which Claude sessions use. The rules for columns and moves live in
// data/flow.yaml; this file enforces them. Tests: test/cards.test.mjs.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A real calendar day: 2026-02-30 matches DAY but would fail every Hugo build
const isDay = (d) => {
  const t = new Date(`${d}T00:00:00Z`);
  return DAY.test(d) && !Number.isNaN(t.getTime()) && t.toISOString().startsWith(d);
};
// Hugo runs a shortcode written in a card's notes ({{< x >}}) and the whole board fails to build; its comment form,
// {{</* x */>}}, prints as text. Notes written through here are escaped; check() flags one written by hand
const RAW_SHORTCODE = /\{\{[<%](?!\/\*)/;
const escapeShortcodes = (text) => text.replace(/\{\{([<%])(?!\/\*)/g, '{{$1/*').replace(/(?<!\*\/)([>%])\}\}/g, '*/$1}}');
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Hugo reads cards/index.md as the cards folder's own page, and then draws no card at all
const RESERVED_SLUGS = new Set(['index']);
const SLUG_MAX = 60; // characters of the title a new card's file name keeps
const BRIEF_NOTES = 300; // characters of a card's notes Prioritize reads
const WORKING = 'doing'; // the status a card takes when a Claude session starts on it (lib/sessions.mjs moves it too)
const FINISHED = 'done'; // the status that stamps `done:` with the day
const MERGED = 'merged'; // a card merged into another: hidden, kept in git, `merged_into:` names the card it went into
/** The note on the session of a card the session sync made (lib/sessions.mjs); /card folds only such a card in. */
export const IMPORTED_NOTE = 'imported from Claude Code';

// JSON_SCHEMA keeps dates as the strings they were typed as, both ways
const load = (text) => yaml.load(text, { schema: yaml.JSON_SCHEMA });
const dump = (value) => yaml.dump(value, { schema: yaml.JSON_SCHEMA, lineWidth: -1, noRefs: true });

/** What Prioritize answers with, for `claude -p --json-schema` (lib/claude.mjs) and the /prioritize skill. */
export const RANK_SCHEMA = {
  type: 'object',
  properties: {
    order: { type: 'array', items: { type: 'object', properties: { slug: { type: 'string' }, why: { type: 'string' } }, required: ['slug', 'why'] } },
    next: { type: 'string' },
    drop: { type: 'array', items: { type: 'object', properties: { slug: { type: 'string' }, why: { type: 'string' } }, required: ['slug', 'why'] } },
  },
  required: ['order', 'next', 'drop'],
};

/** What Consolidate answers with: groups of cards that are one piece of work (consolidate.md). */
export const MERGE_SCHEMA = {
  type: 'object',
  properties: {
    groups: { type: 'array', items: { type: 'object', properties: {
      title: { type: 'string' }, target: { type: 'string' }, slugs: { type: 'array', items: { type: 'string' } }, why: { type: 'string' },
    }, required: ['title', 'target', 'slugs', 'why'] } },
  },
  required: ['groups'],
};

export const localDay = () => new Date().toLocaleDateString('en-CA');

const fold = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

export function slugify(title) {
  return title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, SLUG_MAX).replace(/-+$/, '');
}

/** A card file's frontmatter and body. The body is kept byte for byte. */
export function parseCard(text) {
  const m = text.match(/^---\n([\s\S]*?\n)?---\n([\s\S]*)$/);
  if (!m) throw new Error('has no frontmatter (a --- line, YAML, another --- line)');
  let front;
  try {
    front = load(m[1] ?? '') ?? {};
  } catch (e) {
    throw new Error(`frontmatter isn't valid YAML: ${e.reason ?? e.message}`);
  }
  if (typeof front !== 'object' || Array.isArray(front)) throw new Error('frontmatter isn\'t a set of keys');
  return { front, body: m[2] };
}

export function openBoard(root, { today = localDay, now = Date.now } = {}) {
  const cardsDir = path.join(root, 'cards');
  const dataDir = path.join(root, 'data');
  const tmpDir = path.join(root, '.build', 'tmp');
  let tmpCount = 0;

  const flow = () => load(readFileSync(path.join(dataDir, 'flow.yaml'), 'utf8'));
  const statuses = (f) => [...f.columns.map((c) => c.status), ...f.hidden];
  const label = (f, status) => f.columns.find((c) => c.status === status)?.label ?? status;
  const asks = (f, status) => f.columns.some((c) => c.moves.some((m) => m.to === status && m.ask));

  // data/labels.yaml: its labels and `other`; with no file, no labels and only `other`. labelFor below picks one
  const labels = () => {
    const file = path.join(dataDir, 'labels.yaml');
    const l = existsSync(file) ? load(readFileSync(file, 'utf8')) : { labels: [], other: { key: 'other', name: 'Other' } };
    return { ...l, all: [...l.labels, l.other] };
  };
  // The label with the most of its words in the text wins, the first in labels.yaml on a tie; a word counts once
  function labelFor(text, l = labels()) {
    const t = fold(text);
    const hits = (x) => x.words.filter((w) => new RegExp(`(^|[^a-z0-9])${escapeRe(fold(w))}`).test(t)).length;
    let best = null;
    let most = 0;
    for (const x of l.labels) {
      const n = hits(x);
      if (n > most) [best, most] = [x, n];
    }
    return (best ?? l.other).key;
  }

  // Write a temp file, then rename it over the target: a crash mid-write leaves the old file whole
  function save(target, text) {
    mkdirSync(tmpDir, { recursive: true });
    const tmp = path.join(tmpDir, `${process.pid}-${tmpCount++}-${path.basename(target)}`);
    writeFileSync(tmp, text);
    renameSync(tmp, target);
  }
  const saveData = (name, value) => save(path.join(dataDir, `${name}.yaml`), dump(value));
  const readData = (name) => {
    const f = path.join(dataDir, `${name}.yaml`);
    return existsSync(f) ? load(readFileSync(f, 'utf8')) ?? {} : {};
  };

  function fileOf(slug) {
    if (typeof slug !== 'string' || !SLUG.test(slug)) throw new Error(`"${slug}" isn't a card slug (lowercase letters, digits and dashes)`);
    return path.join(cardsDir, `${slug}.md`);
  }
  function read(slug) {
    const f = fileOf(slug);
    if (!existsSync(f)) throw new Error(`No card "${slug}"`);
    return parseCard(readFileSync(f, 'utf8'));
  }
  const write = (slug, front, body) => save(fileOf(slug), `---\n${dump(front)}---\n${body}`);

  function list() {
    if (!existsSync(cardsDir)) return [];
    return readdirSync(cardsDir).filter((f) => f.endsWith('.md') && SLUG.test(f.slice(0, -3)) && !RESERVED_SLUGS.has(f.slice(0, -3))).flatMap((f) => {
      try {
        return [{ slug: f.slice(0, -3), ...parseCard(readFileSync(path.join(cardsDir, f), 'utf8')) }];
      } catch {
        return []; // check() names it
      }
    });
  }

  // The notes a merged card leaves on its target; restore() takes the same text back out
  const mergedBlock = (p) => `## Merged: ${p.front.title}\n\n${p.body.trim() || `From the card ${p.slug}.`}`;

  function setStatus(f, front, to, { waiting, after } = {}) {
    if (asks(f, to)) {
      const reason = String(waiting ?? '').trim();
      if (!reason) throw new Error('Say what it\'s waiting on');
      if (after && !isDay(after)) throw new Error(`"${after}" isn't a date (YYYY-MM-DD)`);
      front.waiting = reason;
      if (after) front.after = after;
      else delete front.after;
    } else {
      delete front.waiting;
      delete front.after;
    }
    if (to === FINISHED) front.done = today();
    else delete front.done;
    front.status = to;
  }

  return {
    list,
    labelFor,

    /**
     * A new card; `created`, `done` and `sessions` carry an imported session's own dates (lib/sessions.mjs). `project`:
     * on the global board, the folder of the project the card is about (lib/projects.mjs), where its Open key opens.
     */
    create(title, { body = '', status = 'idea', waiting, after, created, done, sessions, project } = {}) {
      const f = flow();
      const name = String(title ?? '').trim();
      const base = slugify(name);
      if (!base) throw new Error('A card needs a title with letters or numbers in it');
      if (!statuses(f).includes(status)) throw new Error(`"${status}" isn't a status (${statuses(f).join(', ')})`);
      for (const day of [created, done]) if (day !== undefined && !isDay(day)) throw new Error(`"${day}" isn't a date (YYYY-MM-DD)`);
      if (sessions && !sessions.every((s) => SESSION_ID.test(s?.id) && isDay(s?.date))) throw new Error('Each session needs a Claude session id and a date');
      if (project !== undefined && !path.isAbsolute(String(project))) throw new Error(`The project "${project}" isn't an absolute path`);
      const front = { title: name, status, created: created ?? today(), label: labelFor(name), ...(project ? { project: path.resolve(project) } : {}) };
      setStatus(f, front, status, { waiting, after });
      if (done && status === FINISHED) front.done = done;
      if (sessions) front.sessions = sessions;
      let slug = base;
      for (let n = 2; RESERVED_SLUGS.has(slug) || existsSync(fileOf(slug)); n++) slug = `${base}-${n}`;
      write(slug, front, escapeShortcodes(body));
      return slug;
    },

    move(slug, to, opts = {}) {
      const f = flow();
      const { front, body } = read(slug);
      const col = f.columns.find((c) => c.status === front.status);
      // `auto`: the session sync, whose moves follow Claude sessions rather than a column's keys (lib/sessions.mjs)
      const allowed = opts.auto ? statuses(f).includes(to) : col?.moves.some((m) => m.to === to);
      if (!allowed) {
        throw new Error(`Can't move "${front.title}" from ${label(f, front.status)} to ${label(f, to)}`);
      }
      if (f.hidden.includes(to)) front.was = front.status; // Restore puts it back there
      else delete front.was;
      setStatus(f, front, to, opts);
      front.moved = new Date(now()).toISOString(); // a move by hand wins over the session sync until the session is used again
      write(slug, front, body);
    },

    attach(slug, id, note) {
      if (!SESSION_ID.test(id ?? '')) throw new Error(`"${id}" isn't a Claude session id`);
      const f = flow();
      const { front, body } = read(slug);
      if (front.status === MERGED) throw new Error(`"${slug}" was merged into "${front.merged_into}": work on that card (/card ${front.merged_into})`);
      if (front.status !== WORKING) {
        setStatus(f, front, WORKING);
        front.moved = new Date(now()).toISOString();
      }
      front.sessions ??= [];
      if (!front.sessions.some((s) => s.id === id)) front.sessions.push({ id, date: today(), ...(note ? { note } : {}) });
      write(slug, front, body);
      // The session sync may have given this session a card of its own before /card ran: fold that card in. A card
      // /card attached earlier in the same session is real work and stays
      for (const c of list()) {
        const [only, ...more] = c.front.sessions ?? [];
        if (c.slug !== slug && c.front.status !== MERGED && !more.length && only?.id === id && only.note === IMPORTED_NOTE) this.merge(slug, [c.slug]);
      }
    },

    /**
     * Merges cards into `target`: it takes every session (oldest first, each once) and each card's notes under a
     * "Merged:" heading, and keeps its own column. The others become `merged`, hidden, pointing to it.
     */
    merge(target, slugs, { title } = {}) {
      if (!slugs?.length) throw new Error('Pick at least one card to merge in');
      if (slugs.includes(target)) throw new Error(`Can't merge "${target}" into itself`);
      const into = read(target);
      const parts = slugs.map((slug) => ({ slug, ...read(slug) }));
      for (const c of [{ slug: target, ...into }, ...parts]) {
        if (c.front.status === MERGED) throw new Error(`"${c.slug}" was already merged into "${c.front.merged_into}"`);
      }
      const sessions = [...(into.front.sessions ?? []), ...parts.flatMap((p) => p.front.sessions ?? [])];
      const unique = [...new Map(sessions.map((s) => [s.id, s])).values()].sort((a, b) => a.date.localeCompare(b.date));
      let body = into.body.trimEnd();
      for (const p of parts) body += `${body ? '\n\n' : ''}${mergedBlock(p)}`;
      const front = { ...into.front, ...(title?.trim() ? { title: title.trim() } : {}) };
      if (unique.length) front.sessions = unique;
      write(target, front, `${body}\n`);
      const at = new Date(now()).toISOString();
      // `merged_sessions` names only the sessions this merge gave the target, so Restore never takes back one it held
      const held = new Set((into.front.sessions ?? []).map((s) => s.id));
      for (const p of parts) {
        const { sessions: mine, ...rest } = p.front;
        const handed = (mine ?? []).filter((s) => !held.has(s.id) && held.add(s.id));
        write(p.slug, { ...rest, was: p.front.status, status: MERGED, merged_into: target, moved: at, ...(handed?.length ? { merged_sessions: handed } : {}) }, p.body);
      }
    },

    /** Puts a dropped or merged card back in the column it left; a merged one takes back its sessions and notes. */
    restore(slug) {
      const f = flow();
      const { front, body } = read(slug);
      if (!f.hidden.includes(front.status)) throw new Error(`"${front.title}" isn't hidden`);
      const { was, merged_into: into, merged_sessions: sessions, ...rest } = front;
      if (front.status === MERGED) {
        const ids = new Set((sessions ?? []).map((s) => s.id));
        const block = mergedBlock({ slug, front, body });
        // Its target may have been merged on in turn: its notes and sessions travelled to the card at the end
        for (let next = into, seen = new Set([slug]); next && !seen.has(next) && existsSync(fileOf(next));) {
          seen.add(next);
          const t = read(next);
          const key = t.front.status === MERGED ? 'merged_sessions' : 'sessions';
          const kept = (t.front[key] ?? []).filter((s) => !ids.has(s.id));
          const { [key]: _all, ...targetFront } = t.front;
          const targetBody = t.body.replace(`\n\n${block}`, '').replace(block, '');
          write(next, kept.length ? { ...targetFront, [key]: kept } : targetFront, targetBody.trim() ? targetBody : '');
          next = t.front.status === MERGED ? t.front.merged_into : null;
        }
      }
      const status = f.columns.some((c) => c.status === was) ? was : 'idea';
      write(slug, { ...rest, status, ...(sessions?.length ? { sessions } : {}), moved: new Date(now()).toISOString() }, body);
    },

    /** The text of some cards and data files, for putBack() to restore exactly (the board's Undo). */
    snapshot({ cards = [], data = [] } = {}) {
      const files = [...cards.map((s) => fileOf(s)), ...data.map((d) => path.join(dataDir, `${d}.yaml`))];
      return Object.fromEntries(files.filter((x) => existsSync(x)).map((x) => [x, readFileSync(x, 'utf8')]));
    },
    /** `expected`: the files as the change left them; if any differs now, something wrote since, and nothing is put back. */
    putBack(snap, expected = {}) {
      for (const [file, text] of Object.entries(expected)) {
        if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
          throw new Error(`${path.basename(file)} changed since (a Claude session or another tab wrote to it), so nothing was undone. git diff shows what changed`);
        }
      }
      for (const [file, text] of Object.entries(snap)) save(file, text);
    },

    /**
     * The claude command that opens a card in Claude Code: one of its sessions (the latest by default) resumed, or a new
     * session started on it with /card, always with fresh (a handoff's next session). Built only from a session id the
     * card holds and a checked slug, since the board runs it in a shell (lib/terminal.mjs, data/terminal.yaml). A card
     * file can come from a cloned repo, so anything in its `sessions:` that isn't a Claude session id is left out.
     */
    openCommand(slug, id, { fresh = false } = {}) {
      const { front } = read(slug);
      if (fresh) return `claude "/card ${slug}"`;
      const sessions = (Array.isArray(front.sessions) ? front.sessions : []).filter((s) => SESSION_ID.test(s?.id) && isDay(s?.date))
        .sort((a, b) => a.date.localeCompare(b.date));
      if (id) {
        if (!sessions.some((s) => s.id === id)) throw new Error(`That session isn't on "${front.title}"`);
        return `claude --resume ${id}`;
      }
      const latest = sessions.at(-1);
      return latest ? `claude --resume ${latest.id}` : `claude "/card ${slug}"`;
    },

    /** A card's title, for the board's messages. */
    title: (slug) => read(slug).front.title,
    /** The project folder a card on the global board is about, or null (a repo's board opens in its repo). */
    projectOf: (slug) => read(slug).front.project ?? null,
    /** Whether a status hides a card (Drop, Merge): the moves the board offers to undo. */
    hides: (status) => flow().hidden.includes(status),

    /** The Consolidate suggestion that keeps `target`, for the server to snapshot its cards before merging them. */
    suggestion: (target) => (readData('merges').groups ?? []).find((g) => g.target === target) ?? null,

    handoff(slug, text) {
      const prompt = escapeShortcodes(String(text ?? '').trim());
      if (!prompt) throw new Error('The handoff is empty');
      const { front, body } = read(slug);
      const base = `## Handoff ${today()}`;
      const lines = body.split('\n');
      let heading = base;
      for (let n = 2; lines.includes(heading); n++) heading = `${base} (${n})`;
      const before = body.trimEnd();
      write(slug, front, `${before ? `${before}\n\n` : ''}${heading}\n\n${prompt}\n`);
    },

    /** Saves a Prioritize answer, stamped with the ONE THING it was made against (the one on disk by default). */
    rank(answer, oneThing = readData('one-thing').text ?? '') {
      let r = answer;
      if (typeof r === 'string') {
        try {
          r = JSON.parse(r);
        } catch {
          throw new Error('The ranking isn\'t JSON');
        }
      }
      const { closed } = flow();
      const open = new Set(list().filter((c) => !closed.includes(c.front.status)).map((c) => c.slug));
      const pick = (items) => {
        const seen = new Set();
        return (Array.isArray(items) ? items : [])
          .filter((i) => open.has(i?.slug) && !seen.has(i.slug) && seen.add(i.slug))
          .map((i) => ({ slug: i.slug, why: String(i.why ?? '').trim() }));
      };
      const order = pick(r?.order);
      if (!order.length) throw new Error('The ranking names none of the open cards');
      const next = order.some((o) => o.slug === r.next) ? r.next : order[0].slug;
      saveData('ranking', { date: today(), one_thing: oneThing, next, order, drop: pick(r.drop) });
    },

    /** What Claude reads: the ONE THING and every open card, or one column's cards for its Consolidate. */
    brief(column) {
      const f = flow();
      const cards = list().filter((c) => (column ? c.front.status === column : !f.closed.includes(c.front.status)));
      const lines = [`ONE THING: ${readData('one-thing').text || '(not set)'}`, '', column ? `The ${label(f, column)} column:` : 'Open cards:'];
      for (const { slug, front, body } of cards) {
        const notes = body.replace(/\s+/g, ' ').trim();
        lines.push(`- slug: ${slug}`, `  column: ${label(f, front.status)}`, `  title: ${front.title}`);
        if (front.label) lines.push(`  label: ${front.label}`);
        if (front.waiting) lines.push(`  waiting on: ${front.waiting}${front.after ? ` (not before ${front.after})` : ''}`);
        lines.push(`  sessions: ${front.sessions?.length ?? 0}`);
        if (notes) lines.push(`  notes: ${notes.length > BRIEF_NOTES ? `${notes.slice(0, BRIEF_NOTES)}…` : notes}`);
      }
      return lines.join('\n');
    },

    oneThing: () => readData('one-thing').text ?? '',

    /**
     * Saves Consolidate's answer for one column: groups of at least two of its cards, each card in one group only.
     * They replace that column's earlier suggestions and leave the other columns' alone.
     */
    suggestMerges(answer, column) {
      const f = flow();
      if (!f.columns.some((c) => c.status === column)) throw new Error(`"${column}" isn't a column to consolidate`);
      let r = answer;
      if (typeof r === 'string') {
        try {
          r = JSON.parse(r);
        } catch {
          throw new Error('The merge suggestions aren\'t JSON');
        }
      }
      const cards = new Map(list().filter((c) => c.front.status === column).map((c) => [c.slug, c]));
      const used = new Set();
      const groups = [];
      for (const g of Array.isArray(r?.groups) ? r.groups : []) {
        const slugs = [...new Set((g?.slugs ?? []).filter((s) => cards.has(s) && !used.has(s)))];
        if (slugs.length < 2) continue;
        for (const s of slugs) used.add(s);
        const target = slugs.includes(g.target) ? g.target : slugs[0];
        groups.push({ column, title: String(g.title ?? '').trim() || cards.get(target).front.title, target, slugs, why: String(g.why ?? '').trim() });
      }
      const others = (readData('merges').groups ?? []).filter((g) => g.column !== column);
      saveData('merges', { date: today(), groups: [...others, ...groups] });
    },

    /**
     * Merges the suggestion that keeps `target` under its title, and drops it and any other suggestion that shared a
     * card with it. `slugs`: the cards the page showed, so a page from before the suggestions changed merges nothing.
     */
    acceptMerge(target, slugs) {
      const f = flow();
      const { date, groups = [] } = readData('merges');
      const g = groups.find((x) => x.target === target);
      if (!g) throw new Error(`There's no suggestion for "${target}"; press Consolidate again`);
      if (slugs && [...slugs].sort().join(' ') !== [...g.slugs].sort().join(' ')) throw new Error('That suggestion changed since this page loaded; look at it again');
      for (const s of g.slugs) {
        const c = read(s).front;
        if (c.status !== g.column) throw new Error(`"${c.title}" isn't in ${label(f, g.column)} any more; press Consolidate again`);
      }
      this.merge(g.target, g.slugs.filter((s) => s !== g.target), { title: g.title });
      saveData('merges', { date, groups: groups.filter((x) => !x.slugs.some((s) => g.slugs.includes(s))) });
    },

    dismissMerge(target) {
      const { date, groups = [] } = readData('merges');
      if (!groups.some((g) => g.target === target)) throw new Error(`There's no suggestion for "${target}"; press Consolidate again`);
      saveData('merges', { date, groups: groups.filter((g) => g.target !== target) });
    },

    /** The card a Claude session is on, or null. */
    which(id) {
      return list().find((c) => c.front.status !== MERGED && (c.front.sessions ?? []).some((s) => s.id === id))?.slug ?? null;
    },

    label(slug, key) {
      const l = labels();
      if (!l.all.some((x) => x.key === key)) throw new Error(`"${key}" isn't a label (${l.all.map((x) => x.key).join(', ')})`);
      const { front, body } = read(slug);
      front.label = key;
      write(slug, front, body);
    },

    /** Labels every card that has none, from its title. Returns how many it labeled. */
    relabel() {
      const l = labels();
      const unlabeled = list().filter((c) => !c.front.label);
      for (const c of unlabeled) write(c.slug, { ...c.front, label: labelFor(c.front.title, l) }, c.body);
      return unlabeled.length;
    },

    setOneThing(text) {
      const value = String(text ?? '').trim();
      if (!value) throw new Error('The ONE THING is empty');
      saveData('one-thing', { text: value, set: today() });
    },

    /** Every card file's problems, [{ file, problem }]; pass a file name to check only that one. */
    check(only) {
      const f = flow();
      const files = only ? [only] : existsSync(cardsDir) ? readdirSync(cardsDir).filter((n) => n.endsWith('.md')) : [];
      const problems = [];
      for (const file of files) {
        const say = (problem) => problems.push({ file, problem });
        if (!SLUG.test(file.slice(0, -3))) say('the file name isn\'t a slug (lowercase letters, digits and dashes, then .md)');
        if (RESERVED_SLUGS.has(file.slice(0, -3))) say('Hugo reads index.md as the folder\'s own page, so the board leaves it out; rename the file');
        let front;
        let body;
        try {
          ({ front, body } = parseCard(readFileSync(path.join(cardsDir, file), 'utf8')));
        } catch (e) {
          say(e.message);
          continue;
        }
        if (typeof front.title !== 'string' || !front.title.trim()) say('needs a title');
        if (!statuses(f).includes(front.status)) say(`status "${front.status}" isn't one of ${statuses(f).join(', ')}`);
        for (const key of ['created', 'done', 'after']) {
          if ((key === 'created' || front[key] !== undefined) && !isDay(front[key])) say(`${key} must be a real date (YYYY-MM-DD)`);
        }
        if (asks(f, front.status) && !String(front.waiting ?? '').trim()) say('a Waiting card needs `waiting:`, what it waits on');
        if (front.sessions !== undefined && !(Array.isArray(front.sessions) && front.sessions.every((s) => SESSION_ID.test(s?.id) && isDay(s?.date)))) {
          say('each session needs an id (a Claude session id) and a date');
        }
        if (front.project !== undefined && !(typeof front.project === 'string' && path.isAbsolute(front.project))) say('project must be an absolute path');
        if (front.status === MERGED && !existsSync(path.join(cardsDir, `${front.merged_into}.md`))) say(`merged_into "${front.merged_into}" isn't a card`);
        if (front.label !== undefined && !labels().all.some((x) => x.key === front.label)) say(`label "${front.label}" isn't in data/labels.yaml`);
        if (RAW_SHORTCODE.test(body)) say('its notes hold a Hugo shortcode, which breaks the board; write {{< x >}} as {{</* x */>}}');
      }
      return problems;
    },
  };
}
