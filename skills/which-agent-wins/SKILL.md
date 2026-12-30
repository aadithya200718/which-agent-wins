---
name: which-agent-wins
description: Compare coding agents on the user's own repo by replaying merged changes and running the repo's tests. Use when the user asks which agent or model is best for their project, or wants to test a new model on their code.
---

# Which Agent Wins

1. Find the repo's test command, and its install command if tests need one.
2. Run `npx github:aadithya200718/which-agent-wins mine --test "<test>" --setup "<install>"`. This runs tests only and costs nothing.
3. Run `npx github:aadithya200718/which-agent-wins run --agents claude,codex` without `--yes`. Show the user the plan it prints.
4. Add `--yes` only after the user agrees. It spends their tokens.
5. Run `npx github:aadithya200718/which-agent-wins report` and give the verdict as written. If it says "too close to call" or "too few tasks", do not name a winner.
