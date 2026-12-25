export interface OpeningInfo {
  eco: string;
  name: string;
  pgn: string;
  family?: string;
  variation?: string;
  /** True when the exact position/move matches a known book entry (used for Book classification). */
  inBook?: boolean;
}

interface RawOpeningsDataset {
  version: number;
  source: string;
  count: number;
  /** [epdFen4, eco, name, pgn] */
  entries: [string, string, string, string][];
}

const byFen4 = new Map<string, OpeningInfo>();
const byFen3 = new Map<string, OpeningInfo>();
const byMovesKey = new Map<string, OpeningInfo>();

let loaded = false;
let openingCount = 0;
let loadPromise: Promise<void> | null = null;

function splitFamilyAndVariation(name: string): { family: string; variation?: string } {
  const idx = name.indexOf(':');
  if (idx === -1) {
    return { family: name.trim() };
  }
  const family = name.slice(0, idx).trim();
  const variation = name.slice(idx + 1).trim();
  return variation ? { family, variation } : { family };
}

function normalizeSanToken(raw: string): string {
  return raw
    .replace(/^\d+\.+/, '')
    .replace(/[+#!?]+$/g, '')
    .replace(/0-0-0/g, 'O-O-O')
    .replace(/0-0/g, 'O-O')
    .trim();
}

function extractNormalizedMoves(pgnOrMoves: string | string[]): string[] {
  const tokens = Array.isArray(pgnOrMoves)
    ? pgnOrMoves
    : pgnOrMoves
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/\d+\.+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .split(' ');

  const out: string[] = [];
  for (const tok of tokens) {
    if (!tok || tok === '*' || tok === '1-0' || tok === '0-1' || tok === '1/2-1/2') continue;
    const norm = normalizeSanToken(tok);
    if (norm) out.push(norm);
  }
  return out;
}

/**
 * Expand a FEN board placement string into 8x8 chars so we can validate
 * whether an en-passant target square is actually capturable (canonical EPD rule).
 */
function canCaptureEnPassant(placement: string, activeColor: string, epSquare: string): boolean {
  if (!epSquare || epSquare === '-' || epSquare.length !== 2) return false;
  const epFile = epSquare.charCodeAt(0) - 97; // 'a' = 0
  const epRankNum = Number(epSquare[1]); // 3 (after White double push) or 6 (after Black double push)
  if (epFile < 0 || epFile > 7 || (epRankNum !== 3 && epRankNum !== 6)) return false;

  const rows = placement.split('/');
  if (rows.length !== 8) return false;

  // The pawn that just moved two squares sits on rank 4 (for epRankNum 3) or rank 5 (for epRankNum 6)
  const pawnRowIdx = epRankNum === 3 ? 4 : 3; // 0-indexed from rank 8
  const rowStr = rows[pawnRowIdx];
  const expanded: string[] = [];
  for (let i = 0; i < rowStr.length; i++) {
    const ch = rowStr[i];
    if (ch >= '1' && ch <= '8') {
      const count = Number(ch);
      for (let k = 0; k < count; k++) expanded.push('.');
    } else {
      expanded.push(ch);
    }
  }
  if (expanded.length !== 8) return false;

  const attackerPawn = activeColor === 'w' ? 'P' : 'p';
  const left = epFile > 0 && expanded[epFile - 1] === attackerPawn;
  const right = epFile < 7 && expanded[epFile + 1] === attackerPawn;
  return left || right;
}

function normalizeFen4(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || '';
  const turn = parts[1] || 'w';
  const castling = parts[2] || '-';
  let ep = parts[3] || '-';
  if (ep !== '-' && !canCaptureEnPassant(placement, turn, ep)) {
    ep = '-';
  }
  return `${placement} ${turn} ${castling} ${ep}`;
}

function normalizeFen3(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || '';
  const turn = parts[1] || 'w';
  const castling = parts[2] || '-';
  return `${placement} ${turn} ${castling}`;
}

function indexDataset(data: RawOpeningsDataset): void {
  byFen4.clear();
  byFen3.clear();
  byMovesKey.clear();

  for (const [fen4, eco, name, pgn] of data.entries) {
    const { family, variation } = splitFamilyAndVariation(name);
    const info: OpeningInfo = { eco, name, pgn, family, variation };

    if (!byFen4.has(fen4)) {
      byFen4.set(fen4, info);
    }

    const fen3 = normalizeFen3(fen4);
    if (!byFen3.has(fen3)) {
      byFen3.set(fen3, info);
    }

    const moves = extractNormalizedMoves(pgn);
    if (moves.length > 0) {
      const key = moves.join(' ');
      if (!byMovesKey.has(key)) {
        byMovesKey.set(key, info);
      }
    }
  }

  openingCount = byFen4.size;
  loaded = true;
}

function getOpeningsUrl(): string {
  const base = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}openings/eco.json`;
}

/**
 * Asynchronously loads and indexes the ECO opening database (public/openings/eco.json).
 * Safe to call multiple times; concurrent callers share the same fetch promise.
 */
export async function ensureOpeningsLoaded(): Promise<void> {
  if (loaded) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch(getOpeningsUrl());
      if (!res.ok) {
        throw new Error(`Failed to load openings database: HTTP ${res.status}`);
      }
      const data = (await res.json()) as RawOpeningsDataset;
      if (!data || !Array.isArray(data.entries)) {
        throw new Error('Invalid openings database format');
      }
      indexDataset(data);
    } catch (err) {
      loadPromise = null;
      throw err;
    }
  })();

  return loadPromise;
}

export function areOpeningsLoaded(): boolean {
  return loaded;
}

export function getOpeningCount(): number {
  return openingCount;
}

/**
 * Transposition-proof lookup using normalized 4-field EPDFEN.
 * Falls back to 3-field (placement + turn + castling) only when en-passant formatting differs.
 */
export function lookupOpeningByFen(fen: string): OpeningInfo | null {
  if (!loaded || !fen) return null;
  const f4 = normalizeFen4(fen);
  const exact = byFen4.get(f4);
  if (exact) return exact;

  const f3 = normalizeFen3(fen);
  return byFen3.get(f3) ?? null;
}

export function isPositionInBook(fen: string): boolean {
  return lookupOpeningByFen(fen) !== null;
}

function lookupOpeningByMovesExact(sanMoves: string[]): OpeningInfo | null {
  if (!loaded || !sanMoves || sanMoves.length === 0) return null;
  const norm = extractNormalizedMoves(sanMoves);
  if (norm.length === 0) return null;
  return byMovesKey.get(norm.join(' ')) ?? null;
}

/**
 * Matches the longest known SAN move prefix (e.g. ['e4', 'c5', 'Nf3', 'd6', ...]).
 */
export function lookupOpeningByMoves(sanMoves: string[]): OpeningInfo | null {
  if (!loaded || !sanMoves || sanMoves.length === 0) return null;
  const norm = extractNormalizedMoves(sanMoves);
  for (let len = norm.length; len >= 1; len--) {
    const hit = byMovesKey.get(norm.slice(0, len).join(' '));
    if (hit) return hit;
  }
  return null;
}

/**
 * Returns the opening trace aligned with each ply in `fensAfterMoves`.
 * - If ply `i` hits the opening book exactly (by FEN transposition or exact SAN sequence),
 *   it returns `{ ...opening, inBook: true }`.
 * - Once out of book, it carries forward the deepest previously matched opening with
 *   `inBook: false` so UI can keep displaying the game's opening name while analysis
 *   correctly stops classifying moves as Book moves.
 */
export function getOpeningTrace(
  fensAfterMoves: string[],
  sanMoves?: string[]
): Array<OpeningInfo | null> {
  const trace: Array<OpeningInfo | null> = [];
  let lastKnown: OpeningInfo | null = null;

  for (let i = 0; i < fensAfterMoves.length; i++) {
    const fen = fensAfterMoves[i];
    let exact: OpeningInfo | null = fen ? lookupOpeningByFen(fen) : null;

    if (!exact && sanMoves && sanMoves.length > i) {
      exact = lookupOpeningByMovesExact(sanMoves.slice(0, i + 1));
    }

    if (exact) {
      lastKnown = exact;
      trace.push({ ...exact, inBook: true });
    } else if (lastKnown) {
      trace.push({ ...lastKnown, inBook: false });
    } else {
      trace.push(null);
    }
  }

  return trace;
}
