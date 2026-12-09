import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { PawsError, readJson } from './utilities.mjs';

/** Adapters that carry no useful address for another device: virtual machines, containers, VPNs and the like. */
const VIRTUAL = /virtual|vmware|vbox|hyper-v|vethernet|wsl|docker|loopback|bluetooth|tailscale|zerotier|vpn/i;

const privateRank = (address) => {
  if (address.startsWith('192.168.')) return 0;
  if (address.startsWith('10.')) return 1;
  const second = Number(address.split('.')[1]);
  if (address.startsWith('172.') && second >= 16 && second <= 31) return 2;
  return 3;
};

/** IPv4 addresses of this machine that another device on the same network could reach, best candidate first. */
export function lanAddresses(interfaces = networkInterfaces()) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces)) {
    if (VIRTUAL.test(name)) continue;
    for (const item of list ?? []) {
      if (item.family !== 'IPv4' && item.family !== 4) continue;
      if (item.internal || item.address.startsWith('169.254.')) continue;
      found.push(item.address);
    }
  }
  return [...new Set(found)].sort((a, b) => privateRank(a) - privateRank(b));
}

/** `{lan}` becomes the address other devices use; without one it stays `localhost`, so a command never keeps a raw placeholder. */
export const expand = (text, lan) => String(text).replaceAll('{lan}', lan ?? 'localhost');

/** The processes to start, from `environments.local.run` (a command string or a list of `{ name, command, port, lan }`). */
export function playPlan(run, lan) {
  if (!run) throw new PawsError('environments.local.run is missing: add the command that starts the project (see .paws/core/FORMATS.md section 7)');
  const items = typeof run === 'string' ? [{ name: 'app', command: run }] : run;
  return items.map((item, index) => ({
    name: item.name ?? `process-${index + 1}`,
    command: expand(item.command, lan),
    port: item.port ?? null,
    lan: item.lan === true,
  }));
}

function portOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host }, () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
    socket.setTimeout(1000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

export async function waitForPort(port, { timeoutMs = 120_000, intervalMs = 500 } = {}) {
  const limit = Date.now() + timeoutMs;
  while (Date.now() < limit) {
    if (await portOpen(port)) return true;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return false;
}

/** Ends a process and everything it started (a dev server usually spawns more processes). */
export function killTree(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
}

/**
 * Starts the local environment and keeps it running until `stop()` is called or the user presses Ctrl+C.
 * With `lan` (the default) the processes see the machine's network address through `{lan}` and the report lists
 * the address other devices on the same network can open.
 */
export async function startPlay({ dir, lan = true, address, log = console.log, signals = true } = {}) {
  const file = join(dir, '.paws/environments.json');
  if (!existsSync(file)) throw new PawsError(`${dir} has no .paws/environments.json`);
  const local = readJson(file).environments?.local ?? {};
  const ip = lan ? (address ?? lanAddresses()[0]) : undefined;
  if (lan && !ip) log('No network address found: the project starts for this machine only.');
  const plan = playPlan(local.run, ip);

  const children = [];
  const stop = () => {
    for (const child of children) killTree(child);
  };
  if (signals) {
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.on(signal, () => {
        stop();
        process.exit(0);
      });
    }
    process.on('exit', stop);
  }

  for (const item of plan) {
    log(`Starting ${item.name}: ${item.command}`);
    const child = spawn(item.command, { cwd: dir, shell: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    children.push(child);
    const prefix = (stream) => {
      let buffer = '';
      stream.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) if (line.trim()) log(`[${item.name}] ${line.replace(/\r$/, '')}`);
      });
    };
    prefix(child.stdout);
    prefix(child.stderr);
  }

  const urls = [];
  for (const item of plan) {
    if (item.port === null) continue;
    if (!(await waitForPort(item.port))) {
      stop();
      throw new PawsError(`${item.name} did not open port ${item.port} in time`);
    }
    if (item.lan) {
      urls.push({ name: item.name, local: `http://localhost:${item.port}`, network: ip ? `http://${ip}:${item.port}` : null });
    } else urls.push({ name: item.name, local: `http://localhost:${item.port}`, network: null });
  }

  log('');
  for (const url of urls) {
    log(`${url.name}: ${url.local}${url.network ? `   (other devices on the same network: ${url.network})` : ''}`);
  }
  if (urls.some((url) => url.network)) {
    log('If another device cannot connect, allow the program that runs the project through the firewall for private networks.');
  }
  log('Press Ctrl+C to stop.');
  return { urls, stop, children };
}
