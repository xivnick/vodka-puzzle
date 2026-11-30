import { units } from './sudoku.js';

export const givens = [
  '000000000',
  '020000030',
  '009000800',
  '000208000',
  '000000000',
  '000409000',
  '001000900',
  '080000050',
  '000000000',
].join('');

// This puzzle has no arrows, so both ends of every row and column forbid monotone triples.
const edges = units.slice(0, 18).flatMap(unit => [unit.slice(0, 3), unit.slice(-3)]);

export function rossiniConflicts(values) {
  const conflicts = new Set();
  for (const edge of edges) {
    const [a, b, c] = edge.map(index => values[index]);
    if (!a || !b || !c) continue;
    if ((a < b && b < c) || (a > b && b > c)) {
      edge.forEach(index => conflicts.add(index));
    }
  }
  return conflicts;
}
