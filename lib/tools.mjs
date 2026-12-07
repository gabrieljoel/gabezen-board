// The tools page (layouts/tools.html): every skill, workflow and agent in this repo's .claude/, read from the files
// themselves on each load, so the page can't drift from them. The server writes what this returns to
// data/tools.json (generated, gitignored) and Hugo draws it. Tests: test/tools.test.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { brief, inline, paragraphs, readArgs, returnsOf } from './workflow-docs.mjs';

const META_START = 'export const meta = ';
// A description's "Use when…" sentence, the part that says when to reach for the tool
const WHEN = /(?:^|[.!?]\s+)(Use\b[\s\S]*)$/;
const FRONTMATTER = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/;

const KINDS = ['skill', 'workflow', 'agent'];
const relative = (claudeDir, file) => path.join('.claude', path.relative(claudeDir, file));

// A workflow's description leaves off its period (the Skill listing adds " - " and when to use it); the pane is prose
const sentence = (s) => (s && !/[.!?]$/.test(s) ? `${s}.` : s);

function split(description) {
  const m = description.match(WHEN);
  return m ? { what: description.slice(0, m.index + (m[0].length - m[1].length)).trim(), when: m[1].trim() } : { what: description.trim(), when: '' };
}

/** A Markdown file with frontmatter: { front, body }, or a warning when the frontmatter won't parse. */
function markdown(file) {
  const text = readFileSync(file, 'utf8');
  const m = text.match(FRONTMATTER);
  if (!m) return { front: {}, body: text, warning: 'No frontmatter' };
  try {
    return { front: yaml.load(m[1]) ?? {}, body: m[2].trim() };
  } catch (e) {
    return { front: {}, body: m[2].trim(), warning: `Its frontmatter doesn't parse: ${e.message.split('\n')[0]}` };
  }
}

/**
 * Reads a JavaScript literal of plain data: objects, arrays, strings (in ', " or ` with no ${…}), strings joined with +,
 * numbers, true, false and null, with comments and trailing commas. Anything else (a call, a name, a template with
 * ${…}) throws. A workflow file comes from whatever repo the board is in, so its meta is parsed and never run: node:vm
 * is no sandbox, and an import() inside it reaches the whole machine.
 */
