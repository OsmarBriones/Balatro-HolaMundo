import { join } from 'node:path';
import { exists, readText } from './utilities.mjs';

const ROW_RE = /^### ([A-Z]{2,5}-\d{2,3}) — (.+)$/;
const FIELD_RE = /^([A-Za-z][A-Za-z-]*): (.*)$/;
const STATUSES = ['met', 'not-applicable', 'planned'];

/** Parses docs/security/requirements.md: one `### SEC-03 — title` row per requirement with Status and its evidence, reason or plan. */
export function parseSecurityRequirements(text) {
  const errors = [];
  const rows = [];
  let current = null;
  let inFields = false;
  text.split('\n').forEach((line, index) => {
    const at = index + 1;
    const head = ROW_RE.exec(line);
    if (line.startsWith('### ') && !head) errors.push(`requirements.md:${at} malformed row header: ${line}`);
    if (head) {
      current = { id: head[1], title: head[2], line: at, fields: {} };
      rows.push(current);
      inFields = true;
      return;
    }
    if (!current || !inFields) return;
    const field = FIELD_RE.exec(line);
    if (field) current.fields[field[1]] = field[2];
    else inFields = false;
  });
  return { rows, errors };
}

/**
 * Validates the project's security requirements table against the active practices.
 * `required` says the table must exist (a design phase is done); otherwise only an existing file is checked.
 */
export function checkSecurityRequirements(dir, practices, { taskIds, pendingIds, required }, errors) {
  const security = practices.files.find((f) => f.source === 'core' && f.path.endsWith('/security.md'));
  // A project adds its own security requirements in docs/practices/, marked `Area: security`: they are rows of the same table.
  const own = practices.files.filter((f) => f.source === 'project' && f.area === 'security').flatMap((f) => f.items);
  if (!security && !own.length) return;
  const path = join(dir, 'docs/security/requirements.md');
  const always = [...(security?.items ?? []).filter((i) => i.fields.Effort === 'always'), ...own];
  const old = join(dir, 'docs/security/asvs.md');
  if (!exists(path) && exists(old)) {
    errors.push('docs/security/asvs.md was renamed docs/security/requirements.md: move it with git mv and keep its content (paws-update does it)');
    return;
  }
  if (!exists(path)) {
    if (required) errors.push('docs/security/requirements.md is missing: the security practices are active and the technical design is closed');
    return;
  }
  const { rows, errors: parseErrors } = parseSecurityRequirements(readText(path));
  errors.push(...parseErrors);
  const known = new Set([...(security?.items ?? []), ...own].map((i) => i.id));
  const seen = new Set();
  for (const row of rows) {
    const where = `docs/security/requirements.md:${row.line} ${row.id}`;
    const f = row.fields;
    if (seen.has(row.id)) errors.push(`${where} duplicate row`);
    seen.add(row.id);
    if (!known.has(row.id)) errors.push(`${where} is not a requirement of security.md or of a security practice of the project`);
    if (!STATUSES.includes(f.Status)) {
      errors.push(`${where} Status must be ${STATUSES.join(', ')}`);
      continue;
    }
    if (f.Status === 'met' && !f.Evidence) errors.push(`${where} is met but lacks Evidence (a test, file or setting)`);
    if (f.Status === 'not-applicable' && !f.Reason) errors.push(`${where} is not-applicable but lacks Reason`);
    if (f.Status === 'planned') {
      if (!f['Planned-in']) errors.push(`${where} is planned but lacks Planned-in`);
      else if (!taskIds.has(f['Planned-in']) && !pendingIds.has(f['Planned-in'])) errors.push(`${where} Planned-in references unknown task or pending item ${f['Planned-in']}`);
    }
  }
  for (const item of always) {
    if (!seen.has(item.id)) errors.push(`docs/security/requirements.md lacks a row for ${item.id} (Effort: always, or a security requirement of the project)`);
  }
}
