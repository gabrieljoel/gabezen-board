// The demo board's sample .claude/ (scripts/demo.mjs writes it into its temp folder) and the sample sessions that
// used those tools, so the Tools page has something to show: a small workflow, a big one that calls a third, skills
// that name each other, and use counts. All of it is made up. The workflows are only ever read as text
// (lib/tools.mjs), never run, so they are written to parse the way a real one does: a phase call per phase, a label
// per agent, the prompt as the agent call's first argument and its schema on the label's line.

const skill = (name, description, { hint = '', body = `Steps for /${name}.` } = {}) =>
  `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n${hint ? `argument-hint: "${hint}"\n` : ''}---\n\n${body}\n`;
const agent = (name, description, body) => `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n${body}\n`;

const RELEASE = `# Release

Cuts a release from \`main\`. The argument is the bump. Left out, it is read from the commits since the last tag: a
breaking change is a major, a new feature a minor, anything else a patch.

## Steps

1. Check that \`main\` is green and nothing is uncommitted. Stop if either fails.
2. List the PRs merged since the last tag and pick the bump.
3. Write the changelog entry from those PRs, in the style of the entries above it. One line per change a user would
   notice, and nothing about refactors.
4. Have the reviewer agent read the entry against the diff. Fix what it finds.
5. Bump the version, commit, tag it and push the tag. CI publishes from the tag.

## When this is not enough

A release that changes what the docs say goes through the cut-release workflow first. It writes the upgrade notes,
brings the docs pages up to date and stops before tagging. Run /release after you have read its result.

A test that fails only sometimes blocks a release. Fix it with /fix-flaky. Never retry CI until it turns green.

## What it never does

It never releases from a branch, and it never skips the changelog. A new docs page goes through /write-docs, not here.
`;

const SHIP_FEATURE = `export const meta = {
  name: 'ship-feature',
  description: 'Build a feature from a plan step: research the code, build it, check it three ways, fix what the checks find',
  whenToUse: 'A plan step that touches more than a few files',
  phases: [
    { title: 'Research', detail: 'how the code does this today' },
    { title: 'Build', detail: 'the change and its tests' },
    { title: 'Check', detail: 'independent reviewers, blind to each other' },
    { title: 'Fix', detail: 'each finding re-read in the code before it changes' },
  ],
}

// How it works: a scout reads the code first, a builder writes the change, three reviewers check it on their own,
// and a fixer applies only the findings it can confirm in the code. It stops before the release: /release does that.
//
// args: { step: 'plans/<plan>.md step id' }

const opts = args ?? {}
phase('Research')
const scan = await agent('Read the code this step touches and say how it works today', { label: 'scout' })
phase('Build')
const built = await agent('Build the step and its tests', { label: 'build' })
phase('Check')
const reviews = await parallel([
  () => agent('Review the diff for bugs', { label: 'review', agentType: 'reviewer' }),
  () => agent('Check the diff for security mistakes', { label: 'check:security', agentType: 'security-checker' }),
  () => agent('Run the tests and the type check', { label: 'verify' }),
])
phase('Fix')
await agent('Apply each finding you can confirm in the code', { label: 'fix' })
`;

const DOCS_PAGE = `export const meta = {
  name: 'docs-page',
  description: 'Write or update one docs page: read the code and the page as it stands, write it with an example that runs, then check the example and the wording',
  whenToUse: 'A feature changed and its docs page is behind, or a new feature has no page yet',
  phases: [
    { title: 'Research', detail: 'what the code does, what the page says' },
    { title: 'Write', detail: 'the page and an example that runs' },
    { title: 'Proof', detail: 'the example runs, the words match the code' },
  ],
}

// How it works: two scouts read the code and the page as it stands, a writer drafts the page in the house style of
// the write-docs skill, and a second writer builds the example. Then the example is run for real, an editor reads the
// wording, and a fixer changes only what those two found.
//
// args: { page: 'docs/<page>.md', feature?: 'the feature it documents' (left out, read from the page's title) }
//
// Returns { page, example, findings }.

const opts = args ?? {}
const RESULT_SCHEMA = { type: 'object', properties: { findings: { type: 'array' } }, required: ['page', 'example', 'findings'] }

phase('Research')
const [code, page] = await parallel([
  () => agent(\`Read the code behind \${opts.feature} and list what a user can do with it, with the file and line for each.\`, { label: 'scout:code' }),
  () => agent(\`Read \${opts.page} as it stands and list every sentence the code no longer backs.\`, { label: 'scout:page' }),
])
phase('Write')
const draft = await agent('You are the docs writer. Write the page in the house style: the example first, then the reference.', { label: 'write' })
const example = await agent('Write one example a reader can paste and run as it is, with its expected output.', { label: 'example' })
phase('Proof')
const proof = await parallel([
  () => agent('Run the example in an empty folder and report the output, word for word.', { label: 'verify:example' }),
  () => agent('Edit the page for the house style. Change wording, never facts.', { label: 'review:style', agentType: 'docs-editor' }),
])
return await agent('Apply each finding you can confirm in the page or the code, and hand back what is left.', { label: 'fix', schema: RESULT_SCHEMA })
`;

