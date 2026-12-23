import { stockfishClient, type StockfishEvalLine } from './stockfishWorker';
import type { Board, Color, PieceType, Pos } from './types';
import type { SavedMatch } from '../utils/matchHistory';

export type MoveClassification =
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
    description: 'Bỏ lỡ cơ hội trừng phạt sai lầm của đối thủ.',
  },
  blunder: {
    id: 'blunder',
    label: 'Sai lầm nghiêm trọng',
    symbol: '??',
    color: '#ca3431',
    bgColor: 'rgba(202, 52, 49, 0.25)',
    description: 'Tự làm mất rất nhiều chất hoặc rơi vào thế thua.',
  },
  variant: {
    id: 'variant',
    label: 'Biến thể',
    symbol: '✦',
    color: '#a855f7',
    bgColor: 'rgba(168, 85, 247, 0.22)',
    description: 'Thế cờ có buff/mất Vua — chỉ mang tính tham khảo.',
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
  /** Eval normalized to White's perspective */
  evalCp: number | null;
  evalMate: number | null;
  /** Best move UCI recommended from fenBefore */
  bestMoveUci: string | null;
  bestMoveLines: StockfishEvalLine[];
  winPercentBefore: number;
  winPercentAfter: number;
  winPercentLoss: number;
  classification: MoveClassification;
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  plies: ReviewedPly[];
}

