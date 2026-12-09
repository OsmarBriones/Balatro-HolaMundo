import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { PawsError, exists, fail, listFiles, readJson, readText, sha256 } from './utilities.mjs';

/** Loads a profile and the profiles it extends, base first. `core` is the implicit root. */
export function loadProfileChain(root, name) {
  const chain = [];
  let current = name;
  while (current && current !== 'core') {
    const dir = join(root, 'profiles', current);
    if (!exists(join(dir, 'profile.json'))) fail(`Unknown profile "${current}" (no profiles/${current}/profile.json in ${root})`);
    const profile = readJson(join(dir, 'profile.json'));
    chain.unshift({ ...profile, dir });
    if (chain.length > 5) fail(`Profile chain for "${name}" is too deep or circular`);
    current = profile.extends;
  }
  return chain;
}

/**
 * Files the core installs into a project as managed files: { dest, src }.
 * dest is a POSIX path relative to the project; later layers override earlier ones.
 */
export function coreManifest(root, profileName) {
  const entries = new Map();
  const add = (dest, src) => entries.set(dest, { dest, src });

  add('.paws/core/RULES.md', join(root, 'core/RULES.md'));
  add('.paws/core/FORMATS.md', join(root, 'docs/FORMATS.md'));
  // The script itself travels with the project so it stays self-contained (run it as `node .paws/bin/paws.mjs`).
  add('.paws/bin/paws.mjs', join(root, 'bin/paws.mjs'));
  add('.paws/package.json', join(root, 'package.json'));
  for (const rel of listFiles(join(root, 'lib'))) add(`.paws/lib/${rel}`, join(root, 'lib', rel));
  for (const rel of listFiles(join(root, 'core/skills'))) add(`.agents/skills/${rel}`, join(root, 'core/skills', rel));
  add('.paws/core/DEFINITION.md', join(root, 'docs/DEFINITION.md'));
  // Default practices (docs/FORMATS.md section 15): all travel as managed files; the profile lists which ones apply.
  for (const rel of listFiles(join(root, 'core/practices'))) add(`.paws/practices/${rel}`, join(root, 'core/practices', rel));
  for (const rel of listFiles(join(root, 'core/templates'))) add(`.paws/core/templates/${rel}`, join(root, 'core/templates', rel));
  for (const layer of loadProfileChain(root, profileName)) {
    for (const rel of listFiles(join(layer.dir, 'skills'))) add(`.agents/skills/${rel}`, join(layer.dir, 'skills', rel));
    // Seeds and the profile description travel with the project: the design phase adapts them (docs/DEFINITION.md section 5).
    for (const rel of listFiles(join(layer.dir, 'seeds'))) add(`.paws/seeds/${rel}`, join(layer.dir, 'seeds', rel));
    add(`.paws/profiles/${layer.name}.json`, join(layer.dir, 'profile.json'));
  }
  return [...entries.values()].filter((e) => existsSync(e.src)).sort((a, b) => a.dest.localeCompare(b.dest));
}

export const skillOf = (dest) => /^\.agents\/skills\/([^/]+)\//.exec(dest)?.[1] ?? null;

export function manifestHashes(manifest) {
  return Object.fromEntries(manifest.map((e) => [e.dest, sha256(readText(e.src))]));
}

/** Copies .agents/skills to the per-tool locations (Claude Code reads .claude/skills). */
export function generateToolCopies(dir, tools) {
  if (!tools.includes('claude')) return [];
  const source = join(dir, '.agents/skills');
  if (!existsSync(source)) return [];
  const target = join(dir, '.claude/skills');
  mkdirSync(target, { recursive: true });
  const names = readdirSync(source).filter((n) => statSync(join(source, n)).isDirectory());
  for (const name of names) {
    rmSync(join(target, name), { recursive: true, force: true });
    cpSync(join(source, name), join(target, name), { recursive: true });
  }
  for (const stale of readdirSync(target)) {
    if (stale.startsWith('paws-') && !names.includes(stale)) rmSync(join(target, stale), { recursive: true, force: true });
  }
  return names;
}

/** A PAWS checkout has the skills and profiles; the vendored `.paws/` folder of a project does not. */
export const isPawsSource = (root) => existsSync(join(root, 'core/skills')) && existsSync(join(root, 'profiles'));

/** `PAWS_USER_DIR` overrides the folder, so tests and sandboxes never touch the real home folder. */
export const pawsUserDir = () => (process.env.PAWS_USER_DIR ? resolve(process.env.PAWS_USER_DIR) : join(homedir(), '.paws'));

/** The copy of PAWS that `paws install` keeps for the person; nothing else is ever changed by it. */
export const managedSource = () => join(pawsUserDir(), 'source');

/**
 * Resolves where `sync`, `status` and `init` read the PAWS source from: what the person passes (`--source`), `PAWS_HOME`, the copy
 * that `paws install` keeps, and the folder the project was made from.
 */
export function resolveSource({ source, lock }) {
  const candidates = [source, process.env.PAWS_HOME, managedSource(), lock?.paws?.source].filter(Boolean);
  for (const candidate of candidates) {
    if (isPawsSource(candidate)) return candidate;
  }
  throw new PawsError(
    `Cannot find the PAWS source. Install it with: paws install --address <PAWS repository>, or pass --source <path to a PAWS checkout> (tried: ${candidates.join(', ') || 'nothing'}).`,
  );
}
