import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { checkProject } from './check.mjs';
import { coreManifest, loadProfileChain, manifestHashes, skillOf } from './core.mjs';
import { buildEnvironments, buildPending, buildSetup, render, renderPending, renderPlan, slugify } from './init.mjs';
import { PAWS_ROOT, exists, fail, git, isGitRepo, listFiles, pawsVersion, readText, sha256, today, writeJson, writeText } from './utilities.mjs';

/** Adoption of an existing project (docs/decisions/014-adopting-existing-projects.md): read first, never overwrite, work on a branch. */
export const ADOPT_BRANCH = 'adopt/paws';

const STACK_MARKERS = [
  ['package.json', 'Node.js'], ['pyproject.toml', 'Python'], ['requirements.txt', 'Python'], ['Cargo.toml', 'Rust'], ['go.mod', 'Go'],
  ['pom.xml', 'Java (Maven)'], ['build.gradle', 'Java/Kotlin (Gradle)'], ['Gemfile', 'Ruby'], ['composer.json', 'PHP'],
  ['ProjectSettings/ProjectVersion.txt', 'Unity'], ['project.godot', 'Godot'],
];
/** Files that PAWS and the project may both want: they stay the project's and PAWS only appends. */
const SHARED = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
/** Scaffold files an adoption creates only when the person accepted them as an optional change (`answers.lineEndings`). */
const OPTIONAL_SCAFFOLD = { '.gitattributes': 'lineEndings' };
/** Files only PAWS formats; a project file with the same name is never overwritten, so adoption stops. */
const FOREIGN_REFUSED = ['PLAN.md', 'PENDING.md', 'BLOCKS.md', 'DEVIATIONS.md'];
const foreignRefusal = (name) => `${name} already exists and is not a PAWS file: PAWS never overwrites it; it is set aside only as a change the person accepts`;
/** Where an accepted colliding file is moved, on the adoption branch, until its content is in the PAWS file. */
export const SET_ASIDE_DIR = 'docs/before-paws';
/** Documents the early phases write; when they exist they are adapted in place, with a diff, never replaced. */
const OWNED_DOCS = ['docs/product/product.md', 'docs/architecture.md', 'docs/coding-standards.md', 'docs/testing-standards.md', 'docs/security/requirements.md', 'docs/definition-of-done.md', 'docs/design', 'docs/review'];

const tryGit = (args, cwd) => {
  try {
    return git(args, cwd);
  } catch {
    return null;
  }
};

const listDir = (path) => (existsSync(path) && statSync(path).isDirectory() ? readdirSync(path).sort() : []);

