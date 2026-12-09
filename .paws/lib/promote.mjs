import { join, resolve } from 'node:path';
import { isPawsSource } from './core.mjs';
import { PAWS_ROOT, exists, fail, git, isGitRepo, readText, today, writeText } from './utilities.mjs';

/** Maps a project path of a managed file to its place in the PAWS repository. */
function coreTarget(path) {
  if (path === '.paws/core/RULES.md') return 'core/RULES.md';
  const skill = /^\.agents\/skills\/(.+)$/.exec(path);
  if (skill) return `core/skills/${skill[1]}`;
  return null;
}

/**
 * Proposes a project's version of a managed file (or a project-owned skill, with asNew) to the PAWS core.
 * Creates a branch in the PAWS repository and commits; it never touches the main branch and never pushes.
 */
export function promoteFile({ dir, file, root = PAWS_ROOT, asNew = false, slug }) {
  dir = resolve(dir);
  if (!isPawsSource(root)) fail(`${root} is not a PAWS checkout: pass --source <path to the PAWS repository>`);
  if (!isGitRepo(root)) fail(`${root} is not a git repository: promote needs the PAWS checkout to be one`);
  if (!exists(join(dir, file))) fail(`${file} does not exist in ${dir}`);
  const target = coreTarget(file);
  if (!target) fail(`${file} cannot be promoted (only .paws/core/RULES.md and files under .agents/skills/)`);
  if (!asNew && !exists(join(root, target))) fail(`${target} does not exist in the core; use --as-new to propose a new core file`);
  if (git(['status', '--porcelain'], root)) fail('The PAWS checkout has uncommitted changes; commit or stash them first');

  const original = git(['rev-parse', '--abbrev-ref', 'HEAD'], root);
  const branch = `promote/${slug ?? 'project'}-${today()}-${target.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`.slice(0, 80);
  git(['checkout', '-b', branch], root);
  try {
    writeText(join(root, target), readText(join(dir, file)));
    git(['add', target], root);
    git(['commit', '-m', `feat(core): propose ${target} from a project`], root);
  } finally {
    git(['checkout', original], root);
  }
  return { branch, target };
}
