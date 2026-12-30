// Each agent reads the task from stdin and may edit files in its working folder.

const lastJson = (s) => {
  try {
    return JSON.parse(s.slice(s.indexOf('{')));
  } catch {
    return null;
  }
};

export const AGENTS = {
  claude: {
    command: ({ budget, test }) => `claude -p --output-format json --no-session-persistence --permission-mode acceptEdits --max-budget-usd ${budget} --allowedTools "Bash(${test})"`,
    cost: (out) => lastJson(out)?.total_cost_usd ?? null,
  },
  codex: { command: () => 'codex exec --sandbox workspace-write -', cost: () => null },
  gemini: { command: () => 'gemini --approval-mode auto_edit --skip-trust -p "Complete the task above."', cost: () => null },
};

/** "claude", "claude:model-name", or "my-name=any shell command". */
export function parseAgent(spec, options) {
  const custom = spec.match(/^([\w.-]+)=(.+)$/s);
  if (custom) return { name: custom[1], command: custom[2], cost: () => null };
  const [name, model] = spec.split(/:(.*)/s);
  const agent = AGENTS[name];
  if (!agent) throw new Error(`Unknown agent "${name}". Use ${Object.keys(AGENTS).join(', ')}, or name=command.`);
  if (model && !/^[\w./:[\]-]+$/.test(model)) throw new Error(`"${model}" is not a valid model name.`);
  if (/["`$\\%!]/.test(options.test) && name === 'claude') throw new Error('The test command has characters that cannot be passed to claude safely. Put it in a script and use that.');
  const command = agent.command(options);
  return { name: spec, command: model ? command.replace(/^(\w+( exec)?)/, `$1 --model ${model}`) : command, cost: agent.cost };
}
