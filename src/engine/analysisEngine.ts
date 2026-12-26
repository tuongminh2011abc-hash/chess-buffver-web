import { STANDARD_GAME_SETTINGS } from './buffs';
import {
  createInitialState,
  executeMove,
  getLegalMovesForGame,
  refreshCheckAndStatus,
} from './chessEngine';
import {
  ensureOpeningsLoaded,
  getOpeningTrace,
  isPositionInBook,
  type OpeningInfo,
} from './openings';
import { stateToFen, stockfishClient, type StockfishEvalLine } from './stockfishWorker';
import type { Board, Color, GameState, PieceType, Pos } from './types';
import type { SavedMatch } from '../utils/matchHistory';

export type MoveClassification =
  | 'book'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder'
  | 'variant';

export interface ClassificationMeta {
  id: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  bgColor: string;
  description: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  book: {
    id: 'book',
    label: 'Sách khai cuộc',
    symbol: '📖',
    color: '#c99b63',
    bgColor: 'rgba(201, 155, 99, 0.22)',
    description: 'Nước đi nằm trong lý thuyết khai cuộc chuẩn.',
  },
  great: {
    id: 'great',
    label: 'Tuyệt vời',
    symbol: '!',
    color: '#5c9ce6',
    bgColor: 'rgba(92, 156, 230, 0.22)',
    description: 'Nước đi nổi bật, vượt trội rõ rệt so với lựa chọn thứ hai.',
  },
  best: {
    id: 'best',
    label: 'Tốt nhất',
    symbol: '★',
    color: '#81b64c',
    bgColor: 'rgba(129, 182, 76, 0.22)',
    description: 'Nước đi tối ưu nhất theo Stockfish.',
  },
  excellent: {
    id: 'excellent',
    label: 'Xuất sắc',
    symbol: '✓',
    color: '#96bc4b',
    bgColor: 'rgba(150, 188, 75, 0.18)',
    description: 'Gần như tối ưu, chỉ hao hụt rất nhỏ.',
  },
  good: {
    id: 'good',
    label: 'Tốt',
    symbol: '○',
    color: '#95a5a6',
    bgColor: 'rgba(149, 165, 166, 0.18)',
    description: 'Nước đi ổn, giữ được thế trận.',
  },
  inaccuracy: {
    id: 'inaccuracy',
    label: 'Không chính xác',
    symbol: '?!',
    color: '#f7c045',
    bgColor: 'rgba(247, 192, 69, 0.22)',
    description: 'Hơi làm giảm lợi thế hoặc tạo cơ hội cho đối thủ.',
  },
  mistake: {
    id: 'mistake',
    label: 'Sai lầm',
    symbol: '?',
    color: '#e58f2a',
    bgColor: 'rgba(229, 143, 42, 0.22)',
    description: 'Làm mất lợi thế đáng kể.',
  },
  miss: {
    id: 'miss',
    label: 'Bỏ lỡ',
    symbol: '✕',
    color: '#eb6c6c',
    bgColor: 'rgba(235, 108, 108, 0.22)',
    description: 'Bỏ lỡ cơ hội trừng phạt sai lầm hoặc đòn chiếu hết.',
  },
  blunder: {
    id: 'blunder',
    label: 'Sai lầm nghiêm trọng',
    symbol: '??',
    color: '#ca3431',
    bgColor: 'rgba(202, 52, 49, 0.25)',
    description: 'Tự làm mất rất nhiều chất hoặc rơi vào thế thua / bị chiếu hết.',
  },
  variant: {
    id: 'variant',
    label: 'Biến thể',
    symbol: '✦',
    color: '#a855f7',
    bgColor: 'rgba(168, 85, 247, 0.22)',
    description: 'Nước đi có sự tác động của buff (chủ động/bị động) hoặc thiếu Vua — chỉ mang tính tham khảo.',
  },
};

