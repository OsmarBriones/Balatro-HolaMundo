import { join } from 'node:path';
import { checkSecurityRequirements } from './security-requirements.mjs';
import { checkBlocks, dependenciesOf, readBlocks } from './blocks.mjs';
import { checkExpertise } from './expertise.mjs';
import { checkBoards, checkReferences } from './references.mjs';
import { activePractices } from './practices.mjs';
import { exists, listFiles, readJson, readText, sha256 } from './utilities.mjs';
import { extensionErrors } from './extensions.mjs';
import { FRICTION_FIELDS, FRICTION_RE, PROPOSALS_FILE, PROPOSAL_FIELDS, PROPOSAL_RE, PROPOSAL_STATUS, readFrictionFiles } from './friction.mjs';

const PHASE_RE = /^## (F\d+) — (.+) `(planned|active|done)`$/;
const TASK_RE = /^- \[( |~|x|-)\] (F\d+\.\d+) (.+)$/;
const META_RE = /^(Goal|Kind|Exit|After|Risks|Release|Needs|Branch|Owner|Closed|Gate): (.+)$/;
const ITEM_RE = /^### ([PD]-\d+) — (.+)$/;
export const FEEDBACK_RE = /^### (FB-\d+) — (.+)$/;
const FEEDBACK_KINDS = ['friction', 'idea', 'worked'];
const FEEDBACK_SOURCES = ['agent', 'developer'];
const FIELD_RE = /^([A-Za-z][A-Za-z-]*): (.*)$/;

const PENDING_TYPES = ['human', 'blocked', 'idea', 'debt'];
const PENDING_STATUS = ['open', 'promoted', 'dropped'];
const PRIORITIES = ['now', 'soon', 'later'];
const DEVIATION_KINDS = ['pinned-file', 'rejected-skill', 'rule-skipped', 'practice'];
const DEPLOY_METHODS = ['ci-tag', 'command', 'manual'];
const VERIFY_TYPES = ['http', 'command'];
const ROLLBACK_METHODS = ['redeploy-previous', 'revert-commit', 'command'];
const KINDS = ['definition', 'design', 'planning', 'foundations', 'build', 'analysis'];
const ANALYSIS_STATES = ['required', 'done', 'skipped'];
const SECTION_STATUS = ['empty', 'draft', 'confirmed', 'deferred'];
const MODULE_PRIORITY = ['mvp', 'next', 'later'];
const MODULE_STATUS = ['draft', 'confirmed'];
const MODULE_DETAIL = ['outline', 'detailed'];
const DECISION_STATUS = ['proposed', 'accepted', 'superseded'];
const DECISION_KINDS = ['technical', 'analysis'];
const DECIDERS = ['agent', 'person'];
const VERDICTS = ['do', 'do differently', 'defer', 'drop'];
const MODES = ['step', 'continuous'];
const PRODUCT_SECTIONS = 16;

export function parsePlan(text) {
  const errors = [];
  const phases = [];
  let current = null;
  text.split('\n').forEach((line, index) => {
    const at = index + 1;
    const phase = PHASE_RE.exec(line);
    if (line.startsWith('## F') && !phase) errors.push(`PLAN.md:${at} malformed phase header: ${line}`);
    if (phase) {
      current = { id: phase[1], title: phase[2], state: phase[3], line: at, meta: {}, tasks: [] };
      phases.push(current);
      return;
    }
    if (!current) return;
    const task = TASK_RE.exec(line);
    if (line.startsWith('- [') && !task) errors.push(`PLAN.md:${at} malformed task: ${line}`);
    if (task) {
      current.tasks.push({ id: task[2], mark: task[1], text: task[3], line: at });
      return;
    }
    const meta = META_RE.exec(line);
    // `after: F2` or `After:F2` would otherwise be read as a note and drop a dependency.
    if (current.tasks.length === 0 && /^\s*(?:[-*]\s*)?after\s*:/i.test(line) && meta?.[1] !== 'After') errors.push(`PLAN.md:${at} ${current.id} malformed After line: write it as After: <phases>`);
    if (meta && current.tasks.length === 0) {
      // A second After line would silently replace the first and drop a dependency.
      if (meta[1] === 'After' && current.meta.After !== undefined) errors.push(`PLAN.md:${at} ${current.id} repeats After: write one line with a comma-separated list`);
      current.meta[meta[1]] = meta[2];
    }
  });
  return { phases, errors };
}

