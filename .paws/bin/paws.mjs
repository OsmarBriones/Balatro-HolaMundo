#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { adoptProject, formatAdoption, formatSurvey, surveyProject } from '../lib/adopt.mjs';
import { blocksReport, formatBlocks } from '../lib/blocks.mjs';
import { resolveSource } from '../lib/core.mjs';
import { formatInstall, installSource, updateNotice, userSkillsDirs, writeStarterSkills } from '../lib/distribution.mjs';
import { branchReport, formatBranches, pruneBranches } from '../lib/branches.mjs';
import { acquireIntegrationLock, releaseIntegrationLock } from '../lib/integration-lock.mjs';
import { formatWaves, phaseWaves } from '../lib/waves.mjs';
import { importRelease, unrecordedTags } from '../lib/deployments.mjs';
import { addWorktree, formatOverlap, overlapReport, worktreeNeeded } from '../lib/overlap.mjs';
import { checkProject } from '../lib/check.mjs';
import { addFriction, addProposal, importProposals, sendProposal } from '../lib/friction.mjs';
import { initProject } from '../lib/init.mjs';
import { formatRecord, mergePending, recordPending } from '../lib/records.mjs';
import { activePractices, formatPractices } from '../lib/practices.mjs';
import { changeProfile, confirmProfile, formatImpact, migrateProfile, profileImpact, switchProfile } from '../lib/profile-change.mjs';
import { planChange } from '../lib/plan-commands.mjs';
import { promoteFile } from '../lib/promote.mjs';
import { startPlay } from '../lib/play.mjs';
import { changeSetup } from '../lib/setup-change.mjs';
import { formatStatus, projectStatus } from '../lib/status.mjs';
import { applySync, formatPlan, planSync } from '../lib/sync.mjs';
import { applicableExtensions, formatExtensions } from '../lib/extensions.mjs';
import { formatUserSettings, initUserSettings, readUserSettings, writeUserSetting } from '../lib/user.mjs';
import { PawsError, asList, parseArgs, pawsVersion, readJson } from '../lib/utilities.mjs';

