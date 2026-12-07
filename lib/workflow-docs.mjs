// A workflow's own words, made readable on the tools page (layouts/tools.html): its header comment as paragraphs, its
// args excerpt as one row per argument, and for each agent on the diagram what it's told and what it hands back.
// Every workflow writes these as hard-wrapped prose of its own shape, so all of it is a best reading of the text:
// what doesn't parse stays prose, never dropped. Tests: test/workflow-docs.test.mjs.

const INDENTED = /^\s/;
// What reads as code inside prose: a { … } literal, `quoted`, a path, a file name, an npm command
const CODE = /(\{[^{}]{1,80}\}|`[^`]+`|(?:[\w.<>*@-]+\/)+[\w.<>*@-]*|\b[\w<>-]+\.(?:md|mjs|js|yaml|json|txt|html|scss|mp4|mp3|wav|png)\b|\bnpm run [\w:-]+)/g;
const BRIEF_MIN = 60; // a prompt's opening runs to this many characters at least, so "You are the writer." gets its next sentence
const BRIEF_MAX = 240;
const SENTENCE = /^[\s\S]*?[.!?:](?=\s+[A-Z(`"']|\s*$)/;

/** Prose as runs of text and code, for the template: [{ text, code }]. */
export function inline(text) {
  const runs = [];
  let at = 0;
  for (const m of text.matchAll(CODE)) {
    // a path that ends a sentence keeps its period as text
    const token = m[0].startsWith('`') ? m[0] : m[0].replace(/[.,;:]+$/, '');
    if (m.index > at) runs.push({ text: text.slice(at, m.index), code: false });
    runs.push({ text: token.replace(/^`|`$/g, ''), code: true });
    at = m.index + token.length;
  }
  if (at < text.length) runs.push({ text: text.slice(at), code: false });
  return runs;
}

/**
 * Hard-wrapped lines as paragraphs: a paragraph ends at a blank line, and a line back at the margin after indented
 * ones starts a new one (an args list written in the middle of the prose). Each comes back as one line of text.
 */
export function paragraphs(text) {
  const out = [];
  let lines = [];
  let indented = false;
  const flush = () => {
    if (lines.length) out.push(lines.join(' ').replace(/\s+/g, ' ').trim());
    lines = [];
  };
  for (const l of text.split('\n')) {
    if (!l.trim()) { flush(); indented = false; continue; }
    if (indented && !INDENTED.test(l)) flush();
    if (lines.length) indented = indented || INDENTED.test(l);
    lines.push(l);
  }
  flush();
  return out.filter(Boolean);
}

// A quote starts a string only where a value can (after punctuation or a space), never an apostrophe in a word
const opensString = (text, i) => '\'"`'.includes(text[i]) && !/[\w]/.test(text[i - 1] ?? '');

// The end of the bracket that opens at text[from], past strings; -1 when it never closes
function closing(text, from) {
  const pairs = { '{': '}', '[': ']', '(': ')' };
  const stack = [];
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (opensString(text, i)) {
      const end = text.indexOf(c, i + 1);
      if (end < 0) return -1;
      i = end;
    } else if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack.at(-1)) {
      stack.pop();
      if (!stack.length) return i;
    }
  }
  return -1;
}

// Split at the commas outside brackets and quotes
function topLevel(text, sep = ',') {
  const parts = [];
  let at = 0;
  for (let i = 0; i < text.length; i++) {
    if ('{[('.includes(text[i]) || opensString(text, i)) {
      const end = opensString(text, i) ? text.indexOf(text[i], i + 1) : closing(text, i);
      if (end < 0) break;
      i = end;
    } else if (text[i] === sep) {
      parts.push(text.slice(at, i));
      at = i + 1;
    }
  }
  parts.push(text.slice(at));
  return parts.map((p) => p.trim()).filter(Boolean);
}

// One `key?: value rest` entry: the literal is code unless it's a quoted sentence, which describes the argument
function field(entry) {
  const m = entry.match(/^([\w$]+)(\?)?(?:\s*:\s*([\s\S]*))?$/);
  if (!m) return null;
  const [, key, optional, rest = ''] = m;
  let value = '';
  let about = rest;
  const first = rest[0];
  if (first && '\'"'.includes(first)) {
    const end = rest.indexOf(first, 1);
    const said = rest.slice(1, end < 0 ? undefined : end);
    about = end < 0 ? '' : rest.slice(end + 1);
    if (/\s/.test(said)) about = `${said}${about}`;
    else value = said;
  } else if (first && '[{'.includes(first)) {
    const end = closing(rest, 0);
    value = rest.slice(0, end < 0 ? undefined : end + 1);
    about = end < 0 ? '' : rest.slice(end + 1);
  } else if (rest) {
    const word = rest.match(/^[\w.<>-]+/)?.[0] ?? '';
    value = word;
    about = rest.slice(word.length);
  }
  about = about.trim();
  if (/^\([^()]*\)$/.test(about)) about = about.slice(1, -1);
  return { key, optional: Boolean(optional), required: false, value, about };
}

// The prose after a one-argument object, up to the next ; or the end of its sentence, describes that argument
function takeAbout(prose) {
  const semi = prose.indexOf(';');
  const sentence = prose.match(SENTENCE)?.[0].length ?? prose.length;
  const cut = semi >= 0 && semi < sentence ? semi : sentence;
  return [prose.slice(0, cut).replace(/^[\s,]+/, '').trim(), prose.slice(cut + 1).trim()];
}