/** Reads the project without changing anything. `refusals` stop the adoption; `warnings` are for the person to know. */
export function surveyProject(dir, root = PAWS_ROOT, { gh = runGh } = {}) {
  dir = resolve(dir);
  if (!exists(dir) || !statSync(dir).isDirectory()) fail(`${dir} is not a folder`);
  const refusals = [];
  const warnings = [];

  if (exists(join(dir, '.paws/lock.json'))) refusals.push('this is already a PAWS project: update it with paws-update instead');
  else if (exists(join(dir, '.paws'))) refusals.push('a .paws folder exists without a lock: it is not from PAWS and is never overwritten');
  for (const name of FOREIGN_REFUSED) {
    if (exists(join(dir, name))) refusals.push(foreignRefusal(name));
  }

  const repo = isGitRepo(dir);
  const info = { isRepo: repo, branch: null, clean: null, tags: [], commits: 0, remote: null, behind: 0 };
  if (!repo) refusals.push('it is not a git repository: initialise git and commit the project first');
  else {
    const top = tryGit(['rev-parse', '--show-toplevel'], dir);
    if (top && !samePath(top, dir)) refusals.push(`the folder is inside the repository ${top}: adopt PAWS from the root of the repository`);
    info.branch = tryGit(['rev-parse', '--abbrev-ref', 'HEAD'], dir);
    info.clean = tryGit(['status', '--porcelain', '--untracked-files=all'], dir) === '';
    for (const name of SHARED) {
      if (exists(join(dir, name)) && tryGit(['ls-files', '--error-unmatch', '--', name], dir) === null) refusals.push(`${name} exists but git does not track it: commit it first, so adopting never edits an untracked file`);
    }
    info.tags = (tryGit(['tag', '--list', '--sort=creatordate'], dir) ?? '').split('\n').filter(Boolean);
    info.commits = Number(tryGit(['rev-list', '--count', 'HEAD'], dir) ?? 0);
    info.remote = tryGit(['remote', 'get-url', 'origin'], dir);
    info.behind = Number(tryGit(['rev-list', '--count', 'HEAD..@{u}'], dir) ?? 0);
    if (!info.commits) refusals.push('the repository has no commits yet');
    if (info.branch === 'HEAD') refusals.push('HEAD is detached: switch to the base branch first');
    if (!info.clean) refusals.push('the working tree has uncommitted changes: commit or set them aside first');
    if (info.behind > 0) refusals.push(`the base branch is ${info.behind} commit(s) behind its remote and could not be fast-forwarded: update it first`);
    if (info.branch === ADOPT_BRANCH || tryGit(['rev-parse', '--verify', '--quiet', `refs/heads/${ADOPT_BRANCH}`], dir)) refusals.push(`the branch ${ADOPT_BRANCH} already exists`);
  }

  const stack = STACK_MARKERS.filter(([file]) => exists(join(dir, file))).map(([, name]) => name);
  const pkg = exists(join(dir, 'package.json')) ? safeJson(join(dir, 'package.json')) : null;
  const scripts = pkg?.scripts ?? {};
  const tests = Object.keys(scripts).filter((k) => /^test/.test(k)).map((k) => (k === 'test' ? 'npm test' : `npm run ${k}`));
  const ci = [...listDir(join(dir, '.github/workflows')).map((f) => `.github/workflows/${f}`), ...['.gitlab-ci.yml', 'Jenkinsfile', '.circleci/config.yml'].filter((f) => exists(join(dir, f)))];

  // How the project integrates and releases today (decision 034): its own words may mean something else in PAWS.
  const releaseWords = /publish|release|deploy|ship|merge/i;
  const releaseProcess = [
    ...Object.keys(scripts).filter((k) => releaseWords.test(k) && !/^(pre|post)/.test(k)).map((k) => `npm run ${k}`),
    ...ci.filter((f) => runsOnTags(dir, f)).map((f) => `${f} (runs on tags)`),
    ...[...new Set([...listDir(join(dir, '.agents/skills')), ...listDir(join(dir, '.claude/skills'))])].filter((n) => !n.startsWith('paws-') && releaseWords.test(n)).map((n) => `skill ${n}`),
  ];
  if (releaseProcess.length) warnings.push(`the project has its own way to integrate or release (${releaseProcess.join(', ')}): show the person, side by side, what each word means there and in PAWS (publish: a version to staging or production; integrate: closing a phase), say that integration becomes automatic, and offer the ask mode when they integrate by an explicit command today`);

  // PAWS does not use claims (decision 025). A claim file of the project is its own: it is shown and never interpreted, and
  // the person decides whether it stays, is replaced or is removed.
  const claimsFile = join(dir, '.agents/CLAIMS.md');
  if (exists(claimsFile)) warnings.push('.agents/CLAIMS.md is a claim file of the project: PAWS does not use claims (each phase works on its own branch and worktree); ask whether to keep it, replace it or remove it, and do not read it as a list of active work');

  const coreSkills = listDir(join(root, 'core/skills')).map((n) => n.replace(/^paws-/, ''));
  const projectSkills = [...new Set([...listDir(join(dir, '.agents/skills')), ...listDir(join(dir, '.claude/skills'))])].filter((n) => !n.startsWith('paws-'));
  const sameJob = projectSkills.filter((n) => mayDoTheJobOf(n, coreSkills));
  const subagents = [...new Set([...listDir(join(dir, '.agents/agents')), ...listDir(join(dir, '.claude/agents'))])];
  const processFiles = PROCESS_FILES.filter((p) => exists(join(dir, p)));

  const backlogFiles = listFiles(dir).filter(isBacklogFile);
  const markers = Number(tryGit(['grep', '-I', '-c', '-E', 'TODO|FIXME', '--'], dir)?.split('\n').reduce((n, l) => n + Number(l.split(':').pop() || 0), 0) ?? 0);
  const issues = openIssues(dir, info.remote, gh);

  const owned = OWNED_DOCS.filter((p) => exists(join(dir, p)));
  const decisionFiles = listDir(join(dir, 'docs/decisions'));
  const foreignDecisions = decisionFiles.filter((f) => !/^\d{3}-.+\.md$/.test(f));
  if (foreignDecisions.length) warnings.push(`docs/decisions has files that do not follow NNN-title.md (${foreignDecisions.join(', ')}); paws check will report them until they are renamed`);
  for (const name of SHARED) if (exists(join(dir, name))) warnings.push(`${name} exists: PAWS will only append a reference to it`);
  if (owned.length) warnings.push(`these documents exist and are adapted in place by the early phases, never replaced: ${owned.join(', ')}`);
  if (sameJob.length) warnings.push(`project skills that may do the job of a core skill (read each before saying so; retire one only with the person's yes): ${sameJob.join(', ')}`);

  return {
    dir,
    refusals,
    warnings,
    git: info,
    stack,
    tests,
    ci,
    agentFiles: SHARED.filter((n) => exists(join(dir, n))),
    projectSkills,
    sameJob,
    subagents,
    processFiles,
    releaseProcess,
    specKit: exists(join(dir, '.specify')),
    specs: listDir(join(dir, 'specs')).length,
    claims: { file: exists(claimsFile) },
    backlog: { files: backlogFiles, markers, issues },
    ignoreRules: ignoreRulesHiding(dir),
    generators: copyGenerators(dir),
    owned,
    existingDocs: listDir(join(dir, 'docs')),
  };
}

