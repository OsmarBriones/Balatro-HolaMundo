import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { exists, fail, readText, writeJson } from './utilities.mjs';

/** The settings of the person running a flow (docs/FORMATS.md section 18). */
export const USER_KEYS = {
  technical: { default: false, allowed: [true, false] },
  developer: { default: false, allowed: [true, false] },
};

/** `PAWS_USER_FILE` overrides the location, so tests and sandboxes never touch the real home folder. */
export const userFile = () => (process.env.PAWS_USER_FILE ? resolve(process.env.PAWS_USER_FILE) : join(homedir(), '.paws', 'user.json'));

const describe = (spec) => spec.allowed.join(', ');

/** The stored object, or null when there is no file. A file PAWS cannot trust is reported and never overwritten. */
function load(path) {
  if (!exists(path)) return null;
  let text;
  try {
    text = readText(path);
  } catch (error) {
    fail(`Cannot read ${path} (${error.message})`);
  }
  let data;
  try {
    // Windows editors may add a byte order mark.
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    fail(`${path} is not valid JSON (${error.message}); fix or delete it`);
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(`${path} must contain a JSON object; fix or delete it`);
  if (data.schema !== 1) fail(`${path} has schema ${data.schema}; this PAWS version reads schema 1`);
  for (const [key, spec] of Object.entries(USER_KEYS)) {
    if (key in data && !spec.allowed.includes(data[key])) fail(`${path}: ${key} must be one of: ${describe(spec)}`);
  }
  return data;
}

function save(path, data) {
  try {
    writeJson(path, data);
  } catch (error) {
    fail(`Cannot write ${path} (${error.message})`);
  }
}

/** Every known setting with its effective value; `set: false` means the person has not answered it yet. */
export function readUserSettings(path = userFile()) {
  const data = load(path);
  const settings = Object.entries(USER_KEYS).map(([key, spec]) => {
    const set = Boolean(data) && key in data;
    return { key, value: set ? data[key] : spec.default, set };
  });
  return { path, exists: data !== null, settings };
}

/** Creates the file without any answer when it is missing; an existing file is left as it is. */
export function initUserSettings(path = userFile()) {
  if (load(path)) return { path, created: false };
  save(path, { schema: 1 });
  return { path, created: true };
}

/** Writes one setting, creating the file when it is missing and keeping every key this version does not know. */
export function writeUserSetting({ key, value, path = userFile() }) {
  if (!Object.hasOwn(USER_KEYS, key)) fail(`Unknown user setting "${key}". Known settings: ${Object.keys(USER_KEYS).join(', ')}`);
  const spec = USER_KEYS[key];
  const parsed = value === 'true' ? true : value === 'false' ? false : value;
  if (!spec.allowed.includes(parsed)) fail(`${key} must be one of: ${describe(spec)}`);
  const data = load(path) ?? { schema: 1 };
  data[key] = parsed;
  save(path, data);
  return { path, key, value: parsed };
}

export function formatUserSettings({ path, exists: found, settings }) {
  const header = found ? path : `${path} (not created yet)`;
  return [header, ...settings.map((s) => `${s.key} = ${s.value}${s.set ? '' : ' (default, not set)'}`)].join('\n');
}
