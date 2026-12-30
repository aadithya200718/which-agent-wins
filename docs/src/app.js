import { board } from './board.js';

const list = document.getElementById('boards');
const status = document.getElementById('status');

document.getElementById('file').onchange = async (e) => {
  const [file] = e.target.files;
  if (!file) return;
  try {
    list.replaceChildren(board(JSON.parse(await file.text())));
    status.textContent = '';
  } catch {
    status.textContent = 'That is not a results file. Choose results.json from a run.';
  }
};
try {
  const names = await (await fetch('results/index.json')).json();
  const all = await Promise.all(names.map(async (n) => (await fetch(`results/${encodeURIComponent(n)}`)).json()));
  list.replaceChildren(...all.map(board));
  if (!all.length) status.textContent = 'No shared results yet. Run it on your repo and send the first one.';
} catch {
  status.textContent = 'Shared results could not be loaded. You can still open a file of your own.';
}
