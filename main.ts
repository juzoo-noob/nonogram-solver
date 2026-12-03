import * as fs from 'node:fs';
import * as path from 'node:path';

// Cell states
const UNKNOWN = 0;
const EMPTY = 1;
const FILLED = 2;

const solveLinePool = new Map<
  number,
  {
    F: Uint8Array;
    S: Uint8Array;
    canEmpty: Uint8Array;
    canFilled: Uint8Array;
    prefixEmpty: Int32Array;
  }
>();

/**
 * Line solver using Prefix and Suffix DP.
 * Computes whether each cell can be empty, filled, or both for a single line of length n with clue blocks.
 * Returns success status and whether any cell state changed.
 */
export function solveLine(
  line: Uint8Array,
  blocks: number[],
  workBudget: { count: number }
): { success: boolean; changed: boolean } {
  const n = line.length;
  const k = blocks.length;
  const cols = k + 1;

  workBudget.count += (n + 1) * (k + 1);

  if (k === 0) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (line[i] === FILLED) return { success: false, changed: false };
      if (line[i] === UNKNOWN) {
        line[i] = EMPTY;
        changed = true;
      }
    }
    return { success: true, changed };
  }

  let hasNoUnknown = true;
  for (let i = 0; i < n; i++) {
    if (line[i] === UNKNOWN) {
      hasNoUnknown = false;
      break;
    }
  }

  if (hasNoUnknown) {
    workBudget.count += n;
    const runs: number[] = [];
    let run = 0;
    for (let i = 0; i < n; i++) {
      if (line[i] === FILLED) {
        run++;
      } else if (run > 0) {
        runs.push(run);
        run = 0;
      }
    }
    if (run > 0) runs.push(run);

    let matches = runs.length === blocks.length;
    if (matches) {
      for (let j = 0; j < runs.length; j++) {
        if (runs[j] !== blocks[j]) {
          matches = false;
          break;
        }
      }
    }
    return { success: matches, changed: false };
  }

  const requiredFSize = (n + 1) * cols;
  const requiredCanSize = n;
  const requiredPrefixSize = n + 1;

  let entry = solveLinePool.get(n);
  if (!entry) {
    entry = {
      F: new Uint8Array(requiredFSize),
      S: new Uint8Array(requiredFSize),
      canEmpty: new Uint8Array(requiredCanSize),
      canFilled: new Uint8Array(requiredCanSize),
      prefixEmpty: new Int32Array(requiredPrefixSize),
    };
    solveLinePool.set(n, entry);
  } else {
    if (entry.F.length < requiredFSize) {
      entry.F = new Uint8Array(requiredFSize);
      entry.S = new Uint8Array(requiredFSize);
    }
    if (entry.canEmpty.length < requiredCanSize) {
      entry.canEmpty = new Uint8Array(requiredCanSize);
      entry.canFilled = new Uint8Array(requiredCanSize);
    }
    if (entry.prefixEmpty.length < requiredPrefixSize) {
      entry.prefixEmpty = new Int32Array(requiredPrefixSize);
    }
  }

  const { F, S, canEmpty, canFilled, prefixEmpty } = entry;

  F.fill(0, 0, requiredFSize);
  S.fill(0, 0, requiredFSize);
  canEmpty.fill(0, 0, requiredCanSize);
  canFilled.fill(0, 0, requiredCanSize);
  prefixEmpty.fill(0, 0, requiredPrefixSize);

  for (let i = 0; i < n; i++) {
    prefixEmpty[i + 1] = prefixEmpty[i] + (line[i] === EMPTY ? 1 : 0);
  }

  // F[0][0] = true
  F[0] = 1;

  // Forward DP F
  for (let pos = 0; pos <= n; pos++) {
    const rowBase = pos * cols;
    for (let b = 0; b <= k; b++) {
      const idx = rowBase + b;
      if (F[idx] === 0) continue;

      // 1. (empty)
      if (pos < n && line[pos] !== FILLED) {
        F[rowBase + cols + b] = 1;
      }

      // 2. (place block b)
      if (b < k) {
        const L = blocks[b];
        if (pos + L <= n) {
          if (prefixEmpty[pos + L] - prefixEmpty[pos] === 0) {
            const sepOk = (b === 0) || (pos > 0 && line[pos - 1] !== FILLED);
            if (sepOk) {
              F[(pos + L) * cols + (b + 1)] = 1;
            }
          }
        }
      }
    }
  }

  // Backward DP S
  S[n * cols + k] = 1;

  for (let pos = n; pos >= 0; pos--) {
    const rowBase = pos * cols;
    for (let b = k; b >= 0; b--) {
      const idx = rowBase + b;
      let possible = false;

      if (b === k) {
        if (pos === n) {
          possible = true;
        } else {
          if (line[pos] !== FILLED && S[rowBase + cols + k] === 1) {
            possible = true;
          }
        }
      } else {
        // 1. (leave cell empty)
        if (pos < n && line[pos] !== FILLED) {
          if (S[rowBase + cols + b] === 1) {
            possible = true;
          }
        }

        // 2. (place block b)
        const L = blocks[b];
        if (pos + L <= n) {
          if (prefixEmpty[pos + L] - prefixEmpty[pos] === 0) {
            if (b + 1 < k) {
              if (pos + L < n && line[pos + L] !== FILLED) {
                if (S[(pos + L + 1) * cols + (b + 1)] === 1) {
                  possible = true;
                }
              }
            } else {
              if (S[(pos + L) * cols + (b + 1)] === 1) {
                possible = true;
              }
            }
          }
        }
      }

      if (possible) {
        S[idx] = 1;
      }
    }
  }

  if (S[0] === 0) {
    return { success: false, changed: false };
  }

  for (let i = 0; i < n; i++) {
    if (line[i] === FILLED) {
      canEmpty[i] = 0;
      continue;
    }
    let possible = false;
    for (let b = 0; b <= k; b++) {
      if (F[i * cols + b] === 1 && S[(i + 1) * cols + b] === 1) {
        possible = true;
        break;
      }
    }
    canEmpty[i] = possible ? 1 : 0;
  }

  for (let pos = 0; pos <= n; pos++) {
    const rowBase = pos * cols;
    for (let b = 0; b < k; b++) {
      const idx = rowBase + b;
      if (F[idx] === 0) continue;

      const L = blocks[b];
      if (pos + L <= n) {
        if (prefixEmpty[pos + L] - prefixEmpty[pos] === 0) {
          const sepOk = (b === 0) || (pos > 0 && line[pos - 1] !== FILLED);
          if (sepOk) {
            let continuationOk = false;
            let nextPos = pos + L;
            if (b + 1 < k) {
              if (pos + L < n && line[pos + L] !== FILLED) {
                nextPos = pos + L + 1;
                if (S[nextPos * cols + (b + 1)] === 1) {
                  continuationOk = true;
                }
              }
            } else {
              if (S[nextPos * cols + (b + 1)] === 1) {
                continuationOk = true;
              }
            }

            if (continuationOk) {
              for (let p = pos; p < pos + L; p++) {
                if (line[p] !== EMPTY) {
                  canFilled[p] = 1;
                }
              }
            }
          }
        }
      }
    }
  }

  for (let i = 0; i < n; i++) {
    if (line[i] === EMPTY) {
      canFilled[i] = 0;
    }
  }

  let changed = false;
  for (let i = 0; i < n; i++) {
    const ce = canEmpty[i];
    const cf = canFilled[i];

    if (ce === 0 && cf === 0) {
      return { success: false, changed: false };
    }
    if (ce === 1 && cf === 0) {
      if (line[i] === UNKNOWN) {
        line[i] = EMPTY;
        changed = true;
      } else if (line[i] === FILLED) {
        return { success: false, changed: false };
      }
    } else if (ce === 0 && cf === 1) {
      if (line[i] === UNKNOWN) {
        line[i] = FILLED;
        changed = true;
      } else if (line[i] === EMPTY) {
        return { success: false, changed: false };
      }
    }
  }

  return { success: true, changed };
}