const CUT_RELEASE = `export const meta = {
  name: 'cut-release',
  description: 'Cut a release: scope what merged since the last tag, write the changelog and the upgrade notes, bring the docs up to date, then check all of it and fix what the checks find',
  whenToUse: 'A minor or major release, or any release that changes what the docs say. A patch with no docs changes only needs /release',
  phases: [
    { title: 'Scope', detail: 'what merged since the last tag' },
    { title: 'Plan', detail: 'the version, and what breaks' },
    { title: 'Write', detail: 'changelog, upgrade notes, announcements' },
    { title: 'Check', detail: 'reviewers who never see each other' },
    { title: 'Fix', detail: 'only findings confirmed in the files' },
  ],
}

// How it works: three scanners read what merged since the last tag, and a planner picks the version and lists what
// breaks. Writers draft the changelog, the upgrade notes and one announcement per channel, and the docs-page workflow
// brings each changed docs page up to date. Reviewers then check everything without seeing each other, a judge says
// go or no-go, and a fixer applies only the findings it can confirm in the files.
//
// It never tags or publishes. /release does that, after you have read the result.
//
// args: { bump?: 'major|minor|patch' (left out, the planner picks), since?: 'v1.9.0' (the tag to start from),
//   channels?: ['blog', 'email'] (one announcement each), dry?: true (write nothing, report only) }
//
// Returns { version, changelog, pages, verdict, open }: open lists what the judge wants a person to decide.

const opts = args ?? {}
const channels = opts.channels ?? ['blog']
const LENSES = ['accuracy', 'upgrade path', 'tone']

const PLAN_SCHEMA = { type: 'object', properties: { breaking: { type: 'array' }, pages: { type: 'array' } }, required: ['version', 'breaking', 'pages'] }
const FINDINGS_SCHEMA = { type: 'object', properties: { findings: { type: 'array' } }, required: ['findings'] }
const VERDICT_SCHEMA = { type: 'object', properties: { open: { type: 'array' } }, required: ['verdict', 'reasons', 'open'] }
const RESULT_SCHEMA = { type: 'object', properties: { pages: { type: 'array' } }, required: ['version', 'changelog', 'pages', 'verdict', 'open'] }

phase('Scope')
const [commits, issues, style] = await parallel([
  () => agent(\`List every commit merged since \${opts.since ?? 'the last tag'}, grouped by the feature it touches. Skip merge commits and version bumps.\`, { label: 'scan:commits' }),
  () => agent('Read the issues closed since the last release and say which ones a user would notice.', { label: 'scan:issues' }),
  () => agent('Read CHANGELOG.md and the last three release notes, and describe the style they follow.', { label: 'read:changelog' }),
])

phase('Plan')
const plan = await agent(\`You are the release planner. Pick the version from what merged: \${commits}. List every breaking change and every docs page it makes wrong.\`, { label: 'plan', schema: PLAN_SCHEMA })

phase('Write')
const [changelog, upgrade, ...announcements] = await parallel([
  () => agent('Write the changelog entry: one line per change a user would notice, in the style of the entries above it.', { label: 'changelog' }),
  () => agent('Write the upgrade notes: for each breaking change, what to change and a before and after.', { label: 'upgrade-notes' }),
  ...channels.map((c) => () => agent(\`Write the \${c} announcement from the changelog entry. Lead with the change most users asked for.\`, { label: \`announce:\${c}\` })),
])

const pages = await parallel(plan.pages.map((page) => () => workflow('docs-page', { page })))

phase('Check')
const checks = await parallel([
  ...LENSES.map((lens) => () => agent(\`Review the changelog and the upgrade notes for \${lens} only. Quote the line behind each finding.\`, { label: \`review:\${lens}\`, agentType: 'reviewer', schema: FINDINGS_SCHEMA })),
  () => agent('Check every change in this release for injection, auth and secrets mistakes.', { label: 'check:security', agentType: 'security-checker', schema: FINDINGS_SCHEMA }),
  () => agent('Install the release candidate in an empty folder and run the quickstart, word for word.', { label: 'verify:install', schema: FINDINGS_SCHEMA }),
  () => agent('Open every link in the changelog, the upgrade notes and the changed docs pages.', { label: 'check:links', schema: FINDINGS_SCHEMA }),
])
const verdict = await agent('You are the judge. Read every finding and say go or no-go, with the findings that decide it.', { label: 'judge', phase: 'Check', schema: VERDICT_SCHEMA })

phase('Fix')
await agent('Apply each finding you can confirm in the files. Leave the rest for the person, with why.', { label: 'fix' })
return await agent('Read the fixed files once more for the style the changelog follows, and hand back the release.', { label: 'polish', schema: RESULT_SCHEMA })
`;

