import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { score, verdict } from '../docs/src/score.js';
import { parseAgent } from '../src/agents.js';
import { candidates, checkout, cleanMessage, git, remove } from '../src/repo.js';
import { run } from '../src/shell.js';

const bin = fileURLToPath(new URL('../bin/which-agent-wins.js', import.meta.url));

function sampleRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'wins-repo-'));
  const g = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'ignore' });
  const write = (p, s) => { mkdirSync(join(dir, p, '..'), { recursive: true }); writeFileSync(join(dir, p), s); };
  const commit = (m) => { g('add', '-A'); g('-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', m); };
  g('init', '-q');
  write('math.cjs', 'exports.add = (a, b) => a + b;\n');
  write('test/run.cjs', "require('assert').equal(require('../math.cjs').add(1, 2), 3);\n");
  commit('Start the project');
  write('math.cjs', 'exports.add = (a, b) => a + b;\nexports.double = (a) => a * 2;\n');
  write('test/run.cjs', "const m = require('../math.cjs');\nrequire('assert').equal(m.double(4), 8);\n");
  commit('Add a double function to math.cjs (#12)\n\nCo-authored-by: Someone <a@b.c>');
  write('math.cjs', 'exports.add = (a, b) => b + a;\nexports.double = (a) => a * 2;\n');
  write('test/run.cjs', "const m = require('../math.cjs');\nrequire('assert').equal(m.double(5), 10);\n");
  commit('Reorder the addition in math.cjs');
  return dir;
}

test('finds tasks and strips hints from the prompt', () => {
  const found = candidates(sampleRepo());
  assert.equal(found.length, 2);
  assert.equal(found[1].prompt, 'Add a double function to math.cjs');
  assert.equal(cleanMessage('Fix it (#3)\n\nSigned-off-by: A'), 'Fix it');
});

test('a working copy holds no trace of the real history', () => {
  const repo = sampleRepo();
  const [task] = candidates(repo);
  const dir = checkout(repo, task.parent);
  assert.equal(git(dir, ['log', '--format=%s']).trim(), 'start');
  assert.throws(() => git(dir, ['cat-file', '-e', task.commit]));
  assert.equal(git(repo, ['status', '--porcelain']), '');
  remove(dir);
});

test('mine, run and report, end to end with stand-in agents', () => {
  const repo = sampleRepo();
  writeFileSync(join(repo, '..', 'solver.cjs'), "require('fs').appendFileSync('math.cjs', 'exports.double = (a) => a * 2;\\n');");
  const cli = (...args) => spawnSync(process.execPath, [bin, ...args], { cwd: repo, encoding: 'utf8' });
  const mined = cli('mine', '--test', 'node test/run.cjs');
  assert.match(mined.stdout, /skip .*Reorder.*pass without the change/);
  assert.match(mined.stdout, /keep .*Add a double/);
  const agents = ['--agents', `good=node "${join(repo, '..', 'solver.cjs')}"`, '--agents', 'lazy=node -e 0'];
  assert.match(cli('run', ...agents).stdout, /Add --yes to start/);
  assert.match(cli('run', ...agents, '--yes').stdout, /Too few tasks to call it/);
  const results = JSON.parse(readFileSync(join(repo, '.which-agent-wins', 'results.json')));
  assert.deepEqual(results.attempts.map((a) => [a.agent, a.passed]), [['good', true], ['lazy', false]]);
  const shared = join(repo, '.which-agent-wins', 's.json');
  assert.equal(cli('report', '--share', shared).status, 0);
  assert.doesNotMatch(readFileSync(shared, 'utf8'), /double/);
  assert.equal(git(repo, ['status', '--porcelain']), '');
});

test('a run that hangs is stopped', async () => {
  const r = await run('node -e "setInterval(()=>{},1000)"', { timeout: 700 });
  assert.ok(r.timedOut && !r.ok && r.seconds < 6);
});

test('verdicts need a real gap', () => {
  const runs = (agent, passed, total) => Array.from({ length: total }, (_, i) => ({ agent, passed: i < passed, seconds: 1, cost: null }));
  const call = (...a) => verdict(score(a.flat()));
  assert.equal(call(runs('a', 3, 3), runs('b', 0, 3)), 'Too few tasks to call it');
  assert.equal(call(runs('a', 6, 10), runs('b', 5, 10)), 'Too close to call');
  assert.equal(call(runs('a', 9, 10), runs('b', 2, 10)), 'a wins');
});

test('agent names and models are checked before reaching a shell', () => {
  const o = { test: 'npm test', budget: 1 };
  assert.match(parseAgent('claude:some-model', o).command, /^claude --model some-model -p/);
  assert.match(parseAgent('codex:m', o).command, /^codex exec --model m/);
  assert.throws(() => parseAgent('claude:x; rm -rf /', o));
  assert.throws(() => parseAgent('claude', { ...o, test: 'echo "$HOME"' }));
});