export interface ReviewedPly {
  plyIndex: number; // 0-based index in match.moves
  moveNumber: number;
  color: Color;
  san: string;
  fenBefore: string;
  fenAfter: string;
  from?: Pos;
  to?: Pos;
  /** Eval after this move, normalized to White's perspective */
  evalCp: number | null;
  evalMate: number | null;
  /** Eval before this move (from fenBefore), normalized to White's perspective */
  evalBeforeCp?: number | null;
  evalBeforeMate?: number | null;
  /** Best move UCI recommended from fenBefore */
  bestMoveUci: string | null;
  bestMoveLines: StockfishEvalLine[];
  winPercentBefore: number;
  winPercentAfter: number;
  winPercentLoss: number;
  moveAccuracy?: number;
  classification: MoveClassification;
  /** Short Vietnamese explanation of the classification */
  reason?: string;
  /** Opening active at this ply (carried forward once reached, matching chess.com) */
  opening?: OpeningInfo | null;
  /** True when this ply landed on an exact opening-book position */
  inBook?: boolean;
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  /** Deepest / main opening recognized in this game */
  opening?: OpeningInfo | null;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  plies: ReviewedPly[];
}

export function emptyClassificationCounts(): Record<MoveClassification, number> {
  return {
    book: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
    variant: 0,
  };
}

/**
 * Convert Stockfish score (normalized to White's perspective) into White's Win% [0..100]
 * Uses Chess.com / Lichess logistic curve.
 * When `mate === 0`, pass `sideToMoveIfMateZero` (the side currently checkmated in that FEN).
 */
