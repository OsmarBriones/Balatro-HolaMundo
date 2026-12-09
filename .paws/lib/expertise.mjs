import { join } from 'node:path';
import { splitList } from './blocks.mjs';
import { listFiles, readText } from './utilities.mjs';

const TAG_RE = /\[hypothesis: ([^,\]]+), confidence: (low|medium|high), source: ([^\]]+)\]/g;
const OPEN_RE = /\[hypothesis:/g;

/** Finds `[hypothesis: <domain>, confidence: low|medium|high, source: <where>]` tags in the specs and docs of a project. */
export function scanHypotheses(dir) {
  const errors = [];
  const tags = [];
  const files = [...listFiles(join(dir, 'specs')).map((f) => `specs/${f}`), ...listFiles(join(dir, 'docs')).map((f) => `docs/${f}`)].filter((f) => f.endsWith('.md'));
  for (const file of files) {
    const text = readText(join(dir, file));
    const good = [...text.matchAll(TAG_RE)];
    for (const m of good) tags.push({ file, domain: m[1].trim().toLowerCase(), confidence: m[2], source: m[3].trim() });
    const opened = [...text.matchAll(OPEN_RE)].length;
    if (opened > good.length) errors.push(`${file}: a [hypothesis: ...] tag is malformed (expected [hypothesis: <domain>, confidence: low|medium|high, source: <where>])`);
  }
  return { tags, errors };
}

/**
 * Hypothesis tags need one `human` pending item per domain (`Domain:` field); only a phase marked `Release: production` may be blocked by it, and every planned one must be.
 * A block on any other phase is an error, because the review must never stop the building.
 */
export function checkExpertise(dir, plan, pending, blocks, errors, warnings) {
  const { tags, errors: scanErrors } = scanHypotheses(dir);
  errors.push(...scanErrors);
  const reviews = pending.filter((p) => p.fields.Type === 'human' && p.fields.Domain);
  const byDomain = new Map(reviews.map((p) => [p.fields.Domain.trim().toLowerCase(), p]));
  const production = plan.phases.filter((p) => p.meta.Release === 'production');

  for (const domain of new Set(tags.map((t) => t.domain))) {
    const item = byDomain.get(domain);
    if (!item) errors.push(`hypothesis tags for "${domain}" (${tags.find((t) => t.domain === domain).file}) have no human pending item with Domain: ${domain}`);
  }
  const blockedBy = (id) => new Set(blocks.filter((b) => b.fields.Pending === id).flatMap((b) => splitList(b.fields.Blocks)));
  for (const phase of plan.phases) {
    if (phase.meta.Release && phase.meta.Release !== 'production') errors.push(`PLAN.md:${phase.line} ${phase.id} Release must be production`);
    for (const item of reviews) {
      if (phase.meta.Release !== 'production' && blockedBy(item.id).has(phase.id)) {
        errors.push(`PLAN.md:${phase.line} ${phase.id} is blocked by expert review ${item.id}: only the phase with Release: production may (the review must not stop the building)`);
      }
    }
  }
  for (const item of reviews.filter((r) => r.fields.Status === 'open')) {
    // An active release phase is not blocked: it would be stuck. The publish gate refuses instead.
    const waiting = production.filter((p) => p.state === 'planned');
    if (!production.length) {
      warnings.push(`${item.id} (expert review, Domain: ${item.fields.Domain}) is open but no phase has Release: production to wait for it`);
    } else if (!waiting.length) {
      warnings.push(`${item.id} (expert review, Domain: ${item.fields.Domain}) is open and no planned phase can wait for it: the first production release is refused until it is resolved`);
    }
    for (const phase of waiting) {
      if (!blockedBy(item.id).has(phase.id)) {
        errors.push(`PLAN.md:${phase.line} ${phase.id} (Release: production) must be listed in the block of ${item.id} in BLOCKS.md (expert review of ${item.fields.Domain})`);
      }
    }
  }
}
