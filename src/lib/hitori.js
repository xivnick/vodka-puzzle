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

export function isHitoriComplete(board, numbers = grid) {
  const rows = numbers.length;
  const columns = numbers[0].length;
  const rowSums = Array(rows).fill(0);
  const columnSums = Array(columns).fill(0);
  let firstRemaining = -1;
  let remaining = 0;

  for (let index = 0; index < rows * columns; index++) {
    const row = Math.floor(index / columns);
    const column = index % columns;
    if (board[index] === ERASED) {
      if (column + 1 < columns && board[index + 1] === ERASED) return false;
      if (row + 1 < rows && board[index + columns] === ERASED) return false;
      continue;
    }

    rowSums[row] += numbers[row][column];
    columnSums[column] += numbers[row][column];
    if (firstRemaining === -1) firstRemaining = index;
    remaining++;
  }

  if (!remaining || new Set(rowSums).size !== rows || new Set(columnSums).size !== columns) return false;

  const connected = [firstRemaining];
  const visited = new Set(connected);
  for (const index of connected) {
    for (const next of neighbors(index, rows, columns)) {
      if (visited.has(next) || board[next] === ERASED) continue;
      visited.add(next);
      connected.push(next);
    }
  }
  return visited.size === remaining;
}