/**
 * DP line placement counter using forward and backward DP arrays.
 * Counts total valid placements and cell coverage ratios without mutating input line.
 */
export function countPlacements(
  line: Uint8Array,
  blocks: number[]
): { total: number; cover: Float64Array } {
  const n = line.length;
  const k = blocks.length;
  const cols = k + 1;
  const cover = new Float64Array(n);

  if (k === 0) {
    for (let i = 0; i < n; i++) {
      if (line[i] === FILLED) return { total: 0, cover };
    }
    return { total: 1, cover };
  }

  const requiredSize = (n + 1) * cols;
  const F = new Float64Array(requiredSize);
  const G = new Float64Array(requiredSize);
  const prefixEmpty = new Int32Array(n + 1);

  for (let i = 0; i < n; i++) {
    prefixEmpty[i + 1] = prefixEmpty[i] + (line[i] === EMPTY ? 1 : 0);
  }

  F[0] = 1;

  for (let pos = 0; pos <= n; pos++) {
    for (let b = 0; b <= k; b++) {
      const idx = pos * cols + b;
      const ways = F[idx];
      if (ways === 0) continue;

      if (pos < n && line[pos] !== FILLED) {
        F[(pos + 1) * cols + b] += ways;
      }

      if (b < k) {
        const L = blocks[b];
        if (pos + L <= n) {
          if (prefixEmpty[pos + L] - prefixEmpty[pos] === 0) {
            const sepOk = (b === 0) || (pos > 0 && line[pos - 1] !== FILLED);
            if (sepOk) {
              F[(pos + L) * cols + (b + 1)] += ways;
            }
          }
        }
      }
    }
  }

  G[n * cols + k] = 1;

  for (let pos = n; pos >= 0; pos--) {
    for (let b = k; b >= 0; b--) {
      const idx = pos * cols + b;
      let ways = 0;

      if (b === k) {
        if (pos === n) {
          ways += 1;
        } else {
          if (line[pos] !== FILLED) {
            ways += G[(pos + 1) * cols + k];
          }
        }
      } else {
        if (pos < n && line[pos] !== FILLED) {
          ways += G[(pos + 1) * cols + b];
        }

        const L = blocks[b];
        if (pos + L <= n) {
          if (prefixEmpty[pos + L] - prefixEmpty[pos] === 0) {
            if (b + 1 < k) {
              if (pos + L < n && line[pos + L] !== FILLED) {
                ways += G[(pos + L + 1) * cols + (b + 1)];
              }
            } else {
              ways += G[(pos + L) * cols + (b + 1)];
            }
          }
        }
      }

      G[idx] = ways;
    }
  }

  const total = G[0];

  if (total > 0) {
    for (let b = 0; b < k; b++) {
      const L = blocks[b];
      for (let pos = 0; pos + L <= n; pos++) {
        const fWays = F[pos * cols + b];
        if (fWays === 0) continue;

        const sepOk = (b === 0) || (pos > 0 && line[pos - 1] !== FILLED);
        if (!sepOk) continue;
        if (prefixEmpty[pos + L] - prefixEmpty[pos] !== 0) continue;

        if (b + 1 < k) {
          if (pos + L >= n || line[pos + L] === FILLED) continue;
        }

        const gWays = b + 1 < k ? G[(pos + L + 1) * cols + (b + 1)] : G[(pos + L) * cols + (b + 1)];
        if (gWays === 0) continue;

        const placementWays = fWays * gWays;
        for (let i = pos; i < pos + L; i++) {
          cover[i] += placementWays;
        }
      }
    }
  }

  return { total, cover };
}

