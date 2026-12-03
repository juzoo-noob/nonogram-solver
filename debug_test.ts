import * as fs from 'node:fs';
import * as path from 'node:path';
import { solveLine } from './main.ts';

const line = new Uint8Array(5); // all UNKNOWN
const blocks = [3];
const budget = { count: 0 };
const res = solveLine(line, blocks, budget);
console.log("solveLine result:", res, "line:", line);
