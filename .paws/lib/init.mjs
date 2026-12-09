import { spawnSync } from 'node:child_process';
import { basename, join, resolve } from 'node:path';
import { coreManifest, generateToolCopies, loadProfileChain, manifestHashes, skillOf } from './core.mjs';
import { PAWS_ROOT, exists, fail, git, isGitRepo, listFiles, pawsVersion, readJson, readText, today, writeJson, writeText } from './utilities.mjs';
import { checkProject } from './check.mjs';

const DEFAULTS = {
  baseBranch: 'main',
  visibility: 'private',
  filesLanguage: 'en',
  git: { branchPrefix: 'phase/' },
  tools: ['claude', 'gemini'],
  parallel: true,
  maxParallel: 3,
  secrets: { local: '.env', ci: 'github-actions' },
  limits: { reviewRounds: 3, testFixAttempts: 5 },
};

const SPECKIT_INTEGRATION = { claude: 'claude', gemini: 'gemini', antigravity: 'agy', codex: 'codex' };

export const slugify = (text) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function render(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in vars)) fail(`Unknown template variable {{${key}}}`);
    return vars[key];
  });
}

/** Builds the full setup record from the (partial) answers given by the agent. */
export function buildSetup(answers) {
  if (!answers.project?.name) fail('answers.project.name is required');
  if (!answers.profile) fail('answers.profile is required');
  const project = {
    name: answers.project.name,
    slug: answers.project.slug ?? slugify(answers.project.name),
    description: answers.project.description ?? '',
    hasUi: answers.project.hasUi ?? false,
  };
  const given = [];
  const record = (id, value, source) => given.push({ id, value, source });
  const pick = (id, provided, fallback) => {
    record(id, provided ?? fallback, provided === undefined ? 'default' : 'user');
    return provided ?? fallback;
  };

  record('name', project.name, 'user');
  record('description', project.description, answers.project.description ? 'user' : 'default');
  record('profile', answers.profile, 'user');
  const repo = {
    baseBranch: pick('baseBranch', answers.repo?.baseBranch, DEFAULTS.baseBranch),
    visibility: pick('visibility', answers.repo?.visibility, DEFAULTS.visibility),
    owner: answers.repo?.owner ?? null,
    remote: answers.repo?.remote ?? null,
  };
  // The user-facing languages are a product decision: the Definition phase fills them (docs/DEFINITION.md).
  const languages = { files: DEFAULTS.filesLanguage, userFacing: null };
  const tools = pick('agents', answers.agents?.tools, DEFAULTS.tools);
  const parallel = pick('parallel', answers.agents?.parallel, DEFAULTS.parallel);
  return {
    schema: 1,
    status: 'complete',
    stages: ['detect', 'understand', 'propose', 'ask', 'approve', 'create', 'remote', 'report'],
    paws: { version: pawsVersion() },
    project,
    profile: answers.profile,
    variant: {},
    repo,
    languages,
    git: { ...DEFAULTS.git, ...(answers.git ?? {}) },
    agents: { tools, parallel, maxParallel: DEFAULTS.maxParallel },
    secrets: { ...DEFAULTS.secrets, ...(answers.secrets ?? {}) },
    limits: { ...DEFAULTS.limits, ...(answers.limits ?? {}) },
    mode: null,
    definition: { round: 0 },
    answers: given,
  };
}

/**
 * A neutral skeleton: the technical design phase (F2) fills hosting, deploy, verify and rollback once the stack is chosen.
 * The profile's environment defaults travel with the project in .paws/profiles/ for that phase to read.
 */
export function buildEnvironments(setup) {
  const remote = (approval) => ({ approval, deploy: { method: 'manual' }, rollback: { method: 'redeploy-previous' }, secrets: { location: setup.secrets.ci, names: [] } });
  return { schema: 1, environments: { local: {}, staging: remote('user-request'), production: remote('explicit-confirmation') } };
}

/** Pending items that setup itself cannot resolve. Accounts and tokens are created later by the design phase. */
export function buildPending(setup) {
  const items = [];
  if (!setup.repo.remote) {
    items.push({
      id: 'P-001',
      title: 'Create the remote repository',
      type: 'human',
      origin: 'F4.1',
      priority: 'now',
      unblock: `A ${setup.repo.visibility} remote repository exists and is configured as origin.`,
      verify: '`git remote get-url origin`',
      steps: [
        'Tell the agent yes when it shows the repository name and who can see it; it creates the repository for you.',
        'If it says it cannot, create an account at github.com and sign in to GitHub on this computer when the agent asks.',
        'Tell the agent you are done. Never send a password or a token in the chat.',
      ],
    });
  }
  return { items };
}