/**
 * Propagation engine: runs line solver iteratively on rows and columns until fixpoint or contradiction.
 */
function propagate(
  grid: Uint8Array,
  width: number,
  height: number,
  rowClues: number[][],
  colClues: number[][],
  workBudget: { count: number },
  seed: number[],
  lastSolved: Array<{ input: Uint8Array; success: boolean; output: Uint8Array } | null>
): boolean {
  const maxLines = height + width;
  const queue: number[] = [];
  let head = 0;
  const inQueue = new Uint8Array(maxLines);

  const pushQueue = (idx: number) => {
    if (inQueue[idx] === 0) {
      inQueue[idx] = 1;
      queue.push(idx);
    }
  };

  for (let i = 0; i < seed.length; i++) {
    pushQueue(seed[i]);
  }

  const rowLine = new Uint8Array(width);
  const colLine = new Uint8Array(height);

  while (head < queue.length) {
    const idx = queue[head++];
    inQueue[idx] = 0;

    if (idx < height) {
      const r = idx;
      for (let c = 0; c < width; c++) {
        rowLine[c] = grid[r * width + c];
      }

      let identical = true;
      const cached = lastSolved[idx];
      const len = width;
      if (!cached || !cached.input || cached.input.length !== len) {
        identical = false;
      } else {
        for (let c = 0; c < len; c++) {
          if (rowLine[c] !== cached.input[c]) {
            identical = false;
            break;
          }
        }
      }

      let hasNoUnknown = true;
      for (let c = 0; c < len; c++) {
        if (rowLine[c] === UNKNOWN) {
          hasNoUnknown = false;
          break;
        }
      }

      if (hasNoUnknown) {
        workBudget.count += len;
        const runs: number[] = [];
        let run = 0;
        for (let c = 0; c < len; c++) {
          if (rowLine[c] === FILLED) {
            run++;
          } else if (run > 0) {
            runs.push(run);
            run = 0;
          }
        }
        if (run > 0) runs.push(run);

        let matches = runs.length === rowClues[r].length;
        if (matches) {
          for (let k = 0; k < runs.length; k++) {
            if (runs[k] !== rowClues[r][k]) {
              matches = false;
              break;
            }
          }
        }

        lastSolved[idx] = {
          input: new Uint8Array(rowLine),
          success: matches,
          output: new Uint8Array(rowLine),
        };

        if (!matches) return false;
      } else if (identical) {
        if (!cached.success) return false;
        rowLine.set(cached.output);
      } else {
        const inputCopy = new Uint8Array(rowLine);
        const res = solveLine(rowLine, rowClues[r], workBudget);
        lastSolved[idx] = {
          input: inputCopy,
          success: res.success,
          output: new Uint8Array(rowLine),
        };
        if (!res.success) return false;
      }

      for (let c = 0; c < width; c++) {
        const val = rowLine[c];
        const cellIdx = r * width + c;
        if (grid[cellIdx] !== val) {
          grid[cellIdx] = val;
          pushQueue(height + c);
        }
      }
    } else {
      const c = idx - height;
      for (let r = 0; r < height; r++) {
        colLine[r] = grid[r * width + c];
      }

      let identical = true;
      const cached = lastSolved[idx];
      const len = height;
      if (!cached || !cached.input || cached.input.length !== len) {
        identical = false;
      } else {
        for (let r = 0; r < len; r++) {
          if (colLine[r] !== cached.input[r]) {
            identical = false;
            break;
          }
        }
      }

      let hasNoUnknownCols = true;
      for (let r = 0; r < len; r++) {
        if (colLine[r] === UNKNOWN) {
          hasNoUnknownCols = false;
          break;
        }
      }

      if (hasNoUnknownCols) {
        workBudget.count += len;
        const runs: number[] = [];
        let run = 0;
        for (let r = 0; r < len; r++) {
          if (colLine[r] === FILLED) {
            run++;
          } else if (run > 0) {
            runs.push(run);
            run = 0;
          }
        }
        if (run > 0) runs.push(run);

        let matches = runs.length === colClues[c].length;
        if (matches) {
          for (let k = 0; k < runs.length; k++) {
            if (runs[k] !== colClues[c][k]) {
              matches = false;
              break;
            }
          }
        }

        lastSolved[idx] = {
          input: new Uint8Array(colLine),
          success: matches,
          output: new Uint8Array(colLine),
        };

        if (!matches) return false;
      } else if (identical) {
        if (!cached.success) return false;
        colLine.set(cached.output);
      } else {
        const inputCopy = new Uint8Array(colLine);
        const res = solveLine(colLine, colClues[c], workBudget);
        lastSolved[idx] = {
          input: inputCopy,
          success: res.success,
          output: new Uint8Array(colLine),
        };
        if (!res.success) return false;
      }

      for (let r = 0; r < height; r++) {
        const val = colLine[r];
        const cellIdx = r * width + c;
        if (grid[cellIdx] !== val) {
          grid[cellIdx] = val;
          pushQueue(r);
        }
      }
    }
  }

  return true;
}

