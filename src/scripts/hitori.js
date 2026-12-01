import { grid, EMPTY, ERASED, NOTE, inspectHitori } from '../lib/hitori.js';

const game = document.getElementById('hitoriGame');
const { puzzleId } = game.dataset;
const cells = [...game.querySelectorAll('[data-cell]')];
const notesToggle = document.getElementById('hitoriNotes');
const reset = document.getElementById('hitoriReset');
const completion = document.getElementById('hitoriComplete');
const feedback = document.getElementById('hitoriFeedback');
const columns = grid[0].length;

let board = Array(cells.length).fill(EMPTY);
let notesMode = false;

function render() {
  const { adjacentErased, disconnected, duplicateRows, duplicateColumns, complete } = inspectHitori(board);
  cells.forEach((cell, index) => {
    const erased = board[index] === ERASED;
    const noted = board[index] === NOTE;
    const row = Math.floor(index / columns);
    const column = index % columns;
    cell.classList.toggle('erased', erased);
    cell.classList.toggle('noted', noted);
    cell.classList.toggle('adjacent', adjacentErased.has(index));
    cell.classList.toggle('disconnected', disconnected.has(index));
    cell.classList.toggle('duplicate-row', duplicateRows.has(row));
    cell.classList.toggle('duplicate-column', duplicateColumns.has(column));
    cell.setAttribute('aria-pressed', String(erased));
    const labels = [cell.dataset.label];
    if (erased) labels.push('지운 칸');
    if (noted) labels.push('남길 칸 메모');
    if (adjacentErased.has(index)) labels.push('지운 칸 인접');
    if (disconnected.has(index)) labels.push('연결이 끊긴 영역');
    if (duplicateRows.has(row)) labels.push('행의 합 중복');
    if (duplicateColumns.has(column)) labels.push('열의 합 중복');
    cell.setAttribute('aria-label', labels.join(', '));
  });
  const messages = [];
  if (adjacentErased.size) messages.push('지운 칸끼리 맞닿아 있습니다.');
  if (disconnected.size) messages.push('남은 칸이 나뉘어 있습니다.');
  if (duplicateRows.size && duplicateColumns.size) messages.push('오른쪽과 아래에 합이 같은 행과 열을 표시했습니다.');
  else if (duplicateRows.size) messages.push('오른쪽에 합이 같은 행을 표시했습니다.');
  else if (duplicateColumns.size) messages.push('아래에 합이 같은 열을 표시했습니다.');
  const message = messages.join(' ');
  if (feedback.textContent !== message) feedback.textContent = message;
  reset.disabled = !board.some(Boolean);
  completion.hidden = !complete;
}

function persist() {
  try { window.saveLocalState(puzzleId, { version: 1, board }); }
  catch { window.showToast('브라우저에 저장하지 못했습니다.'); }
}

function toggleNotes() {
  notesMode = !notesMode;
  notesToggle.setAttribute('aria-pressed', String(notesMode));
}

notesToggle.addEventListener('click', toggleNotes);
game.addEventListener('keydown', event => {
  if (event.key.toLowerCase() === 'm' && !event.isComposing && !event.repeat
    && !event.altKey && !event.ctrlKey && !event.metaKey) toggleNotes();
});

cells.forEach((cell, index) => {
  cell.addEventListener('click', () => {
    const mark = notesMode ? NOTE : ERASED;
    board[index] = board[index] === mark ? EMPTY : mark;
    persist();
    render();
  });
});

reset.addEventListener('click', () => {
  if (!confirm('지운 칸과 메모를 모두 초기화할까요?')) return;
  board.fill(EMPTY);
  persist();
  render();
});

function restore() {
  try {
    const saved = window.loadLocalState(puzzleId);
    if (saved?.version === 1 && Array.isArray(saved.board) && saved.board.length === cells.length) {
      board = saved.board.map(mark => mark === ERASED || mark === NOTE ? mark : EMPTY);
    }
  } catch {}
  render();
}

window.startLocalPuzzle(puzzleId, restore, restore);