const HELP = `paws ${pawsVersion()} - Phased Agent Workflow System

Usage: paws <command> [options]            (every command accepts --dir <project>, default: current directory)

  init --dir <path> --answers <file.json> [--with-speckit] [--no-git]
                                         create a project from collected setup answers
  setup --change <id> --value <value>    change a setup answer
  adopt survey                           read an existing project and say what adopting PAWS would touch (changes nothing)
  adopt apply --answers <file.json>      adopt PAWS in an existing project on the branch adopt/paws, without overwriting anything
  user show                              show the settings of the person using this computer (~/.paws/user.json)
  user init                              create the file without any answer when it is missing
  user set --key <key> --value <value>   change one of them, creating the file when it is missing
  sync [--source <paths>] [--apply] [--discard <file>]
                                         compare with the PAWS source; --apply updates managed files
  status [--source <path>]               drift report (never blocks)
  pending add --title t [--type idea] [--priority later] [--origin none] [--note text | --note-file f] [--here]
  pending resolve|drop --id P-003 --reason why [--here]
  pending promote --id P-003 --task F3.2 [--here]   the work now has a task (removes the item's block)
  pending defer --id P-003 [--here]                  the person postponed it: the pending loop skips it until asked
                                         record from outside a running phase: commits and pushes to the base branch (or a records
                                         branch) from a temporary worktree; --here only writes this checkout
  pending merge                          solve a merge conflict of PENDING.md item by item
  profile impact --to <profile> [--source <path>]
                                         what changing the product type would touch (changes nothing)
  profile change --to <profile>          before the technical design: switch the type, its files and its tasks
  profile confirm                        the person confirmed the type when the definition closed
  profile migrate --to <profile> [--accept]
                                         after the design started: show the impact, and with --accept plan the migration as a phase
  profile switch --to <profile>          first task of a migration: switch the profile files
  plan add-phase --title t --exit e [--kind build] [--goal g] [--after F3]
  plan activate --phase F3 --branch b --owner o
  plan close --phase F3 --commit <verified commit> --gate "result"
  plan add-task --phase F3 --text "..." [--after F3.1,F3.2] [--analysis]
  plan task --task F3.2 --status todo|progress|done|dropped [--reason why]
                                         change the plan by command: every field written or the command refused; commit it with the work
  check                                  validate PLAN.md, PENDING.md, DEVIATIONS.md and .paws/*.json
  practices                              list the practices that apply (profile list plus docs/practices/)
  blocks                                 blocked phases, phases not fully integrated and the ones that can start
  install [--address <url>] [--accept-address] [--skills-dir <folder>]
                                         download PAWS (or bring it up to date) to this computer's own copy, at the latest released
                                         version, and write the starter skills; an address that differs from the one in use needs
                                         --accept-address after the person confirmed it
  where                                  print the PAWS folder that sync, status and init read
  notice                                 one line when a newer released version exists, once per version; nothing otherwise
  branches [--prune]                     list the phase, records and adoption branches the base branch already holds; --prune deletes them, local and remote
  deploy import --env staging|production --version v1.2.0 [--commit sha] [--at date] [--by name]   records a release made outside paws-publish (source external); never blocks it
  deploy unrecorded                      version tags of environments that deploy by tag with no release record (fetch the tags first)
  waves --phase <id>                     the open tasks of a phase grouped in waves: the tasks of a wave can run at the same time (up to agents.maxParallel)
  overlap [--files a,b]                  the files other phases have changed that this branch (or the files given) also changes; informs, never refuses
  worktree needed [--phase F3]           whether another phase is active in this folder, so the phase needs a worktree of its own
  worktree add --branch phase/F3-name [--path p]
                                         a worktree on a new branch from the base, next to the project folder
  integration-lock acquire|release --phase F3 [--agent a]
  promote --file <path> [--as-new] [--source <paws checkout>] [--slug name]
  friction add --phase F3 --title t --flow skill --step s --evidence e
                                         record what went wrong in docs/friction/F3.md (one file per phase)
  proposal add --title t --flow f --happened h --evidence e --change c [--seen n]
                                         record what this project learned about PAWS itself, in a fixed format (docs/method-proposals.md)
  proposal send --id MP-001 --repo owner/name [--yes] [--link n | --new]
                                         developer mode only: show the proposal, and with --yes open an issue of the PAWS repository
  proposal import --repo owner/name      in the PAWS repository: the open proposal issues become pending items
  extensions [--base <ref>]              the integration mode and the project reviewers and checks that apply to the changes
  play [--no-lan]                        start the local environment (environments.local.run) and print the addresses,
                                         also the one other devices on the same network can open; Ctrl+C stops it
`;

const dirOf = (args) => resolve(args.dir === true || !args.dir ? process.cwd() : args.dir);

