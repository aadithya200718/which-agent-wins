import { spawn, spawnSync } from 'node:child_process';

function killTree(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch { /* already gone */ }
  }
}

/** Runs a shell command, feeds it stdin, and stops it and its children at the time limit. Keeps the last 200 kB of output. */
export function run(command, { cwd, input = '', timeout = 600000, env } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, { cwd, shell: true, windowsHide: true, detached: process.platform !== 'win32', env: { ...process.env, ...env } });
    let output = '';
    let stdout = '';
    let timedOut = false;
    const keep = (s, d) => (s + d).slice(-200000);
    child.stdout.on('data', (d) => { output = keep(output, d); stdout = keep(stdout, d); });
    child.stderr.on('data', (d) => { output = keep(output, d); });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeout);
    const finish = (code) => {
      clearTimeout(timer);
      resolve({ code: timedOut ? -1 : code, ok: code === 0 && !timedOut, timedOut, seconds: (Date.now() - started) / 1000, output, stdout });
    };
    child.on('error', () => finish(-1));
    child.on('close', finish);
  });
}
