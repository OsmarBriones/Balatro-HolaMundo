import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseItems } from './check.mjs';
import { recordPending } from './records.mjs';
import { readUserSettings } from './user.mjs';
import { exists, fail, pawsVersion, readJson, readText, today, writeText } from './utilities.mjs';

/**
 * What goes wrong while working, kept by the project (decision 030, which builds decision 022): one friction file per phase so
 * parallel agents never write the same file, and method proposals with a fixed format that stay in the project unless the person
 * is a developer of PAWS and agrees to send one. A project never edits PAWS; an improvement leaves it as a proposal.
 */

export const FRICTION_DIR = 'docs/friction';
export const PROPOSALS_FILE = 'docs/method-proposals.md';
export const FRICTION_RE = /^### (FR-F\d+-\d+) — (.+)$/;
export const PROPOSAL_RE = /^### (MP-\d+) — (.+)$/;
export const FRICTION_FIELDS = ['Flow', 'Step', 'Evidence', 'Recorded'];
export const PROPOSAL_FIELDS = ['Status', 'PAWS-version', 'Flow', 'Happened', 'Evidence', 'Suggested-change', 'Seen', 'Recorded'];
export const PROPOSAL_STATUS = ['open', 'sent', 'dropped'];
const LABEL = 'method-proposal';

const oneLine = (value, what) => {
  if (typeof value !== 'string' || !value.trim()) fail(`${what} needs a text`);
  if (/[\r\n]/.test(value)) fail(`${what} must be a single line`);
  return value.trim();
};

const append = (path, text, header) => {
  const before = exists(path) ? readText(path).replace(/\s*$/, '\n') : `${header}\n`;
  mkdirSync(dirname(path), { recursive: true });
  writeText(path, `${before}\n${text}\n`);
};

/** Records one friction of a phase in `docs/friction/<phase>.md`. */
export function addFriction({ dir, phase, title, flow, step, evidence }) {
  dir = resolve(dir);
  if (!/^F\d+$/.test(phase ?? '')) fail('--phase needs a phase id such as F3');
  const path = join(dir, FRICTION_DIR, `${phase}.md`);
  const had = exists(path) ? parseItems(readText(path), path, FRICTION_RE).items.length : 0;
  const taken = exists(path) ? parseItems(readText(path), path, FRICTION_RE).items.map((i) => Number(i.id.split('-').at(-1))) : [];
  const id = `FR-${phase}-${String(Math.max(0, ...taken) + 1).padStart(3, '0')}`;
  append(path, [`### ${id} — ${oneLine(title, '--title')}`, `Flow: ${oneLine(flow, '--flow')}`, `Step: ${oneLine(step, '--step')}`, `Evidence: ${oneLine(evidence, '--evidence')}`, `Recorded: ${today()}`].join('\n'), `# Friction of ${phase}`);
  return { id, path: join(FRICTION_DIR, `${phase}.md`) };
}

/** The friction files of a project: `{ file, text }`. */
export function readFrictionFiles(dir) {
  const folder = join(resolve(dir), FRICTION_DIR);
  if (!exists(folder)) return [];
  return readdirSync(folder).filter((f) => /^F\d+\.md$/.test(f)).sort((a, b) => Number(a.slice(1, -3)) - Number(b.slice(1, -3))).map((file) => ({ file, text: readText(join(folder, file)) }));
}

export function addProposal({ dir, title, flow, happened, evidence, change, seen = 1 }) {
  dir = resolve(dir);
  const path = join(dir, PROPOSALS_FILE);
  const had = exists(path) ? parseItems(readText(path), PROPOSALS_FILE, PROPOSAL_RE).items : [];
  const id = `MP-${String(Math.max(0, ...had.map((i) => Number(i.id.slice(3)))) + 1).padStart(3, '0')}`;
  const count = Number(seen);
  if (!Number.isInteger(count) || count < 1) fail('--seen needs a whole number of 1 or more');
  append(path, [`### ${id} — ${oneLine(title, '--title')}`, 'Status: open', `PAWS-version: ${readPawsVersion(dir)}`, `Flow: ${oneLine(flow, '--flow')}`, `Happened: ${oneLine(happened, '--happened')}`, `Evidence: ${oneLine(evidence, '--evidence')}`, `Suggested-change: ${oneLine(change, '--change')}`, `Seen: ${count}`, `Recorded: ${today()}`].join('\n'), '# Method proposals\n\nWhat this project learned about PAWS itself, in a fixed format. Nothing here is sent unless a developer of PAWS agrees (`paws proposal send`).');
  return { id };
}