export function cpToWinPercent(
  cp: number | null,
  mate: number | null,
  sideToMoveIfMateZero?: Color
): number {
  if (mate !== null) {
    if (mate > 0) return 100;
    if (mate < 0) return 0;
    // mate === 0 means checkmate is already delivered on the board
    if (sideToMoveIfMateZero === 'b') return 100;
    if (sideToMoveIfMateZero === 'w') return 0;
    return 50;
  }
  if (cp === null) return 50;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function formatEvalScore(
  cp: number | null,
  mate: number | null,
  sideToMoveIfMateZero?: Color
): string {
  if (mate !== null) {
    if (mate === 0) {
      if (sideToMoveIfMateZero === 'b') return '1-0';
      if (sideToMoveIfMateZero === 'w') return '0-1';
      return 'M0';
    }
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (cp === null) return '0.0';
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Per-move accuracy [0..100] using the Lichess / Chess.com exponential curve on Win% loss.
 */
export function computeMoveAccuracy(winLoss: number): number {
  const loss = Math.max(0, winLoss);
  if (loss <= 0.01) return 100;
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
}

/**
 * Game accuracy [0..100] blending arithmetic and harmonic means of per-move accuracies
 * so blunders lower accuracy realistically rather than being smoothed away by Jensen's inequality.
 */
export function computeAccuracy(winLosses: number[]): number {
  if (winLosses.length === 0) return 100;
  const moveAccs = winLosses.map((wl) => computeMoveAccuracy(wl));
  const arithmeticMean = moveAccs.reduce((s, a) => s + a, 0) / moveAccs.length;
  const eps = 0.001;
  const harmonicMean =
    moveAccs.length / moveAccs.reduce((s, a) => s + 1 / Math.max(eps, a), 0);
  const blended = 0.5 * arithmeticMean + 0.5 * harmonicMean;
  return Math.max(0, Math.min(100, Math.round(blended * 10) / 10));
}

function parsePromotionFromSan(san: string): PieceType | undefined {
  const match = san.match(/=([QRBN])/i);
  if (!match) return undefined;
  return match[1].toLowerCase() as PieceType;
}

function sideToMoveFromFen(fen: string): Color {
  return fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

function uciMatches(playedUci: string | null, bestUci: string | null): boolean {
  if (!playedUci || !bestUci) return false;
  const p = playedUci.toLowerCase();
  const b = bestUci.toLowerCase();
  // If either includes a promotion piece, compare the full UCI (prevents underpromotion false "best")
  if (p.length >= 5 || b.length >= 5) {
    return p.slice(0, 5) === b.slice(0, 5);
  }
  return p.slice(0, 4) === b.slice(0, 4);
}

export function classifyMove(params: {
  mover: Color;
  playedUci: string | null;
  bestUci: string | null;
  bestWinWhite: number;
  secondBestWinWhite: number | null;
  afterWinWhite: number;
  prevMoveWasBlunder: boolean;
  isVariantPosition: boolean;
  isBookMove?: boolean;
  bestCp?: number | null;
  bestMate?: number | null;
  afterCp?: number | null;
  afterMate?: number | null;
}): { classification: MoveClassification; winLoss: number; reason?: string } {
  if (params.isVariantPosition) {
    return {
      classification: 'variant',
      winLoss: 0,
      reason: 'Nước đi có tác động của buff (chủ động/bị động) hoặc thiếu Vua.',
    };
  }

  if (params.isBookMove) {
    return {
      classification: 'book',
      winLoss: 0,
      reason: 'Nước đi lý thuyết khai cuộc.',
    };
  }

  const moverSign = params.mover === 'w' ? 1 : -1;
  const bestForMover = params.mover === 'w' ? params.bestWinWhite : 100 - params.bestWinWhite;
  const afterForMover = params.mover === 'w' ? params.afterWinWhite : 100 - params.afterWinWhite;
  const winLoss = Math.max(0, bestForMover - afterForMover);

  const bestCpForMover =
    params.bestCp !== undefined && params.bestCp !== null ? params.bestCp * moverSign : null;
  const afterCpForMover =
    params.afterCp !== undefined && params.afterCp !== null ? params.afterCp * moverSign : null;

  // Mate scores normalized to the mover's perspective (+ = mover mates, - = opponent mates)
  const bestMateForMover =
    params.bestMate !== undefined && params.bestMate !== null
      ? params.bestMate === 0
        ? 0
        : params.bestMate * moverSign
      : null;
  const afterMateForMover =
    params.afterMate !== undefined && params.afterMate !== null
      ? params.afterMate === 0
        ? 0
        : params.afterMate * moverSign
      : null;

  const isTopMove = uciMatches(params.playedUci, params.bestUci);
  const gapOverSecond =
    params.secondBestWinWhite !== null
      ? bestForMover -
        (params.mover === 'w' ? params.secondBestWinWhite : 100 - params.secondBestWinWhite)
      : null;

  // 1. Delivered immediate checkmate!
  if (params.afterMate === 0 && afterForMover >= 99.9) {
    if (gapOverSecond !== null && gapOverSecond >= 15) {
      return { classification: 'great', winLoss: 0, reason: 'Chiếu hết duy nhất!' };
    }
    return { classification: 'best', winLoss: 0, reason: 'Chiếu hết!' };
  }

  // 2. Blundered into a forced checkmate (was NOT already getting mated)
  const hadMateAgainst =
    (bestMateForMover !== null && bestMateForMover < 0) || bestForMover <= 2;
  const nowMateAgainst =
    (afterMateForMover !== null && afterMateForMover < 0) ||
    (params.afterMate === 0 && afterForMover <= 0.1);
  if (!hadMateAgainst && nowMateAgainst) {
    return {
      classification: 'blunder',
      winLoss: Math.max(winLoss, 25),
      reason: 'Đi vào thế bị chiếu hết!',
    };
  }

  // 3. Missed a forced checkmate
  const hadForcedMate = bestMateForMover !== null && bestMateForMover > 0;
  const keptForcedMate =
    (afterMateForMover !== null && afterMateForMover > 0) ||
    (params.afterMate === 0 && afterForMover >= 99.9);
  if (hadForcedMate && !keptForcedMate) {
    if (afterForMover <= 50) {
      return {
        classification: 'blunder',
        winLoss: Math.max(winLoss, 25),
        reason: 'Bỏ lỡ chiếu hết và đánh mất lợi thế!',
      };
    }
    return {
      classification: 'miss',
      winLoss: Math.max(winLoss, 10),
      reason: 'Bỏ lỡ đòn chiếu hết!',
    };
  }

  // 4. Exact top engine move (or practically identical)
  if (isTopMove) {
    if (gapOverSecond !== null && gapOverSecond >= 15 && bestForMover >= 45) {
      return {
        classification: 'great',
        winLoss: Math.min(winLoss, 0.5),
        reason: 'Nước đi vượt trội rõ rệt so với mọi lựa chọn khác.',
      };
    }
    return { classification: 'best', winLoss: Math.min(winLoss, 0.5) };
  }

  // Raw centipawn drop safety net for winning positions where logistic win% curve flattens
  const rawCpLoss =
    bestCpForMover !== null && afterCpForMover !== null
      ? bestCpForMover - afterCpForMover
      : null;

  if (winLoss <= 0.5 && (rawCpLoss === null || rawCpLoss < 150)) {
    if (gapOverSecond !== null && gapOverSecond >= 15 && bestForMover >= 45) {
      return {
        classification: 'great',
        winLoss,
        reason: 'Nước đi vượt trội rõ rệt so với lựa chọn thứ hai.',
      };
    }
    return { classification: 'best', winLoss };
  }

  // If player dropped >= 350 cp (e.g. hung a rook/queen) while winning, never rate as good/excellent
  if (rawCpLoss !== null && rawCpLoss >= 600 && afterForMover < 85 && bestForMover > 25) {
    return {
      classification: 'blunder',
      winLoss: Math.max(winLoss, 20),
      reason: 'Mất rất nhiều chất / lợi thế.',
    };
  }
  if (rawCpLoss !== null && rawCpLoss >= 350 && bestForMover > 25) {
    return {
      classification: 'mistake',
      winLoss: Math.max(winLoss, 12),
      reason: 'Mất chất đáng kể so với nước tốt nhất.',
    };
  }

  if (winLoss <= 2.0) {
    return { classification: 'excellent', winLoss };
  }
  if (winLoss <= 5.0) {
    return { classification: 'good', winLoss };
  }

  // 5. Miss (✕): opponent just blundered/mistook and we missed a big chance (>= 10% loss)
  if (params.prevMoveWasBlunder && winLoss >= 10 && bestForMover >= 58) {
    return {
      classification: 'miss',
      winLoss,
      reason: 'Bỏ lỡ cơ hội trừng phạt sai lầm của đối thủ.',
    };
  }

  if (winLoss <= 10.0) {
    return { classification: 'inaccuracy', winLoss };
  }
  if (winLoss <= 20.0) {
    return { classification: 'mistake', winLoss };
  }
  return {
    classification: 'blunder',
    winLoss,
    reason: 'Làm sụt giảm nghiêm trọng thế trận.',
  };
}

export function uciToMovePos(uci: string): { from: Pos; to: Pos; promo?: PieceType } | null {
  if (!uci || uci.length < 4) return null;
  const files = 'abcdefgh';
  const fc = files.indexOf(uci[0]);
  const fr = 8 - Number(uci[1]);
  const tc = files.indexOf(uci[2]);
  const tr = 8 - Number(uci[3]);
  if (fc < 0 || fc > 7 || fr < 0 || fr > 7 || tc < 0 || tc > 7 || tr < 0 || tr > 7) {
    return null;
  }
  const p = uci[4];
  const promo: PieceType | undefined =
    p === 'q' || p === 'r' || p === 'b' || p === 'n' ? p : undefined;
  return { from: { r: fr, c: fc }, to: { r: tr, c: tc }, promo };
}

export function posToUci(from: Pos, to: Pos, promo?: PieceType): string {
  const files = 'abcdefgh';
  return `${files[from.c]}${8 - from.r}${files[to.c]}${8 - to.r}${promo ?? ''}`;
}

export function fenToBoard(fen: string): { board: Board; turn: Color } {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || '8/8/8/8/8/8/8/8';
  const turn: Color = parts[1] === 'b' ? 'b' : 'w';

  const board: Board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const rows = placement.split('/');
  for (let r = 0; r < 8 && r < rows.length; r++) {
    let c = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        c += Number(ch);
      } else if (c < 8) {
        const lower = ch.toLowerCase();
        if ('pnbrqk'.includes(lower)) {
          board[r][c] = {
            id: `an_${r}_${c}_${ch}`,
            type: lower as PieceType,
            color: ch === lower ? 'b' : 'w',
          };
        }
        c += 1;
      }
    }
  }
  return { board, turn };
}

export function hasBothKingsInFen(fen: string): boolean {
  const placement = fen.split(/\s+/)[0] ?? '';
  return placement.includes('K') && placement.includes('k');
}

export function uciToSimpleSan(board: Board, uci: string): string {
  const coords = uciToMovePos(uci);
  if (!coords) return uci;
  const piece = board[coords.from.r]?.[coords.from.c];
  const target = board[coords.to.r]?.[coords.to.c];
  const files = 'abcdefgh';
  const toSq = `${files[coords.to.c]}${8 - coords.to.r}`;
  if (!piece) return uci;
  if (piece.type === 'k' && Math.abs(coords.to.c - coords.from.c) === 2) {
    return coords.to.c > coords.from.c ? 'O-O' : 'O-O-O';
  }
  const pChar = piece.type === 'p' ? '' : piece.type.toUpperCase();
  const cap = target ? 'x' : '';
  const prefix = piece.type === 'p' && target ? files[coords.from.c] : pChar;
  const promo = coords.promo ? `=${coords.promo.toUpperCase()}` : '';
  return `${prefix}${cap}${toSq}${promo}`;
}

function fenToStandardGameState(fen: string): GameState {
  const files = 'abcdefgh';
  const base = createInitialState({ ...STANDARD_GAME_SETTINGS, mode: 'standard' });
  const parts = fen.trim().split(/\s+/);
  const { board, turn } = fenToBoard(fen);
  const castlingStr = parts[2] ?? '-';
  const epStr = parts[3] ?? '-';
  const halfMoveClock = Number(parts[4] ?? 0) || 0;
  const fullMoveNumber = Math.max(1, Number(parts[5] ?? 1) || 1);

  let enPassant: Pos | null = null;
  if (epStr !== '-' && epStr.length === 2) {
    const ec = files.indexOf(epStr[0]);
    const er = 8 - Number(epStr[1]);
    if (ec >= 0 && ec < 8 && er >= 0 && er < 8) {
      enPassant = { r: er, c: ec };
    }
  }

  return refreshCheckAndStatus({
    ...base,
    board,
    turn,
    castling: {
      wK: castlingStr.includes('K'),
      wQ: castlingStr.includes('Q'),
      bK: castlingStr.includes('k'),
      bQ: castlingStr.includes('q'),
    },
    enPassant,
    halfMoveClock,
    fullMoveNumber,
    status: 'playing',
    result: null,
    pendingPromotion: null,
    pendingBuffDraft: null,
    history: [],
  });
}

function stripSanSuffix(san: string): string {
  return san.replace(/[+#!?]+$/g, '').trim();
}

function isBuffAffectedMove(
  match: SavedMatch,
  plyIndex: number,
  fenBefore: string,
  fenAfter: string
): boolean {
  const mv = match.moves[plyIndex];
  if (mv.buffUsed) return true;
  if (!hasBothKingsInFen(fenBefore) || !hasBothKingsInFen(fenAfter)) return true;
  // Backward compatibility for older saved matches without explicit passive buffUsed
  if (mv.san.startsWith('[') || mv.san.includes('(Hậu thoát!)')) return true;
  if (plyIndex > 0) {
    const prev = match.moves[plyIndex - 1];
    if (prev.color === mv.color && !prev.buffUsed && !prev.san.startsWith('[')) {
      return true;
    }
  }
  return false;
}

/**
 * Saved games store simplified FENs without castling rights or en-passant squares.
 * Replay standard moves from initialFen so Stockfish and Opening Book receive exact full FENs.
 * After a buff move, re-sync from the resulting FEN so subsequent normal moves can still be
 * reconstructed cleanly instead of staying permanently diverged.
 */
function reconstructMatchFens(match: SavedMatch): {
  initialFen: string;
  fensAfter: string[];
} {
  const fensAfter: string[] = [];
  let state: GameState | null = null;
  try {
    state = fenToStandardGameState(match.initialFen);
  } catch {
    state = null;
  }

  for (let i = 0; i < match.moves.length; i++) {
    const mv = match.moves[i];
    if (!state || mv.buffUsed || mv.san.startsWith('[') || !hasBothKingsInFen(mv.fenAfter)) {
      fensAfter.push(mv.fenAfter);
      try {
        state = hasBothKingsInFen(mv.fenAfter) ? fenToStandardGameState(mv.fenAfter) : null;
      } catch {
        state = null;
      }
      continue;
    }

    const legal = getLegalMovesForGame(state);
    const promo = parsePromotionFromSan(mv.san);
    const expectedPlacement = mv.fenAfter.split(/\s+/)[0] ?? '';

    let matched = mv.from && mv.to
      ? legal.find(
          (m) =>
            m.from.r === mv.from!.r &&
            m.from.c === mv.from!.c &&
            m.to.r === mv.to!.r &&
            m.to.c === mv.to!.c
        )
      : undefined;

    if (!matched) {
      const targetSan = stripSanSuffix(mv.san);
      matched = legal.find((m) => {
        const next = executeMove(state!, m, promo);
        const lastSan = next.history[next.history.length - 1]?.san ?? '';
        return stripSanSuffix(lastSan) === targetSan;
      });
    }

    if (!matched) {
      fensAfter.push(mv.fenAfter);
      try {
        state = hasBothKingsInFen(mv.fenAfter) ? fenToStandardGameState(mv.fenAfter) : null;
      } catch {
        state = null;
      }
      continue;
    }

    const nextState = executeMove(state, matched, promo);
    const nextFen = stateToFen(nextState);
    if (!nextFen || (nextFen.split(/\s+/)[0] ?? '') !== expectedPlacement) {
      fensAfter.push(mv.fenAfter);
      try {
        state = hasBothKingsInFen(mv.fenAfter) ? fenToStandardGameState(mv.fenAfter) : null;
      } catch {
        state = null;
      }
      continue;
    }

    state = nextState;
    fensAfter.push(nextFen);
  }

  return { initialFen: match.initialFen, fensAfter };
}

function getTerminalEvalForFen(
  fen: string
):
  | { isTerminal: true; cp: number | null; mate: number | null; winWhite: number }
  | { isTerminal: false } {
  if (!hasBothKingsInFen(fen)) return { isTerminal: false };
  const state = fenToStandardGameState(fen);
  const turn = state.turn;
  // In standard chess, checkmate is when side to move is in check and has zero safe moves
  if (state.inCheck[turn] && (state.isCheckmateIgnoreKing || state.status === 'finished')) {
    return {
      isTerminal: true,
      cp: null,
      mate: 0,
      winWhite: turn === 'b' ? 100 : 0,
    };
  }
  // Stalemate: not in check, game finished as draw
  if (!state.inCheck[turn] && state.status === 'finished' && state.result?.winner === 'draw') {
    return {
      isTerminal: true,
      cp: 0,
      mate: null,
      winWhite: 50,
    };
  }
  return { isTerminal: false };
}

export async function analyzeSavedMatch(
  match: SavedMatch,
  opts: {
    depth?: number;
    moveTimeMs?: number;
    onProgress?: (done: number, total: number) => void;
    shouldCancel?: () => boolean;
  } = {}
): Promise<GameReviewSummary | null> {
  const depth = opts.depth ?? 12;
  const moveTimeMs = opts.moveTimeMs ?? 450;
  const total = match.moves.length;

  // Load opening book (fast async cached JSON) and reset Stockfish hash for clean review
  await Promise.all([ensureOpeningsLoaded().catch(() => undefined), stockfishClient.newGame()]);
  if (opts.shouldCancel?.()) return null;

  const { initialFen, fensAfter } = reconstructMatchFens(match);
  const sanMoves = match.moves.map((m) => m.san);
  const openingTrace = getOpeningTrace(fensAfter, sanMoves);

  // Determine the deepest/main opening reached during the game
  let gameOpening: OpeningInfo | null = null;
  for (let i = openingTrace.length - 1; i >= 0; i--) {
    if (openingTrace[i]) {
      gameOpening = openingTrace[i];
      break;
    }
  }

  const counts = {
    w: emptyClassificationCounts(),
    b: emptyClassificationCounts(),
  };
  const winLosses: { w: number[]; b: number[] } = { w: [], b: [] };
  const plies: ReviewedPly[] = [];

  // Cache evaluation per FEN position so each ply reuses the previous ply's afterEval
  type CachedEval = {
    cp: number | null;
    mate: number | null;
    winWhite: number;
    bestMove: string | null;
    lines: StockfishEvalLine[];
    isTerminal?: boolean;
  };
  const evalCache = new Map<string, CachedEval>();

  const evalFen = async (fen: string): Promise<CachedEval> => {
    const cached = evalCache.get(fen);
    if (cached) return cached;

    if (!hasBothKingsInFen(fen)) {
      const empty: CachedEval = {
        cp: null,
        mate: null,
        winWhite: 50,
        bestMove: null,
        lines: [],
        isTerminal: false,
      };
      evalCache.set(fen, empty);
      return empty;
    }

    const terminal = getTerminalEvalForFen(fen);
    if (terminal.isTerminal) {
      const data = {
        cp: terminal.cp,
        mate: terminal.mate,
        winWhite: terminal.winWhite,
        bestMove: null,
        lines: [],
        isTerminal: true,
      };
      evalCache.set(fen, data);
      return data;
    }

    const res = await stockfishClient.analyzePosition(fen, {
      depth,
      moveTimeMs,
      multiPv: 2,
    });
    const top = res?.lines[0];
    const side = sideToMoveFromFen(fen);
    const cp = top?.cp ?? null;
    const mate = top?.mate ?? null;
    const winWhite = cpToWinPercent(cp, mate, side);
    const data = {
      cp,
      mate,
      winWhite,
      bestMove: res?.bestMove || top?.uci || null,
      lines: res?.lines ?? [],
      isTerminal: res?.isTerminal,
    };
    evalCache.set(fen, data);
    return data;
  };

  let prevMoveWasBlunder = false;

  for (let i = 0; i < total; i++) {
    if (opts.shouldCancel?.()) return null;

    const mv = match.moves[i];
    const fenBefore = i === 0 ? initialFen : fensAfter[i - 1];
    const fenAfter = fensAfter[i];
    const isVariant = isBuffAffectedMove(match, i, fenBefore, fenAfter);

    const activeOpening = openingTrace[i] ?? null;
    const exactInBook = !isVariant && (activeOpening?.inBook === true || isPositionInBook(fenAfter));

    const beforeEval = await evalFen(fenBefore);
    if (opts.shouldCancel?.()) return null;
    const afterEval = await evalFen(fenAfter);
    if (opts.shouldCancel?.()) return null;

    const bestWinWhite = beforeEval.winWhite;
    const secondLine = beforeEval.lines[1];
    const secondBestWinWhite = secondLine
      ? cpToWinPercent(secondLine.cp, secondLine.mate, sideToMoveFromFen(fenBefore))
      : null;
    const afterWinWhite = afterEval.winWhite;

    const promo = parsePromotionFromSan(mv.san);
    const playedUci = mv.from && mv.to ? posToUci(mv.from, mv.to, promo) : null;

    const { classification, winLoss, reason } = classifyMove({
      mover: mv.color,
      playedUci,
      bestUci: beforeEval.bestMove,
      bestWinWhite,
      secondBestWinWhite,
      afterWinWhite,
      prevMoveWasBlunder,
      isVariantPosition:
        isVariant || (!beforeEval.isTerminal && beforeEval.lines.length === 0),
      isBookMove: exactInBook,
      bestCp: beforeEval.cp,
      bestMate: beforeEval.mate,
      afterCp: afterEval.cp,
      afterMate: afterEval.mate,
    });

    const moveAcc =
      classification === 'book'
        ? 100
        : classification === 'variant'
        ? undefined
        : computeMoveAccuracy(winLoss);

    prevMoveWasBlunder = classification === 'blunder' || classification === 'mistake';
    counts[mv.color][classification] += 1;
    if (classification !== 'variant' && classification !== 'book') {
      winLosses[mv.color].push(winLoss);
    }

    plies.push({
      plyIndex: i,
      moveNumber: mv.moveNumber,
      color: mv.color,
      san: mv.san,
      fenBefore,
      fenAfter,
      from: mv.from,
      to: mv.to,
      evalCp: afterEval.cp,
      evalMate: afterEval.mate,
      evalBeforeCp: beforeEval.cp,
      evalBeforeMate: beforeEval.mate,
      bestMoveUci: beforeEval.bestMove,
      bestMoveLines: beforeEval.lines,
      winPercentBefore: bestWinWhite,
      winPercentAfter: afterWinWhite,
      winPercentLoss: winLoss,
      moveAccuracy: moveAcc,
      classification,
      reason,
      opening: activeOpening,
      inBook: exactInBook,
    });

    opts.onProgress?.(i + 1, total);
  }

  return {
    whiteAccuracy: computeAccuracy(winLosses.w),
    blackAccuracy: computeAccuracy(winLosses.b),
    opening: gameOpening,
    counts,
    plies,
  };
}