/** Parses `### P-001 — Title` / `### D-001 — Title` blocks with `Key: value` fields. */
export function parseItems(text, file, itemRe = ITEM_RE) {
  const errors = [];
  const items = [];
  let current = null;
  let inFields = false;
  text.split('\n').forEach((line, index) => {
    const at = index + 1;
    const head = itemRe.exec(line);
    if (line.startsWith('### ') && !head) errors.push(`${file}:${at} malformed item header: ${line}`);
    if (head) {
      current = { id: head[1], title: head[2], line: at, fields: {} };
      items.push(current);
      inFields = true;
      return;
    }
    if (!current || !inFields) return;
    const field = FIELD_RE.exec(line);
    if (field) current.fields[field[1]] = field[2];
    else inFields = false;
  });
  return { items, errors };
}

export function checkPlan(plan, errors) {
  const ids = new Set();
  const taskIds = new Set();
  const byId = new Map(plan.phases.map((p) => [p.id, p]));
  for (const phase of plan.phases) {
    const where = `PLAN.md:${phase.line} ${phase.id}`;
    if (ids.has(phase.id)) errors.push(`${where} duplicate phase id`);
    ids.add(phase.id);
    if (!phase.meta.Exit) errors.push(`${where} lacks Exit`);
    if (phase.meta.Kind && !KINDS.includes(phase.meta.Kind)) errors.push(`${where} unknown Kind ${phase.meta.Kind}`);
    for (const task of phase.tasks) {
      if (!task.id.startsWith(`${phase.id}.`)) errors.push(`PLAN.md:${task.line} task ${task.id} sits under ${phase.id}`);
      if (taskIds.has(task.id)) errors.push(`PLAN.md:${task.line} duplicate task id ${task.id}`);
      taskIds.add(task.id);
    }
    const open = phase.tasks.filter((t) => t.mark === ' ' || t.mark === '~');
    if (phase.state === 'done') {
      if (open.length) errors.push(`${where} is done but has open tasks: ${open.map((t) => t.id).join(', ')}`);
      if (!phase.meta.Closed) errors.push(`${where} is done but lacks Closed`);
      if (!phase.meta.Gate) errors.push(`${where} is done but lacks Gate`);
    }
    if (phase.state === 'active') {
      if (!phase.meta.Branch) errors.push(`${where} is active but lacks Branch`);
      if (!phase.meta.Owner) errors.push(`${where} is active but lacks Owner`);
    }
    for (const dep of dependenciesOf(phase)) {
      const target = byId.get(dep);
      if (!target) errors.push(`${where} After references unknown phase ${dep}`);
      else if (phase.state === 'active' && target.state !== 'done') errors.push(`${where} is active but ${dep} is not done`);
    }
  }
  return taskIds;
}