// Bare keys described after the object, as "name: …, source: …": each takes its stretch, the last to the sentence end
function describeBare(fields, prose) {
  const bare = fields.filter((f) => !f.value && !f.about);
  const marks = bare.map((f) => ({ f, at: prose.search(new RegExp(`(?:^|,\\s)${f.key}:\\s`)) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  if (!marks.length || marks[0].at > 0) return prose;
  let rest = prose;
  marks.forEach(({ f, at }, i) => {
    const start = prose.indexOf(':', at) + 1;
    const next = marks[i + 1]?.at ?? -1;
    const text = next >= 0 ? prose.slice(start, next) : prose.slice(start).match(SENTENCE)?.[0] ?? prose.slice(start);
    f.about = text.trim().replace(/,$/, '');
    if (next < 0) rest = prose.slice(start + text.length).trim();
  });
  return rest;
}

/**
 * The args excerpt as blocks, one per `args` line (a workflow with modes has one per mode): each with its lead ("at
 * least one of …"), then fields and prose in order. An object opening the block or following a ; is the arguments;
 * one inside a sentence ("Returns { plan, post }") stays prose.
 */
export function readArgs(text) {
  const blocks = [];
  for (const raw of text.split(/\n(?=\s*args\b)/)) {
    const flat = raw.replace(/\s+/g, ' ').trim().replace(/^args\b\s*:?\s*/, '');
    const open = flat.indexOf('{');
    const lead = (open < 0 ? '' : flat.slice(0, open)).trim().replace(/:$/, '').replace(/^\((.*)\)$/, '$1').trim();
    const items = [];
    let rest = open < 0 ? flat : flat.slice(open);
    let canOpen = true;
    while (rest) {
      const at = rest.indexOf('{');
      const before = at < 0 ? rest : rest.slice(0, at);
      const end = at < 0 ? -1 : closing(rest, at);
      if (at < 0 || end < 0 || !(canOpen && !before.trim())) {
        // prose up to the next object that can open arguments (after a ;), or the end
        const semi = rest.search(/;\s*(?=\{)/);
        const prose = (semi < 0 ? rest : rest.slice(0, semi + 1)).trim();
        if (/\w/.test(prose)) items.push({ kind: 'prose', runs: inline(prose) });
        rest = semi < 0 ? '' : rest.slice(semi + 1).trim();
        canOpen = true;
        continue;
      }
      const fields = topLevel(rest.slice(at + 1, end)).map(field).filter(Boolean);
      let after = rest.slice(end + 1).trim();
      const req = after.match(/^\((both |all )?required(?:;\s*([^)]*))?\)/);
      if (req) {
        fields.forEach((f) => { f.required = true; });
        if (fields.length === 1 && req[2]) fields[0].about = req[2];
        after = after.slice(req[0].length).trim();
      }
      if (fields.length === 1 && !fields[0].about && after && !after.startsWith('{')) [fields[0].about, after] = takeAbout(after);
      else if (after.startsWith(';')) after = after.slice(1).trim();
      after = describeBare(fields, after);
      items.push({ kind: 'fields', fields: fields.map((f) => ({ ...f, about: inline(f.about) })) });
      rest = after;
      canOpen = true;
    }
    // A workflow with modes: the mode heads its block rather than being a row
    const first = items[0]?.kind === 'fields' ? items[0].fields : [];
    const mode = first[0]?.key === 'mode' && first[0].value ? first.shift().value : '';
    if (items[0]?.kind === 'fields' && !first.length) items.shift();
    if (lead || mode || items.length) blocks.push({ lead, mode, items });
  }
  return blocks;
}

/**
 * What the agent() call holding a label is told: the opening of its prompt (a string literal as its first argument),
 * with each ${…} as … and run to a sentence of at least BRIEF_MIN characters. A prompt built elsewhere gives ''.
 */
export function brief(text, at) {
  const start = text.lastIndexOf('agent(', at);
  if (start < 0) return '';
  // The prompt's text, each ${…} (nested template literals included) as …
  const call = text.slice(start + 'agent('.length, at);
  const q = call.match(/^\s*(['"`])/);
  if (!q) return '';
  let said = '';
  for (let i = q[0].length; i < call.length; i++) {
    if (call[i] === '\\') { said += call[i + 1] === 'n' ? ' ' : call[i + 1] ?? ''; i++; }
    else if (q[1] === '`' && call.startsWith('${', i)) {
      const end = closing(call, i + 1);
      if (end < 0) break;
      said += '…';
      i = end;
    } else if (call[i] === q[1]) break;
    else said += call[i];
  }
  let words = said.replace(/\s+/g, ' ').trim().replace(/…(\s*…)+/g, '…').replace(/^…\s*/, '');
  let out = '';
  while (words && out.length < BRIEF_MIN) {
    const s = words.match(SENTENCE)?.[0] ?? words;
    out = `${out} ${s}`.trim();
    words = words.slice(s.length).trim();
  }
  return out.length > BRIEF_MAX ? `${out.slice(0, BRIEF_MAX).replace(/\s\S*$/, '')}…` : out;
}

/**
 * What the agent() call on the label's line hands back: its schema's top-level required fields, from the schema
 * written on that line or a `const NAME = {…}` the line names. The last `required` is the top level, since nested
 * objects close first.
 */
export function returnsOf(text, at) {
  const end = text.indexOf('\n', at);
  const line = text.slice(at, end < 0 ? undefined : end);
  const named = line.match(/\bschema:\s*([A-Z_][A-Z0-9_]*)\b/)?.[1];
  let source = line;
  if (named) {
    const def = text.search(new RegExp(`\\bconst ${named}\\s*=\\s*\\{`));
    if (def < 0) return [];
    const close = closing(text, text.indexOf('{', def));
    source = text.slice(def, close < 0 ? undefined : close + 1);
  }
  const all = [...source.matchAll(/\brequired:\s*\[([^\]]*)\]/g)];
  return all.length ? all.at(-1)[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean) : [];
}
