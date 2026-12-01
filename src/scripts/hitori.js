import { EMPTY, ERASED, NOTE, isHitoriComplete } from '../lib/hitori.js';

const game = document.getElementById('hitoriGame');
const { puzzleId } = game.dataset;
const cells = [...game.querySelectorAll('[data-cell]')];
const notesToggle = document.getElementById('hitoriNotes');
const reset = document.getElementById('hitoriReset');
const completion = document.getElementById('hitoriComplete');

let board = Array(cells.length).fill(EMPTY);
let notesMode = false;

function render() {
  cells.forEach((cell, index) => {
    const erased = board[index] === ERASED;
    const noted = board[index] === NOTE;
    cell.classList.toggle('erased', erased);
    cell.classList.toggle('noted', noted);
    cell.setAttribute('aria-pressed', String(erased));
    const label = erased ? ', 지운 칸' : noted ? ', 남길 칸 메모' : '';
    cell.setAttribute('aria-label', cell.dataset.label + label);
  });
  reset.disabled = !board.some(Boolean);
  completion.hidden = !isHitoriComplete(board);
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