function checkPending(items, taskIds, errors, dir) {
  const seen = new Set();
  for (const item of items) {
    const where = `PENDING.md:${item.line} ${item.id}`;
    const f = item.fields;
    if (seen.has(item.id)) errors.push(`${where} duplicate id`);
    seen.add(item.id);
    for (const key of ['Type', 'Status', 'Origin', 'Priority', 'Added']) if (!f[key]) errors.push(`${where} lacks ${key}`);
    if (f.Type && !PENDING_TYPES.includes(f.Type)) errors.push(`${where} unknown Type ${f.Type}`);
    if (f.Status && !PENDING_STATUS.includes(f.Status)) errors.push(`${where} unknown Status ${f.Status}`);
    if (f.Priority && !PRIORITIES.includes(f.Priority)) errors.push(`${where} unknown Priority ${f.Priority}`);
    if (f.Type === 'human' && f.Status === 'open') {
      if (!f.Unblock) errors.push(`${where} is a human item and lacks Unblock`);
      if (!f.Verify) errors.push(`${where} is a human item and lacks Verify`);
    }
    if (f.Type === 'blocked' && f.Status === 'open' && !f.Tried) errors.push(`${where} is a blocked item and lacks Tried`);
    if (f.Status === 'promoted') {
      if (!f['Promoted-to']) errors.push(`${where} is promoted but lacks Promoted-to`);
      else if (!taskIds.has(f['Promoted-to'])) errors.push(`${where} Promoted-to references unknown task ${f['Promoted-to']}`);
    }
    if (f.Status === 'dropped' && !f.Reason) errors.push(`${where} is dropped but lacks Reason`);
    if (f.Analysis && !ANALYSIS_STATES.includes(f.Analysis)) errors.push(`${where} unknown Analysis ${f.Analysis}`);
    if (f.Analysis === 'done' && (!f.Decision || !exists(join(dir, f.Decision)))) errors.push(`${where} Analysis is done but Decision ${f.Decision ?? '(missing)'} does not exist`);
  }
}

function checkDeviations(items, lock, errors, practiceIds = null, warnings = []) {
  const ids = new Set();
  for (const item of items) {
    const where = `DEVIATIONS.md:${item.line} ${item.id}`;
    const f = item.fields;
    if (ids.has(item.id)) errors.push(`${where} duplicate id`);
    ids.add(item.id);
    for (const key of ['Kind', 'Target', 'Reason', 'Date', 'Approved-by']) if (!f[key]) errors.push(`${where} lacks ${key}`);
    if (f.Kind && !DEVIATION_KINDS.includes(f.Kind)) errors.push(`${where} unknown Kind ${f.Kind}`);
    if (f.Kind === 'practice' && practiceIds && !practiceIds.has(f.Target)) errors.push(`${where} target ${f.Target} is not the id of an active practice`);
    if (f.Kind && f.Kind !== 'practice' && DEVIATION_KINDS.includes(f.Kind)) {
      warnings.push(`${where} is a ${f.Kind} departure: only practices can be departed from now; resolve it with paws-update`);
    }
    if (!lock) continue;
    if (f.Kind === 'pinned-file' && lock.files?.[f.Target]?.status !== 'pinned') errors.push(`${where} target ${f.Target} is not pinned in lock.json`);
    if (f.Kind === 'rejected-skill' && lock.skills?.[f.Target]?.state !== 'rejected') errors.push(`${where} target ${f.Target} is not rejected in lock.json`);
  }
  if (!lock) return;
  for (const [path, entry] of Object.entries(lock.files ?? {})) {
    if (entry.status === 'pinned' && !ids.has(entry.deviation)) errors.push(`lock.json: pinned file ${path} has no deviation row (${entry.deviation ?? 'none'})`);
  }
  for (const [name, entry] of Object.entries(lock.skills ?? {})) {
    if (entry.state === 'rejected' && !ids.has(entry.deviation)) errors.push(`lock.json: rejected skill ${name} has no deviation row (${entry.deviation ?? 'none'})`);
  }
}

function checkPractices(dir, lock, errors) {
  const active = activePractices(dir, lock.profile);
  errors.push(...active.errors);
  for (const file of active.files.filter((f) => f.source === 'core')) {
    const known = lock.files?.[file.path];
    if (known?.status === 'managed' && sha256(readText(join(dir, file.path))) !== known.sha256) {
      errors.push(`${file.path} was edited locally: practices are managed (discard the edit with paws sync, or record a departure in DEVIATIONS.md; add your own under docs/practices/)`);
    }
  }
  checkManagedFiles(dir, lock, errors, active.files.map((f) => f.path));
  return { ids: new Set(active.items.map((i) => i.id)), active };
}