export function emptyClassificationCounts(): Record<MoveClassification, number> {
  return {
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
 */
export function cpToWinPercent(cp: number | null, mate: number | null): number {
  if (mate !== null) {
    if (mate > 0) return 100;
    if (mate < 0) return 0;
    return 50;
  }
  if (cp === null) return 50;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function formatEvalScore(cp: number | null, mate: number | null): string {
  if (mate !== null) {
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (cp === null) return '0.0';
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

export function computeAccuracy(winLosses: number[]): number {
  if (winLosses.length === 0) return 100;
  const avgLoss = winLosses.reduce((s, v) => s + Math.max(0, v), 0) / winLosses.length;
  const raw = 103.1668 * Math.exp(-0.04354 * avgLoss) - 3.1669;
  return Math.max(0, Math.min(100, Math.round(raw * 10) / 10));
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
}): { classification: MoveClassification; winLoss: number } {
  if (params.isVariantPosition) {
    return { classification: 'variant', winLoss: 0 };
  }

  const moverSign = params.mover === 'w' ? 1 : -1;
  const bestForMover = params.mover === 'w' ? params.bestWinWhite : 100 - params.bestWinWhite;
  const afterForMover = params.mover === 'w' ? params.afterWinWhite : 100 - params.afterWinWhite;
  const winLoss = Math.max(0, bestForMover - afterForMover);

  const isTopMove =
    !!params.playedUci &&
    !!params.bestUci &&
    params.playedUci.slice(0, 4) === params.bestUci.slice(0, 4);

  // Check Great (!): best move and significantly better than second best move
  if (params.secondBestWinWhite !== null) {
    const secondForMover =
      params.mover === 'w' ? params.secondBestWinWhite : 100 - params.secondBestWinWhite;
    const gapOverSecond = bestForMover - secondForMover;
    if ((isTopMove || winLoss <= 0.6) && gapOverSecond >= 12) {
      return { classification: 'great', winLoss };
    }
  }

  if (isTopMove || winLoss <= 0.6) {
    return { classification: 'best', winLoss: Math.min(winLoss, 0.5) };
  }
  if (winLoss <= 2.2) {
    return { classification: 'excellent', winLoss };
  }
  if (winLoss <= 5.5) {
    return { classification: 'good', winLoss };
  }

  // Miss (✕): opponent just blundered and we missed a big chance (>= 10% loss)
  if (params.prevMoveWasBlunder && winLoss >= 10 && moverSign * (params.bestWinWhite - 50) > 10) {
    return { classification: 'miss', winLoss };
  }

  if (winLoss <= 10) {
    return { classification: 'inaccuracy', winLoss };
  }
  if (winLoss <= 20) {
    return { classification: 'mistake', winLoss };
  }
  return { classification: 'blunder', winLoss };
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

export async function analyzeSavedMatch(
  match: SavedMatch,
  opts: {
    depth?: number;
    moveTimeMs?: number;
    onProgress?: (done: number, total: number) => void;
    shouldCancel?: () => boolean;
  } = {}
): Promise<GameReviewSummary | null> {
  const depth = opts.depth ?? 10;
  const moveTimeMs = opts.moveTimeMs ?? 240;
  const total = match.moves.length;

  const counts = {
    w: emptyClassificationCounts(),
    b: emptyClassificationCounts(),
  };
  const winLosses: { w: number[]; b: number[] } = { w: [], b: [] };
  const plies: ReviewedPly[] = [];

  // Cache evaluation per FEN position so each ply only runs Stockfish once!
  const evalCache = new Map<
    string,
    { cp: number | null; mate: number | null; bestMove: string | null; lines: StockfishEvalLine[] }
  >();

  const evalFen = async (fen: string) => {
    const cached = evalCache.get(fen);
    if (cached) return cached;
    if (!hasBothKingsInFen(fen)) {
      const empty = { cp: null, mate: null, bestMove: null, lines: [] };
      evalCache.set(fen, empty);
      return empty;
    }
    const res = await stockfishClient.analyzePosition(fen, {
      depth,
      moveTimeMs,
      multiPv: 2,
    });
    const top = res?.lines[0];
    const data = {
      cp: top?.cp ?? null,
      mate: top?.mate ?? null,
      bestMove: res?.bestMove || top?.uci || null,
      lines: res?.lines ?? [],
    };
    evalCache.set(fen, data);
    return data;
  };

  let prevMoveWasBlunder = false;

  for (let i = 0; i < total; i++) {
    if (opts.shouldCancel?.()) return null;

    const mv = match.moves[i];
    const fenBefore = i === 0 ? match.initialFen : match.moves[i - 1].fenAfter;
    const fenAfter = mv.fenAfter;
    const isVariant =
      !!mv.buffUsed || !hasBothKingsInFen(fenBefore) || !hasBothKingsInFen(fenAfter);

    const beforeEval = await evalFen(fenBefore);
    if (opts.shouldCancel?.()) return null;
    const afterEval = i === total - 1 ? await evalFen(fenAfter) : await evalFen(fenAfter);
    if (opts.shouldCancel?.()) return null;

    const bestWinWhite = cpToWinPercent(beforeEval.cp, beforeEval.mate);
    const secondLine = beforeEval.lines[1];
    const secondBestWinWhite = secondLine
      ? cpToWinPercent(secondLine.cp, secondLine.mate)
      : null;
    const afterWinWhite = cpToWinPercent(afterEval.cp, afterEval.mate);

    const playedUci =
      mv.from && mv.to
        ? posToUci(mv.from, mv.to)
        : null;

    const { classification, winLoss } = classifyMove({
      mover: mv.color,
      playedUci,
      bestUci: beforeEval.bestMove,
      bestWinWhite,
      secondBestWinWhite,
      afterWinWhite,
      prevMoveWasBlunder,
      isVariantPosition: isVariant || beforeEval.lines.length === 0,
    });

    prevMoveWasBlunder = classification === 'blunder' || classification === 'mistake';
    counts[mv.color][classification] += 1;
    if (classification !== 'variant') {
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
      bestMoveUci: beforeEval.bestMove,
      bestMoveLines: beforeEval.lines,
      winPercentBefore: bestWinWhite,
      winPercentAfter: afterWinWhite,
      winPercentLoss: winLoss,
      classification,
    });

    opts.onProgress?.(i + 1, total);
  }

  return {
    whiteAccuracy: computeAccuracy(winLosses.w),
    blackAccuracy: computeAccuracy(winLosses.b),
    counts,
    plies,
  };
}