const readPawsVersion = (dir) => (exists(join(dir, '.paws/lock.json')) ? readJson(join(dir, '.paws/lock.json')).paws?.version : null) ?? pawsVersion();

function proposalsOf(dir) {
  const path = join(dir, PROPOSALS_FILE);
  if (!exists(path)) fail(`${PROPOSALS_FILE} does not exist in this project`);
  return { path, text: readText(path), items: parseItems(readText(path), PROPOSALS_FILE, PROPOSAL_RE).items };
}

/** Changes the fields of one proposal in place. */
function setFields(dir, id, changes) {
  const { path, text, items } = proposalsOf(dir);
  if (!items.some((i) => i.id === id)) fail(`${id} is not in ${PROPOSALS_FILE}`);
  const eol = text.includes(String.fromCharCode(13, 10)) ? String.fromCharCode(13, 10) : String.fromCharCode(10);
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => PROPOSAL_RE.exec(l)?.[1] === id);
  let last = start;
  while (/^[A-Za-z][A-Za-z-]*: /.test(lines[last + 1] ?? '')) last += 1;
  for (const [key, value] of Object.entries(changes)) {
    const at = lines.findIndex((l, i) => i > start && i <= last && l.startsWith(`${key}: `));
    if (at !== -1) lines[at] = `${key}: ${value}`;
    else {
      lines.splice(last + 1, 0, `${key}: ${value}`);
      last += 1;
    }
  }
  writeText(path, lines.join(eol));
}