export function renderPending(items) {
  const blocks = items.map((i) => {
    const lines = [`### ${i.id} — ${i.title}`, `Type: ${i.type}`, 'Status: open', `Origin: ${i.origin}`, `Priority: ${i.priority}`, `Added: ${today()}`];
    if (i.unblock) lines.push(`Unblock: ${i.unblock}`);
    if (i.verify) lines.push(`Verify: ${i.verify}`);
    for (const [index, step] of (i.steps ?? []).entries()) lines.push(`${index + 1}. ${step}`);
    if (i.note) lines.push(i.note);
    return lines.join('\n');
  });
  return `# Pending\n\nFormat: see \`.paws/core/FORMATS.md\` section 4.\n\n${blocks.join('\n\n')}${blocks.length ? '\n' : ''}`;
}

/** The pre-development phases of docs/DEFINITION.md. Planning appends the product phases after F5. */
export function renderPlan(chain, setup, met = {}) {
  const phases = [
    {
      id: 1, title: 'Definition', kind: 'definition', after: 'none',
      goal: 'The product is defined well enough to design and plan it.',
      exit: 'Every section of docs/product/product.md is confirmed or deferred, every mvp module is detailed, and the user approved leaving the definition.',
      tasks: ['Round 1: collect the first description, organize it into docs/product/product.md and ask the questions', 'The user approves leaving the definition'],
    },
    {
      id: 2, title: 'Technical design', kind: 'design', after: 'F1',
      goal: 'The tools, architecture and standards are chosen and written down.',
      exit: 'Decision records, architecture, coding standards and testing standards exist, environments are declared, and the user approved the design.',
      tasks: [
        'Decision records for the technology choices (docs/decisions)',
        'Architecture, coding standards and testing standards adapted from the profile seeds',
        'Environments, commands in AGENTS.md and the human pending items for accounts and tokens',
        'Adapt the tasks of F4 and F5 to the chosen stack',
        ...chain.flatMap((l) => l.designTasks ?? []),
        'The user approves the design',
      ],
    },
    {
      id: 3, title: 'Planning', kind: 'planning', after: 'F2',
      goal: 'The constitution, the roadmap and the MVP specs exist and the run mode is chosen.',
      exit: 'The constitution is written, the product phases are in PLAN.md, the specs of the mvp phases are consistent, setup.json has a mode, and the user approved starting the implementation.',
      tasks: [
        'Constitution seeded from the product definition and the design',
        'Roadmap: product phases appended to PLAN.md',
        'Specs for the mvp phases (Spec Kit pipeline)',
        'Run mode: step or continuous',
        'The user approves starting the implementation',
      ],
    },
    {
      id: 4, title: 'Foundations', kind: 'foundations', after: 'F3',
      goal: 'A working project skeleton that can be tested and run locally.',
      exit: 'Tests run green locally and in CI, and the local environment starts.',
      // What each task needs (decision 033): settings and the test harness need nothing; the rest build on the harness.
      tasks: [
        ['Repository settings and branch protection', 'none'],
        ['Test harness with a first passing test at the `quick` and `full` levels', 'none'],
        ['CI pipeline running the `full` level', 'F4.2'],
        ...chain.flatMap((l) => l.foundationTasks ?? []).map((text) => [text, 'F4.2']),
        ['The commands recorded for the project (test, build, run) work from a new shell, and are fixed where they do not', 'all'],
      ],
    },
    {
      id: 5, title: 'Environments', kind: 'foundations', after: 'F4',
      goal: 'Staging and production exist and staging is verified.',
      exit: 'A version can be published to staging and verified; production is configured.',
      tasks: ['Staging environment deployed and verified', 'Production environment configured (not yet released)'],
    },
  ];
  const blocks = phases.map((p) => {
    const lines = [`## F${p.id} — ${p.title} \`planned\``, `Kind: ${p.kind}`, `Goal: ${p.goal}`, `Exit: ${p.exit}`];
    lines.push(`After: ${p.after}`);
    lines.push('', ...p.tasks.map((task, i) => {
      const [text, needs] = Array.isArray(task) ? task : [task, null];
      const after = needs === 'all' ? p.tasks.slice(0, i).map((_, j) => `F${p.id}.${j + 1}`).join(', ') : needs;
      const tag = after ? ` [after: ${after}]` : '';
      const evidence = met[`F${p.id}.${i + 1}`];
      return evidence ? `- [x] F${p.id}.${i + 1} ${text} (already met: ${evidence})${tag}` : `- [ ] F${p.id}.${i + 1} ${text}${tag}`;
    }));
    return lines.join('\n');
  });
  return `# ${setup.project.name} — Plan\n\nFormat: see \`.paws/core/FORMATS.md\` section 3. Stages: see \`.paws/core/DEFINITION.md\`.\n\n${blocks.join('\n\n')}\n`;
}

