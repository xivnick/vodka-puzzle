export const grid = [
  [6, 2, 1, 3, 8, 6, 4, 1],
  [4, 4, 3, 2, 3, 1, 6, 8],
  [5, 3, 5, 4, 1, 8, 5, 2],
  [8, 4, 7, 5, 6, 1, 2, 3],
  [7, 8, 2, 3, 4, 7, 1, 2],
  [1, 7, 8, 6, 5, 3, 8, 4],
  [6, 1, 4, 2, 2, 1, 3, 6],
  [2, 4, 2, 1, 3, 5, 1, 7],
];

export const EMPTY = 0;
export const ERASED = 1;
export const NOTE = 2;

function neighbors(index, rows, columns) {
  const column = index % columns;
  const result = [];
  if (index >= columns) result.push(index - columns);
  if (index < (rows - 1) * columns) result.push(index + columns);
  if (column > 0) result.push(index - 1);
  if (column < columns - 1) result.push(index + 1);
  return result;
}

function duplicateIndices(sums) {
  const counts = new Map();
  for (const sum of sums) counts.set(sum, (counts.get(sum) ?? 0) + 1);
  const duplicates = new Set();
  sums.forEach((sum, index) => {
    if (counts.get(sum) > 1) duplicates.add(index);
  });
  return duplicates;
}

export function inspectHitori(board, numbers = grid) {
  const rows = numbers.length;
  const columns = numbers[0].length;
  const rowSums = Array(rows).fill(0);
  const columnSums = Array(columns).fill(0);
  const adjacentErased = new Set();
  const regions = [];
  const visited = new Set();

  for (let index = 0; index < rows * columns; index++) {
    const row = Math.floor(index / columns);
    const column = index % columns;
    if (board[index] === ERASED) {
      for (const next of neighbors(index, rows, columns)) {
        if (board[next] === ERASED) {
          adjacentErased.add(index);
          break;
        }
      }
      continue;
    }

    rowSums[row] += numbers[row][column];
    columnSums[column] += numbers[row][column];
    if (visited.has(index)) continue;

    const region = [index];
    regions.push(region);
    visited.add(index);
    for (const cell of region) {
      for (const next of neighbors(cell, rows, columns)) {
        if (visited.has(next) || board[next] === ERASED) continue;
        visited.add(next);
        region.push(next);
      }
    }
  }

  const disconnected = new Set();
  if (regions.length > 1) {
    const largestSize = Math.max(...regions.map(region => region.length));
    const largestRegions = regions.filter(region => region.length === largestSize);
    for (const region of regions) {
      if (largestRegions.length === 1 && region === largestRegions[0]) continue;
      for (const index of region) disconnected.add(index);
    }
  }

  const duplicateRows = duplicateIndices(rowSums);
  const duplicateColumns = duplicateIndices(columnSums);
  const complete = regions.length === 1 && !adjacentErased.size && !duplicateRows.size && !duplicateColumns.size;
  return { adjacentErased, disconnected, duplicateRows, duplicateColumns, complete };
}