function main(argv) {
  const [command, ...rest] = argv;
  const args = parseArgs(rest);
  switch (command) {
    case 'init': {
      if (!args.answers) throw new PawsError('init needs --answers <file.json>');
      const result = initProject({
        dir: dirOf(args),
        answers: readJson(resolve(args.answers)),
        withSpecKit: Boolean(args['with-speckit']),
        useGit: !args['no-git'],
      });
      console.log(`Created ${result.dir} (${result.files} managed files, profile ${result.setup.profile}).`);
      console.log(`Pending items for you: ${result.pendingItems.join(', ') || 'none'}`);
      console.log(result.speckit ? `Spec Kit installed (integration: ${result.speckit}).` : 'Spec Kit not installed (use --with-speckit).');
      return 0;
    }
    case 'setup': {
      if (!args.change) throw new PawsError('setup needs --change <id> --value <value>');
      const result = changeSetup({ dir: dirOf(args), id: args.change, value: String(args.value) });
      console.log(`Set ${result.id} = ${result.value}. Review: ${result.dependents.join(', ')}`);
      return 0;
    }
    case 'adopt': {
      const [action] = args._;
      if (action === 'survey') {
        const survey = surveyProject(dirOf(args));
        console.log(formatSurvey(survey));
        return survey.refusals.length ? 1 : 0;
      }
      if (action === 'apply') {
        if (!args.answers) throw new PawsError('adopt apply needs --answers <file.json>');
        const report = adoptProject({ dir: dirOf(args), answers: readJson(resolve(args.answers)) });
        console.log(formatAdoption(report));
        return report.checkErrors.length ? 1 : 0;
      }
      throw new PawsError('adopt needs a subcommand: survey or apply');
    }
    case 'user': {
      const [action] = args._;
      if (action === 'show') console.log(formatUserSettings(readUserSettings()));
      else if (action === 'init') {
        const result = initUserSettings();
        console.log(result.created ? `Created ${result.path}.` : `${result.path} already exists; nothing changed.`);
      } else if (action === 'set') {
        if (typeof args.key !== 'string' || typeof args.value !== 'string') throw new PawsError('user set needs --key <key> --value <value>');
        const result = writeUserSetting({ key: args.key, value: args.value });
        console.log(`Set ${result.key} = ${result.value} in ${result.path}.`);
      } else throw new PawsError('user needs a subcommand: show, init or set');
      return 0;
    }
    case 'sync': {
      if (args.pin) throw new PawsError('Pinning is no longer available (departures are only for practices): propose the change with `paws promote`, or take the core version with --discard');
      const plan = planSync({ dir: dirOf(args), source: args.source });
      console.log(formatPlan(plan));
      if (!args.apply) return 0;
      const { applied, unresolved } = applySync(plan, {
        discard: asList(args.discard),
        pin: asList(args.pin),
      });
      console.log(`Applied ${applied.length} change(s).`);
      if (unresolved.length) console.log(`Left untouched (decide with --discard, or propose the change with promote): ${unresolved.map((a) => a.path).join(', ')}`);
      return 0;
    }
    case 'status':
      console.log(formatStatus(projectStatus({ dir: dirOf(args), source: args.source })));
      return 0;
    case 'check': {
      const { errors, warnings, summary } = checkProject(dirOf(args));
      for (const w of warnings) console.log(`warning: ${w}`);
      for (const e of errors) console.log(`error: ${e}`);
      console.log(errors.length ? `FAIL: ${errors.length} error(s)` : `OK: ${summary.phases} phases, ${summary.tasks} tasks, ${summary.pending} pending items`);
      return errors.length ? 1 : 0;
    }
    case 'pending': {
      const [action] = args._;
      if (action === 'merge') {
        console.log(`Merged PENDING.md: ${mergePending({ dir: dirOf(args) }).items} items. Run check, then add it and finish the merge.`);
        return 0;
      }
      const { _, dir, here, 'note-file': noteFile, ...fields } = args;
      if (here !== undefined && here !== true) throw new PawsError('--here takes no value');
      if (noteFile !== undefined) {
        if (fields.note !== undefined || typeof noteFile !== 'string' || !existsSync(resolve(noteFile))) throw new PawsError('--note-file needs an existing file, and not together with --note');
        fields.note = readFileSync(resolve(noteFile), 'utf8').replace(/^\uFEFF/, '');
        if (fields.note.includes('\u0000')) throw new PawsError('--note-file must be saved as UTF-8');
      }
      if (_.length > 1) throw new PawsError(`Unexpected "${_.slice(1).join(' ')}": quote texts that have spaces`);
      console.log(formatRecord(recordPending({ ...fields, action, dir: dirOf(args), here: here === true })));
      return 0;
    }
    case 'profile': {
      const [action] = args._;
      const dir = dirOf(args);
      const NL = String.fromCharCode(10);
      const to = typeof args.to === 'string' ? args.to : undefined;
      const need = () => to ?? (() => { throw new PawsError('profile needs --to <profile>'); })();
      if (action === 'impact') console.log(formatImpact(profileImpact({ dir, to: need(), source: args.source })));
      else if (action === 'change') {
        const done = changeProfile({ dir, to: need(), source: args.source });
        console.log([`The type is now ${to}: ${done.applied.length} managed file(s) updated (this also brings the files to the installed PAWS version), ${done.droppedTasks.length} task(s) of the old type dropped and the new type's tasks added.`, ...(done.unresolved.length ? [`Left alone (edited locally): ${done.unresolved.map((u) => u.path).join(', ')}`] : []), 'Review the diff and commit it.'].join(NL));
      } else if (action === 'confirm') {
        const done = confirmProfile({ dir });
        console.log(`The type ${done.profile} is confirmed (${done.date}).`);
      } else if (action === 'migrate') {
        const done = migrateProfile({ dir, to: need(), source: args.source, accepted: args.accept === true });
        if (!done.phase) console.log([formatImpact(done.impact), '', 'Tell the person in terms of the product, with cost and risk. Only after they accept, run this command again with --accept.'].join(NL));
        else console.log(`The migration is planned as ${done.phase} with ${done.tasks} tasks. Nothing was changed yet: its first task switches the profile files.`);
      } else if (action === 'switch') {
        const done = switchProfile({ dir, to: need(), source: args.source });
        console.log(`The profile files are now those of ${to}: ${done.applied.length} managed file(s) updated (this also brings the files to the installed PAWS version).${done.unresolved.length ? ` Left alone (edited locally): ${done.unresolved.map((u) => u.path).join(', ')}` : ''}`);
      } else throw new PawsError('profile needs a subcommand: impact, change, confirm, migrate or switch');
      return 0;
    }
    case 'plan': {
      const [action] = args._;
      const { _, dir, ...fields } = args;
      if (_.length > 1) throw new PawsError(`Unexpected "${_.slice(1).join(' ')}": quote texts that have spaces`);
      console.log(planChange({ ...fields, action, dir: dirOf(args), text: fields.text }).message);
      return 0;
    }
    case 'friction': {
      const [action] = args._;
      if (action !== 'add') throw new PawsError('friction needs a subcommand: add');
      const made = addFriction({ dir: dirOf(args), phase: args.phase, title: args.title, flow: args.flow, step: args.step, evidence: args.evidence });
      console.log(`${made.id} recorded in ${made.path}. Commit it with the work it belongs to.`);
      return 0;
    }
    case 'proposal': {
      const [action] = args._;
      const dir = dirOf(args);
      const NL = String.fromCharCode(10);
      if (action === 'add') {
        const made = addProposal({ dir, title: args.title, flow: args.flow, happened: args.happened, evidence: args.evidence, change: args.change, seen: args.seen });
        console.log(`${made.id} recorded in docs/method-proposals.md. It stays in this project unless a developer of PAWS agrees to send it.`);
      } else if (action === 'send') {
        const done = sendProposal({ dir, id: args.id, repo: args.repo, confirmed: args.yes === true, link: args.link, create: args.new === true });
        if (done.shown) console.log([`This is what would be sent as an issue (${done.title}):`, '', done.body, '', 'Show it to the person; with their yes run the command again with --yes.'].join(NL));
        else if (done.similar) console.log([ 'Similar issues already exist:', ...done.similar.map((i) => `  #${i.number} ${i.title} (${i.state}) ${i.url}`), 'Add this sighting to one with --link <number>, or open a new issue with --new.'].join(NL));
        else console.log(`${done.linked ? 'Added to' : 'Opened'} ${done.issue}.`);
      } else if (action === 'import') {
        const done = importProposals({ dir, repo: args.repo });
        console.log(`${done.made.length} pending item(s) made from ${done.seen} open proposal issue(s)${done.made.length ? `: ${done.made.join(', ')}` : ''}.${done.failed.length ? ` Not imported: ${done.failed.join('; ')}.` : ''}`);
      } else throw new PawsError('proposal needs a subcommand: add, send or import');
      return 0;
    }
    case 'extensions':
      console.log(formatExtensions(applicableExtensions({ dir: dirOf(args), base: args.base })));
      return 0;
    case 'blocks': {
      const report = blocksReport(dirOf(args));
      console.log(formatBlocks(report));
      return report.errors.length ? 1 : 0;
    }
    case 'install': {
      const result = installSource({ address: typeof args.address === 'string' ? args.address : undefined, acceptAddress: Boolean(args['accept-address']) });
      const dirs = typeof args['skills-dir'] === 'string' ? [resolve(args['skills-dir'])] : userSkillsDirs();
      const starters = dirs.map((d) => writeStarterSkills(d, result.dir)).reduce((all, one) => ({ written: [...all.written, ...one.written], kept: [...all.kept, ...one.kept] }), { written: [], kept: [] });
      console.log(formatInstall(result, starters));
      return 0;
    }
    case 'where': {
      console.log(resolveSource({ source: args.source, lock: existsSync(resolve(dirOf(args), '.paws/lock.json')) ? readJson(resolve(dirOf(args), '.paws/lock.json')) : null }));
      return 0;
    }
    case 'notice': {
      const line = updateNotice({ dir: dirOf(args) });
      if (line) console.log(line);
      return 0;
    }
    case 'branches': {
      if (args.prune === true) console.log(formatBranches(pruneBranches(dirOf(args)), true));
      else console.log(formatBranches(branchReport(dirOf(args))));
      return 0;
    }
    case 'practices': {
      const dir = dirOf(args);
      const lockPath = resolve(dir, '.paws/lock.json');
      if (!existsSync(lockPath)) throw new PawsError(`${dir} is not a PAWS project (no .paws/lock.json)`);
      const active = activePractices(dir, readJson(lockPath).profile);
      console.log(formatPractices(active.items));
      for (const e of active.errors) console.log(`error: ${e}`);
      return active.errors.length ? 1 : 0;
    }
    case 'deploy': {
      const [action] = args._;
      if (action === 'unrecorded') {
        const { checked, found } = unrecordedTags({ dir: dirOf(args) });
        if (!checked.length) console.log('No environment deploys by tag (deploy.method ci-tag): tags say nothing about releases here.');
        else if (!found.length) console.log(`Every version tag of ${checked.join(' and ')} not below the last recorded release has its record (tags read from this clone: fetch them first).`);
        for (const f of found) console.log(`${f.version} (commit ${f.commit.slice(0, 12)}) looks released to ${f.env} outside PAWS: record it with paws deploy import --env ${f.env} --version ${f.version}`);
        return 0;
      }
      if (action !== 'import') throw new PawsError('deploy needs a subcommand: import or unrecorded');
      const str = (k) => (typeof args[k] === 'string' ? args[k] : undefined);
      const { record, warnings } = importRelease({ dir: dirOf(args), env: str('env'), version: str('version'), commit: str('commit'), at: str('at'), by: str('by') });
      console.log(`${record.id}: ${record.version} on ${record.env} recorded as an external release (commit ${record.commit.slice(0, 12)}${record.phases.length ? `, phases ${record.phases.join(', ')}` : ''}). Commit .paws/deployments.json.`);
      for (const w of warnings) console.log(`warning: ${w}`);
      return 0;
    }
    case 'waves': {
      console.log(formatWaves(phaseWaves({ dir: dirOf(args), phase: typeof args.phase === 'string' ? args.phase : undefined })));
      return 0;
    }
    case 'overlap': {
      const files = typeof args.files === 'string' ? asList(args.files) : undefined;
      console.log(formatOverlap(overlapReport({ dir: dirOf(args), files })));
      return 0;
    }
    case 'worktree': {
      const [action] = args._;
      if (action === 'needed') {
        const r = worktreeNeeded({ dir: dirOf(args), phase: typeof args.phase === 'string' ? args.phase : undefined });
        console.log(r.needed ? `A worktree is needed: another phase is active (${r.others.join(', ')}). Create one with paws worktree add --branch <phase branch>.` : 'No worktree needed: no other phase is active in this folder.');
      } else if (action === 'add') {
        const made = addWorktree({ dir: dirOf(args), branch: args.branch, path: typeof args.path === 'string' ? args.path : undefined });
        console.log(`Worktree for ${made.branch} at ${made.path}. Work there and run every command with --dir ${made.path}; remove it with git worktree remove when the phase is integrated.`);
      } else throw new PawsError('worktree needs a subcommand: needed or add');
      return 0;
    }
    case 'integration-lock': {
      const [action] = args._;
      if (action === 'acquire') console.log(`Lock held by ${acquireIntegrationLock({ dir: dirOf(args), phase: args.phase, agent: args.agent }).phase}`);
      else if (action === 'release') console.log(releaseIntegrationLock({ dir: dirOf(args), phase: args.phase }) ? 'Lock released.' : 'No lock held.');
      else throw new PawsError('integration-lock needs acquire or release');
      return 0;
    }
    case 'promote': {
      if (!args.file) throw new PawsError('promote needs --file <path>');
      const result = promoteFile({
        dir: dirOf(args),
        file: args.file,
        root: args.source ? resolve(args.source) : undefined,
        asNew: Boolean(args['as-new']),
        slug: args.slug,
      });
      console.log(`Created branch ${result.branch} in the PAWS repository with ${result.target}. Merge it through the PAWS reviews.`);
      return 0;
    }
    case 'play':
      startPlay({ dir: dirOf(args), lan: !args['no-lan'] }).catch((error) => {
        console.error(error instanceof PawsError ? `paws: ${error.message}` : error);
        process.exitCode = 2;
      });
      return 0;
    case undefined:
    case 'help':
    case '--help':
      console.log(HELP);
      return 0;
    default:
      throw new PawsError(`Unknown command "${command}". Run paws help.`);
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  if (error instanceof PawsError) {
    console.error(`paws: ${error.message}`);
    process.exitCode = 2;
  } else {
    throw error;
  }
}