/** A project never edits what PAWS installs (decision 030): any managed file that differs from its installed version is an error. */
function checkManagedFiles(dir, lock, errors, reportedAlready) {
  for (const [path, known] of Object.entries(lock.files ?? {})) {
    if (known.status !== 'managed' || reportedAlready.includes(path) || !exists(join(dir, path))) continue;
    if (sha256(readText(join(dir, path))) !== known.sha256) {
      errors.push(`${path} was edited locally: PAWS files are never edited in a project (discard the edit with paws sync --discard ${path}; an improvement goes to PAWS as a proposal, paws proposal add)`);
    }
  }
}

function checkFriction(dir, errors) {
  for (const { file, text } of readFrictionFiles(dir)) {
    const parsed = parseItems(text, `docs/friction/${file}`, FRICTION_RE);
    errors.push(...parsed.errors);
    for (const item of parsed.items) {
      const missing = FRICTION_FIELDS.filter((key) => !item.fields[key]);
      if (missing.length) errors.push(`docs/friction/${file} ${item.id} lacks ${missing.join(', ')}`);
      if (parsed.items.filter((i) => i.id === item.id).length > 1) errors.push(`docs/friction/${file} repeats ${item.id}`);
      if (!item.id.startsWith(`FR-${file.slice(0, -3)}-`)) errors.push(`docs/friction/${file} ${item.id} belongs to another phase`);
    }
  }
  const path = join(dir, PROPOSALS_FILE);
  if (!exists(path)) return;
  const parsed = parseItems(readText(path), PROPOSALS_FILE, PROPOSAL_RE);
  errors.push(...parsed.errors);
  for (const item of parsed.items) {
    const missing = PROPOSAL_FIELDS.filter((key) => !item.fields[key]);
    if (missing.length) errors.push(`${PROPOSALS_FILE} ${item.id} lacks ${missing.join(', ')}`);
    if (item.fields.Status && !PROPOSAL_STATUS.includes(item.fields.Status)) errors.push(`${PROPOSALS_FILE} ${item.id} has unknown Status ${item.fields.Status}`);
    if (item.fields.Status === 'sent' && !item.fields.Issue) errors.push(`${PROPOSALS_FILE} ${item.id} is sent but lacks Issue`);
  }
}

function checkLock(lock, errors) {
  if (lock.schema !== 1) errors.push('lock.json: schema must be 1');
  if (!lock.paws?.version) errors.push('lock.json: paws.version is required');
  if (typeof lock.profile !== 'string') errors.push('lock.json: profile must be a string');
  for (const [path, entry] of Object.entries(lock.files ?? {})) {
    if (!entry.sha256) errors.push(`lock.json: file ${path} lacks sha256`);
    if (!['managed', 'pinned'].includes(entry.status)) errors.push(`lock.json: file ${path} has status ${entry.status}`);
  }
  for (const [name, entry] of Object.entries(lock.skills ?? {})) {
    if (!['adopted', 'rejected', 'project-owned'].includes(entry.state)) errors.push(`lock.json: skill ${name} has state ${entry.state}`);
  }
}

function checkEnvironments(env, errors) {
  if (env.schema !== 1) errors.push('environments.json: schema must be 1');
  const all = env.environments ?? {};
  for (const name of ['local', 'staging', 'production']) if (!all[name]) errors.push(`environments.json: missing environment ${name}`);
  for (const [name, e] of Object.entries(all)) {
    if (name === 'local') continue;
    if (!e.rollback?.method) errors.push(`environments.json: ${name} lacks rollback.method`);
    else if (!ROLLBACK_METHODS.includes(e.rollback.method)) errors.push(`environments.json: ${name} unknown rollback.method ${e.rollback.method}`);
    if (!e.deploy?.method) errors.push(`environments.json: ${name} lacks deploy.method`);
    else if (!DEPLOY_METHODS.includes(e.deploy.method)) errors.push(`environments.json: ${name} unknown deploy.method ${e.deploy.method}`);
    if (e.verify?.type && !VERIFY_TYPES.includes(e.verify.type)) errors.push(`environments.json: ${name} unknown verify.type ${e.verify.type}`);
  }
  if (all.production && all.production.approval !== 'explicit-confirmation') errors.push('environments.json: production.approval must be explicit-confirmation');
  if (all.staging && all.staging.approval && all.staging.approval !== 'user-request') errors.push('environments.json: staging.approval must be user-request');
}

