import { grid, EMPTY, ERASED, NOTE, inspectHitori } from '../lib/hitori.js';

const game = document.getElementById('hitoriGame');
const { puzzleId } = game.dataset;
const cells = [...game.querySelectorAll('[data-cell]')];
const notesToggle = document.getElementById('hitoriNotes');
const reset = document.getElementById('hitoriReset');
const completion = document.getElementById('hitoriComplete');
const columns = grid[0].length;

let board = Array(cells.length).fill(EMPTY);
let notesMode = false;
let complete = false;

function state() {
  return { version: 1, board: [...board] };
}

function checkComplete() {
  if (complete && window.puzzlePage?.published) window.recordCompletion(puzzleId, state());
}

function render() {
  const { adjacentErased, disconnected, duplicateRows, duplicateColumns, complete: solved } = inspectHitori(board);
  complete = solved;
  cells.forEach((cell, index) => {
    const erased = board[index] === ERASED;
    const noted = board[index] === NOTE;
    const row = Math.floor(index / columns);
    const column = index % columns;
    const duplicateRow = duplicateRows.has(row);
    const duplicateColumn = duplicateColumns.has(column);
    cell.classList.toggle('erased', erased);
    cell.classList.toggle('noted', noted);
    cell.classList.toggle('adjacent', adjacentErased.has(index));
    cell.classList.toggle('disconnected', disconnected.has(index));
    cell.classList.toggle('duplicate-row', duplicateRow);
    cell.classList.toggle('duplicate-column', duplicateColumn);
    cell.setAttribute('aria-pressed', String(erased));
    const labels = [cell.dataset.label];
    if (erased) labels.push('지운 칸');
    if (noted) labels.push('남길 칸 메모');
    if (adjacentErased.has(index)) labels.push('지운 칸 인접');
    if (disconnected.has(index)) labels.push('연결이 끊긴 영역');
    labels.push(duplicateRow ? '행에 같은 숫자가 남아 있음' : '행의 숫자 중복 없음');
    labels.push(duplicateColumn ? '열에 같은 숫자가 남아 있음' : '열의 숫자 중복 없음');
    cell.setAttribute('aria-label', labels.join(', '));
  });
  reset.disabled = !board.some(Boolean);
  completion.hidden = !complete;
  checkComplete();
}

function persist() {
  try { window.saveLocalState(puzzleId, state()); }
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
  if (window.puzzlePage?.published) window.resetCompletion(puzzleId);
  persist();
  render();
});

function parseBoard(saved) {
  if (saved?.version !== 1 || !Array.isArray(saved.board) || saved.board.length !== cells.length) return null;
  return saved.board.map(mark => mark === ERASED || mark === NOTE ? mark : EMPTY);
}

function restore() {
  try {
    const restored = parseBoard(window.loadLocalState(puzzleId));
    if (restored) board = restored;
  } catch {}
  render();
}

window.checkComplete = checkComplete;
window.handleCloudSave = () => window.saveProgressCloud(puzzleId, state());
window.handleCloudLoad = async () => {
  const owner = window.puzzleAccount?.user?.id;
  const before = JSON.stringify(board);
  const saved = await window.loadProgressCloud(puzzleId);
  if (saved == null || owner !== window.puzzleAccount?.user?.id || before !== JSON.stringify(board)) return;
  const restored = parseBoard(saved);
  if (!restored) {
    window.showToast('이 문제에 맞는 저장 데이터가 아닙니다.');
    return;
  }
  if (!confirm('클라우드 기록으로 현재 진행 상황을 바꿀까요?')) return;
  board = restored;
  persist();
  render();
};

window.startLocalPuzzle(puzzleId, restore, restore);
