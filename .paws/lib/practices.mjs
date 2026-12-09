import { join } from 'node:path';
import { exists, listFiles, readJson, readText } from './utilities.mjs';

const ID_RE = /^([A-Z]{2,5})-(\d{2,3})$/;
const ITEM_RE = /^### ([A-Z]+-\d+) — (.+)$/;
const FIELD_RE = /^([A-Za-z][A-Za-z-]*): (.*)$/;
const LEVELS = ['MUST', 'SHOULD'];
const EFFORTS = ['always', 'cheap', 'case'];
const AREAS = ['security'];

/** Parses a practices file: a `Prefix:` header and `### ACC-03 — Requirement` items with Level, Why and Verify fields. */
export function parsePracticeFile(text, label) {
  const errors = [];
  const items = [];
  let prefix = null;
  let area = null;
  let current = null;
  let inFields = false;
  text.split('\n').forEach((line, index) => {
    const at = `${label}:${index + 1}`;
    const head = ITEM_RE.exec(line);
    if (line.startsWith('### ') && !head) errors.push(`${at} malformed practice header: ${line}`);
    if (head) {
      current = { id: head[1], title: head[2], at, fields: {} };
      items.push(current);
      inFields = true;
      return;
    }
    const field = FIELD_RE.exec(line);
    if (!current) {
      if (field?.[1] === 'Prefix') prefix = field[2].trim();
      if (field?.[1] === 'Area') area = field[2].trim();
      return;
    }
    if (!inFields) return;
    if (field) current.fields[field[1]] = field[2];
    else inFields = false;
  });
  if (area !== null && !AREAS.includes(area)) errors.push(`${label}: Area must be ${AREAS.join(' or ')}`);
  if (!prefix) errors.push(`${label}: lacks a Prefix: line before the first practice`);
  else if (!/^[A-Z]{2,5}$/.test(prefix)) errors.push(`${label}: Prefix ${prefix} must be 2 to 5 capital letters`);
  for (const item of items) {
    const m = ID_RE.exec(item.id);
    if (!m) errors.push(`${item.at} ${item.id}: the id must look like ACC-03`);
    else if (prefix && m[1] !== prefix) errors.push(`${item.at} ${item.id}: the id must use the file prefix ${prefix}`);
    if (!LEVELS.includes(item.fields.Level)) errors.push(`${item.at} ${item.id}: Level must be ${LEVELS.join(' or ')}`);
    if (item.fields.Effort && !EFFORTS.includes(item.fields.Effort)) errors.push(`${item.at} ${item.id}: Effort must be ${EFFORTS.join(', ')}`);
    if (!item.fields.Why) errors.push(`${item.at} ${item.id}: lacks Why`);
  }
  return { prefix, area, items, errors };
}

/** The practice file names the project's profile chain lists, in order, without duplicates. */
export function listedPractices(dir, profileName) {
  const names = [];
  const seen = new Set();
  let current = profileName;
  while (current && current !== 'core' && !seen.has(current)) {
    seen.add(current);
    const path = join(dir, `.paws/profiles/${current}.json`);
    if (!exists(path)) break;
    const profile = readJson(path);
    // Parents first, like the other layers.
    names.unshift(...(profile.practices ?? []));
    current = profile.extends;
  }
  return [...new Set(names)];
}

/**
 * The practices that apply to a project: the files its profile lists (managed copies in .paws/practices/)
 * and the project's own files under docs/practices/. Returns { files, items, errors }.
 */
export function activePractices(dir, profileName) {
  const errors = [];
  const files = [];
  const add = (path, source) => {
    const parsed = parsePracticeFile(readText(join(dir, path)), path);
    errors.push(...parsed.errors);
    files.push({ path, source, ...parsed });
  };
  for (const name of listedPractices(dir, profileName)) {
    if (!/^[a-z0-9-]+\.md$/.test(name)) errors.push(`profile: practices entry "${name}" must be a file name like accounts.md`);
    else if (!exists(join(dir, `.paws/practices/${name}`))) errors.push(`profile: practice file ${name} is listed but .paws/practices/${name} does not exist (run paws sync)`);
    else add(`.paws/practices/${name}`, 'core');
  }
  for (const rel of listFiles(join(dir, 'docs/practices'))) {
    if (/^[^/]+\.md$/.test(rel)) add(`docs/practices/${rel}`, 'project');
  }
  const items = [];
  const byId = new Map();
  for (const file of files) {
    for (const item of file.items) {
      if (byId.has(item.id)) errors.push(`${item.at} ${item.id}: duplicate practice id (also in ${byId.get(item.id)})`);
      else byId.set(item.id, file.path);
      items.push({ ...item, source: file.source, file: file.path });
    }
  }
  return { files, items, errors };
}

export function formatPractices(items) {
  if (!items.length) return 'No practices apply to this project.';
  return items.map((i) => `${i.id} ${i.fields.Level ?? '?'} ${i.title}  [${i.source}]`).join('\n');
}