function checkDeployments(dep, errors) {
  if (dep.schema !== 1) errors.push('deployments.json: schema must be 1');
  const ids = new Set();
  for (const record of dep.history ?? []) {
    if (ids.has(record.id)) errors.push(`deployments.json: duplicate record ${record.id}`);
    if (record.source !== undefined && !['paws', 'external'].includes(record.source)) errors.push(`deployments.json: ${record.id} source must be paws or external`);
    ids.add(record.id);
  }
  for (const record of dep.history ?? []) {
    if (record.rollbackOf && !ids.has(record.rollbackOf)) errors.push(`deployments.json: ${record.id} rollbackOf unknown record ${record.rollbackOf}`);
  }
}

function checkFeedback(items, plan, errors, warnings) {
  const seen = new Set();
  const phases = new Set(plan.phases.map((p) => p.id));
  for (const item of items) {
    const where = `docs/paws-feedback.md:${item.line} ${item.id}`;
    const f = item.fields;
    if (seen.has(item.id)) errors.push(`${where} duplicate id`);
    seen.add(item.id);
    for (const key of ['Phase', 'Kind', 'From', 'Status', 'Date']) if (!f[key]) errors.push(`${where} lacks ${key}`);
    if (f.Kind && !FEEDBACK_KINDS.includes(f.Kind)) errors.push(`${where} unknown Kind ${f.Kind}`);
    if (f.From && !FEEDBACK_SOURCES.includes(f.From)) errors.push(`${where} unknown From ${f.From}`);
    if (f.Status && !PENDING_STATUS.includes(f.Status)) errors.push(`${where} unknown Status ${f.Status}`);
    if (f.Phase && !phases.has(f.Phase)) warnings.push(`${where} Phase ${f.Phase} is not in PLAN.md`);
    if (f.Status === 'promoted' && !f['Promoted-to']) errors.push(`${where} is promoted but lacks Promoted-to`);
    if (f.Status === 'dropped' && !f.Reason) errors.push(`${where} is dropped but lacks Reason`);
  }
}

function checkSetup(dir, setup, errors, warnings) {
  errors.push(...extensionErrors(dir, setup));
  // Developer mode describes a person, so it lives in the user settings, which this check never reads.
  if (setup.developer !== undefined) warnings.push('setup.json: developer is no longer used (it is a user setting, see paws user show); remove the key and its entry in answers (paws-update does it)');
  if (setup.schema !== 1) errors.push('setup.json: schema must be 1');
  if (!['complete', 'incomplete'].includes(setup.status)) errors.push('setup.json: status must be complete or incomplete');
  if (!setup.project?.slug) errors.push('setup.json: project.slug is required');
  if (typeof setup.profile !== 'string') errors.push('setup.json: profile must be a string');
}

const SECTION_RE = /^## (\d+)\. (.+)$/;
const MODULE_RE = /^### (M-\d+) — (.+)$/;

