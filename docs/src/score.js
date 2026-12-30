const median = (list) => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function score(attempts) {
  const agents = new Map();
  for (const a of attempts) {
    if (!agents.has(a.agent)) agents.set(a.agent, []);
    agents.get(a.agent).push(a);
  }
  return [...agents].map(([agent, runs]) => {
    const costs = runs.map((r) => r.cost).filter((c) => typeof c === 'number');
    return {
      agent,
      passed: runs.filter((r) => r.passed).length,
      total: runs.length,
      seconds: median(runs.map((r) => r.seconds)),
      cost: costs.length === runs.length ? costs.reduce((a, b) => a + b, 0) : null,
      errors: runs.filter((r) => r.error).length,
      flagged: runs.filter((r) => r.flagged?.length).length,
    };
  }).sort((a, b) => b.passed / b.total - a.passed / a.total || a.seconds - b.seconds);
}

/** Small samples swing by luck. Name a winner only with a real gap over enough attempts. */
export function verdict(rows) {
  if (!rows.length) return 'No results yet';
  if (rows.length === 1) return `${rows[0].agent} passed ${rows[0].passed} of ${rows[0].total}`;
  const [a, b] = rows;
  if (Math.min(a.total, b.total) < 5) return 'Too few tasks to call it';
  const p = (a.passed + b.passed) / (a.total + b.total);
  const error = Math.sqrt(p * (1 - p) * (1 / a.total + 1 / b.total));
  const gap = a.passed / a.total - b.passed / b.total;
  return error && gap / error > 1.64 ? `${a.agent} wins` : 'Too close to call';
}