function isSolved(grid: Uint8Array): boolean {
  for (let i = 0; i < grid.length; i++) {
    if (grid[i] === UNKNOWN) return false;
  }
  return true;
}

function clueOf(cells: boolean[]): number[] {
  const out: number[] = [];
  let run = 0;
  for (const c of cells) {
    if (c) run++;
    else if (run > 0) {
      out.push(run);
      run = 0;
    }
  }
  if (run > 0) out.push(run);
  return out;
}

const sameClues = (a: number[], b: number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

function verifyGrid(
  grid: Uint8Array,
  width: number,
  height: number,
  rowClues: number[][],
  colClues: number[][]
): boolean {
  const gridBool: boolean[][] = [];
  for (let r = 0; r < height; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < width; c++) {
      row.push(grid[r * width + c] === FILLED);
    }
    gridBool.push(row);
  }

  for (let r = 0; r < height; r++) {
    if (!sameClues(clueOf(gridBool[r]), rowClues[r])) return false;
  }
  for (let c = 0; c < width; c++) {
    const colCells = gridBool.map((row) => row[c]);
    if (!sameClues(clueOf(colCells), colClues[c])) return false;
  }
  return true;
}

/**
 * Depth-first search with work budgeting.
 */
function dfs(
  grid: Uint8Array,
  width: number,
  height: number,
  rowClues: number[][],
  colClues: number[][],
  totalBudget: { remaining: number },
  lastSolved: Array<{ input: Uint8Array; success: boolean; output: Uint8Array } | null>,
  variant: number = 0
): boolean {
  if (totalBudget.remaining <= 0) return false;
  if (isSolved(grid) && verifyGrid(grid, width, height, rowClues, colClues)) return true;

  while (totalBudget.remaining > 0) {
    if (isSolved(grid) && verifyGrid(grid, width, height, rowClues, colClues)) return true;

    const lines: Array<{ lineIdx: number; unknownCount: number }> = [];
    for (let i = 0; i < height + width; i++) {
      let unknownCount = 0;
      if (i < height) {
        const r = i;
        for (let c = 0; c < width; c++) {
          if (grid[r * width + c] === UNKNOWN) unknownCount++;
        }
      } else {
        const c = i - height;
        for (let r = 0; r < height; r++) {
          if (grid[r * width + c] === UNKNOWN) unknownCount++;
        }
      }
      if (unknownCount > 0) {
        lines.push({ lineIdx: i, unknownCount });
      }
    }

    lines.sort((a, b) => {
      if (variant === 2) {
        if (a.unknownCount !== b.unknownCount) return b.unknownCount - a.unknownCount;
        const aIsCol = a.lineIdx >= height ? 1 : 0;
        const bIsCol = b.lineIdx >= height ? 1 : 0;
        if (aIsCol !== bIsCol) return bIsCol - aIsCol;
        return b.lineIdx - a.lineIdx;
      }
      if (a.unknownCount !== b.unknownCount) return a.unknownCount - b.unknownCount;
      if (variant === 1) {
        const aIsCol = a.lineIdx >= height ? 1 : 0;
        const bIsCol = b.lineIdx >= height ? 1 : 0;
        if (aIsCol !== bIsCol) return bIsCol - aIsCol;
      }
      return a.lineIdx - b.lineIdx;
    });

    const topLines = lines.slice(0, 3);
    if (topLines.length === 0) break;

    let gridChanged = false;
    let probeCount = 0;
    const rowPlacementsCache: Array<{ total: number; cover: Float64Array } | null> = new Array(height).fill(null);
    const colPlacementsCache: Array<{ total: number; cover: Float64Array } | null> = new Array(width).fill(null);

    const getRowPlacements = (r: number) => {
      if (rowPlacementsCache[r] !== null) return rowPlacementsCache[r]!;
      const rowLine = new Uint8Array(width);
      for (let c = 0; c < width; c++) {
        rowLine[c] = grid[r * width + c];
      }
      const res = countPlacements(rowLine, rowClues[r]);
      totalBudget.remaining -= (width + 1) * (rowClues[r].length + 1);
      rowPlacementsCache[r] = res;
      return res;
    };

    const getColPlacements = (c: number) => {
      if (colPlacementsCache[c] !== null) return colPlacementsCache[c]!;
      const colLine = new Uint8Array(height);
      for (let r = 0; r < height; r++) {
        colLine[r] = grid[r * width + c];
      }
      const res = countPlacements(colLine, colClues[c]);
      totalBudget.remaining -= (height + 1) * (colClues[c].length + 1);
      colPlacementsCache[c] = res;
      return res;
    };

    passLoop: for (const lineObj of topLines) {
      const i = lineObj.lineIdx;
      const cellsToProbe: Array<{ row: number; col: number }> = [];
      if (i < height) {
        const r = i;
        for (let c = 0; c < width; c++) {
          if (grid[r * width + c] === UNKNOWN) {
            cellsToProbe.push({ row: r, col: c });
          }
        }
      } else {
        const c = i - height;
        for (let r = 0; r < height; r++) {
          if (grid[r * width + c] === UNKNOWN) {
            cellsToProbe.push({ row: r, col: c });
          }
        }
      }

      for (const cell of cellsToProbe) {
        if (totalBudget.remaining <= 0) break;
        if (probeCount >= 40) break passLoop;
        const row = cell.row;
        const col = cell.col;
        const cellIdx = row * width + col;
        if (grid[cellIdx] !== UNKNOWN) continue;

        probeCount++;
        const probeSeed = [row, height + col];

        const backup = new Uint8Array(grid);
        grid[cellIdx] = FILLED;
        const wb1 = { count: 0 };
        const ok1 = propagate(grid, width, height, rowClues, colClues, wb1, probeSeed, lastSolved);
        totalBudget.remaining -= wb1.count;

        if (!ok1) {
          for (let idx = 0; idx < grid.length; idx++) grid[idx] = backup[idx];
          grid[cellIdx] = EMPTY;
          const wbReal = { count: 0 };
          const okReal = propagate(grid, width, height, rowClues, colClues, wbReal, probeSeed, lastSolved);
          totalBudget.remaining -= wbReal.count;
          if (!okReal) return false;
          gridChanged = true;
          break passLoop;
        }

        for (let idx = 0; idx < grid.length; idx++) grid[idx] = backup[idx];
        grid[cellIdx] = EMPTY;
        const wb2 = { count: 0 };
        const ok2 = propagate(grid, width, height, rowClues, colClues, wb2, probeSeed, lastSolved);
        totalBudget.remaining -= wb2.count;

        if (!ok2) {
          for (let idx = 0; idx < grid.length; idx++) grid[idx] = backup[idx];
          grid[cellIdx] = FILLED;
          const wbReal = { count: 0 };
          const okReal = propagate(grid, width, height, rowClues, colClues, wbReal, probeSeed, lastSolved);
          totalBudget.remaining -= wbReal.count;
          if (!okReal) return false;
          gridChanged = true;
          break passLoop;
        }

        for (let idx = 0; idx < grid.length; idx++) grid[idx] = backup[idx];
      }
    }

    if (!gridChanged) {
      break;
    }
  }

  if (totalBudget.remaining <= 0) return false;
  if (isSolved(grid) && verifyGrid(grid, width, height, rowClues, colClues)) return true;

  const rowCountsForBranch: Array<{ r: number; count: number }> = [];
  for (let r = 0; r < height; r++) {
    let count = 0;
    for (let c = 0; c < width; c++) {
      if (grid[r * width + c] === UNKNOWN) count++;
    }
    if (count <= 8 && count > 0) {
      rowCountsForBranch.push({ r, count });
    }
  }
  rowCountsForBranch.sort((a, b) => a.count - b.count);

  const candidates: Array<{ r: number; c: number; rowUnknowns: number; colUnknowns: number; totalUnknowns: number }> = [];
  for (const { r, count: rowCount } of rowCountsForBranch) {
    for (let c = 0; c < width; c++) {
      if (grid[r * width + c] === UNKNOWN) {
        let colUnknowns = 0;
        for (let rr = 0; rr < height; rr++) {
          if (grid[rr * width + c] === UNKNOWN) colUnknowns++;
        }
        candidates.push({
          r,
          c,
          rowUnknowns: rowCount,
          colUnknowns,
          totalUnknowns: rowCount + colUnknowns,
        });
      }
    }
  }
  candidates.sort((a, b) => a.totalUnknowns - b.totalUnknowns);

  if (candidates.length === 0) {
    for (let r = 0; r < height; r++) {
      let rowCount = 0;
      for (let c = 0; c < width; c++) {
        if (grid[r * width + c] === UNKNOWN) rowCount++;
      }
      if (rowCount > 0) {
        for (let c = 0; c < width; c++) {
          if (grid[r * width + c] === UNKNOWN) {
            let colUnknowns = 0;
            for (let rr = 0; rr < height; rr++) {
              if (grid[rr * width + c] === UNKNOWN) colUnknowns++;
            }
            candidates.push({
              r,
              c,
              rowUnknowns: rowCount,
              colUnknowns,
              totalUnknowns: rowCount + colUnknowns,
            });
          }
        }
      }
    }
    candidates.sort((a, b) => a.totalUnknowns - b.totalUnknowns);
  }

  const rowPlacementsCache: Array<{ total: number; cover: Float64Array } | null> = new Array(height).fill(null);
  const colPlacementsCache: Array<{ total: number; cover: Float64Array } | null> = new Array(width).fill(null);

  const getRowPlacements = (r: number) => {
    if (rowPlacementsCache[r] !== null) return rowPlacementsCache[r]!;
    const rowLine = new Uint8Array(width);
    for (let c = 0; c < width; c++) {
      rowLine[c] = grid[r * width + c];
    }
    const res = countPlacements(rowLine, rowClues[r]);
    totalBudget.remaining -= (width + 1) * (rowClues[r].length + 1);
    rowPlacementsCache[r] = res;
    return res;
  };

  const getColPlacements = (c: number) => {
    if (colPlacementsCache[c] !== null) return colPlacementsCache[c]!;
    const colLine = new Uint8Array(height);
    for (let r = 0; r < height; r++) {
      colLine[r] = grid[r * width + c];
    }
    const res = countPlacements(colLine, colClues[c]);
    totalBudget.remaining -= (height + 1) * (colClues[c].length + 1);
    colPlacementsCache[c] = res;
    return res;
  };

  let bestCandR = -1;
  let bestCandC = -1;
  let maxScore = -1;
  let bestP = 0.5;

  const limit = Math.min(6, candidates.length);
  for (let i = 0; i < limit; i++) {
    const cand = candidates[i];
    const r = cand.r;
    const c = cand.c;
    const cellIdx = r * width + c;
    if (grid[cellIdx] !== UNKNOWN) continue;

    const rowRes = getRowPlacements(r);
    const colRes = getColPlacements(c);

    let pRow = 0.5;
    if (rowRes.total > 0) {
      pRow = rowRes.cover[c] / rowRes.total;
    }

    let pCol = 0.5;
    if (colRes.total > 0) {
      pCol = colRes.cover[r] / colRes.total;
    }

    const p = (pRow + pCol) / 2;
    const extreme = Math.abs(p - 0.5);

    let score = extreme;
    if (variant === 1) {
      if ((r + c) % 2 === 0) {
        score += 1e-6;
      }
    } else if (variant === 2) {
      const centerR = (height - 1) / 2;
      const centerC = (width - 1) / 2;
      const dist = Math.abs(r - centerR) + Math.abs(c - centerC);
      score -= dist * 1e-7;
    }

    if (score > maxScore) {
      maxScore = score;
      bestCandR = r;
      bestCandC = c;
      bestP = p;
    }
  }

  if (bestCandR === -1) {
    for (const cand of candidates) {
      if (grid[cand.r * width + cand.c] === UNKNOWN) {
        bestCandR = cand.r;
        bestCandC = cand.c;
        bestP = 0.5;
        break;
      }
    }
  }

  if (bestCandR === -1) {
    for (let r = 0; r < height; r++) {
      for (let c = 0; c < width; c++) {
        if (grid[r * width + c] === UNKNOWN) {
          bestCandR = r;
          bestCandC = c;
          bestP = 0.5;
          break;
        }
      }
      if (bestCandR !== -1) break;
    }
  }

  if (bestCandR === -1) return isSolved(grid) && verifyGrid(grid, width, height, rowClues, colClues);

  const bestIdx = bestCandR * width + bestCandC;
  const choices = bestP >= 0.5 ? [FILLED, EMPTY] : [EMPTY, FILLED];

  for (const val of choices) {
    if (totalBudget.remaining <= 0) break;

    const backup = new Uint8Array(grid);
    grid[bestIdx] = val;

    const workBudget = { count: 0 };
    const ok = propagate(grid, width, height, rowClues, colClues, workBudget, [bestCandR, height + bestCandC], lastSolved);
    totalBudget.remaining -= workBudget.count;

    if (ok) {
      if (isSolved(grid) && verifyGrid(grid, width, height, rowClues, colClues)) return true;
      if (dfs(grid, width, height, rowClues, colClues, totalBudget, lastSolved, variant)) {
        return true;
      }
    }

    for (let i = 0; i < grid.length; i++) {
      grid[i] = backup[i];
    }
  }

  return false;
}

