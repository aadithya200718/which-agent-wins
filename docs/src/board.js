import { score, verdict } from './score.js';

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const time = (s) => (s == null ? 'n/a' : s < 90 ? `${Math.round(s)}s` : `${(s / 60).toFixed(1)} min`);

/** results: { repo, date, tasks: [{ id, title? }], attempts: [...] } */
export function board(results) {
  const rows = score(results.attempts);
  const lanes = rows.map((r) => {
    const runs = results.attempts.filter((a) => a.agent === r.agent);
    const cells = runs.map((a) => el('i', { className: a.passed ? 'pass' : 'fail', title: `${results.tasks.find((t) => t.id === a.task)?.title || a.task}: ${a.passed ? 'passed' : 'failed'}` }));
    return el('li', {},
      el('div', { className: 'who' }, el('strong', { textContent: r.agent }), el('span', { textContent: `${r.passed} of ${r.total}` })),
      el('div', { className: 'lane', ariaHidden: 'true' }, ...cells),
      el('p', { textContent: [`Typical time ${time(r.seconds)}`, r.cost == null ? 'cost not reported' : `cost $${r.cost.toFixed(2)}`, r.errors && `${r.errors} stopped early`, r.flagged && `${r.flagged} changed test settings`].filter(Boolean).join(', ') }));
  });
  const titled = results.tasks.filter((t) => t.title);
  const table = titled.length ? el('details', {}, el('summary', { textContent: 'Every task' }), el('div', { className: 'scroll' }, el('table', {},
    el('thead', {}, el('tr', {}, el('th', { textContent: 'Task' }), ...rows.map((r) => el('th', { textContent: r.agent })))),
    el('tbody', {}, ...titled.map((t) => el('tr', {}, el('td', { textContent: t.title }), ...rows.map((r) => {
      const runs = results.attempts.filter((a) => a.task === t.id && a.agent === r.agent);
      return el('td', { textContent: runs.length ? runs.map((a) => (a.passed ? 'Pass' : 'Fail')).join(', ') : 'Not run' });
    }))))))) : '';
  return el('article', {}, el('h2', { textContent: verdict(rows) }), el('p', { className: 'meta', textContent: `${results.repo}, ${results.tasks.length} tasks, ${results.date}` }), el('ol', { className: 'lanes' }, ...lanes), table);
}
