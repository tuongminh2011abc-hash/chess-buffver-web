import type { Board, Color, GameState, Pos } from '../engine/types';

export interface SavedMove {
  moveNumber: number;
  color: Color;
  san: string;
  fenAfter: string;
  from?: Pos;
  to?: Pos;
  buffGained?: string;
  buffUsed?: string;
  kingLost?: Color;
}

export interface SavedMatch {
  id: string;
  playedAt: number;
  mode: 'standard' | 'custom';
  whiteName: string;
  blackName: string;
  isBotGame: boolean;
  botElo?: number;
  isOnline?: boolean;
  result: { winner: Color | 'draw'; reason: string };
  totalMoves: number;
  initialFen: string;
  moves: SavedMove[];
  hasBuffActivity: boolean;
}

const HISTORY_KEY = 'chessbuff_match_history_v1';
const MAX_SAVED_MATCHES = 60;

export function boardToPlacement(board: Board): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let rowStr = '';
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) {
        empty += 1;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  return rows.join('/');
}

export function createSimpleFen(board: Board, turn: Color): string {
  return `${boardToPlacement(board)} ${turn} - - 0 1`;
}

export const INITIAL_STANDARD_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function createSavedMatchFromGame(
  game: GameState,
  meta: {
    whiteName: string;
    blackName: string;
    isBotGame: boolean;
    botElo?: number;
    isOnline?: boolean;
  }
): SavedMatch | null {
  if (game.status !== 'finished' || !game.result || game.history.length === 0) {
    return null;
  }

  let hasBuffActivity =
    game.buffs.w.length > 0 ||
    game.buffs.b.length > 0 ||
    game.kingCaptured.w ||
    game.kingCaptured.b;

  const moves: SavedMove[] = game.history.map((h) => {
    if (h.buffGained || h.buffUsed || h.kingLost) {
      hasBuffActivity = true;
    }
    const nextTurn: Color = h.color === 'w' ? 'b' : 'w';
    return {
      moveNumber: h.moveNumber,
      color: h.color,
      san: h.san,
      fenAfter: createSimpleFen(h.boardSnapshot, nextTurn),
      from: h.lastMove?.from,
      to: h.lastMove?.to,
      ...(h.buffGained ? { buffGained: `${h.buffGained.buff.icon} ${h.buffGained.buff.name}` } : {}),
      ...(h.buffUsed ? { buffUsed: h.buffUsed.buffName } : {}),
      ...(h.kingLost ? { kingLost: h.kingLost } : {}),
    };
  });

  return {
    id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    playedAt: Date.now(),
    mode: game.settings.mode === 'standard' ? 'standard' : 'custom',
    whiteName: meta.whiteName,
    blackName: meta.blackName,
    isBotGame: meta.isBotGame,
    botElo: meta.botElo,
    isOnline: meta.isOnline,
    result: game.result,
    totalMoves: moves.length,
    initialFen: INITIAL_STANDARD_FEN,
    moves,
    hasBuffActivity,
  };
}

export function loadMatchHistory(): SavedMatch[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedMatch[]) : [];
  } catch {
    return [];
  }
}

function persistHistory(list: SavedMatch[]): void {
  let trimmed = list.slice(0, MAX_SAVED_MATCHES);
  while (trimmed.length >= 0) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
      return;
    } catch {
      if (trimmed.length === 0) return;
      trimmed = trimmed.slice(0, Math.max(0, trimmed.length - 5));
    }
  }
}

export function saveMatchToHistory(match: SavedMatch): SavedMatch[] {
  const existing = loadMatchHistory();
  const next = [match, ...existing.filter((m) => m.id !== match.id)].slice(0, MAX_SAVED_MATCHES);
  persistHistory(next);
  return next;
}

export function deleteMatchFromHistory(id: string): SavedMatch[] {
  const next = loadMatchHistory().filter((m) => m.id !== id);
  persistHistory(next);
  return next;
}

export function clearMatchHistory(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}