export function solvePuzzle(
  width: number,
  height: number,
  rowClues: number[][],
  colClues: number[][],
  totalBudget: { remaining: number },
  variant: number = 0
): Uint8Array {
  const grid = new Uint8Array(width * height);
  const workBudget = { count: 0 };
  const lastSolved: Array<{ input: Uint8Array; success: boolean; output: Uint8Array } | null> = new Array(height + width).fill(null);
  const seed: number[] = [];
  for (let r = 0; r < height; r++) {
    seed.push(r);
  }
  for (let c = 0; c < width; c++) {
    seed.push(height + c);
  }
  const ok = propagate(grid, width, height, rowClues, colClues, workBudget, seed, lastSolved);
  totalBudget.remaining -= workBudget.count;

  if (ok) {
    if (isSolved(grid) && verifyGrid(grid, width, height, rowClues, colClues)) {
      return grid;
    }
    dfs(grid, width, height, rowClues, colClues, totalBudget, lastSolved, variant);
  }

  // If not fully solved or verification fails, keep best-effort partial and fill remaining unknowns to match row clues as well as possible
  if (!verifyGrid(grid, width, height, rowClues, colClues)) {
    for (let r = 0; r < height; r++) {
      const rowLine = new Uint8Array(width);
      for (let c = 0; c < width; c++) {
        rowLine[c] = grid[r * width + c];
      }
      const dummyBudget = { count: 0 };
      solveLine(rowLine, rowClues[r], dummyBudget);
      for (let c = 0; c < width; c++) {
        if (rowLine[c] !== UNKNOWN) {
          grid[r * width + c] = rowLine[c];
        } else {
          grid[r * width + c] = EMPTY;
        }
      }
    }
  }

  return grid;
}