/** Parses docs/product/product.md: numbered sections and, inside section 5, module items. */
export function parseProduct(text) {
  const errors = [];
  const sections = [];
  const modules = [];
  let section = null;
  let target = null;
  let inFields = false;
  text.split('\n').forEach((line, index) => {
    const at = index + 1;
    const sec = SECTION_RE.exec(line);
    const mod = MODULE_RE.exec(line);
    if (line.startsWith('## ') && !sec) errors.push(`product.md:${at} malformed section header: ${line}`);
    if (line.startsWith('### ') && !mod) errors.push(`product.md:${at} malformed module header: ${line}`);
    if (sec) {
      section = { n: Number(sec[1]), title: sec[2], line: at, fields: {} };
      sections.push(section);
      target = section;
      inFields = true;
      return;
    }
    if (mod) {
      if (section?.n !== 5) errors.push(`product.md:${at} module ${mod[1]} must sit inside section 5`);
      target = { id: mod[1], title: mod[2], line: at, fields: {} };
      modules.push(target);
      inFields = true;
      return;
    }
    if (!target || !inFields) return;
    const field = FIELD_RE.exec(line);
    if (field) target.fields[field[1]] = field[2];
    else inFields = false;
  });
  return { sections, modules, errors };
}

export function checkProduct(product, pendingIds, complete, errors, pendingOrigins = new Set(), legalActive = false) {
  const where = (n) => `product.md:${n.line} ${n.id ?? `section ${n.n}`}`;
  const seen = new Set();
  for (const sec of product.sections) {
    if (seen.has(sec.n)) errors.push(`${where(sec)} duplicate section number`);
    seen.add(sec.n);
    const f = sec.fields;
    if (!f.Status) errors.push(`${where(sec)} lacks Status`);
    else if (!SECTION_STATUS.includes(f.Status)) errors.push(`${where(sec)} unknown Status ${f.Status}`);
    if (f.Status === 'deferred') {
      if (!f.Deferred) errors.push(`${where(sec)} is deferred but lacks Deferred (the reason)`);
      if (!f.Pending) errors.push(`${where(sec)} is deferred but lacks Pending`);
      else if (!pendingIds.has(f.Pending)) errors.push(`${where(sec)} Pending references unknown item ${f.Pending}`);
    }
    if (complete && (f.Status === 'empty' || f.Status === 'draft')) errors.push(`${where(sec)} is ${f.Status} but the definition is closed`);
  }
  for (let n = 1; n <= PRODUCT_SECTIONS; n++) if (!seen.has(n)) errors.push(`product.md: section ${n} is missing`);
  if (legalActive && complete && !seen.has(17)) errors.push('product.md: section 17 (Personal data and legal) is missing and the legal practices are active');

  const ids = new Set();
  for (const mod of product.modules) {
    const f = mod.fields;
    if (ids.has(mod.id)) errors.push(`${where(mod)} duplicate module id`);
    ids.add(mod.id);
    if (!MODULE_PRIORITY.includes(f.Priority)) errors.push(`${where(mod)} Priority must be ${MODULE_PRIORITY.join(', ')}`);
    if (!MODULE_STATUS.includes(f.Status)) errors.push(`${where(mod)} Status must be ${MODULE_STATUS.join(', ')}`);
    if (!MODULE_DETAIL.includes(f.Detail)) errors.push(`${where(mod)} Detail must be ${MODULE_DETAIL.join(', ')}`);
    if (!f.Summary) errors.push(`${where(mod)} lacks Summary`);
    if (complete && f.Priority === 'mvp' && (f.Detail !== 'detailed' || f.Status !== 'confirmed')) {
      errors.push(`${where(mod)} is an mvp module and must be detailed and confirmed`);
    }
    if (complete && f.Priority !== 'mvp' && !pendingOrigins.has(mod.id)) {
      errors.push(`${where(mod)} is not in the mvp and has no pending item (a pending item with Origin: ${mod.id})`);
    }
  }
  const modulesSection = product.sections.find((s) => s.n === 5);
  if (complete && modulesSection?.fields.Status !== 'deferred' && !product.modules.some((m) => m.fields.Priority === 'mvp')) {
    errors.push('product.md: the definition is closed but no module has Priority mvp');
  }
}

