import type { Board, Color, PieceType, Pos } from './types';

export interface PremoveEntry {
  from: Pos;
  to: Pos;
  promotion?: PieceType;
}

export interface PremoveCastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface VirtualPremoveState {
  /** Board with all valid queued premoves applied visually (like Chess.com). */
  virtualBoard: Board;
  /** Filtered queue keeping only entries that were valid on the virtual board. */
  appliedPremoves: PremoveEntry[];
  /** Highlight map: key "r,c" -> { isFrom, isTo, stepNumbers[] } */
  highlights: Map<string, { isFrom: boolean; isTo: boolean; steps: number[] }>;
}

const KNIGHT_JUMPS: readonly [number, number][] = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];

const BISHOP_DIRS: readonly [number, number][] = [
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

const ROOK_DIRS: readonly [number, number][] = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

const QUEEN_DIRS: readonly [number, number][] = [
  ...BISHOP_DIRS,
  ...ROOK_DIRS,
];

function posKey(p: Pos): string {
  return `${p.r},${p.c}`;
}

function inBounds(r: number, c: number, size = 8): boolean {
  return r >= 0 && r < size && c >= 0 && c < size;
}

export function cloneBoardShallow(board: Board): Board {
  return board.map((row) => row.map((p) => (p ? { ...p } : null)));
}

/**
 * Returns all valid premove destination squares for the piece at `from` on `virtualBoard`.
 * - Must be owned by `myColor` and in bounds (0..7).
 * - Allows targeting empty squares, enemy non-king pieces, AND friendly pieces
 *   (e.g. premoving a pawn diagonally onto your own pawn when you expect it to be captured,
 *   or premoving a recapture with any piece).
 * - Never lands on an enemy King.
 * - Obeys each piece's standard chess movement geometry.
 */
export function getPremoveTargets(
  virtualBoard: Board,
  from: Pos,
  myColor: Color,
  castlingRights?: PremoveCastlingRights
): Pos[] {
  if (!inBounds(from.r, from.c)) return [];
  const piece = virtualBoard[from.r]?.[from.c];
  if (!piece || piece.color !== myColor) return [];

  const targets: Pos[] = [];

  const canLand = (r: number, c: number): boolean => {
    if (!inBounds(r, c)) return false;
    const target = virtualBoard[r]?.[c];
    if (target && target.color !== myColor && target.type === 'k') return false;
    return true;
  };

  if (piece.type === 'p') {
    const dir = myColor === 'w' ? -1 : 1;
    const startRow = myColor === 'w' ? 6 : 1;

    // Forward 1 regardless of occupancy (blocking piece may move or be captured)
    const r1 = from.r + dir;
    if (canLand(r1, from.c)) {
      targets.push({ r: r1, c: from.c });
    }
    // Forward 2 from start rank regardless of occupancy
    const r2 = from.r + 2 * dir;
    if (from.r === startRow && canLand(r2, from.c)) {
      targets.push({ r: r2, c: from.c });
    }

    // Diagonal forward 1 onto empty, enemy, or friendly squares (non-enemy-king)
    // so recapture premoves work even when your own piece is currently there
    for (const dc of [-1, 1]) {
      const nc = from.c + dc;
      if (canLand(r1, nc)) {
        targets.push({ r: r1, c: nc });
      }
    }

    return targets;
  }

  if (piece.type === 'n') {
    for (const [dr, dc] of KNIGHT_JUMPS) {
      const nr = from.r + dr;
      const nc = from.c + dc;
      if (canLand(nr, nc)) {
        targets.push({ r: nr, c: nc });
      }
    }
    return targets;
  }

  if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs =
      piece.type === 'b'
        ? BISHOP_DIRS
        : piece.type === 'r'
        ? ROOK_DIRS
        : QUEEN_DIRS;

    for (const [dr, dc] of dirs) {
      let nr = from.r + dr;
      let nc = from.c + dc;
      while (inBounds(nr, nc)) {
        const target = virtualBoard[nr]?.[nc];
        if (!target) {
          targets.push({ r: nr, c: nc });
        } else {
          if (target.color === myColor || target.type !== 'k') {
            targets.push({ r: nr, c: nc });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
    return targets;
  }

  if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = from.r + dr;
        const nc = from.c + dc;
        if (canLand(nr, nc)) {
          targets.push({ r: nr, c: nc });
        }
      }
    }

    // Castling (2 squares horizontally from home square if path clear & rook present)
    const homeRow = myColor === 'w' ? 7 : 0;
    if (from.r === homeRow && from.c === 4) {
      const canK = castlingRights
        ? myColor === 'w'
          ? castlingRights.wK
          : castlingRights.bK
        : true;
      const canQ = castlingRights
        ? myColor === 'w'
          ? castlingRights.wQ
          : castlingRights.bQ
        : true;

      if (
        canK &&
        !virtualBoard[homeRow]?.[5] &&
        !virtualBoard[homeRow]?.[6] &&
        virtualBoard[homeRow]?.[7]?.type === 'r' &&
        virtualBoard[homeRow]?.[7]?.color === myColor
      ) {
        targets.push({ r: homeRow, c: 6 });
      }

      if (
        canQ &&
        !virtualBoard[homeRow]?.[3] &&
        !virtualBoard[homeRow]?.[2] &&
        !virtualBoard[homeRow]?.[1] &&
        virtualBoard[homeRow]?.[0]?.type === 'r' &&
        virtualBoard[homeRow]?.[0]?.color === myColor
      ) {
        targets.push({ r: homeRow, c: 2 });
      }
    }

    return targets;
  }

  return targets;
}

/**
 * Checks whether a premove from -> to is valid to queue on the virtual board.
 * Delegates directly to `getPremoveTargets` so validation and visual target dots always match 100%.
 */
export function isQueueablePremove(
  virtualBoard: Board,
  from: Pos,
  to: Pos,
  myColor: Color,
  castlingRights?: PremoveCastlingRights
): boolean {
  if (!inBounds(from.r, from.c) || !inBounds(to.r, to.c)) return false;
  if (from.r === to.r && from.c === to.c) return false;
  return getPremoveTargets(virtualBoard, from, myColor, castlingRights).some(
    (t) => t.r === to.r && t.c === to.c
  );
}

/**
 * Applies a queue of premoves sequentially to a cloned copy of the real board.
 *
 * Rules matching Chess.com multi-premove behavior:
 * - Pieces visually move to their target squares immediately.
 * - Chained premoves using the same piece (e.g. Nf3 -> e5) read from the updated virtualBoard.
 * - Castling premoves (king moves 2 files horizontally) also move the corresponding rook visually.
 * - Pawn promotion premoves show as the promoted piece (defaults to queen).
 * - If any queued premove is invalid on the current virtualBoard, stop applying the rest of the chain cleanly.
 */
export function computeVirtualPremoveState(
  board: Board,
  premoves: PremoveEntry[],
  myColor: Color | null,
  castlingRights?: PremoveCastlingRights
): VirtualPremoveState {
  const virtualBoard = cloneBoardShallow(board);
  const appliedPremoves: PremoveEntry[] = [];
  const highlights = new Map<string, { isFrom: boolean; isTo: boolean; steps: number[] }>();

  if (!myColor || premoves.length === 0) {
    return { virtualBoard, appliedPremoves, highlights };
  }

  for (let i = 0; i < premoves.length; i++) {
    const pm = premoves[i];
    if (!isQueueablePremove(virtualBoard, pm.from, pm.to, myColor, castlingRights)) {
      // Stop here so we don't apply orphaned or illegal follow-up premoves.
      break;
    }

    const movingPiece = virtualBoard[pm.from.r]?.[pm.from.c];
    if (!movingPiece || movingPiece.color !== myColor) {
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