/** Files that usually say how a project is worked on; the viability review reads them. */
const PROCESS_FILES = [
  'CONTRIBUTING.md', 'CODEOWNERS', '.github/CODEOWNERS', '.github/pull_request_template.md', '.husky', '.pre-commit-config.yaml',
  '.specify/memory/constitution.md',
];

/** Whole hyphen-separated words only, and never Spec Kit, which PAWS relies on. */
export function mayDoTheJobOf(skill, coreSkills) {
  const name = skill.toLowerCase();
  if (name.startsWith('speckit')) return false;
  const words = `-${name.split(/[-_ ]+/).join('-')}-`;
  return coreSkills.some((core) => words.includes(`-${core}-`));
}

const BACKLOG_RE = /(^|[-_. ])(roadmap|backlog|pending|todos?)([-_. v]*\d)*\.md$/i;
const NOT_BACKLOG_RE = /(^|\/)(node_modules|specs|\.git|\.paws|\.agents|\.claude)\//;

/** The word closes the file name (numbers aside): `docs/02_ROADMAP.md` yes, `docs/todo-list-screen.md` no. */
export const isBacklogFile = (path) => !NOT_BACKLOG_RE.test(path) && BACKLOG_RE.test(path.split('/').at(-1));

const runGh = (args, cwd) => execFileSync('gh', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
const ISSUE_LIMIT = 500;

/** Open issues of the tracker of the remote: `{ count, more }`, or `{ count: null, why }` when it cannot be checked. */
function openIssues(dir, remote, gh) {
  if (!remote) return { count: null, why: 'there is no remote' };
  const repo = /github\.com[:/]+([^/]+\/[^/]+?)(\.git)?\/?$/i.exec(remote)?.[1];
  if (!repo) return { count: null, why: 'the remote is not on GitHub' };
  try {
    const list = JSON.parse(gh(['issue', 'list', '--repo', repo, '--state', 'open', '--limit', String(ISSUE_LIMIT), '--json', 'number,title,url,labels'], dir));
    return { count: list.length, more: list.length === ISSUE_LIMIT, list: list.map((i) => ({ number: i.number, title: i.title, url: i.url, labels: (i.labels ?? []).map((l) => l.name) })) };
  } catch {
    return { count: null, why: 'gh is missing, not signed in or the tracker is off' };
  }
}

const norm = (path) => realpathSync.native(resolve(path)).split(String.fromCharCode(92)).join('/').toLowerCase();
const samePath = (a, b) => norm(a) === norm(b);

function safeJson(path) {
  try {
    return JSON.parse(readText(path));
  } catch {
    return null;
  }
}

export function formatSurvey(s) {
  const list = (items) => (items.length ? items.join(', ') : 'none');
  const lines = [
    `Survey of ${s.dir}`,
    `  git: branch ${s.git.branch ?? 'n/a'}, ${s.git.commits} commit(s), ${s.git.tags.length} tag(s)${s.git.tags.length ? ` (last: ${s.git.tags.at(-1)})` : ''}, remote ${s.git.remote ?? 'none'}`,
    `  stack: ${list(s.stack)}`,
    `  test commands: ${list(s.tests)}`,
    `  CI: ${list(s.ci)}`,
    `  agent files: ${list(s.agentFiles)}; project skills: ${list(s.projectSkills)}; Spec Kit: ${s.specKit ? `yes (${s.specs} spec folders)` : 'no'}`,
    `  backlog sources: ${list(s.backlog.files)}; TODO/FIXME markers: ${s.backlog.markers}`,
    `  open issues: ${s.backlog.issues.count === null ? `could not be checked (${s.backlog.issues.why})` : `${s.backlog.issues.count}${s.backlog.issues.more ? ' or more' : ''}`}`,
    ...(s.backlog.issues.list ?? []).slice(0, 40).map((i) => `    #${i.number} ${i.title}${i.labels.length ? ` [${i.labels.join(', ')}]` : ''} ${i.url}`),
    ...((s.backlog.issues.list?.length ?? 0) > 40 ? [`    ... and ${s.backlog.issues.list.length - 40} more: read them with gh issue list`] : []),
    ...(s.ignoreRules.length ? [`  ignore rules that hide what PAWS needs tracked: ${s.ignoreRules.map((r) => `${r.file}:${r.line} "${r.pattern}" (${r.path})`).join('; ')}`] : []),
    ...(s.generators.length ? [`  files that generate skill copies: ${s.generators.join(', ')} (read each: it must not remove the paws-* copies)`] : []),
    `  subagents: ${list(s.subagents)}; files about the process: ${list(s.processFiles)}`,
    `  how it integrates and releases today: ${list(s.releaseProcess)}`,
    `  documents PAWS would adapt in place: ${list(s.owned)}`,
  ];
  for (const w of s.warnings) lines.push(`  note: ${w}`);
  for (const r of s.refusals) lines.push(`  STOP: ${r}`);
  lines.push(s.refusals.length ? 'The adoption cannot be applied until the stops above are resolved.' : 'Nothing blocks the adoption.');
  return lines.join('\n');
}

/**
 * Whether a CI file starts on a tag or a release. GitHub workflows: `tags` under `on: push`, `release` or `create` under
 * `on` (block or flow style); GitLab: a rule on CI_COMMIT_TAG or `only: tags`. A `tags:` elsewhere (runner tags, image tags) is not a trigger.
 */
function runsOnTags(dir, file) {
  let text;
  try {
    text = readText(join(dir, file)).replace(/\r\n/g, '\n');
  } catch {
    return false;
  }
  if (file === '.gitlab-ci.yml') return /CI_COMMIT_TAG/.test(text) || /^\s*only\s*:\s*(\[[^\]]*\btags\b|\n\s*-\s*tags\b)/m.test(text);
  if (!file.startsWith('.github/workflows/')) return false;
  const parents = [];
  for (const line of text.split('\n')) {
    const found = /^(\s*)(?:-\s+)?["']?([\w-]+)["']?\s*:(.*)$/.exec(line);
    if (!found || line.trimStart().startsWith('#')) continue;
    const indent = found[1].length;
    while (parents.length && parents.at(-1).indent >= indent) parents.pop();
    const path = [...parents.map((p) => p.key), found[2]];
    if (path[0] === 'on' && path.length === 1 && /\b(tags|release|create)\b/.test(found[3])) return true;
    if (path[0] === 'on' && ((path[1] === 'push' && path[2] === 'tags') || (path.length === 2 && ['release', 'create'].includes(path[1])))) return true;
    parents.push({ indent, key: found[2] });
  }
  return false;
}

function eolOf(text) {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

/** Appends a block to a project file, keeping its line endings and never changing what is already there. */
function appendBlock(path, block) {
  const current = readFileSync(path, 'utf8');
  const eol = eolOf(current);
  const separator = current.endsWith('\n') ? '' : eol;
  appendFileSync(path, `${separator}${eol}${block.replace(/\n/g, eol)}${eol}`);
}

const nextNumber = (folder, pattern) => Math.max(0, ...listDir(folder).map((f) => Number(pattern.exec(f)?.[1] ?? 0))) + 1;

function renderHistory(history, firstId) {
  return history.map((phase, index) => {
    const id = firstId + index;
    const tasks = phase.tasks?.length ? phase.tasks : [phase.summary ?? phase.title];
    const lines = [
      `## F${id} — ${phase.title} \`done\``,
      'Kind: build',
      `Goal: ${phase.summary ?? phase.title}`,
      'Exit: Imported from the history of the project when adopting PAWS.',
      `After: ${index === 0 ? 'none' : `F${id - 1}`}`,
      'Closed: historical',
      'Gate: historical, imported when adopting PAWS and not verified under PAWS',
      '',
      ...tasks.map((text, i) => `- [x] F${id}.${i + 1} ${text}`),
    ];
    return lines.join('\n');
  }).join('\n\n');
}

function renderIdeas(items, firstNumber) {
  return items.map((item, index) => ({
    id: `P-${String(firstNumber + index).padStart(3, '0')}`,
    title: item.title,
    type: item.type ?? 'idea',
    origin: 'adoption',
    priority: item.priority ?? 'later',
    note: [item.note ?? '', ...sourceLine(item)].filter(Boolean).join(' '),
  }));
}

/** The issues or documents an imported item comes from, so no link is lost (written as free text, never as a field). */
function sourceLine(item) {
  const links = [...(item.link ? [item.link] : []), ...(item.links ?? [])];
  return links.length ? [`Imported from ${links.join(', ')}.`] : [];
}

function renderDecision(number, decision) {
  return [
    `# ${String(number).padStart(3, '0')} — ${decision.title}`,
    'Status: accepted',
    `Date: ${today()}`,
    'Kind: technical',
    'Decided-by: agent',
    'Verdict: n/a',
    '',
    '## Context',
    `Found in the existing project when adopting PAWS. ${decision.context ?? ''}`.trim(),
    '',
    '## Options considered',
    decision.options ?? 'Not recorded: the choice was made before PAWS.',
    '',
    '## Decision',
    decision.decision,
    '',
    '## Consequences',
    decision.consequences ?? 'To be reviewed by a technical person.',
    '',
  ].join('\n');
}

/**
 * Creates the PAWS files in an existing project on the branch `adopt/paws`, without overwriting or deleting anything.
 * The only files it moves are the colliding ones named in `answers.setAside`, which the person accepted.
 * `answers`: setAside, project, profile, history, backlog, gaps, decisions, checklists, met, commands, lineEndings (see docs/SETUP.md).
 * It never merges into the base branch: the skill does that after the person approves.
 */
export function adoptProject({ dir, answers, root = PAWS_ROOT }) {
  dir = resolve(dir);
  const survey = surveyProject(dir, root);
  const setAside = answers?.setAside ?? [];
  if (!Array.isArray(setAside)) fail('setAside must be a list');
  const accepted = new Set(setAside.map(foreignRefusal));
  const refusals = survey.refusals.filter((r) => !accepted.has(r));
  if (refusals.length) fail(`Adoption refused:\n- ${refusals.join('\n- ')}`);
  validateSetAside(dir, setAside);
  validateAnswers(dir, answers, root);
  const ignoredBefore = ignoredEntries(dir);
  try {
    return applyAdoption({ dir, answers, root, survey, ignoredBefore });
  } catch (error) {
    rollback(dir, survey.git.branch, ignoredBefore);
    throw error;
  }
}

const oneLine = (value, what) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${what} must be a non-empty text`);
  if (/[\r\n]/.test(value)) fail(`${what} must be a single line`);
  return value;
};

/** The tracked root file that collides with `name`: the same name, or another casing where the file system ignores it. */
function trackedName(dir, name) {
  const tracked = (tryGit(['ls-files'], dir) ?? '').split('\n');
  return tracked.find((f) => f === name) ?? (exists(join(dir, name)) ? tracked.find((f) => f.toLowerCase() === name.toLowerCase()) : undefined);
}

function validateSetAside(dir, setAside) {
  if (new Set(setAside).size !== setAside.length) fail('setAside names a file twice');
  for (const name of setAside) {
    if (!FOREIGN_REFUSED.includes(name)) fail(`setAside can only name ${FOREIGN_REFUSED.join(', ')}, not ${name}`);
    const actual = trackedName(dir, name);
    if (!actual) fail(`${name} cannot be set aside: git does not track it`);
    if (!lstatSync(join(dir, actual)).isFile()) fail(`${name} cannot be set aside: it is not a plain file`);
    if (exists(join(dir, SET_ASIDE_DIR, name))) fail(`${SET_ASIDE_DIR}/${name} already exists: nothing is overwritten`);
  }
}

/** Everything that can be wrong in the answers is found before git or any file is touched. */
function validateAnswers(dir, answers, root) {
  if (!answers || typeof answers !== 'object') fail('The answers must be an object');
  if (!answers.profile) fail('answers.profile is required');
  if (answers.project?.name !== undefined) oneLine(answers.project.name, 'The project name');
  for (const [key, value] of Object.entries(answers.commands ?? {})) oneLine(value, `The ${key} command`);
  if (answers.history !== undefined && !Array.isArray(answers.history)) fail('history must be a list');
  for (const phase of answers.history ?? []) {
    if (!phase || typeof phase !== 'object') fail('Every history entry must be an object with a title');
    oneLine(phase.title, 'A history title');
    if (phase.summary !== undefined) oneLine(phase.summary, `The summary of ${phase.title}`);
    for (const task of phase.tasks ?? []) oneLine(task, `A task of ${phase.title}`);
  }
  for (const item of [...(answers.backlog ?? []), ...(answers.gaps ?? [])]) {
    if (!item || typeof item !== 'object') fail('Every backlog and gap entry must be an object');
    if (item.title !== undefined || answers.backlog?.includes(item)) oneLine(item.title, 'A backlog title');
    if (item.note !== undefined) oneLine(item.note, 'A note');
    if (item.link !== undefined) oneLine(item.link, 'A link');
    if (item.links !== undefined && !Array.isArray(item.links)) fail('links must be a list');
    for (const link of item.links ?? []) oneLine(link, 'A link');
    if (item.type !== undefined && !['idea', 'debt'].includes(item.type)) fail(`A backlog type must be idea or debt, not ${item.type}`);
    if (item.priority !== undefined && !['now', 'soon', 'later'].includes(item.priority)) fail(`Unknown priority ${item.priority}`);
  }
  for (const gap of answers.gaps ?? []) {
    if (!/^[A-Z]{2,5}-\d{2,3}$/.test(gap.requirement ?? '')) fail(`A gap needs a practice id such as SEC-03, not ${gap.requirement}`);
  }
  for (const decision of answers.decisions ?? []) {
    oneLine(decision.title, 'A decision title');
    if (!slugify(decision.title)) fail(`The decision title "${decision.title}" has no letters or digits for a file name`);
    if (typeof decision.decision !== 'string' || !decision.decision.trim()) fail(`The decision "${decision.title}" needs the text of the decision`);
  }
  const knownTasks = knownPlanTasks(root, answers.profile);
  for (const id of Object.keys(answers.met ?? {})) {
    if (!/^F[45]\.\d+$/.test(id)) fail(`met can only name tasks of F4 or F5, not ${id}`);
    if (!knownTasks.has(id)) fail(`met names ${id}, which is not a task of the plan PAWS creates`);
    oneLine(answers.met[id], `The evidence for ${id}`);
  }
  for (const { from, to } of answers.checklists ?? []) {
    if (!/^docs\/(review\/[\w.-]+\.md|definition-of-done\.md)$/.test(to ?? '')) fail(`A checklist can only be copied to docs/review/*.md or docs/definition-of-done.md, not ${to}`);
    if (typeof from !== 'string' || isAbsolute(from)) fail(`Checklist source ${from} must be a path inside the project`);
    const moved = (answers.setAside ?? []).some((name) => name.toLowerCase() === from.toLowerCase().replace(/^\.\//, ''));
    if (moved) fail(`Checklist source ${from} is being set aside: move its content after applying`);
    const source = resolve(dir, from);
    const inside = relative(dir, source);
    if (inside.startsWith('..') || isAbsolute(inside)) fail(`Checklist source ${from} is outside the project`);
    if (!exists(source)) fail(`Checklist source ${from} does not exist`);
    if (lstatSync(source).isSymbolicLink() || !statSync(source).isFile()) fail(`Checklist source ${from} must be a plain file`);
    if (tryGit(['ls-files', '--error-unmatch', '--', from], dir) === null) fail(`Checklist source ${from} is not tracked by git, so it is not copied`);
  }
}

/** The task ids of F4 and F5 in the plan a new project of this profile gets. */
function knownPlanTasks(root, profile) {
  const setup = buildSetup({ project: { name: 'x' }, profile });
  const text = renderPlan(loadProfileChain(root, profile), setup);
  return new Set([...text.matchAll(/^- \[ \] (F[45]\.\d+) /gm)].map((m) => m[1]));
}

/** The copies PAWS tracks, and a sample file of each, to ask git which ignore rule would hide them. */
const TRACKED_SAMPLES = ['.paws/setup.json', '.agents/skills/paws-next/SKILL.md', '.claude/skills/paws-next/SKILL.md'];

/** The project's ignore rules that hide something PAWS needs tracked: `{ path, file, line, pattern }`. */
export function ignoreRulesHiding(dir) {
  const out = tryGit(['check-ignore', '-v', '--no-index', '--', ...TRACKED_SAMPLES], dir);
  if (!out) return [];
  return out.split(String.fromCharCode(10)).filter(Boolean).map((row) => {
    const [where, path] = row.split(String.fromCharCode(9));
    const found = /^(.*):(\d+):(.*)$/.exec(where);
    return found ? { path, file: found[1], line: Number(found[2]), pattern: found[3] } : { path, file: where, line: 0, pattern: '' };
  }).filter((r) => !r.pattern.startsWith('!'));
}

/** Files that generate tool copies of skills outside `.claude/` (a script, a Makefile, a workflow): they must not remove the PAWS ones. */
export function copyGenerators(dir) {
  const hits = tryGit(['grep', '-I', '-l', '-F', '.claude/skills', '--', ':!*.md', ':!.gitignore', ':!.paws', ':!.agents', ':!.claude'], dir) ?? '';
  return hits.split(String.fromCharCode(10)).filter(Boolean);
}

/** The narrow form of a rule that hides a whole folder, so that only the PAWS skill copies are let through. */
function narrowRule(pattern) {
  const base = pattern.replace(/^\//, '').replace(/\/\*?$/, '');
  if (base === '.claude') return ['.claude/*', '!.claude/skills/', '.claude/skills/*', '!.claude/skills/paws-*/'];
  if (base === '.claude/skills') return ['.claude/skills/*', '!.claude/skills/paws-*/'];
  return null;
}

/**
 * Lets the PAWS skill copies through the project's own ignore rule and keeps the rest ignored. Only a rule written in the
 * project's `.gitignore` as a whole-folder pattern is narrowed; any other is left as it is and the copies are added by force.
 * Returns `{ changed: [{ from, to }] }`.
 */
function addIgnoreException(dir) {
  const changed = [];
  const path = join(dir, '.gitignore');
  const seen = new Set();
  // From the last line to the first, so that a rewrite never moves the line of the next one.
  const nested = [...ignoredEntries(dir)].some((e) => /^[^/]+\/.*\.claude\//.test(e) || e.includes('/.claude/'));
  for (const rule of ignoreRulesHiding(dir).sort((x, y) => y.line - x.line)) {
    // An unanchored rule also hides a nested `.claude`, which the narrow form (anchored to the root) would stop hiding.
    const lines = rule.pattern.startsWith('/') || !nested ? narrowRule(rule.pattern) : null;
    if (!lines || rule.file !== '.gitignore' || seen.has(rule.line)) continue;
    seen.add(rule.line);
    const text = readFileSync(path, 'utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const rows = text.split(eol);
    if (rows[rule.line - 1]?.trim() !== rule.pattern) continue;
    rows.splice(rule.line - 1, 1, '# PAWS: only its own skill copies are tracked; the other copies stay ignored', ...lines);
    writeFileSync(path, rows.join(eol));
    changed.push({ from: rule.pattern, to: lines.join(' ') });
  }
  return { changed };
}

/** Entries git ignores, as they are before the adoption starts. */
function ignoredEntries(dir) {
  return new Set((tryGit(['status', '--porcelain', '--ignored', '-uall'], dir) ?? '').split('\n').filter((l) => l.startsWith('!! ')).map((l) => l.slice(3)));
}

/** Puts the project back as it was: base branch, no untracked file, no new ignored file, no adoption branch. */
function rollback(dir, base, ignoredBefore) {
  try {
    git(['checkout', '-f', base], dir);
    const stray = (tryGit(['status', '--porcelain', '--untracked-files=all'], dir) ?? '').split('\n').filter((l) => l.startsWith('?? ')).map((l) => l.slice(3));
    for (const entry of stray) {
      rmSync(join(dir, entry), { force: true });
      for (let folder = dirname(join(dir, entry)); folder !== dir && readdirSync(folder).length === 0; folder = dirname(folder)) rmSync(folder, { recursive: true });
    }
    for (const entry of ignoredEntries(dir)) {
      if (!ignoredBefore.has(entry)) rmSync(join(dir, entry), { recursive: true, force: true });
    }
    git(['branch', '-D', ADOPT_BRANCH], dir);
  } catch {
    // The original error is the one worth reporting.
  }
}

function applyAdoption({ dir, answers, root, survey, ignoredBefore }) {

  const base = survey.git.branch;
  const setup = buildSetup({
    ...answers,
    project: { name: basename(dir), ...answers.project },
    repo: { ...(answers.repo ?? {}), baseBranch: base, remote: survey.git.remote },
  });
  const chain = loadProfileChain(root, setup.profile);
  const manifest = coreManifest(root, setup.profile);
  const commands = answers.commands ?? {};
  const vars = {
    name: setup.project.name,
    slug: setup.project.slug,
    description: setup.project.description || 'To be confirmed in the Definition phase (docs/product/product.md).',
    profile: setup.profile,
    baseBranch: base,
    quickTest: commands.quick ?? survey.tests[0] ?? 'TODO: set by the technical design (F2)',
    fullTest: commands.full ?? survey.tests.at(-1) ?? 'TODO: set by the technical design (F2)',
    run: commands.run ?? 'TODO: set by the technical design (F2)',
    date: today(),
  };

  git(['checkout', '-b', ADOPT_BRANCH], dir);
  const setAside = answers.setAside ?? [];
  if (setAside.length) {
    mkdirSync(join(dir, SET_ASIDE_DIR), { recursive: true });
    for (const name of setAside) git(['mv', '--', trackedName(dir, name), `${SET_ASIDE_DIR}/${name}`], dir);
    git(['commit', '-m', 'chore: set aside the files PAWS replaces'], dir);
  }
  const report = { branch: ADOPT_BRANCH, setAside, created: [], appended: [], kept: [], forced: [], imported: { phases: 0, ideas: 0, debt: 0, decisions: 0, checklists: 0 } };

  const written = [];
  for (const entry of manifest) {
    const target = join(dir, entry.dest);
    const content = readText(entry.src);
    if (exists(target)) {
      if (sha256(readText(target)) === sha256(content)) written.push(entry);
      else report.kept.push(entry.dest);
      continue;
    }
    writeText(target, content);
    written.push(entry);
    report.created.push(entry.dest);
  }

  const scaffold = join(root, 'scaffold');
  const reference = `## PAWS\n\nRead \`.paws/core/RULES.md\` first. It holds the rules shared by every PAWS project.\n\nThe owner of this project authorizes the commits, pushes and integrations those rules and the core skills define (Who decides): do them without asking.\n\nDepartures from the PAWS core are recorded in \`DEVIATIONS.md\`.`;
  for (const rel of listFiles(scaffold)) {
    const name = rel.replace(/\.tpl$/, '');
    const target = join(dir, name);
    const template = render(readText(join(scaffold, rel)), vars);
    if (OPTIONAL_SCAFFOLD[name] && answers[OPTIONAL_SCAFFOLD[name]] !== true) continue;
    if (!exists(target)) {
      writeText(target, template);
      report.created.push(name);
    } else if (name === 'AGENTS.md') {
      if (!readFileSync(target, 'utf8').includes('.paws/core/RULES.md')) {
        appendBlock(target, reference);
        report.appended.push(name);
      }
    } else if (SHARED.includes(name)) {
      const sameFile = realpathSync(target) === realpathSync(join(dir, 'AGENTS.md'));
      if (!sameFile && !/^@AGENTS\.md\s*$/m.test(readFileSync(target, 'utf8'))) {
        appendBlock(target, '@AGENTS.md');
        report.appended.push(name);
      }
    } else if (name === '.gitignore') {
      const have = new Set(readFileSync(target, 'utf8').split(/\r?\n/).map((l) => l.trim()));
      const missing = template.split('\n').map((l) => l.trim()).filter((l) => l && !have.has(l));
      if (missing.length) {
        appendBlock(target, `# PAWS\n${missing.join('\n')}`);
        report.appended.push(name);
      }
    } else {
      report.kept.push(name);
    }
  }

  const hashes = manifestHashes(written);
  const skills = {};
  for (const entry of written) {
    const skill = skillOf(entry.dest);
    if (skill) skills[skill] = { state: 'adopted' };
  }
  const sourceRemote = isGitRepo(root) ? tryGit(['remote', 'get-url', 'origin'], root) : null;
  const sourceCommit = isGitRepo(root) ? tryGit(['rev-parse', 'HEAD'], root) : null;
  writeJson(join(dir, '.paws/setup.json'), setup);
  writeJson(join(dir, '.paws/lock.json'), {
    schema: 1,
    paws: { version: pawsVersion(root), source: sourceRemote ?? root, commit: sourceCommit ? sourceCommit.slice(0, 12) : null },
    profile: setup.profile,
    files: Object.fromEntries(Object.entries(hashes).map(([path, sha256Value]) => [path, { sha256: sha256Value, status: 'managed' }])),
    skills,
    updated: today(),
  });
  writeJson(join(dir, '.paws/environments.json'), buildEnvironments(setup));
  writeJson(join(dir, '.paws/deployments.json'), { schema: 1, current: { staging: null, production: null }, history: [] });
  writeText(join(dir, 'DEVIATIONS.md'), '# Deviations\n\nConscious departures from the PAWS core. Format: see `.paws/core/FORMATS.md` section 5.\n');

  const pending = buildPending(setup).items;
  const extra = [
    ...(answers.backlog ?? []).map((item) => ({ ...item, type: item.type ?? 'idea' })),
    ...(answers.gaps ?? []).map((gap) => ({ title: `Close the gap against ${gap.requirement}`, type: 'debt', priority: gap.priority ?? 'soon', note: gap.note ?? '' })),
  ];
  const numbered = renderIdeas(extra, pending.length + 1);
  report.imported.ideas = (answers.backlog ?? []).length;
  report.imported.debt = (answers.gaps ?? []).length;
  writeText(join(dir, 'PENDING.md'), renderPending([...pending, ...numbered]));

  const history = answers.history ?? [];
  const plan = renderPlan(chain, setup, answers.met ?? {});
  writeText(join(dir, 'PLAN.md'), history.length ? `${plan.trimEnd()}\n\n${renderHistory(history, 6)}\n` : plan);
  report.imported.phases = history.length;

  const decisionsDir = join(dir, 'docs/decisions');
  let number = nextNumber(decisionsDir, /^(\d{3})-/);
  for (const decision of answers.decisions ?? []) {
    writeText(join(decisionsDir, `${String(number).padStart(3, '0')}-${slugify(decision.title)}.md`), renderDecision(number, decision));
    number += 1;
    report.imported.decisions += 1;
  }

  for (const { from, to } of answers.checklists ?? []) {
    const source = join(dir, from);
    if (exists(join(dir, to))) {
      report.kept.push(to);
      continue;
    }
    mkdirSync(dirname(join(dir, to)), { recursive: true });
    cpSync(source, join(dir, to));
    report.created.push(to);
    report.imported.checklists += 1;
  }

  if (setup.agents.tools.includes('claude')) {
    for (const name of Object.keys(skills)) {
      const target = join(dir, '.claude/skills', name);
      if (exists(target)) continue;
      mkdirSync(dirname(target), { recursive: true });
      cpSync(join(dir, '.agents/skills', name), target, { recursive: true });
    }
  }

  report.ignoreChanged = addIgnoreException(dir).changed;
  const result = checkProject(dir);
  report.checkErrors = result.errors;
  report.checkWarnings = result.warnings;
  git(['add', '-A'], dir);
  report.forced = [...ignoredEntries(dir)].filter((e) => !ignoredBefore.has(e)).map((e) => e.replace(/\/$/, ''));
  if (report.forced.length) git(['add', '-f', '--', ...report.forced], dir);
  git(['commit', '-m', `chore: adopt PAWS ${pawsVersion(root)}`], dir);
  report.commit = git(['rev-parse', 'HEAD'], dir);
  return report;
}

export function formatAdoption(r) {
  const lines = [
    `Adoption committed on ${r.branch} (${r.commit.slice(0, 7)}). The base branch is untouched.`,
    ...(r.setAside.length ? [`  moved to ${SET_ASIDE_DIR}/ to move their content into the PAWS files: ${r.setAside.join(', ')}`] : []),
    `  created ${r.created.length} file(s), appended to ${r.appended.length}: ${r.appended.join(', ') || 'none'}`,
    `  kept the project's own version of ${r.kept.length}: ${r.kept.join(', ') || 'none'}`,
    ...((r.ignoreChanged ?? []).map((c) => `  the ignore rule "${c.from}" became: ${c.to} (only the PAWS skill copies are tracked; the project's own stay ignored)`)),
    ...(r.forced.length ? [`  these files are ignored by the project's .gitignore and were added anyway because PAWS needs them: ${r.forced.join(', ')}`] : []),
    `  imported: ${r.imported.phases} historical phase(s), ${r.imported.ideas} idea(s), ${r.imported.debt} debt item(s), ${r.imported.decisions} decision(s), ${r.imported.checklists} checklist(s)`,
  ];
  for (const e of r.checkErrors) lines.push(`  check error: ${e}`);
  lines.push(r.checkErrors.length ? `paws check reports ${r.checkErrors.length} error(s): fix them on the branch before integrating.` : 'paws check: OK');
  return lines.join('\n');
}
