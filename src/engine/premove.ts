import type { Board, Color, PieceType, Pos } from './types';

export interface PremoveEntry {
  from: Pos;
  to: Pos;
  promotion?: PieceType;
}

export interface VirtualPremoveState {
  /** Board with all valid queued premoves applied visually (like Chess.com). */
  virtualBoard: Board;
  /** Filtered queue keeping only entries that had a matching piece on the virtual board. */
  appliedPremoves: PremoveEntry[];
  /** Highlight map: key "r,c" -> { isFrom, isTo, stepNumbers[] } */
  highlights: Map<string, { isFrom: boolean; isTo: boolean; steps: number[] }>;
}

function posKey(p: Pos): string {
  return `${p.r},${p.c}`;
}

export function cloneBoardShallow(board: Board): Board {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

/**
 * Applies a queue of premoves sequentially to a cloned copy of the real board.
 *
 * Rules matching Chess.com multi-premove behavior:
 * - Pieces visually move to their target squares immediately.
 * - Chained premoves using the same piece (e.g. Nf3 -> e5) read from the updated virtualBoard.
 * - Castling premoves (king moves 2 files horizontally) also move the corresponding rook visually.
 * - Pawn promotion premoves show as the promoted piece (defaults to queen).
 * - If a queued premove references a square that no longer holds a friendly piece on the
 *   virtual board, stop applying the rest of the chain cleanly.
 */
export function computeVirtualPremoveState(
  board: Board,
  premoves: PremoveEntry[],
  myColor: Color | null
): VirtualPremoveState {
  const virtualBoard = cloneBoardShallow(board);
  const appliedPremoves: PremoveEntry[] = [];
  const highlights = new Map<string, { isFrom: boolean; isTo: boolean; steps: number[] }>();

  if (!myColor || premoves.length === 0) {
    return { virtualBoard, appliedPremoves, highlights };
  }

  for (let i = 0; i < premoves.length; i++) {
    const pm = premoves[i];
    if (pm.from.r === pm.to.r && pm.from.c === pm.to.c) continue;
    const movingPiece = virtualBoard[pm.from.r]?.[pm.from.c];
    if (!movingPiece || movingPiece.color !== myColor) {
      // Stop here so we don't apply orphaned follow-up premoves on an inconsistent board.
      break;
    }

    const promoRow = myColor === 'w' ? 0 : 7;
    const isPromo = movingPiece.type === 'p' && pm.to.r === promoRow;
    const nextType: PieceType = isPromo ? (pm.promotion ?? 'q') : movingPiece.type;

    // Handle castling visual rook move
    if (
      movingPiece.type === 'k' &&
      pm.from.r === pm.to.r &&
      Math.abs(pm.to.c - pm.from.c) === 2
    ) {
      const rookFromC = pm.to.c > pm.from.c ? 7 : 0;
      const rookToC = pm.to.c > pm.from.c ? pm.to.c - 1 : pm.to.c + 1;
      const rook = virtualBoard[pm.from.r]?.[rookFromC];
      if (rook && rook.type === 'r' && rook.color === myColor) {
        virtualBoard[pm.from.r][rookFromC] = null;
        virtualBoard[pm.from.r][rookToC] = { ...rook };
      }
    }

    // Handle en passant visual capture (diagonal pawn move onto empty square)
    if (
      movingPiece.type === 'p' &&
      pm.from.c !== pm.to.c &&
      !virtualBoard[pm.to.r]?.[pm.to.c]
    ) {
      const capturedPawn = virtualBoard[pm.from.r]?.[pm.to.c];
      if (capturedPawn && capturedPawn.type === 'p' && capturedPawn.color !== myColor) {
        virtualBoard[pm.from.r][pm.to.c] = null;
      }
    }

    virtualBoard[pm.from.r][pm.from.c] = null;
    virtualBoard[pm.to.r][pm.to.c] = { ...movingPiece, type: nextType };

    const stepNum = appliedPremoves.length + 1;
    appliedPremoves.push(pm);

    const fk = posKey(pm.from);
    const prevFrom = highlights.get(fk) ?? { isFrom: false, isTo: false, steps: [] };
    highlights.set(fk, { ...prevFrom, isFrom: true });

    const tk = posKey(pm.to);
    const prevTo = highlights.get(tk) ?? { isFrom: false, isTo: false, steps: [] };
    highlights.set(tk, {
      ...prevTo,
      isTo: true,
      steps: [...prevTo.steps, stepNum],
    });
  }

  return { virtualBoard, appliedPremoves, highlights };
}

/**
 * Checks whether a premove from -> to is acceptable to queue on the virtual board.
 * Follows Chess.com semantics: must originate from an owned piece on the virtual board,
 * must move to a different square, and must not land on a piece that isn't a valid recapture.
 */
export function isQueueablePremove(
  virtualBoard: Board,
  from: Pos,
  to: Pos,
  myColor: Color
): boolean {
  if (from.r === to.r && from.c === to.c) return false;
  if (from.r < 0 || from.r > 7 || from.c < 0 || from.c > 7) return false;
  if (to.r < 0 || to.r > 7 || to.c < 0 || to.c > 7) return false;
  const piece = virtualBoard[from.r]?.[from.c];
  if (!piece || piece.color !== myColor) return false;
  const target = virtualBoard[to.r]?.[to.c];
  // Don't allow overwriting your own piece visually on the virtual board
  if (target && target.color === myColor) return false;
  return true;
}
