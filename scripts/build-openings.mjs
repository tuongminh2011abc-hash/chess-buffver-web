/**
 * Fetches Lichess's official chess-openings TSV dataset (ECO A00–E99)
 * and compiles it into public/openings/eco.json with verified 4-field EPDFENs.
 *
 * Run: node scripts/build-openings.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'public', 'openings');
const OUT_FILE = path.join(OUT_DIR, 'eco.json');

const BASE_URL = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master';
const FILES = ['a.tsv', 'b.tsv', 'c.tsv', 'd.tsv', 'e.tsv'];

// Extra well-known openings / traps / viral lines to ensure presence if missing in TSVs
const EXTRA_OPENINGS = [
  ['C20', 'Bongcloud Attack', '1. e4 e5 2. Ke2'],
  ['A00', "Fool's Mate", '1. f3 e5 2. g4 Qh4#'],
  ['C20', "Scholar's Mate", '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#'],
  ['C42', 'Petrov Defense: Stafford Gambit', '1. e4 e5 2. Nf3 Nf6 3. Nxe5 Nc6'],
  ['C57', 'Italian Game: Two Knights Defense, Fried Liver Attack', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7'],
  ['A40', 'Englund Gambit', '1. d4 e5'],
  ['B12', 'Caro-Kann Defense: Alien Gambit', '1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nf6 5. Ng5 h6 6. Nxf7'],
  ['D00', 'London System', '1. d4 d5 2. Bf4'],
  ['D02', 'London System', '1. d4 d5 2. Nf3 Nf6 3. Bf4'],
  ['C50', 'Italian Game', '1. e4 e5 2. Nf3 Nc6 3. Bc4'],
  ['C60', 'Ruy Lopez', '1. e4 e5 2. Nf3 Nc6 3. Bb5'],
  ['B90', 'Sicilian Defense: Najdorf Variation', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6'],
  ['B20', 'Sicilian Defense', '1. e4 c5'],
  ['C00', 'French Defense', '1. e4 e6'],
  ['B10', 'Caro-Kann Defense', '1. e4 c6'],
  ['D06', "Queen's Gambit", '1. d4 d5 2. c4'],
  ['D30', "Queen's Gambit Declined", '1. d4 d5 2. c4 e6'],
  ['D20', "Queen's Gambit Accepted", '1. d4 d5 2. c4 dxc4'],
  ['E60', "King's Indian Defense", '1. d4 Nf6 2. c4 g6'],
  ['C30', "King's Gambit", '1. e4 e5 2. f4'],
  ['C51', 'Italian Game: Evans Gambit', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4'],
  ['C45', 'Scotch Game', '1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4'],
  ['C25', 'Vienna Game', '1. e4 e5 2. Nc3'],
  ['B01', 'Scandinavian Defense', '1. e4 d5'],
  ['B02', "Alekhine's Defense", '1. e4 Nf6'],
  ['B07', 'Pirc Defense', '1. e4 d6 2. d4 Nf6 3. Nc3'],
  ['B06', 'Modern Defense', '1. e4 g6'],
  ['C41', 'Philidor Defense', '1. e4 e5 2. Nf3 d6'],
];

// ---- Minimal, strict standard chess engine for PGN -> 4-field EPDFEN ----

const FILES_STR = 'abcdefgh';

function createStartPos() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const back = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let c = 0; c < 8; c++) {
    board[0][c] = back[c]; // black rank 8
    board[1][c] = 'p';
    board[6][c] = 'P';
    board[7][c] = back[c].toUpperCase(); // white rank 1
  }
  return {
    board,
    turn: 'w',
    castling: { K: true, Q: true, k: true, q: true },
    ep: null, // { r, c } target square after double push
  };
}

function cloneBoard(b) {
  return b.map((row) => row.slice());
}

function isWhitePiece(p) {
  return p !== null && p === p.toUpperCase();
}

function pieceColor(p) {
  if (!p) return null;
  return isWhitePiece(p) ? 'w' : 'b';
}

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function findKing(board, color) {
  const target = color === 'w' ? 'K' : 'k';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c] === target) return { r, c };
    }
  }
  return null;
}

function isSquareAttacked(board, tr, tc, byColor) {
  const pawnDir = byColor === 'w' ? 1 : -1; // pawn attacking (tr,tc) stands at tr + pawnDir
  const enemyPawn = byColor === 'w' ? 'P' : 'p';
  for (const dc of [-1, 1]) {
    const pr = tr + pawnDir;
    const pc = tc + dc;
    if (inBounds(pr, pc) && board[pr][pc] === enemyPawn) return true;
  }

  const enemyKnight = byColor === 'w' ? 'N' : 'n';
  const kJumps = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of kJumps) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (inBounds(nr, nc) && board[nr][nc] === enemyKnight) return true;
  }

  const enemyKing = byColor === 'w' ? 'K' : 'k';
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = tr + dr;
      const nc = tc + dc;
      if (inBounds(nr, nc) && board[nr][nc] === enemyKing) return true;
    }
  }

  const enemyBishop = byColor === 'w' ? 'B' : 'b';
  const enemyRook = byColor === 'w' ? 'R' : 'r';
  const enemyQueen = byColor === 'w' ? 'Q' : 'q';

  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p === enemyBishop || p === enemyQueen) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let nr = tr + dr;
    let nc = tc + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p === enemyRook || p === enemyQueen) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

function canPieceReach(pos, fr, fc, tr, tc, isCapture) {
  const { board, turn, ep } = pos;
  const p = board[fr][fc];
  if (!p || pieceColor(p) !== turn) return false;
  const type = p.toLowerCase();
  const target = board[tr][tc];
  if (target && pieceColor(target) === turn) return false;

  const dr = tr - fr;
  const dc = tc - fc;

  if (type === 'p') {
    const dir = turn === 'w' ? -1 : 1;
    const startRank = turn === 'w' ? 6 : 1;
    if (dc === 0 && !isCapture && !target) {
      if (dr === dir) return true;
      if (fr === startRank && dr === 2 * dir && !board[fr + dir][fc]) return true;
      return false;
    }
    if (Math.abs(dc) === 1 && dr === dir && isCapture) {
      if (target && pieceColor(target) !== turn) return true;
      if (ep && ep.r === tr && ep.c === tc) return true;
    }
    return false;
  }

  if (isCapture && !target) return false;
  if (!isCapture && target) return false;

  if (type === 'n') {
    return (Math.abs(dr) === 2 && Math.abs(dc) === 1) || (Math.abs(dr) === 1 && Math.abs(dc) === 2);
  }
  if (type === 'k') {
    return Math.abs(dr) <= 1 && Math.abs(dc) <= 1 && (dr !== 0 || dc !== 0);
  }
  if (type === 'b' || type === 'r' || type === 'q') {
    const isDiag = Math.abs(dr) === Math.abs(dc) && dr !== 0;
    const isOrtho = (dr === 0 && dc !== 0) || (dc === 0 && dr !== 0);
    if (type === 'b' && !isDiag) return false;
    if (type === 'r' && !isOrtho) return false;
    if (type === 'q' && !isDiag && !isOrtho) return false;
    const sr = Math.sign(dr);
    const sc = Math.sign(dc);
    let r = fr + sr;
    let c = fc + sc;
    while (r !== tr || c !== tc) {
      if (board[r][c]) return false;
      r += sr;
      c += sc;
    }
    return true;
  }
  return false;
}

function applySanMove(pos, rawSan) {
  const san = rawSan.replace(/[+#!?]+$/g, '').trim();
  const { turn } = pos;
  const opp = turn === 'w' ? 'b' : 'w';

  // Castling
  if (san === 'O-O' || san === '0-0') {
    const r = turn === 'w' ? 7 : 0;
    const key = turn === 'w' ? 'K' : 'k';
    if (!pos.castling[key]) throw new Error(`Illegal O-O for ${turn}`);
    if (pos.board[r][5] || pos.board[r][6]) throw new Error(`Blocked O-O for ${turn}`);
    if (isSquareAttacked(pos.board, r, 4, opp) || isSquareAttacked(pos.board, r, 5, opp) || isSquareAttacked(pos.board, r, 6, opp)) {
      throw new Error(`O-O through check for ${turn}`);
    }
    const nb = cloneBoard(pos.board);
    nb[r][6] = nb[r][4];
    nb[r][4] = null;
    nb[r][5] = nb[r][7];
    nb[r][7] = null;
    const nc = { ...pos.castling };
    if (turn === 'w') { nc.K = false; nc.Q = false; } else { nc.k = false; nc.q = false; }
    return { board: nb, turn: opp, castling: nc, ep: null };
  }

  if (san === 'O-O-O' || san === '0-0-0') {
    const r = turn === 'w' ? 7 : 0;
    const key = turn === 'w' ? 'Q' : 'q';
    if (!pos.castling[key]) throw new Error(`Illegal O-O-O for ${turn}`);
    if (pos.board[r][1] || pos.board[r][2] || pos.board[r][3]) throw new Error(`Blocked O-O-O for ${turn}`);
    if (isSquareAttacked(pos.board, r, 4, opp) || isSquareAttacked(pos.board, r, 3, opp) || isSquareAttacked(pos.board, r, 2, opp)) {
      throw new Error(`O-O-O through check for ${turn}`);
    }
    const nb = cloneBoard(pos.board);
    nb[r][2] = nb[r][4];
    nb[r][4] = null;
    nb[r][3] = nb[r][0];
    nb[r][0] = null;
    const nc = { ...pos.castling };
    if (turn === 'w') { nc.K = false; nc.Q = false; } else { nc.k = false; nc.q = false; }
    return { board: nb, turn: opp, castling: nc, ep: null };
  }

  // Standard move regex
  const m = san.match(/^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([NBRQ]))?$/);
  if (!m) throw new Error(`Cannot parse SAN: "${rawSan}"`);

  const pieceChar = (m[1] || 'P').toLowerCase();
  const fromFile = m[2] ? FILES_STR.indexOf(m[2]) : null;
  const fromRank = m[3] ? 8 - Number(m[3]) : null;
  const isCapture = Boolean(m[4]);
  const tc = FILES_STR.indexOf(m[5][0]);
  const tr = 8 - Number(m[5][1]);
  const promo = m[6] ? m[6].toLowerCase() : null;

  const expectedPiece = turn === 'w' ? pieceChar.toUpperCase() : pieceChar;
  const candidates = [];

  for (let r = 0; r < 8; r++) {
    if (fromRank !== null && r !== fromRank) continue;
    for (let c = 0; c < 8; c++) {
      if (fromFile !== null && c !== fromFile) continue;
      if (pos.board[r][c] !== expectedPiece) continue;
      if (!canPieceReach(pos, r, c, tr, tc, isCapture)) continue;

      const nb = cloneBoard(pos.board);
      const isEnPassant = pieceChar === 'p' && isCapture && !nb[tr][tc] && pos.ep && pos.ep.r === tr && pos.ep.c === tc;
      if (isEnPassant) {
        nb[r][tc] = null;
      }
      nb[tr][tc] = promo ? (turn === 'w' ? promo.toUpperCase() : promo) : expectedPiece;
      nb[r][c] = null;

      const king = findKing(nb, turn);
      if (!king || isSquareAttacked(nb, king.r, king.c, opp)) continue;

      candidates.push({ fr: r, fc: c, nb });
    }
  }

  if (candidates.length !== 1) {
    throw new Error(`Expected 1 candidate for "${rawSan}", got ${candidates.length}`);
  }

  const { fr, fc, nb } = candidates[0];
  const nc = { ...pos.castling };

  if (pieceChar === 'k') {
    if (turn === 'w') { nc.K = false; nc.Q = false; } else { nc.k = false; nc.q = false; }
  }
  if (pieceChar === 'r') {
    if (fr === 7 && fc === 0) nc.Q = false;
    if (fr === 7 && fc === 7) nc.K = false;
    if (fr === 0 && fc === 0) nc.q = false;
    if (fr === 0 && fc === 7) nc.k = false;
  }
  if (tr === 7 && tc === 0) nc.Q = false;
  if (tr === 7 && tc === 7) nc.K = false;
  if (tr === 0 && tc === 0) nc.q = false;
  if (tr === 0 && tc === 7) nc.k = false;

  // Canonical EPD en-passant: only include target square if an enemy pawn can actually capture en passant
  let ep = null;
  if (pieceChar === 'p' && Math.abs(tr - fr) === 2) {
    const enemyPawn = opp === 'w' ? 'P' : 'p';
    const hasLeft = tc > 0 && nb[tr][tc - 1] === enemyPawn;
    const hasRight = tc < 7 && nb[tr][tc + 1] === enemyPawn;
    if (hasLeft || hasRight) {
      ep = { r: (fr + tr) / 2, c: tc };
    }
  }

  return { board: nb, turn: opp, castling: nc, ep };
}

function posToEpdFen(pos) {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let s = '';
    for (let c = 0; c < 8; c++) {
      const p = pos.board[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          s += empty;
          empty = 0;
        }
        s += p;
      }
    }
    if (empty > 0) s += empty;
    rows.push(s);
  }
  let castling = '';
  if (pos.castling.K) castling += 'K';
  if (pos.castling.Q) castling += 'Q';
  if (pos.castling.k) castling += 'k';
  if (pos.castling.q) castling += 'q';
  if (!castling) castling = '-';

  const ep = pos.ep ? `${FILES_STR[pos.ep.c]}${8 - pos.ep.r}` : '-';
  return `${rows.join('/')} ${pos.turn} ${castling} ${ep}`;
}

function extractMovesFromPgn(pgn) {
  return pgn
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\d+\.+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter((tok) => tok && tok !== '*' && tok !== '1-0' && tok !== '0-1' && tok !== '1/2-1/2');
}

function pgnToEpdFen(pgn) {
  const moves = extractMovesFromPgn(pgn);
  let pos = createStartPos();
  for (const m of moves) {
    pos = applySanMove(pos, m);
  }
  return { fen4: posToEpdFen(pos), moves };
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

async function main() {
  console.log('Fetching Lichess chess-openings TSV files...');
  const rawRows = [];

  for (const file of FILES) {
    const url = `${BASE_URL}/${file}`;
    const text = await fetchText(url);
    const lines = text.split(/\r?\n/);
    let count = 0;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const [eco, name, pgn] = parts;
      if (!eco || !name || !pgn) continue;
      rawRows.push([eco.trim(), name.trim(), pgn.trim()]);
      count++;
    }
    console.log(`  ${file}: ${count} entries`);
  }

  console.log(`Total raw TSV rows: ${rawRows.length}`);

  const byFen = new Map();
  const seenPgns = new Set();
  let errors = 0;
  let dupFens = 0;

  function addEntry(eco, name, pgn, isExtra = false) {
    try {
      const { fen4, moves } = pgnToEpdFen(pgn);
      const cleanPgn = moves
        .map((mv, idx) => (idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ${mv}` : mv))
        .join(' ');
      if (byFen.has(fen4)) {
        dupFens++;
        if (isExtra) return; // keep official Lichess entry if already present
        return;
      }
      if (seenPgns.has(cleanPgn) && isExtra) return;
      seenPgns.add(cleanPgn);
      byFen.set(fen4, [fen4, eco, name, cleanPgn]);
    } catch (err) {
      errors++;
      console.error(`PARSE ERROR [${eco}] ${name} (${pgn}): ${err.message}`);
    }
  }

  for (const [eco, name, pgn] of rawRows) {
    addEntry(eco, name, pgn, false);
  }

  let extrasAdded = 0;
  for (const [eco, name, pgn] of EXTRA_OPENINGS) {
    const before = byFen.size;
    addEntry(eco, name, pgn, true);
    if (byFen.size > before) extrasAdded++;
  }

  const entries = Array.from(byFen.values());
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const payload = {
    version: 1,
    source: 'lichess-org/chess-openings (CC0) + curated extras',
    count: entries.length,
    entries,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(payload), 'utf8');
  const sizeKb = (fs.statSync(OUT_FILE).size / 1024).toFixed(1);

  console.log(`\nDone!`);
  console.log(`  Unique EPDFEN entries: ${entries.length}`);
  console.log(`  Extra openings added:  ${extrasAdded}`);
  console.log(`  Duplicate FENs skipped:${dupFens}`);
  console.log(`  Parse errors:          ${errors}`);
  console.log(`  Output file:           ${OUT_FILE} (${sizeKb} KB)`);

  if (errors > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
