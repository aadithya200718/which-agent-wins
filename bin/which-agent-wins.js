#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { parseAgent } from '../src/agents.js';
import { attempt, verify } from '../src/bench.js';
import { candidates, git } from '../src/repo.js';
import { score, verdict } from '../docs/src/score.js';

const HELP = `which-agent-wins <command>

  mine    Find merged changes that make fair tasks. Runs your tests, no agents.
            --test <cmd>      Your test command (required)
            --setup <cmd>     Runs first in each fresh copy, e.g. "npm ci"
            --limit <n>       Tasks to keep (default: 5)
  run     Give each task to each agent. This spends your tokens.
            --agents <list>   claude, codex, gemini, claude:model, or name=command
                              Repeat the flag or separate names with commas
            --budget <usd>    Limit per attempt, claude only (default: 2)
            --yes             Start without showing the plan first
  report  Write report.html
            --share <file>    Also write results without task titles

  Shared: --timeout <minutes> per step (default: 15)

Files are kept in .which-agent-wins/`;

const load = async (path, hint) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(hint);
    throw error;
  }
};
const save = (path, data) => writeFile(path, JSON.stringify(data, null, 2));

async function mine(root, dir, v) {
  if (!v.test) throw new Error('Add your test command, for example --test "npm test".');
  const options = { test: v.test, setup: v.setup, timeout: +v.timeout };
  const pool = candidates(root);
  console.log(`${pool.length} merged changes touch both code and tests. Checking which are fair.`);
  const tasks = [];
  for (const task of pool) {
    if (tasks.length >= +v.limit) break;
    const problem = await verify(root, task, options);
    console.log(`  ${problem ? 'skip' : 'keep'}  ${task.id}  ${task.title}${problem ? ` (${problem})` : ''}`);
    if (!problem) tasks.push(task);
  }
  if (!tasks.length) throw new Error('No fair tasks found. Check that --test works in a fresh copy, or add --setup.');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, '.gitignore'), '*\n');
  await save(join(dir, 'tasks.json'), { ...options, tasks });
  console.log(`\nSaved ${tasks.length} tasks. Next: which-agent-wins run --agents claude,codex`);
}

async function bench(root, dir, v) {
  const plan = await load(join(dir, 'tasks.json'), 'No tasks yet. Start with: which-agent-wins mine --test "<command>"');
  if (!(+v.budget > 0)) throw new Error('--budget must be more than zero.');
  // A custom command may contain commas, so only plain lists are split.
  const specs = (v.agents || []).flatMap((s) => (s.includes('=') ? [s] : s.split(',').map((x) => x.trim()).filter(Boolean)));
  if (!specs.length) throw new Error('Choose agents, for example --agents claude,codex.');
  const agents = specs.map((s) => parseAgent(s, { test: plan.test, budget: +v.budget }));
  const total = agents.length * plan.tasks.length;
  if (!v.yes) {
    console.log(`This will start ${total} agent runs (${plan.tasks.length} tasks x ${agents.length} agents) and spend your tokens:\n`);
    agents.forEach((a) => console.log(`  ${a.name}: ${a.command}`));
    console.log(`\nOnly claude has a spending limit: $${+v.budget} per run. Each run stops after ${plan.timeout} minutes.`);
    console.log('Agents run on this computer, in temporary folders. Add --yes to start.');
    return;
  }
  const results = { repo: basename(root), date: new Date().toISOString().slice(0, 10), tasks: plan.tasks.map(({ id, title }) => ({ id, title })), attempts: [] };
  for (const task of plan.tasks) {
    for (const agent of agents) {
      const r = await attempt(root, task, agent, plan);
      results.attempts.push(r);
      console.log(`  [${results.attempts.length}/${total}] ${r.passed ? 'pass' : 'fail'}  ${agent.name}  ${task.title}${r.error ? ` (${r.error})` : ''}`);
      await save(join(dir, 'results.json'), results);
    }
  }
  print(results);
  console.log('\nNext: which-agent-wins report');
}

function print(results) {
  const rows = score(results.attempts);
  console.log(`\n${verdict(rows)}\n`);
  rows.forEach((r) => console.log(`  ${r.agent}: ${r.passed} of ${r.total}, typical time ${Math.round(r.seconds)}s${r.cost == null ? '' : `, $${r.cost.toFixed(2)}`}`));
}

async function report(dir, v) {
  const results = await load(join(dir, 'results.json'), 'No results yet. Start with: which-agent-wins run');
  const doc = (p) => readFile(new URL(`../docs/${p}`, import.meta.url), 'utf8');
  const [scoreJs, boardJs, css] = await Promise.all([doc('src/score.js'), doc('src/board.js'), doc('style.css')]);
  const script = `${scoreJs}\n${boardJs}`.replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const data = JSON.stringify(results).replace(/</g, '\\u003c');
  await writeFile(join(dir, 'report.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Which agent wins here?</title><style>${css}</style></head>
<body><main></main><script type="module">
${script}
document.querySelector('main').append(board(${data}));
</script></body></html>
`);
  print(results);
  console.log(`\nWrote ${join(dir, 'report.html')}`);
  if (v.share) {
    await save(v.share, {
      repo: results.repo, date: results.date, tasks: results.tasks.map(({ id }) => ({ id })),
      attempts: results.attempts.map(({ flagged, agent, ...a }) => ({ ...a, agent: agent.split('=')[0], ...(flagged && { flagged: flagged.map(() => 'hidden') }) })),
    });
    console.log(`Wrote ${v.share}. It holds the repo name, commit ids, agent names and scores.`);
  }
}

try {
  const { values: v, positionals: [command] } = parseArgs({
    allowPositionals: true,
    options: {
      test: { type: 'string' }, setup: { type: 'string' }, limit: { type: 'string', default: '5' }, timeout: { type: 'string', default: '15' },
      agents: { type: 'string', multiple: true }, budget: { type: 'string', default: '2' }, yes: { type: 'boolean', default: false },
      share: { type: 'string' }, help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (v.help || !['mine', 'run', 'report'].includes(command)) {
    console.log(HELP);
    process.exit(v.help ? 0 : 1);
  }
  if (!(+v.limit > 0) || !(+v.timeout > 0)) throw new Error('--limit and --timeout must be more than zero.');
  let root;
  try {
    root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim();
  } catch {
    throw new Error('Run this inside a git repo.');
  }
  const dir = join(root, '.which-agent-wins');
  if (command === 'mine') await mine(root, dir, v);
  if (command === 'run') await bench(root, dir, v);
  if (command === 'report') await report(dir, v);
} catch (error) {
  console.error(`which-agent-wins: ${error.message}`);
  process.exitCode = 1;
}