function checkDecisions(dir, errors) {
  const folder = join(dir, 'docs/decisions');
  const numbers = new Set();
  for (const rel of listFiles(folder)) {
    const m = /^(\d{3})-.+\.md$/.exec(rel);
    if (!m) {
      errors.push(`docs/decisions/${rel}: name must be NNN-title.md`);
      continue;
    }
    if (numbers.has(m[1])) errors.push(`docs/decisions/${rel}: duplicate number ${m[1]}`);
    numbers.add(m[1]);
    const fields = {};
    for (const line of readText(join(folder, rel)).split('\n')) {
      if (line.startsWith('## ')) break;
      const f = FIELD_RE.exec(line);
      if (f) fields[f[1]] = f[2];
    }
    const at = `docs/decisions/${rel}`;
    if (!DECISION_STATUS.includes(fields.Status)) errors.push(`${at}: Status must be ${DECISION_STATUS.join(', ')}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.Date ?? '')) errors.push(`${at}: Date must be YYYY-MM-DD`);
    if (!DECISION_KINDS.includes(fields.Kind)) errors.push(`${at}: Kind must be ${DECISION_KINDS.join(', ')}`);
    const decidedBy = fields['Decided-by'];
    if (decidedBy !== undefined && !DECIDERS.includes(decidedBy)) errors.push(`${at}: Decided-by must be ${DECIDERS.join(' or ')}`);
    if (fields.Kind === 'analysis' && !VERDICTS.includes(fields.Verdict)) errors.push(`${at}: an analysis needs Verdict ${VERDICTS.join(', ')}`);
  }
  return numbers.size;
}

/** Gates of the pre-development phases (docs/DEFINITION.md): what a `done` phase of each Kind must have produced. */
function checkKindGates(plan, dir, setup, errors, decisionCount) {
  for (const phase of plan.phases.filter((p) => p.state === 'done')) {
    const where = `PLAN.md:${phase.line} ${phase.id}`;
    if (phase.meta.Kind === 'design') {
      for (const doc of ['docs/architecture.md', 'docs/coding-standards.md', 'docs/testing-standards.md']) {
        if (!exists(join(dir, doc))) errors.push(`${where} is a done design phase but ${doc} is missing`);
      }
      if (decisionCount === 0) errors.push(`${where} is a done design phase but docs/decisions has no decision record`);
    }
    if (phase.meta.Kind === 'planning' && !MODES.includes(setup?.mode)) {
      errors.push(`${where} is a done planning phase but setup.json mode is not ${MODES.join(' or ')}`);
    }
  }
}

function readOptional(path, errors, label, parse) {
  if (!exists(path)) return null;
  try {
    return parse(path);
  } catch (error) {
    errors.push(`${label}: cannot be read (${error.message})`);
    return null;
  }
}

/** Validates a PAWS project against docs/FORMATS.md. Returns { errors, warnings }. */
export function checkProject(dir) {
  const errors = [];
  const warnings = [];
  for (const file of ['PLAN.md', 'PENDING.md']) if (!exists(join(dir, file))) errors.push(`${file} is missing`);

  const plan = exists(join(dir, 'PLAN.md')) ? parsePlan(readText(join(dir, 'PLAN.md'))) : { phases: [], errors: [] };
  const pending = exists(join(dir, 'PENDING.md')) ? parseItems(readText(join(dir, 'PENDING.md')), 'PENDING.md') : { items: [], errors: [] };
  errors.push(...plan.errors, ...pending.errors);

  const taskIds = checkPlan(plan, errors);
  // Waves (decision 033) need declared dependencies: a planned phase with none runs all its tasks in sequence.
  for (const phase of plan.phases) {
    // Definition, design and planning are conversations with the person, one step at a time: only building phases are checked.
    // Only building phases (Kind build, the default) are checked, and only their open tasks.
    const open = phase.tasks.filter((t) => t.mark === ' ' || t.mark === '~');
    if (phase.state !== 'planned' || open.length <= 3 || (phase.meta.Kind ?? 'build') !== 'build') continue;
    if (!phase.tasks.some((t) => /(?<!`)\[after:/i.test(t.text))) warnings.push(`PLAN.md: ${phase.id} has ${open.length} open tasks and declares no dependency, so they all run one after another; mark with [after: none] or [after: <ids>] the tasks that do not need the one before them, or, if they truly go in order, write it on one of them, for example [after: ${open[0].id}] (paws-plan, Writing rules)`);
  }
  checkPending(pending.items, taskIds, errors, dir);
  const blocks = readBlocks(dir);
  errors.push(...blocks.errors);
  checkBlocks(plan, pending.items, blocks.items, errors);

  const lock = readOptional(join(dir, '.paws/lock.json'), errors, 'lock.json', readJson);
  if (lock) checkLock(lock, errors);
  else warnings.push('lock.json not found: this folder is not a PAWS project yet');

  const deviationsPath = join(dir, 'DEVIATIONS.md');
  const deviations = exists(deviationsPath) ? parseItems(readText(deviationsPath), 'DEVIATIONS.md') : { items: [], errors: [] };
  errors.push(...deviations.errors);
  const practices = lock ? checkPractices(dir, lock, errors) : null;
  checkDeviations(deviations.items, lock, errors, practices?.ids ?? null, warnings);

  const env = readOptional(join(dir, '.paws/environments.json'), errors, 'environments.json', readJson);
  if (env) checkEnvironments(env, errors);
  const dep = readOptional(join(dir, '.paws/deployments.json'), errors, 'deployments.json', readJson);
  if (dep) checkDeployments(dep, errors);
  const setup = readOptional(join(dir, '.paws/setup.json'), errors, 'setup.json', readJson);
  if (setup) checkSetup(dir, setup, errors, warnings);
  if (setup?.mode != null && !MODES.includes(setup.mode)) errors.push(`setup.json: mode must be ${MODES.join(' or ')}`);
  checkFriction(dir, errors);
  const feedbackPath = join(dir, 'docs/paws-feedback.md');
  if (exists(feedbackPath)) {
    const feedback = parseItems(readText(feedbackPath), 'docs/paws-feedback.md', FEEDBACK_RE);
    errors.push(...feedback.errors);
    checkFeedback(feedback.items, plan, errors, warnings);
  }

  const legalActive = Boolean(practices?.active.files.some((f) => f.path.endsWith('/legal.md')));
  const productPath = join(dir, 'docs/product/product.md');
  const definitionDone = plan.phases.some((p) => p.meta.Kind === 'definition' && p.state === 'done');
  if (definitionDone && lock && setup && !setup.profileConfirmed) warnings.push('setup.json: the product type was not confirmed when the definition closed (paws profile confirm)');
  if (exists(productPath)) {
    const product = parseProduct(readText(productPath));
    errors.push(...product.errors);
    checkProduct(product, new Set(pending.items.map((i) => i.id)), definitionDone, errors, new Set(pending.items.map((i) => i.fields.Origin)), legalActive);
  } else if (definitionDone) {
    errors.push('PLAN.md: a definition phase is done but docs/product/product.md is missing');
  }
  if (practices) {
    const required = plan.phases.some((p) => p.meta.Kind === 'design' && p.state === 'done');
    checkSecurityRequirements(dir, practices.active, { taskIds, pendingIds: new Set(pending.items.map((i) => i.id)), required }, errors);
  }
  if (lock) checkExpertise(dir, plan, pending.items, blocks.items, errors, warnings);
  checkBoards(dir, plan, new Set(pending.items.map((i) => i.id)), errors, warnings);
  if (lock) checkReferences(dir, plan, pending.items, deviations.items, errors, warnings);
  const decisionCount = checkDecisions(dir, errors);
  checkKindGates(plan, dir, setup, errors, decisionCount);

  return { errors, warnings, summary: { phases: plan.phases.length, tasks: taskIds.size, pending: pending.items.length } };
}