export function parseLiteral(source) {
  let i = 0;
  const fail = (what) => { throw new Error(`${what} at character ${i}: only plain data can go in a meta (strings, numbers, lists, { … })`); };
  const skip = () => {
    for (;;) {
      if (/\s/.test(source[i] ?? '')) i++;
      else if (source.startsWith('//', i)) i = source.indexOf('\n', i) < 0 ? source.length : source.indexOf('\n', i);
      else if (source.startsWith('/*', i)) i = source.indexOf('*/', i) < 0 ? source.length : source.indexOf('*/', i) + 2;
      else return;
    }
  };
  const ESCAPES = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0', '\n': '' };
  function string() {
    const quote = source[i++];
    let out = '';
    for (;;) {
      const c = source[i++];
      if (c === undefined || (c === '\n' && quote !== '`')) fail('A string that never closes');
      if (c === quote) return out;
      if (quote === '`' && c === '$' && source[i] === '{') fail('A ${…} in a template string');
      if (c !== '\\') { out += c; continue; }
      const e = source[i++];
      if (e === 'u' || e === 'x') {
        const hex = source[i] === '{' ? source.slice(i + 1, source.indexOf('}', i)) : source.slice(i, i + (e === 'u' ? 4 : 2));
        if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) fail('A broken escape');
        out += String.fromCodePoint(parseInt(hex, 16));
        i += source[i] === '{' ? hex.length + 2 : hex.length;
      } else out += e in ESCAPES ? ESCAPES[e] : e ?? fail('A string that never closes');
    }
  }
  function value() {
    skip();
    const c = source[i];
    if (c === '{') {
      i++;
      const out = {};
      for (skip(); source[i] !== '}'; skip()) {
        let key;
        if (/['"`]/.test(source[i] ?? '')) key = string();
        else {
          key = source.slice(i).match(/^[A-Za-z_$][\w$]*/)?.[0];
          if (key === undefined) fail('Not a key');
          i += key.length;
        }
        skip();
        if (source[i++] !== ':') fail('A key with no value');
        // Set as its own property, so a key named __proto__ is data like any other
        Object.defineProperty(out, key, { value: value(), enumerable: true, writable: true, configurable: true });
        skip();
        if (source[i] === ',') i++;
        else if (source[i] !== '}') fail('Not a list of keys');
      }
      i++;
      return out;
    }
    if (c === '[') {
      i++;
      const out = [];
      for (skip(); source[i] !== ']'; skip()) {
        out.push(value());
        skip();
        if (source[i] === ',') i++;
        else if (source[i] !== ']') fail('Not a list');
      }
      i++;
      return out;
    }
    if (c === "'" || c === '"' || c === '`') {
      let out = string();
      for (skip(); source[i] === '+'; skip()) {
        i++;
        skip();
        if (!/['"`]/.test(source[i] ?? '')) fail('Only strings can be joined with +');
        out += string();
      }
      return out;
    }
    const word = source.slice(i).match(/^(?:true|false|null)\b|^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?(?![\w$.])/)?.[0];
    if (word === undefined) fail('Not plain data');
    i += word.length;
    return word === 'true' ? true : word === 'false' ? false : word === 'null' ? null : Number(word);
  }
  const out = value();
  skip();
  if (i < source.length) fail('Something after the literal');
  return out;
}

/**
 * A workflow file: its meta literal, parsed as data and never run (parseLiteral), and the comment under it. The args
 * excerpt runs from the comment's first `args` line to the next paragraph that starts with a capital, since every
 * workflow writes its args as prose of its own shape.
 */
export function readWorkflow(text) {
  const lines = text.split('\n');
  const end = lines.findIndex((l) => l === '}');
  let meta = {};
  let warning = '';
  if (!lines[0]?.startsWith(META_START) || end < 0) warning = `It doesn't start with \`${META_START.trim()} {\``;
  else {
    try {
      const literal = [lines[0].slice(META_START.length), ...lines.slice(1, end + 1)].join('\n');
      meta = parseLiteral(literal);
    } catch (e) {
      meta = {};
      warning = `Its meta can't be read: ${e.message}`;
    }
  }
  const comment = [];
  for (const l of lines.slice(end + 1)) {
    if (!l.trim() && !comment.length) continue;
    if (!l.startsWith('//')) break;
    comment.push(l.replace(/^\/\/ ?/, ''));
  }
  const from = comment.findIndex((l) => /^\s*args\b/.test(l));
  const to = from < 0 ? -1 : comment.findIndex((l, i) => i > from && /^[A-Z]/.test(l));
  const args = from < 0 ? '' : comment.slice(from, to < 0 ? undefined : to).join('\n').trim();
  // The comment without its args, which the pane shows under How to call it
  const about = (from < 0 ? comment : [...comment.slice(0, from), '', ...(to < 0 ? [] : comment.slice(to))]).join('\n').trim();
  return { meta, comment: comment.join('\n').trim(), args, about, warning };
}

// The calls a workflow's steps are read from: phase('X'), workflow('x') and an agent's label: '…'
const STEP_CALL = /\bphase\(\s*(['"`])([^'"`]+)\1|\bworkflow\(\s*(['"`])([^'"`]+)\3|\blabel:\s*(['"`])((?:(?!\5).)*)\5/g;
const OWN_PHASE = /\bphase:\s*(['"`])([^'"`]+)\1/;
const AGENT_TYPE = /\bagentType:\s*['"]([^'"]+)['"]/;
// An agent's role on the diagram, by the first words of its label: its key's color (assets/board.scss $flow-roles) and
// icon, and its line in the legend. Anything else makes or changes something. The icons are Phosphor's
// (layouts/_partials/icons)
const ROLES = [
  { key: 'decide', name: 'Decide', icon: 'brain', re: /^(plan|diagnose|gate|judge|synthesize|panel:merge)/ },
  { key: 'find', name: 'Find', icon: 'magnify', re: /^(scout|research|source|take|scan|read)/ },
  { key: 'fix', name: 'Fix', icon: 'wrench', re: /^(fix|polish|fact-fix)/ },
  { key: 'check', name: 'Check', icon: 'list-checks', re: /^(check|recheck|verify|review|critic|refute|fact|brand|firsthand)/ },
  { key: 'watch', name: 'Watch', icon: 'users-three', re: /^panel/ },
];
const MAKER = { key: 'make', name: 'Make', icon: 'pencil' };
// The legend's order: the order work runs in
const ROLE_ORDER = ['find', 'decide', 'make', 'check', 'fix', 'watch'];
// An icon of its own where one says more than the role's, by the label
const AGENT_ICONS = [
  [/(^|:)charts?$/, 'chart-bar'],
  [/(^|:)picture$/, 'image'],
  [/(^|:)links$/, 'link'],
  [/^render/, 'play'],
  [/^fact-check|:ledger$/, 'seal-check'],
  [/^judge/, 'scales'],
  [/^(critic|refute)/, 'x-circle'],
  [/^synthesize|:merge$/, 'arrows-merge'],
];
const roleOf = (label) => ROLES.find((r) => r.re.test(label)) ?? MAKER;

/**
 * A workflow's steps in the order its file names them, for the pane's diagram: each phase with the agents it runs,
 * and each workflow('x') it calls. An agent is its label, in the phase its own line names (phase: 'X') or else the
 * last phase('X') before it; a label outside any phase isn't an agent's. A label built with ${…} runs once per item
 * (`many`), and is cut to the text before it. Its `short` name drops a prefix that repeats the phase (check:ledger
 * under Check is ledger). Read from the source, never run, so a phase reached only at run time shows where the file
 * writes it.
 */
export function readSteps(text, phases = []) {
  const steps = [];
  let current = null;
  const phase = (title) => {
    let s = steps.find((x) => x.kind === 'phase' && x.title === title);
    if (!s) steps.push((s = { kind: 'phase', title, detail: phases.find((p) => p.title === title)?.detail ?? '', agents: [] }));
    return s;
  };
  for (const m of text.matchAll(STEP_CALL)) {
    if (m[2]) current = phase(m[2]);
    else if (m[4]) steps.push({ kind: 'workflow', name: m[4] });
    else {
      const end = text.indexOf('\n', m.index);
      const line = text.slice(text.lastIndexOf('\n', m.index) + 1, end < 0 ? undefined : end);
      const own = line.match(OWN_PHASE)?.[2];
      const step = own ? phase(own) : current;
      if (!step) continue;
      const many = m[5] === '`' && m[6].includes('${');
      const label = many ? m[6].replace(/\$\{[\s\S]*$/, '').replace(/[:\s-]+$/, '') : m[6];
      if (step.agents.some((a) => a.label === label)) continue;
      const prefix = `${step.title.toLowerCase()}:`;
      step.agents.push({ label, short: label.startsWith(prefix) && label.length > prefix.length ? label.slice(prefix.length) : label, many,
        agent_type: line.match(AGENT_TYPE)?.[1] ?? '', role: roleOf(label).key,
        icon: AGENT_ICONS.find(([re]) => re.test(label))?.[1] ?? roleOf(label).icon,
        brief: brief(text, m.index), returns: returnsOf(text, m.index) });
    }
  }
  return steps;
}

/** Every tool under `claudeDir` (a repo's .claude/), without labels, mentions or usage yet. */
export function readTools(claudeDir) {
  const tools = [];
  const dir = (sub) => (existsSync(path.join(claudeDir, sub)) ? readdirSync(path.join(claudeDir, sub)).sort() : []);
  for (const d of dir('skills')) {
    const file = path.join(claudeDir, 'skills', d, 'SKILL.md');
    if (!existsSync(file)) continue;
    const { front, body, warning } = markdown(file);
    const name = String(front.name ?? d);
    tools.push({ kind: 'skill', name, file: relative(claudeDir, file), ...split(String(front.description ?? '')),
      call: `/${name}${front['argument-hint'] ? ` ${front['argument-hint']}` : ''}`, args: '', phases: [], body, body_is: 'markdown', text: readFileSync(file, 'utf8'), warning: warning ?? '' });
  }
  for (const f of dir('workflows').filter((x) => x.endsWith('.js'))) {
    const file = path.join(claudeDir, 'workflows', f);
    const text = readFileSync(file, 'utf8');
    const { meta, comment, args, about, warning } = readWorkflow(text);
    const name = String(meta.name ?? path.basename(f, '.js'));
    const description = split(String(meta.description ?? ''));
    const phases = (meta.phases ?? []).map((p) => ({ title: String(p.title ?? ''), detail: String(p.detail ?? '') }));
    tools.push({ kind: 'workflow', name, file: relative(claudeDir, file), what: sentence(description.what),
      when: String(meta.whenToUse ?? '') || description.when, call: `Workflow tool, name: ${name}`, args,
      phases, steps: readSteps(text, phases), body: comment, body_is: 'comment', text, warning,
      // Readable forms for the pane: the args as rows, the comment as paragraphs (its "How it works" is the summary's)
      args_blocks: readArgs(args),
      body_paras: paragraphs(about).map((p) => inline(p.replace(/^How it works[.:]\s*/, '').replace(/:$/, '.'))).filter((r) => r.length) });
  }
  for (const f of dir('agents').filter((x) => x.endsWith('.md'))) {
    const file = path.join(claudeDir, 'agents', f);
    const { front, body, warning } = markdown(file);
    const name = String(front.name ?? path.basename(f, '.md'));
    tools.push({ kind: 'agent', name, file: relative(claudeDir, file), ...split(String(front.description ?? '')),
      call: `Agent tool, subagent_type: ${name}`, args: '', phases: [], body, body_is: 'markdown', text: readFileSync(file, 'utf8'), warning: warning ?? '' });
  }
  // A workflow it calls opens inline with its own phases; workflow() nests one level, so its calls stay names. The
  // phases are numbered through the whole run, the called workflows' included
  // An agent of a named type says what that agent is, from its own description
  const workflows = new Map(tools.filter((t) => t.kind === 'workflow').map((t) => [t.name, t.steps]));
  const agents = new Map(tools.filter((t) => t.kind === 'agent').map((t) => [t.name, t.what]));
  for (const t of tools.filter((x) => x.kind === 'workflow')) {
    let n = 0;
    const numbered = (p) => ({ ...p, n: ++n, agents: p.agents.map((a) => ({ ...a, about: agents.get(a.agent_type) ?? '' })) });
    t.steps = t.steps.map((s) => (s.kind === 'workflow'
      ? { ...s, id: workflows.has(s.name) ? `workflow-${s.name}` : '', steps: (workflows.get(s.name) ?? []).filter((x) => x.kind === 'phase').map(numbered) }
      : numbered(s)));
    // The legend: the roles this run's keys have, and the marks it uses
    const keys = t.steps.flatMap((s) => (s.kind === 'workflow' ? s.steps : [s])).flatMap((p) => p.agents);
    const used = new Set(keys.map((a) => a.role));
    const roles = ROLE_ORDER.filter((k) => used.has(k)).map((k) => [...ROLES, MAKER].find((r) => r.key === k));
    t.legend = { roles: roles.map(({ key, name, icon }) => ({ key, name, icon })),
      typed: keys.some((a) => a.agent_type), many: keys.some((a) => a.many) };
  }
  // A skill and a workflow can share a name (linkedin-video): each pane names the other, so the wrong one isn't picked
  const id = (t) => `${t.kind}-${t.name}`;
  return tools.map((t) => ({ id: id(t), steps: [], ...t, twins: tools.filter((o) => o !== t && o.name === t.name).map(id) }));
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/**
 * The tools a file's text names, by the forms this repo writes them in: its path, `/name`, "the name skill" (or
 * workflow, agent), and in a workflow `workflow('name'` and `agentType: 'name'`; a bare hyphenated name only when
 * one tool has it. A plain word alone (card, ship, board) never counts: it's English more often than a tool.
 */
export function mentions(tool, tools) {
  const t = tool.text;
  const found = new Set();
  const byName = (n) => tools.filter((x) => x.name === n);
  for (const x of tools) {
    if (x.id === tool.id) continue;
    const n = escapeRe(x.name);
    const folder = { skill: `skills/${n}/`, workflow: `workflows/${n}\\.js`, agent: `agents/${n}\\.md` }[x.kind];
    const forms = [
      `\\.claude/${folder}`,
      `\`?${n}\`?\\s+${x.kind}\\b`,
      ...(tool.kind === 'workflow' && x.kind === 'workflow' ? [`workflow\\(\\s*['"]${n}['"]`] : []),
      ...(tool.kind === 'workflow' && x.kind === 'agent' ? [`agentType:\\s*['"]${n}['"]`] : []),
    ];
    // /name runs the skill, or the workflow when no skill has that name (the Skill tool runs workflows too)
    const slashTarget = byName(x.name).find((y) => y.kind === 'skill') ?? byName(x.name).find((y) => y.kind === 'workflow');
    if (slashTarget === x) forms.push(`(?:^|[\\s\`'"(])/${n}(?![\\w-])`);
    if (x.name.includes('-') && byName(x.name).length === 1) forms.push(`(?<![\\w-])${n}(?![\\w-])`);
    if (forms.some((f) => new RegExp(f, 'i').test(t))) found.add(x.id);
  }
  return [...found].sort();
}

/** How often each tool ran, from the session scans (lib/sessions.mjs): { 'kind-name': { n, last } }. */
export function usage(scans, tools) {
  const total = {};
  for (const scan of scans.values()) {
    for (const [key, u] of Object.entries(scan.state?.uses ?? {})) {
      const was = total[key];
      total[key] = { n: (was?.n ?? 0) + u.n, last: Math.max(was?.last ?? 0, u.last) };
    }
  }
  const names = new Set(tools.filter((t) => t.kind === 'skill').map((t) => t.name));
  const out = {};
  for (const t of tools) {
    // A workflow with no skill of its name also takes what the Skill tool and a typed /name ran
    const keys = [`${t.kind}:${t.name}`, ...(t.kind === 'workflow' && !names.has(t.name) ? [`skill:${t.name}`] : [])];
    const hits = keys.map((k) => total[k]).filter(Boolean);
    if (hits.length) out[t.id] = { n: hits.reduce((a, h) => a + h.n, 0), last: Math.max(...hits.map((h) => h.last)) };
  }
  return out;
}

const localDay = (ms) => new Date(ms).toLocaleDateString('en-CA');

/**
 * What the page draws: { tools: [...], counts }. `labelFor` is the board's labeler (lib/cards.mjs), run on the
 * tool's name and what it does; `scans` the session scans, for usage.
 */
export function toolsData(claudeDir, { labelFor = () => 'other', scans = new Map() } = {}) {
  const tools = readTools(claudeDir);
  const used = usage(scans, tools);
  const out = tools.map((t) => ({ ...t, mentions: mentions(t, tools) }));
  for (const t of out) {
    t.mentioned_by = out.filter((x) => x.mentions.includes(t.id)).map((x) => x.id);
    t.label = labelFor(`${t.name.replaceAll('-', ' ')} ${t.what}`);
    t.uses = used[t.id]?.n ?? 0;
    t.last_used = used[t.id] ? localDay(used[t.id].last) : '';
    delete t.text;
  }
  const counts = Object.fromEntries(KINDS.map((k) => [k, out.filter((t) => t.kind === k).length]));
  return { tools: out, counts };
}