const gh = (args) => {
  const [command, ...lead] = process.env.PAWS_GH?.endsWith('.mjs') ? [process.execPath, process.env.PAWS_GH] : [process.env.PAWS_GH || 'gh'];
  const run = spawnSync(command, [...lead, ...args], { encoding: 'utf8', timeout: 60000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  if (run.error || run.status !== 0) fail(`The GitHub command failed: ${(run.stderr || run.error?.message || 'no answer').trim()}`);
  return run.stdout.trim();
};

/** Text of the proposal as it would be sent: only the fixed fields, never code, data or product details. */
export function proposalText(item) {
  const f = item.fields;
  return [`PAWS version: ${f['PAWS-version']}`, `Flow: ${f.Flow}`, '', `What happened: ${f.Happened}`, '', `Evidence: ${f.Evidence}`, '', `Suggested change: ${f['Suggested-change']}`, '', `Times seen: ${f.Seen}`].join(String.fromCharCode(10));
}

/** Product details found in a text: the project's name, slug or repository address, or a path on this computer. */
export function productDetails(dir, text) {
  const setup = exists(join(dir, '.paws/setup.json')) ? readJson(join(dir, '.paws/setup.json')) : {};
  const names = [setup.project?.name, setup.project?.slug, setup.repo?.remote].filter((n) => typeof n === 'string' && n.length >= 3);
  const found = names.filter((n) => text.toLowerCase().includes(n.toLowerCase()));
  if (/[A-Za-z]:[\\/]|\/(Users|home|mnt|var|opt|srv|etc)\/\w+/.test(text)) found.push('a path on this computer');
  if (/\b[\w.-]+\/[\w.-]+\.(tsx?|jsx?|mjs|py|cs|java|go|rs|rb|php|vue|html|css|json|ya?ml|sql)\b/i.test(text)) found.push('a project file');
  const remote = /github\.com[/:]([\w.-]+\/[\w.-]+?)(\.git)?$/.exec(setup.repo?.remote ?? '')?.[1];
  if (remote && text.toLowerCase().includes(remote.toLowerCase())) found.push('the project repository');
  return found;
}

/**
 * Sends a proposal as an issue of the PAWS repository. Only in developer mode, after the person saw the text and agreed (the flow
 * asks; `confirmed` says it did). An issue that already looks the same is shown first: `link` adds this sighting to it, `create`
 * opens a new one anyway.
 */
export function sendProposal({ dir, id, repo, confirmed = false, link, create = false }) {
  dir = resolve(dir);
  if (readUserSettings().settings.find((s) => s.key === 'developer')?.value !== true) fail('Proposals are sent only in developer mode (user setting developer: true)');
  const { items } = proposalsOf(dir);
  const item = items.find((i) => i.id === id) ?? fail(`${id} is not in ${PROPOSALS_FILE}`);
  if (item.fields.Status !== 'open') fail(`${id} is ${item.fields.Status}`);
  const target = repo ?? fail('--repo needs the PAWS repository as owner/name');
  if (link !== undefined && !/^\d+$/.test(String(link))) fail('--link needs an issue number');
  const body = proposalText(item);
  const details = productDetails(dir, `${item.title}\n${body}`);
  if (details.length) fail(`The proposal mentions ${details.join(', ')}: rewrite it without product details before sending`);
  if (!confirmed) return { shown: true, title: item.title, body };
  if (link) {
    gh(['issue', 'comment', String(link), '--repo', target, '--body', `Seen again (${item.fields.Seen} time(s) in another project).\n\n${body}`]);
    setFields(dir, id, { Status: 'sent', Issue: `${target}#${link}` });
    return { sent: true, issue: `${target}#${link}`, linked: true };
  }
  if (!create) {
    const found = JSON.parse(gh(['issue', 'list', '--repo', target, '--state', 'all', '--label', LABEL, '--search', `${item.title} in:title`, '--json', 'number,title,url,state']) || '[]');
    if (found.length) return { similar: found };
  }
  gh(['label', 'create', LABEL, '--repo', target, '--force', '--description', 'A method proposal from a project that uses PAWS']);
  const url = gh(['issue', 'create', '--repo', target, '--title', item.title, '--body', body, '--label', LABEL]).split(/\s+/).at(-1);
  setFields(dir, id, { Status: 'sent', Issue: url });
  return { sent: true, issue: url };
}

/** In the PAWS repository: every open issue with the proposal label that is not a pending item yet becomes one. */
export function importProposals({ dir, repo }) {
  dir = resolve(dir);
  const target = repo ?? fail('--repo needs the PAWS repository as owner/name');
  const issues = JSON.parse(gh(['issue', 'list', '--repo', target, '--state', 'open', '--label', LABEL, '--limit', '100', '--json', 'number,title,url,body']) || '[]');
  const pending = exists(join(dir, 'PENDING.md')) ? readText(join(dir, 'PENDING.md')) : '';
  const made = [];
  const failed = [];
  for (const issue of issues) {
    const origin = `issue:${target}#${issue.number}`;
    if (pending.split(/\r?\n/).some((line) => line.trim() === `Origin: ${origin}`)) continue;
    // The body comes from outside: it is kept as quoted text, never as lines that could read as fields or headings.
    const quoted = (issue.body ?? '').split(/\r?\n/).map((line) => `> ${line.replace(/^#+/, '')}`.trimEnd()).join(String.fromCharCode(10));
    const note = `${issue.url}${String.fromCharCode(10)}${quoted}`.trim();
    try {
      made.push(recordPending({ dir, action: 'add', title: issue.title.replace(/[\r\n]+/g, ' ').slice(0, 120), type: 'idea', priority: 'soon', origin, note, here: true }).id);
    } catch (error) {
      failed.push(`#${issue.number}: ${error.message}`);
    }
  }
  return { made, failed, seen: issues.length };
}

