import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PAWS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export class PawsError extends Error {}

export function fail(message) {
  throw new PawsError(message);
}

export const exists = existsSync;
export const toPosix = (p) => p.split(sep).join('/');
export const normalize = (text) => text.replace(/\r\n/g, '\n');
export const sha256 = (text) => createHash('sha256').update(normalize(text)).digest('hex');
/** The date of whoever records, on their computer's clock: late in the evening the UTC date is already tomorrow's. */
export const today = () => {
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

export function readText(path) {
  return normalize(readFileSync(path, 'utf8'));
}

export function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, normalize(text));
}

export const readJson = (path) => JSON.parse(readText(path));
export const writeJson = (path, value) => writeText(path, JSON.stringify(value, null, 2) + '\n');

export function removeFile(path) {
  rmSync(path, { force: true });
}

/** Lists files under `dir` recursively as POSIX paths relative to `dir`. */
export function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const walk = (current, prefix) => {
    for (const name of readdirSync(current).sort()) {
      const full = join(current, name);
      const rel = prefix ? `${prefix}/${name}` : name;
      if (statSync(full).isDirectory()) walk(full, rel);
      else out.push(rel);
    }
  };
  walk(dir, '');
  return out;
}

export function git(args, cwd) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    const detail = (error.stderr || error.message || '').toString().trim();
    throw new PawsError(`git ${args.join(' ')} failed: ${detail}`);
  }
}

export function isGitRepo(cwd) {
  try {
    return git(['rev-parse', '--is-inside-work-tree'], cwd) === 'true';
  } catch {
    return false;
  }
}

export function pawsVersion(root = PAWS_ROOT) {
  return readJson(join(root, 'package.json')).version;
}

/** Minimal argument parser: positionals in `_`, `--key value`, `--key=value`, bare `--flag`, repeated keys become arrays. */
export function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    let key = token.slice(2);
    let value = true;
    const eq = key.indexOf('=');
    if (eq !== -1) {
      value = key.slice(eq + 1);
      key = key.slice(0, eq);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      value = argv[++i];
    }
    if (key in args) args[key] = [].concat(args[key], value);
    else args[key] = value;
  }
  return args;
}

export const asList = (value) => (value === undefined || value === true ? [] : [].concat(value));
