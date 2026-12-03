import * as fs from 'node:fs';
import * as path from 'node:path';

// Let us write a script to debug solving i001
const inputDir = '/root/makefun/nonogram-solver-01-run-20261202-kit/practice/input';
const puzzlePath = path.join(inputDir, 'i001', 'puzzle.txt');
const content = fs.readFileSync(puzzlePath, 'utf8');
const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
const [wStr, hStr] = lines[0].trim().split(/\s+/);
const width = parseInt(wStr, 10);
const height = parseInt(hStr, 10);

const rowClues: number[][] = [];
let lineIdx = 1;
for (let r = 0; r < height; r++) {
  const line = lines[lineIdx++].trim();
  if (line === '0' || line === '') rowClues.push([]);
  else rowClues.push(line.split(/\s+/).map((x) => parseInt(x, 10)));
}
const colClues: number[][] = [];
for (let c = 0; c < width; c++) {
  const line = lines[lineIdx++].trim();
  if (line === '0' || line === '') colClues.push([]);
  else colClues.push(line.split(/\s+/).map((x) => parseInt(x, 10)));
}

console.log(`Loaded i001: width=${width}, height=${height}`);

// Now import main functions or run solvePuzzle
import { solvePuzzle } from './main.ts'; // wait, need to export solvePuzzle if not exported