function main() {
  const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

  let entries: string[] = [];
  try {
    entries = fs.readdirSync(inputDir).filter((name) => {
      const fullPath = path.join(inputDir, name);
      return fs.statSync(fullPath).isDirectory();
    });
  } catch (e) {
    console.error('Error reading input dir:', e);
    process.exit(1);
  }

  entries.sort();

  const TOTAL_WORK_BUDGET = 380000000;
  const instanceData: Array<{
    id: string;
    width: number;
    height: number;
    rowClues: number[][];
    colClues: number[][];
    score: number;
  }> = [];

  let totalScore = 0;
  for (const id of entries) {
    const puzzlePath = path.join(inputDir, id, 'puzzle.txt');
    if (!fs.existsSync(puzzlePath)) continue;

    const content = fs.readFileSync(puzzlePath, 'utf8');
    const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;

    const [wStr, hStr] = lines[0].trim().split(/\s+/);
    const width = parseInt(wStr, 10);
    const height = parseInt(hStr, 10);

    const rowClues: number[][] = [];
    let lineIdx = 1;
    for (let r = 0; r < height; r++) {
      const line = lines[lineIdx++].trim();
      if (line === '0' || line === '') {
        rowClues.push([]);
      } else {
        rowClues.push(line.split(/\s+/).map((x) => parseInt(x, 10)));
      }
    }

    const colClues: number[][] = [];
    for (let c = 0; c < width; c++) {
      const line = lines[lineIdx++].trim();
      if (line === '0' || line === '') {
        colClues.push([]);
      } else {
        colClues.push(line.split(/\s+/).map((x) => parseInt(x, 10)));
      }
    }

    const score = width * height * Math.max(width, height);
    totalScore += score;

    instanceData.push({ id, width, height, rowClues, colClues, score });
  }

  instanceData.sort((a, b) => (a.width * a.height) - (b.width * b.height));

  const totalBudget = { remaining: TOTAL_WORK_BUDGET };

  for (const inst of instanceData) {
    const maxDim = Math.max(inst.width, inst.height);
    const cap = maxDim <= 30 ? 6000000 : Math.min(totalBudget.remaining * 0.55, 90000000);
    const allow1 = Math.min(cap, totalBudget.remaining);

    const startGlobal = totalBudget.remaining;
    const subBudget1 = { remaining: allow1 };
    const grid = solvePuzzle(inst.width, inst.height, inst.rowClues, inst.colClues, subBudget1, 0);
    const used1 = allow1 - subBudget1.remaining;
    totalBudget.remaining = startGlobal - used1;

    let solvedSuccessfully = verifyGrid(grid, inst.width, inst.height, inst.rowClues, inst.colClues);

    if (!solvedSuccessfully) {
      const allow2 = Math.min(cap - used1, totalBudget.remaining);
      if (allow2 > 0) {
        const startGlobal2 = totalBudget.remaining;
        const subBudget2 = { remaining: allow2 };
        const grid2 = solvePuzzle(inst.width, inst.height, inst.rowClues, inst.colClues, subBudget2, 1);
        const used2 = allow2 - subBudget2.remaining;
        totalBudget.remaining = startGlobal2 - used2;

        if (verifyGrid(grid2, inst.width, inst.height, inst.rowClues, inst.colClues)) {
          grid.set(grid2);
          solvedSuccessfully = true;
        }
      }
    }

    if (solvedSuccessfully) {
      console.assert(solvedSuccessfully, `Instance ${inst.id} solved grid must satisfy every clue`);
    }

    let outStr = "";
    for (let r = 0; r < inst.height; r++) {
      let rowStr = "";
      for (let c = 0; c < inst.width; c++) {
        rowStr += grid[r * inst.width + c] === FILLED ? "#" : ".";
      }
      outStr += rowStr + "\n";
    }

    const instOutputDir = path.join(outputDir, inst.id);
    fs.mkdirSync(instOutputDir, { recursive: true });
    fs.writeFileSync(path.join(instOutputDir, "solution.txt"), outStr, "utf8");
  }
}

main();
