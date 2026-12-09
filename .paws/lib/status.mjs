import { join, resolve } from 'node:path';
import { resolveSource } from './core.mjs';
import { exists, fail, pawsVersion, readJson, readText, sha256 } from './utilities.mjs';
import { checkProduct, parseItems, parsePlan, parseProduct } from './check.mjs';
import { activePractices } from './practices.mjs';

/** Drift report: locally edited or missing managed files, version distance, recorded deviations. Never blocks. */
export function projectStatus({ dir, source }) {
  dir = resolve(dir);
  const lockPath = join(dir, '.paws/lock.json');
  if (!exists(lockPath)) fail(`${dir} is not a PAWS project (no .paws/lock.json)`);
  const lock = readJson(lockPath);

  const edited = [];
  const missing = [];
  for (const [path, entry] of Object.entries(lock.files ?? {})) {
    if (entry.status === 'pinned') continue;
    if (!exists(join(dir, path))) missing.push(path);
    else if (sha256(readText(join(dir, path))) !== entry.sha256) edited.push(path);
  }

  let available = null;
  try {
    available = pawsVersion(resolveSource({ source, lock }));
  } catch {
    available = null;
  }
  const major = (v) => Number(v.split('.')[0]);
  const behind = available ? major(available) - major(lock.paws.version) : 0;

  const devPath = join(dir, 'DEVIATIONS.md');
  const deviations = exists(devPath) ? parseItems(readText(devPath), 'DEVIATIONS.md').items.map((i) => ({ id: i.id, kind: i.fields.Kind, target: i.fields.Target })) : [];
  return { version: lock.paws.version, available, majorsBehind: behind, edited, missing, deviations, definition: definitionProgress(dir, lock) };
}

/**
 * How far the product definition is, with the rules `paws check` applies when it closes: sections by state, mvp modules
 * detailed and confirmed, and what is missing before it can close. Null when the definition is closed or there is no product form.
 */
export function definitionProgress(dir, lock) {
  const productPath = join(dir, 'docs/product/product.md');
  const planPath = join(dir, 'PLAN.md');
  if (!exists(productPath) || !exists(planPath)) return null;
  const plan = parsePlan(readText(planPath));
  if (!plan.phases.some((p) => p.meta.Kind === 'definition') || plan.phases.some((p) => p.meta.Kind === 'definition' && p.state === 'done')) return null;
  const product = parseProduct(readText(productPath));
  const pendingPath = join(dir, 'PENDING.md');
  const pending = exists(pendingPath) ? parseItems(readText(pendingPath), 'PENDING.md').items : [];
  let legalActive = false;
  try {
    legalActive = activePractices(dir, lock.profile).files.some((f) => f.path.endsWith('/legal.md'));
  } catch {
    legalActive = false;
  }
  const missing = [];
  checkProduct(product, new Set(pending.map((i) => i.id)), true, missing, new Set(pending.map((i) => i.fields.Origin)), legalActive);
  const count = (state) => product.sections.filter((s) => s.fields.Status === state).length;
  const mvp = product.modules.filter((m) => m.fields.Priority === 'mvp');
  return {
    sections: { total: product.sections.length, confirmed: count('confirmed'), deferred: count('deferred'), draft: count('draft'), empty: count('empty') },
    modules: { mvp: mvp.length, mvpReady: mvp.filter((m) => m.fields.Detail === 'detailed' && m.fields.Status === 'confirmed').length },
    missing: [...product.errors, ...missing],
    canClose: product.errors.length === 0 && missing.length === 0,
  };
}

export function formatStatus(s) {
  const lines = [`PAWS ${s.version}${s.available ? ` (source has ${s.available})` : ' (source not found: run paws install)'}`];
  if (s.majorsBehind > 1) lines.push(`WARNING: ${s.majorsBehind} major versions behind.`);
  if (s.edited.length) lines.push('Edited locally (run sync to decide):', ...s.edited.map((p) => `  ${p}`));
  if (s.missing.length) lines.push('Missing managed files:', ...s.missing.map((p) => `  ${p}`));
  if (s.deviations.length) lines.push('Deviations:', ...s.deviations.map((d) => `  ${d.id} ${d.kind} ${d.target}`));
  if (lines.length === 1) lines.push('No drift.');
  const d = s.definition;
  if (d) {
    lines.push(`Definition: ${d.sections.confirmed} of ${d.sections.total} sections confirmed, ${d.sections.deferred} deferred, ${d.sections.draft} draft, ${d.sections.empty} empty; ${d.modules.mvpReady} of ${d.modules.mvp} mvp modules detailed and confirmed.`);
    lines.push(d.canClose ? 'The definition can be closed.' : 'Before the definition can close:', ...d.missing.map((m) => `  ${m}`));
  }
  return lines.join('\n');
}
