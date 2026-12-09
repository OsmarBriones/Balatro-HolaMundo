import { join } from 'node:path';
import { INTEGRATION_MODES } from './extensions.mjs';
import { fail, readJson, writeJson } from './utilities.mjs';

/** Where each changeable setup answer lands. Dependents beyond setup.json are listed so the agent can update them. */
const CHANGEABLE = {
  visibility: { path: ['repo', 'visibility'], dependents: ['the remote repository (change it on GitHub)'] },
  baseBranch: { path: ['repo', 'baseBranch'], dependents: ['git branch name', 'AGENTS.md'] },
  remote: { path: ['repo', 'remote'], dependents: ['nothing: it records the address of origin'] },
  userLanguage: { path: ['languages', 'userFacing'], dependents: ['the constitution', 'AGENTS.md'] },
  description: { path: ['project', 'description'], dependents: ['AGENTS.md', 'the constitution'] },
  parallel: { path: ['agents', 'parallel'], dependents: ['AGENTS.md'], allowed: [true, false] },
  maxParallel: { path: ['agents', 'maxParallel'], dependents: ['nothing: paws-work reads it'], integer: [1, 8] },
  mode: { path: ['mode'], dependents: ['nothing: paws-next reads it'], allowed: ['step', 'continuous'] },
  integration: { path: ['integration', 'mode'], dependents: ['nothing: paws-close-phase reads it'], allowed: INTEGRATION_MODES },
  ciRequired: { path: ['integration', 'ciRequired'], dependents: ['the CI workflow must run on gate/** branches'], allowed: [true, false] },
};

/** Updates one setup answer in .paws/setup.json (source: user). Returns the dependent files to review. */
export function changeSetup({ dir, id, value }) {
  if (id === 'developer') fail('developer is a user setting, not a project answer: use `paws user set --key developer --value true|false`');
  const spec = CHANGEABLE[id];
  if (!spec) fail(`Cannot change "${id}". Changeable answers: ${Object.keys(CHANGEABLE).join(', ')}`);
  const path = join(dir, '.paws/setup.json');
  const setup = readJson(path);
  let parsed = value === 'true' ? true : value === 'false' ? false : value;
  if (spec.integer) {
    parsed = /^\d+$/.test(String(value)) ? Number(value) : NaN;
    if (!(parsed >= spec.integer[0] && parsed <= spec.integer[1])) fail(`${id} must be a whole number from ${spec.integer[0]} to ${spec.integer[1]}`);
  }
  if (spec.allowed && !spec.allowed.includes(parsed)) fail(`${id} must be one of: ${spec.allowed.join(', ')}`);
  let target = setup;
  for (const key of spec.path.slice(0, -1)) target = target[key] ??= {};
  target[spec.path.at(-1)] = parsed;
  const answers = setup.answers ?? [];
  const entry = answers.find((a) => a.id === id);
  if (entry) Object.assign(entry, { value: parsed, source: 'user' });
  else answers.push({ id, value: parsed, source: 'user' });
  setup.answers = answers;
  writeJson(path, setup);
  return { id, value: parsed, dependents: spec.dependents };
}