/** The sample .claude/, as { 'skills/x/SKILL.md': text }. */
export const TOOL_FILES = {
  'skills/release/SKILL.md': skill('release', 'Cut a release: bump the version, write the changelog from merged PRs and tag it. Use when asked to release or publish a version.', { hint: '[major|minor|patch]', body: RELEASE }),
  'skills/new-endpoint/SKILL.md': skill('new-endpoint', 'Add an API endpoint with its route, validation, tests and docs page. Use when asked for a new endpoint or API route.', { hint: '<method> <path>',
    body: '# New endpoint\n\n1. Add the route and its validation.\n2. Write the tests, the failing one first.\n3. Write its docs page with /write-docs.\n4. Have the security-checker agent read the route before it merges.' }),
  'skills/fix-flaky/SKILL.md': skill('fix-flaky', 'Find why a test fails only sometimes: run it 50 times, bisect the race, fix it and prove it with a loop. Use when a test is flaky on CI.', { hint: '<test name>',
    body: '# Fix a flaky test\n\n1. Run the test 50 times and keep the failures.\n2. Bisect the race: timers, shared state, test order.\n3. Fix the cause, never the symptom. No retries, no longer timeouts.\n4. Run it 200 times. It ships when all 200 pass.' }),
  'skills/write-docs/SKILL.md': skill('write-docs', 'Write or update a docs page in the house style, with a runnable example. Use when asked to document a feature.', { hint: '<page or feature>',
    body: '# Write docs\n\nThe house style: the example first, then the reference. Short sentences, one idea per paragraph.\n\nOne page by hand is this skill. For a page whose example must be run and checked, use the docs-page workflow, which ends with the docs-editor agent.' }),
  'agents/reviewer.md': agent('reviewer', 'Reviews a diff for bugs, missing tests and unclear names. Read-only.', 'You review diffs. Quote the line behind every finding.'),
  'agents/security-checker.md': agent('security-checker', 'Checks a change for injection, auth and secrets mistakes, with the line that proves each one.', 'You check security.'),
  'agents/docs-editor.md': agent('docs-editor', 'Edits a docs page for the house style: short sentences, one idea per paragraph, the example before the reference. Changes wording, never facts.', 'You edit docs pages.'),
  'workflows/ship-feature.js': SHIP_FEATURE,
  'workflows/docs-page.js': DOCS_PAGE,
  'workflows/cut-release.js': CUT_RELEASE,
};

/**
 * What each sample session ran, by the session's number on its card (scripts/demo.mjs `sid`): a typed '/command', or
 * 'skill:x', 'agent:x' and 'workflow:x' for a call Claude made. The Tools page counts its "Used" from these.
 */
export const SESSION_RUNS = {
  1: ['workflow:ship-feature', 'agent:reviewer', 'agent:security-checker'],
  2: ['workflow:ship-feature', 'skill:new-endpoint', 'agent:reviewer', 'agent:reviewer', '/write-docs'],
  3: ['workflow:ship-feature', 'agent:security-checker', 'agent:reviewer'],
  4: ['/fix-flaky', 'agent:reviewer', '/fix-flaky'],
  102: ['/write-docs', 'workflow:docs-page', 'agent:docs-editor', '/release', '/ship'],
  104: ['skill:new-endpoint', 'workflow:ship-feature', 'agent:reviewer', '/release', '/release', '/ship'],
  105: ['/fix-flaky', 'agent:reviewer', '/release', '/ship'],
  106: ['/write-docs', 'agent:docs-editor', 'workflow:cut-release', '/release', '/release', '/ship'],
  109: ['workflow:cut-release', 'agent:security-checker', 'agent:reviewer', '/release', '/release', '/release', '/ship'],
};

const CALLS = { skill: (name) => ({ name: 'Skill', input: { skill: name } }), agent: (name) => ({ name: 'Agent', input: { subagent_type: name } }), workflow: (name) => ({ name: 'Workflow', input: { name } }) };
const MINUTE_MS = 60_000;

/**
 * One sample session as the lines of a Claude Code session file (the fields lib/sessions.mjs reads): the prompt that
 * opened it at `start`, then one record per run, a minute apart.
 */
export function sessionLines(prompt, runs, start) {
  const at = (i) => new Date(start + i * MINUTE_MS).toISOString();
  const records = [{ type: 'user', timestamp: at(0), message: { content: prompt } }];
  runs.forEach((run, i) => {
    const timestamp = at(i + 1);
    if (run.startsWith('/')) records.push({ type: 'user', timestamp, message: { content: `<command-name>${run}</command-name>` } });
    else {
      const [kind, name] = run.split(':');
      records.push({ type: 'assistant', timestamp, message: { content: [{ type: 'tool_use', ...CALLS[kind](name) }] } });
    }
  });
  return `${records.map((r) => JSON.stringify(r)).join('\n')}\n`;
}
