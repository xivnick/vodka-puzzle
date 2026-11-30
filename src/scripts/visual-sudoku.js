import { writeNumber } from '../lib/number-notes.js';
import { units } from '../lib/sudoku.js';

function conflicts(values) {
  const bad = new Set();
  for (const unit of units) {
    for (const index of unit) {
      if (values[index] && unit.some(other => other !== index && values[other] === values[index])) {
        bad.add(index);
      }
    }
  }
  return bad;
}

export function initVisualSudoku(givens, { extraConflicts = () => [], enableRecords = false } = {}) {
  const $ = id => document.getElementById(id);
  const game = $('visualGame');
  const puzzleId = game.dataset.puzzleId;
  const storageKey = `puzzle-test:${puzzleId}`;
  const fixed = [...givens].map(Number);
  const cells = [...$('visualBoard').querySelectorAll('[data-cell]')];
  let values = fixed.slice(), selected = 0;
  let notes = Array.from({length:81}, () => []), notesMode = false;
  let complete = false;

  function state() {
    return { version: 1, puzzleId, values: [...values], notes: notes.map(note => [...note]) };
  }

  function persist() {
    try { localStorage.setItem(storageKey, JSON.stringify(state())); }
    catch { window.showToast('브라우저에 저장하지 못했습니다.'); }
  }

  function applyState(saved) {
    values = fixed.map((given, index) => {
      const value = saved.values?.[index];
      return given || (Number.isInteger(value) && value >= 0 && value <= 9 ? value : 0);
    });
    notes = fixed.map((given, index) => {
      const memo = saved.notes?.[index];
      if (given || !Array.isArray(memo)) return [];
      return [...new Set(memo.filter(n => Number.isInteger(n) && n >= 1 && n <= 9))];
    });
  }

  function checkComplete() {
    if (enableRecords && complete && window.puzzlePage?.published) {
      window.recordCompletion(puzzleId, state());
    }
  }

  function render() {
    const bad = conflicts(values);
    for (const index of extraConflicts(values)) bad.add(index);
    complete = bad.size === 0 && values.every(n => Number.isInteger(n) && n >= 1 && n <= 9);
    cells.forEach((cell, i) => {
      cell.classList.toggle('selected', !complete && i === selected);
      cell.classList.toggle('conflict', bad.has(i));
      cell.tabIndex = i === selected ? 0 : -1;
      cell.setAttribute('aria-pressed', String(i === selected));
      cell.setAttribute('aria-label', `${Math.floor(i / 9) + 1}행 ${i % 9 + 1}열, ${values[i] || '빈칸'}${fixed[i] ? ', 고정 숫자' : ''}${bad.has(i) ? ', 규칙 위반' : ''}${!values[i] && notes[i].length ? ', 메모 ' + notes[i].join(', ') : ''}`);
      cell.replaceChildren();
      if (values[i]) cell.textContent = values[i];
      else if (notes[i].length) {
        const box = document.createElement('span');
        box.className = 'notes';
        box.setAttribute('aria-hidden', 'true');
        for (let n = 1; n <= 9; n++) {
          const digit = document.createElement('span');
          digit.textContent = notes[i].includes(n) ? n : '';
          box.append(digit);
        }
        cell.append(box);
      }
    });
    $('visualComplete').hidden = !complete;
    checkComplete();
  }

  function select(index) {
    selected = index;
    render();
    cells[selected].focus({preventScroll:true});
  }

  function change(number) {
    if (fixed[selected]) return;
    if (notesMode && number) {
      if (values[selected]) return;
      notes[selected] = notes[selected].includes(number)
        ? notes[selected].filter(n => n !== number)
        : [...notes[selected], number].sort((a,b) => a-b);
    } else {
      writeNumber(values, notes, selected, number);
    }
    persist();
    render();
    cells[selected].focus({preventScroll:true});
  }

  function toggleNotes() {
    notesMode = !notesMode;
    $('visualNotes').setAttribute('aria-pressed', String(notesMode));
  }

  $('visualNotes').addEventListener('click', () => {
    toggleNotes();
    cells[selected].focus({preventScroll:true});
  });

  $('visualBoard').addEventListener('click', event => {
    const cell = event.target.closest('[data-cell]');
    if (cell) select(Number(cell.dataset.cell));
  });
  $('visualBoard').addEventListener('keydown', event => {
    if (/^[1-9]$/.test(event.key)) { event.preventDefault(); change(Number(event.key)); }
    else if (['Backspace', 'Delete', '0'].includes(event.key)) { event.preventDefault(); change(0); }
    else if (event.key.toLowerCase() === 'm') { event.preventDefault(); toggleNotes(); }
    else if (['Enter', ' '].includes(event.key)) { event.preventDefault(); select(selected); }
    else {
      const r = Math.floor(selected / 9), c = selected % 9;
      const next = {
        ArrowLeft: r * 9 + Math.max(0, c - 1), ArrowRight: r * 9 + Math.min(8, c + 1),
        ArrowUp: Math.max(0, r - 1) * 9 + c, ArrowDown: Math.min(8, r + 1) * 9 + c,
      }[event.key];
      if (next !== undefined) { event.preventDefault(); select(next); }
    }
  });
  $('visualNumbers').addEventListener('click', event => {
    const button = event.target.closest('[data-number]');
    if (button) change(Number(button.dataset.number));
  });
  $('visualErase').addEventListener('click', () => change(0));
  $('visualReset').addEventListener('click', () => {
    if (!values.some((n, i) => n !== fixed[i]) && !notes.some(a => a.length)) return;
    if (confirm('입력한 숫자와 메모를 모두 초기화할까요?')) {
      values = fixed.slice();
      notes = Array.from({length:81}, () => []);
      if (enableRecords && window.puzzlePage?.published) window.resetCompletion(puzzleId);
      persist();
      render();
    }
  });
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved?.puzzleId === puzzleId) applyState(saved);
  } catch {}

  if (enableRecords) {
    window.checkComplete = checkComplete;
    window.handleCloudSave = () => window.saveProgressCloud(puzzleId, state());
    window.handleCloudLoad = async () => {
      const owner = window.puzzleAccount?.user?.id;
      const before = JSON.stringify(state());
      const saved = await window.loadProgressCloud(puzzleId);
      if (saved == null || owner !== window.puzzleAccount?.user?.id || before !== JSON.stringify(state())) return;
      if (saved.version !== 1 || saved.puzzleId !== puzzleId
        || !Array.isArray(saved.values) || saved.values.length !== fixed.length
        || !Array.isArray(saved.notes) || saved.notes.length !== fixed.length) {
        window.showToast('이 문제에 맞는 저장 데이터가 아닙니다.');
        return;
      }
      if (!confirm('클라우드 기록으로 현재 진행 상황을 바꿀까요?')) return;
      applyState(saved);
      persist();
      render();
    };
  }
  render();
}
