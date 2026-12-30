import { applyTests, checkout, remove, touchedTestSetup } from './repo.js';
import { run } from './shell.js';

const minutes = (n) => n * 60000;

async function testIn(dir, { setup, test, timeout }) {
  if (setup) {
    const s = await run(setup, { cwd: dir, timeout: minutes(timeout) });
    if (!s.ok) return { ok: false, setupFailed: true, output: s.output };
  }
  return run(test, { cwd: dir, timeout: minutes(timeout) });
}

/** A task is fair only if its tests fail before the change and pass after it. */
export async function verify(repo, task, options) {
  const before = checkout(repo, task.parent);
  const after = checkout(repo, task.commit);
  try {
    applyTests(repo, task, before);
    const [b, a] = await Promise.all([testIn(before, options), testIn(after, options)]);
    if (b.setupFailed || a.setupFailed) return 'setup failed';
    if (!a.ok) return 'tests fail even with the real change';
    if (b.ok) return 'tests pass without the change';
    return null;
  } finally {
    remove(before);
    remove(after);
  }
}

export const promptFor = (task, test) => `Make this change in the current folder:

${task.prompt}

Hidden tests will check the behaviour. You can run the existing tests with: ${test}
Work only in this folder. Finish without asking questions.
`;

export async function attempt(repo, task, agent, options) {
  const dir = checkout(repo, task.parent);
  try {
    if (options.setup) {
      const s = await run(options.setup, { cwd: dir, timeout: minutes(options.timeout) });
      if (!s.ok) return { task: task.id, agent: agent.name, passed: false, error: 'setup failed', seconds: 0, cost: null };
    }
    const work = await run(agent.command, { cwd: dir, input: promptFor(task, options.test), timeout: minutes(options.timeout) });
    const flagged = touchedTestSetup(task, dir);
    applyTests(repo, task, dir);
    const result = await run(options.test, { cwd: dir, timeout: minutes(options.timeout) });
    return {
      task: task.id, agent: agent.name, passed: result.ok, seconds: +work.seconds.toFixed(1), cost: agent.cost(work.stdout),
      error: work.timedOut ? 'ran out of time' : work.code !== 0 ? `agent exited with code ${work.code}` : null,
      ...(flagged.length && { flagged }),
    };
  } finally {
    remove(dir);
  }
}
