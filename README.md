# Which Agent Wins Here?

**Find out which coding agent is best at *your* repo.**

![A sample report comparing two stand-in agents over ten tasks](docs/report.png)

*Sample data from stand-in agents, not a result for any real product.*

Public benchmarks test someone else's code. This one takes changes your team already merged, asks each agent to make them again, and runs your own tests on the result.

## Use it

Inside your repo:

```sh
# 1. Find fair tasks. Runs your tests, no agents, no cost.
npx github:aadithya200718/which-agent-wins mine --test "npm test" --setup "npm ci"

# 2. See the plan. Add --yes to start. This spends your tokens.
npx github:aadithya200718/which-agent-wins run --agents claude,codex

# 3. Get the report.
npx github:aadithya200718/which-agent-wins report
```

## Agents

| Write | Runs |
|---|---|
| `claude`, `codex`, `gemini` | That command-line tool, which must be installed and signed in |
| `claude:model-name` | The same tool with a chosen model |
| `my-agent=any command` | Your own command. It gets the task on stdin and edits files in the current folder |

## What makes it fair

- **Tasks are checked first.** Your tests must fail without the real change and pass with it. Anything else is skipped.
- **The answer isn't in the history.** Each attempt starts from a fresh copy with a new git history.
- **Tests are hidden.** The real change's tests are added only after the agent finishes, replacing anything it wrote there.
- **Test settings are watched.** An agent that edits files such as `package.json` or `pytest.ini`, when the real change didn't, is flagged in the report.
- **Luck isn't a win.** No winner is named under five tasks or when the gap could easily be chance.

## Before you run it

- **Cost:** only Claude Code has a spending limit here (`--budget`, $2 per attempt by default). The others stop at the time limit.
- **Safety:** agents and tests run on your computer in temporary folders, which is not a sandbox. Use it on repos you trust.
- **Memory:** a model may have seen a public repo's changes in training. Private or recent changes give a fairer test.
- **Prompts:** the commit message is the task, so vague messages make vague tasks. Edit `.which-agent-wins/tasks.json` to improve them.
- **Status:** the full flow is tested with stand-in agents. The built-in commands were written against Claude Code 2.1.221, Codex 0.163.0 and Gemini CLI 0.63.0, but no paid runs have been made with them yet.

## Share your results

`report --share results.json` leaves out task titles and custom commands. It keeps the repo name, commit ids, agent names and scores. To add yours to the [public board](https://aadithya200718.github.io/which-agent-wins/), put the file in `docs/results/`, list it in `docs/results/index.json` and open a pull request.

## Development

```sh
npm test
npm start    # board at http://127.0.0.1:4173
```

MIT licensed.