function copyScaffold(layerDir, projectDir, vars) {
  const scaffold = join(layerDir, 'scaffold');
  for (const rel of listFiles(scaffold)) {
    const dest = join(projectDir, rel.replace(/\.tpl$/, ''));
    writeText(dest, render(readText(join(scaffold, rel)), vars));
  }
}

function runSpecKit(dir, setup) {
  const tool = setup.agents.tools.find((t) => SPECKIT_INTEGRATION[t]) ?? 'claude';
  // One command string with constant arguments: `specify` may be a .cmd shim on Windows, which needs a shell.
  const result = spawnSync(`specify init --here --force --non-interactive --integration ${SPECKIT_INTEGRATION[tool]}`, {
    cwd: dir,
    encoding: 'utf8',
    shell: true,
  });
  if (result.status !== 0) fail(`specify init failed: ${(result.stderr || result.stdout || '').trim()}`);
  return SPECKIT_INTEGRATION[tool];
}

/**
 * Creates a PAWS project in `dir` from an answers object (the agent collects the answers; see docs/SETUP.md).
 * Options: root (PAWS source), withSpecKit, git (default true).
 */
export function initProject({ dir, answers, root = PAWS_ROOT, withSpecKit = false, useGit = true }) {
  dir = resolve(dir);
  if (exists(join(dir, '.paws/lock.json'))) fail(`${dir} already is a PAWS project`);
  if (exists(join(dir, 'PLAN.md'))) fail(`${dir} already has a PLAN.md; to use PAWS in an existing project run: paws adopt survey (skill paws-adopt)`);

  const setup = buildSetup(answers);
  const chain = loadProfileChain(root, setup.profile);
  const manifest = coreManifest(root, setup.profile);
  const pending = buildPending(setup);
  const vars = {
    name: setup.project.name,
    slug: setup.project.slug,
    description: setup.project.description || 'To be defined in the Definition phase (docs/product/product.md).',
    profile: setup.profile,
    baseBranch: setup.repo.baseBranch,
    quickTest: 'TODO: set by the technical design (F2)',
    fullTest: 'TODO: set by the technical design (F2)',
    run: 'TODO: set by the technical design (F2)',
    date: today(),
  };

  for (const entry of manifest) writeText(join(dir, entry.dest), readText(entry.src));
  for (const layer of [{ dir: root }, ...chain]) copyScaffold(layer.dir, dir, vars);

  const hashes = manifestHashes(manifest);
  const skills = {};
  for (const entry of manifest) {
    const skill = skillOf(entry.dest);
    if (skill) skills[skill] = { state: 'adopted' };
  }
  // The PAWS checkout may have no remote or no commits yet; record what exists.
  const tryGit = (args) => {
    if (!isGitRepo(root)) return null;
    try {
      return git(args, root);
    } catch {
      return null;
    }
  };
  const remote = tryGit(['remote', 'get-url', 'origin']);
  const commit = tryGit(['rev-parse', 'HEAD']);
  const lock = {
    schema: 1,
    paws: { version: pawsVersion(root), source: remote ?? root, commit: commit ? commit.slice(0, 12) : null },
    profile: setup.profile,
    files: Object.fromEntries(Object.entries(hashes).map(([path, sha256]) => [path, { sha256, status: 'managed' }])),
    skills,
    updated: today(),
  };

  writeJson(join(dir, '.paws/setup.json'), setup);
  writeJson(join(dir, '.paws/lock.json'), lock);
  writeJson(join(dir, '.paws/environments.json'), buildEnvironments(setup));
  writeJson(join(dir, '.paws/deployments.json'), { schema: 1, current: { staging: null, production: null }, history: [] });
  writeText(join(dir, 'PENDING.md'), renderPending(pending.items));
  writeText(join(dir, 'PLAN.md'), renderPlan(chain, setup));
  writeText(join(dir, 'DEVIATIONS.md'), '# Deviations\n\nConscious departures from the PAWS core. Format: see `.paws/core/FORMATS.md` section 5.\n');
  generateToolCopies(dir, setup.agents.tools);

  let integration = null;
  if (withSpecKit) integration = runSpecKit(dir, setup);

  const result = checkProject(dir);
  if (result.errors.length) fail(`Created project does not pass paws check:\n${result.errors.join('\n')}`);

  if (useGit) {
    if (!isGitRepo(dir)) git(['init', '-b', setup.repo.baseBranch], dir);
    git(['add', '-A'], dir);
    git(['commit', '-m', `chore: initialize ${basename(dir)} with PAWS ${pawsVersion(root)}`], dir);
  }
  return { dir, setup, pendingItems: pending.items.map((i) => i.id), speckit: integration, files: manifest.length };
}
