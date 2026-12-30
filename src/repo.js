import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';

export const git = (cwd, args, options = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], ...options });

export const isTest = (p) => /(^|\/)(tests?|__tests__|specs?|e2e)\/|[._-](test|spec)\.[^/]+$|(^|\/)(test_[^/]+|conftest)\.py$|_test\.(go|py|rb)$/i.test(p);
const isCode = (p) => /\.(jsx?|tsx?|mjs|cjs|py|go|rs|rb|java|kt|cs|php|swift|c|cc|cpp|h|hpp|ex|exs|scala|vue|svelte)$/i.test(p) && !isTest(p);

/** Drops trailers and PR numbers, which name people or point at the answer. */
export const cleanMessage = (m) => m.replace(/^[A-Z][\w-]+-by:.*$/gim, '').replace(/\s*\(#\d+\)/g, '').trim();

/** Merged changes that touched both code and tests, newest first. */
export function candidates(repo, { scan = 400, maxFiles = 12 } = {}) {
  const hashes = git(repo, ['log', '--first-parent', `-${scan}`, '--format=%H']).trim().split('\n').filter(Boolean);
  const found = [];
  for (const hash of hashes) {
    const parents = git(repo, ['rev-list', '--parents', '-n', '1', hash]).trim().split(' ').slice(1);
    if (!parents.length) continue;
    const files = git(repo, ['diff', '--name-status', '--no-renames', '-z', parents[0], hash]).split('\0').filter(Boolean);
    const changes = [];
    for (let i = 0; i < files.length; i += 2) changes.push({ status: files[i], path: files[i + 1] });
    const tests = changes.filter((c) => isTest(c.path));
    if (changes.length > maxFiles || !tests.length || !changes.some((c) => isCode(c.path))) continue;
    // A merge commit's own message is usually "Merge pull request"; its branch tip or body says what it does.
    let message = git(repo, ['log', '-1', '--format=%B', hash]);
    if (parents.length > 1) message = message.split('\n').slice(1).join('\n').trim() || git(repo, ['log', '-1', '--format=%B', parents[1]]);
    message = cleanMessage(message);
    if (message.length < 15) continue;
    found.push({ id: hash.slice(0, 10), commit: hash, parent: parents[0], title: message.split('\n')[0].slice(0, 120), prompt: message, tests, changed: changes.map((c) => c.path) });
  }
  return found;
}

/** Writes one commit's files to a fresh folder with no link to the real history, so the answer is not in the git log. */
export function checkout(repo, commit) {
  const dir = mkdtempSync(join(tmpdir(), 'agent-bench-'));
  const env = { ...process.env, GIT_INDEX_FILE: join(dir, '.bench-index') };
  git(repo, ['read-tree', commit], { env });
  git(repo, ['checkout-index', '-a', '-f', `--prefix=${dir.split(sep).join('/')}/`], { env });
  rmSync(join(dir, '.bench-index'), { force: true });
  git(dir, ['init', '-q']);
  git(dir, ['add', '-A']);
  git(dir, ['-c', 'user.name=bench', '-c', 'user.email=bench@localhost', '-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '--allow-empty', '-m', 'start']);
  return dir;
}

/** Puts the real change's tests in place, replacing anything an agent wrote there. */
export function applyTests(repo, task, dir) {
  for (const { status, path } of task.tests) {
    const target = join(dir, path);
    if (status === 'D') rmSync(target, { force: true });
    else {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, git(repo, ['show', `${task.commit}:${path}`], { encoding: 'buffer' }));
    }
  }
}

const TEST_SETUP = /(^|\/)(package\.json|(jest|vitest|playwright|babel)\.config\.[^/]+|\.mocharc[^/]*|pytest\.ini|tox\.ini|setup\.cfg|pyproject\.toml|conftest\.py|Makefile)$/;

/** Files that decide how tests run, changed by the agent although the real change left them alone. */
export function touchedTestSetup(task, dir) {
  git(dir, ['add', '-A']);
  return git(dir, ['diff', '--cached', '--name-only', '-z']).split('\0').filter((p) => TEST_SETUP.test(p) && !task.changed.includes(p));
}

export function remove(dir) {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
