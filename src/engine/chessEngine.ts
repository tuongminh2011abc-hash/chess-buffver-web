import {
  BUFF_CATALOG,
  DEFAULT_GAME_SETTINGS,
  emptyCaptureReq,
  getThreeRandomBuffsForTier,
  getTierConditionGroups,
  hasBuff,
} from './buffs';
import type {
  Board,
  BuffDef,
  BuffId,
  BuffInstance,
  BuffTier,
  CapturePieceKey,
  Color,
  GameSettings,
  GameState,
  Move,
  Piece,
  PieceType,
  Pos,
} from './types';

let idCounter = 1;
function nextId(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}_${idCounter}_${Math.random().toString(36).slice(2, 6)}`;
}

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function createInitialBoard(): Board {
  const backRank: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Board = Array.from({ length: 8 }, () => Array(8).fill(null));

  for (let c = 0; c < 8; c++) {
    board[0][c] = { id: nextId('b'), type: backRank[c], color: 'b' };
    board[1][c] = { id: nextId('b'), type: 'p', color: 'b' };
    board[6][c] = { id: nextId('w'), type: 'p', color: 'w' };
    board[7][c] = { id: nextId('w'), type: backRank[c], color: 'w' };
  }
  return board;
}

export function createInitialState(settings: GameSettings = DEFAULT_GAME_SETTINGS): GameState {
  const board = createInitialBoard();
  const state: GameState = {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassant: null,
    halfMoveClock: 0,
    fullMoveNumber: 1,
    buffs: { w: [], b: [] },
    tierProgress: {
      w: {
        common: emptyCaptureReq(),
        uncommon: emptyCaptureReq(),
        rare: emptyCaptureReq(),
        ultimate: emptyCaptureReq(),
      },
      b: {
        common: emptyCaptureReq(),
        uncommon: emptyCaptureReq(),
        rare: emptyCaptureReq(),
        ultimate: emptyCaptureReq(),
      },
    },
    groupProgress: {
      w: {
        common: getTierConditionGroups(settings.tierConfig.common).map(() => 0),
        uncommon: getTierConditionGroups(settings.tierConfig.uncommon).map(() => 0),
        rare: getTierConditionGroups(settings.tierConfig.rare).map(() => 0),
        ultimate: getTierConditionGroups(settings.tierConfig.ultimate).map(() => 0),
      },
      b: {
        common: getTierConditionGroups(settings.tierConfig.common).map(() => 0),
        uncommon: getTierConditionGroups(settings.tierConfig.uncommon).map(() => 0),
        rare: getTierConditionGroups(settings.tierConfig.rare).map(() => 0),
        ultimate: getTierConditionGroups(settings.tierConfig.ultimate).map(() => 0),
      },
    },
    rerollsLeft: { w: settings.maxRerolls, b: settings.maxRerolls },
    kingCaptured: { w: false, b: false },
    inCheck: { w: false, b: false },
    isCheckmateIgnoreKing: false,
    pawnForwardCaptureActive: false,
    pawnSprintActive: { w: false, b: false },
    extraTurnPending: false,
    extraTurnNoCapture: false,
    capturedBy: { w: [], b: [] },
    history: [],
    positionCounts: {},
    lastMove: null,
    pendingPromotion: null,
    pendingBuffDraft: null,
    pendingBuffQueue: [],
    status: 'playing',
    result: null,
    settings,
  };
  return refreshCheckAndStatus(state);
}

export function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

export function posToAlgebraic(pos: Pos): string {
  const files = 'abcdefgh';
  return `${files[pos.c]}${8 - pos.r}`;
}

export function findKing(board: Board, color: Color): Pos | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'k') {
        return { r, c };
      }
    }
  }
  return null;
}

export function countPieces(board: Board, color: Color): number {
  let count = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.color === color) count += 1;
    }
  }
  return count;
}

function getPseudoMovesForPiece(
  board: Board,
  pos: Pos,
  state: Pick<
    GameState,
    'castling' | 'enPassant' | 'buffs' | 'pawnForwardCaptureActive' | 'pawnSprintActive' | 'turn'
  >,
  forAttackCheck = false
): Move[] {
  const piece = board[pos.r][pos.c];
  if (!piece) return [];
  if (!forAttackCheck && piece.frozenForTurns && piece.frozenForTurns > 0) {
    return [];
  }

  const color = piece.color;
  const enemy = opposite(color);
  const playerBuffs = state.buffs[color];
  const moves: Move[] = [];

  const addMove = (toR: number, toC: number, extra?: Partial<Move>) => {
    moves.push({
      from: pos,
      to: { r: toR, c: toC },
      piece,
      captured: board[toR][toC],
      ...extra,
    });
  };

  if (piece.type === 'p') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;

    if (!forAttackCheck) {
      // Forward 1
      const r1 = pos.r + dir;
      if (inBounds(r1, pos.c)) {
        if (!board[r1][pos.c]) {
          addMove(r1, pos.c);
          // Forward 2 (start row OR active pawn_sprint buff)
          const r2 = pos.r + 2 * dir;
          const canSprint =
            pos.r === startRow || (state.pawnSprintActive?.[color] && color === state.turn);
          if (canSprint && inBounds(r2, pos.c) && !board[r2][pos.c]) {
            addMove(r2, pos.c, {
              buffTag: pos.r !== startRow ? 'Tốt Thần Tốc' : undefined,
            });
          }
        } else if (
          state.pawnForwardCaptureActive &&
          color === state.turn &&
          board[r1][pos.c]?.color === enemy &&
          !(board[r1][pos.c]?.type === 'r' && hasBuff(state.buffs[enemy], 'rook_armor'))
        ) {
          addMove(r1, pos.c, { buffTag: 'Tốt Xung Phong' });
        }
      }

      // Retreat 1 (only pawns marked with canRetreat)
      if (piece.canRetreat) {
        const rb = pos.r - dir;
        if (inBounds(rb, pos.c) && !board[rb][pos.c]) {
          addMove(rb, pos.c, { buffTag: 'Tốt Lùi Bước' });
        }
      }
    }

    // Diagonal captures
    for (const dc of [-1, 1]) {
      const nr = pos.r + dir;
      const nc = pos.c + dc;
      if (!inBounds(nr, nc)) continue;
      if (forAttackCheck) {
        addMove(nr, nc);
      } else {
        const target = board[nr][nc];
        if (
          target &&
          target.color === enemy &&
          !(target.type === 'r' && hasBuff(state.buffs[enemy], 'rook_armor'))
        ) {
          addMove(nr, nc);
        } else if (
          state.enPassant &&
          state.enPassant.r === nr &&
          state.enPassant.c === nc
        ) {
          const epTarget = board[pos.r][nc];
          if (epTarget && epTarget.color === enemy && epTarget.type === 'p') {
            addMove(nr, nc, { isEnPassant: true, captured: epTarget });
          }
        }
      }
    }
    return moves;
  }

  if (piece.type === 'n') {
    const jumps = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of jumps) {
      const nr = pos.r + dr;
      const nc = pos.c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = board[nr][nc];
      if (!target || target.color === enemy) {
        addMove(nr, nc);
      }
    }
    // Knight 1-step orthogonal (non-capture)
    if (!forAttackCheck && hasBuff(playerBuffs, 'knight_step')) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = pos.r + dr;
        const nc = pos.c + dc;
        if (inBounds(nr, nc) && !board[nr][nc]) {
          addMove(nr, nc, { buffTag: 'Mã Cận Chiến' });
        }
      }
    }
    return moves;
  }

  if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs: [number, number][] = [];
    if (piece.type === 'b' || piece.type === 'q') {
      dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    }
    if (piece.type === 'r' || piece.type === 'q') {
      dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    }

    const bishopPierce = piece.type === 'b' && hasBuff(playerBuffs, 'bishop_pierce');
    const rookPierce = piece.type === 'r' && hasBuff(playerBuffs, 'rook_pierce');

    for (const [dr, dc] of dirs) {
      let nr = pos.r + dr;
      let nc = pos.c + dc;
      let pierced = false;

      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        const pierceExtra = pierced
          ? {
              buffTag: piece.type === 'b' ? 'Tượng Bóng Tối' : 'Xe Xuyên Phá',
              usedPierce: true,
            }
          : undefined;
        if (!target) {
          addMove(nr, nc, pierceExtra);
        } else {
          if (target.color === enemy) {
            addMove(nr, nc, pierceExtra);
          }
          // Can we pierce?
          const canBishopPierce = bishopPierce && !pierced && target.color === color;
          const canRookPierce = rookPierce && !pierced && target.type === 'p' && target.color === color;
          if (canBishopPierce || canRookPierce) {
            pierced = true;
          } else {
            break;
          }
        }
        nr += dr;
        nc += dc;
      }
    }
    return moves;
  }

  if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = pos.r + dr;
        const nc = pos.c + dc;
        if (!inBounds(nr, nc)) continue;
        const target = board[nr][nc];
        if (!target || target.color === enemy) {
          addMove(nr, nc);
        }
      }
    }

    // Castling
    if (!forAttackCheck) {
      const homeRow = color === 'w' ? 7 : 0;
      if (pos.r === homeRow && pos.c === 4) {
        const canK = color === 'w' ? state.castling.wK : state.castling.bK;
        const canQ = color === 'w' ? state.castling.wQ : state.castling.bQ;

        if (
          canK &&
          !board[homeRow][5] &&
          !board[homeRow][6] &&
          board[homeRow][7]?.type === 'r' &&
          board[homeRow][7]?.color === color &&
          !isSquareAttacked(board, { r: homeRow, c: 4 }, enemy, state) &&
          !isSquareAttacked(board, { r: homeRow, c: 5 }, enemy, state) &&
          !isSquareAttacked(board, { r: homeRow, c: 6 }, enemy, state)
        ) {
          addMove(homeRow, 6, { isCastle: 'K' });
        }

        if (
          canQ &&
          !board[homeRow][3] &&
          !board[homeRow][2] &&
          !board[homeRow][1] &&
          board[homeRow][0]?.type === 'r' &&
          board[homeRow][0]?.color === color &&
          !isSquareAttacked(board, { r: homeRow, c: 4 }, enemy, state) &&
          !isSquareAttacked(board, { r: homeRow, c: 3 }, enemy, state) &&
          !isSquareAttacked(board, { r: homeRow, c: 2 }, enemy, state)
        ) {
          addMove(homeRow, 2, { isCastle: 'Q' });
        }
      }
    }
    return moves;
  }

  return moves;
}

export function isSquareAttacked(
  board: Board,
  target: Pos,
  byColor: Color,
  state: Pick<
    GameState,
    'castling' | 'enPassant' | 'buffs' | 'pawnForwardCaptureActive' | 'pawnSprintActive' | 'turn'
  >
): boolean {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.color !== byColor) continue;
      const attacks = getPseudoMovesForPiece(board, { r, c }, state, true);
      if (attacks.some((m) => m.to.r === target.r && m.to.c === target.c)) {
        return true;
      }
    }
  }
  return false;
}

function applyMoveOnBoard(board: Board, move: Move): Board {
  const next = cloneBoard(board);
  const moving = { ...move.piece };

  // Handle promotion if specified
  if (move.promotion) {
    moving.type = move.promotion;
  }

  next[move.from.r][move.from.c] = null;
  if (move.isEnPassant) {
    next[move.from.r][move.to.c] = null;
  }
  next[move.to.r][move.to.c] = moving;

  if (move.isCastle === 'K') {
    const row = move.from.r;
    next[row][5] = next[row][7];
    next[row][7] = null;
  } else if (move.isCastle === 'Q') {
    const row = move.from.r;
    next[row][3] = next[row][0];
    next[row][0] = null;
  }

  return next;
}

export function getLegalMovesForGame(state: GameState): Move[] {
  if (state.status !== 'playing' || state.pendingPromotion || state.pendingBuffDraft) {
    return [];
  }

  const color = state.turn;
  const enemy = opposite(color);
  let allPseudo: Move[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (p && p.color === color) {
        allPseudo.push(...getPseudoMovesForPiece(state.board, { r, c }, state, false));
      }
    }
  }

  if (state.extraTurnNoCapture) {
    allPseudo = allPseudo.filter((m) => !m.captured);
  }

  const kingPos = findKing(state.board, color);
  if (!kingPos) {
    // King already captured -> all pseudo-legal moves are legal!
    return allPseudo;
  }

  const safeMoves = allPseudo.filter((m) => {
    const nextBoard = applyMoveOnBoard(state.board, m);
    const nextKing = findKing(nextBoard, color);
    if (!nextKing) return true;
    return !isSquareAttacked(nextBoard, nextKing, enemy, state);
  });

  if (safeMoves.length > 0) {
    return safeMoves;
  }

  // No safe moves: either Checkmate (inCheck) or Stalemate (!inCheck).
  // Per variant rules:
  // - On checkmate: King CANNOT move (nor capture checking piece); player can ignore King and move any OTHER piece!
  // - Stalemate is dropped: allow non-King moves (or all pseudo if no other piece exists).
  const nonKingMoves = allPseudo.filter((m) => m.piece.type !== 'k');
  if (state.inCheck[color]) {
    return nonKingMoves;
  }
  return nonKingMoves.length > 0 ? nonKingMoves : allPseudo;
}

export function refreshCheckAndStatus(state: GameState): GameState {
  const next = { ...state };
  const wKing = findKing(next.board, 'w');
  const bKing = findKing(next.board, 'b');

  next.kingCaptured = {
    w: wKing === null,
    b: bKing === null,
  };

  next.inCheck = {
    w: wKing ? isSquareAttacked(next.board, wKing, 'b', next) : false,
    b: bKing ? isSquareAttacked(next.board, bKing, 'w', next) : false,
  };

  // Check if current turn is in checkmate (in check and 0 safe moves)
  next.isCheckmateIgnoreKing = false;
  if (next.status === 'playing' && next.inCheck[next.turn]) {
    const enemy = opposite(next.turn);
    let hasSafe = false;
    for (let r = 0; r < 8 && !hasSafe; r++) {
      for (let c = 0; c < 8 && !hasSafe; c++) {
        const p = next.board[r][c];
        if (p && p.color === next.turn) {
          const pseudo = getPseudoMovesForPiece(next.board, { r, c }, next, false);
          for (const m of pseudo) {
            const nb = applyMoveOnBoard(next.board, m);
            const nk = findKing(nb, next.turn);
            if (nk && !isSquareAttacked(nb, nk, enemy, next)) {
              hasSafe = true;
              break;
            }
          }
        }
      }
    }
    if (!hasSafe) {
      next.isCheckmateIgnoreKing = true;
    }
  }

  // Check if 0 pieces left for either side
  if (next.status === 'playing') {
    if (countPieces(next.board, 'w') === 0) {
      next.status = 'finished';
      next.result = { winner: 'b', reason: 'Đen đã ăn sạch toàn bộ quân Trắng!' };
    } else if (countPieces(next.board, 'b') === 0) {
      next.status = 'finished';
      next.result = { winner: 'w', reason: 'Trắng đã ăn sạch toàn bộ quân Đen!' };
    }
  }

  return next;
}

function buildSan(move: Move, inCheckAfter: boolean): string {
  if (move.isCastle === 'K') return inCheckAfter ? 'O-O+' : 'O-O';
  if (move.isCastle === 'Q') return inCheckAfter ? 'O-O-O+' : 'O-O-O';

  const pieceChar = move.piece.type === 'p' ? '' : move.piece.type.toUpperCase();
  const fromFile = posToAlgebraic(move.from)[0];
  const toSq = posToAlgebraic(move.to);
  const captureChar = move.captured ? 'x' : '';
  const prefix = move.piece.type === 'p' && move.captured ? fromFile : pieceChar;
  const promo = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  const checkSuffix = inCheckAfter ? '+' : '';
  return `${prefix}${captureChar}${toSq}${promo}${checkSuffix}`;
}

function tryQueenImmortalEscape(board: Board, color: Color): Pos | null {
  const kingPos = findKing(board, color);
  if (kingPos) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = kingPos.r + dr;
        const nc = kingPos.c + dc;
        if (inBounds(nr, nc) && !board[nr][nc]) {
          return { r: nr, c: nc };
        }
      }
    }
  }
  const backRow = color === 'w' ? 7 : 0;
  for (let c = 0; c < 8; c++) {
    if (!board[backRow][c]) return { r: backRow, c };
  }
  return null;
}

function decrementFrozenForColor(board: Board, color: Color): Board {
  return board.map((row) =>
    row.map((p) => {
      if (p && p.color === color && p.frozenForTurns && p.frozenForTurns > 0) {
        return { ...p, frozenForTurns: p.frozenForTurns - 1 };
      }
      return p;
    })
  );
}

function boardHash(board: Board, turn: Color): string {
  return (
    turn +
    ':' +
    board
      .map((row) => row.map((p) => (p ? `${p.color}${p.type}` : '.')).join(''))
      .join('/')
  );
}

function decrementBuffUse(
  buffs: BuffInstance[],
  defId: BuffId
): BuffInstance[] {
  let consumedOne = false;
  const result: BuffInstance[] = [];
  for (const b of buffs) {
    if (!consumedOne && b.defId === defId) {
      consumedOne = true;
      if (b.usesLeft === undefined || b.usesLeft <= 1) {
        continue; // remove buff
      }
      result.push({ ...b, usesLeft: b.usesLeft - 1 });
    } else {
      result.push(b);
    }
  }
  return result;
}

function hasQueenFrenzySupport(board: Board, queenPos: Pos, color: Color): boolean {
  let minorCount = 0;
  let pawnCount = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = queenPos.r + dr;
      const nc = queenPos.c + dc;
      if (!inBounds(nr, nc)) continue;
      const p = board[nr][nc];
      if (!p || p.color !== color) continue;
      if (p.type === 'n' || p.type === 'b') minorCount += 1;
      else if (p.type === 'p') pawnCount += 1;
    }
  }
  return minorCount >= 1 && pawnCount >= 2;
}

export function executeMove(
  state: GameState,
  move: Move,
  promotionType?: PieceType
): GameState {
  // Check if pawn promotion is needed
  const isPawnPromo =
    move.piece.type === 'p' &&
    ((move.piece.color === 'w' && move.to.r === 0) ||
      (move.piece.color === 'b' && move.to.r === 7));

  if (isPawnPromo && !promotionType) {
    return {
      ...state,
      pendingPromotion: {
        from: move.from,
        to: move.to,
        color: move.piece.color,
        isCastle: move.isCastle,
        isEnPassant: move.isEnPassant,
      },
    };
  }

  const finalMove: Move = promotionType ? { ...move, promotion: promotionType } : move;
  const attacker = state.turn;
  const defender = opposite(attacker);

  let nextBoard = cloneBoard(state.board);
  let capturedPiece = finalMove.captured ? { ...finalMove.captured } : null;
  let queenEscaped = false;

  // Queen Immortal check
  if (
    capturedPiece &&
    capturedPiece.type === 'q' &&
    hasBuff(state.buffs[defender], 'queen_immortal')
  ) {
    // Apply move first without queen, then see if queen can teleport
    const tempBoard = applyMoveOnBoard(nextBoard, finalMove);
    const escapePos = tryQueenImmortalEscape(tempBoard, defender);
    if (escapePos) {
      tempBoard[escapePos.r][escapePos.c] = { ...capturedPiece };
      nextBoard = tempBoard;
      capturedPiece = null;
      queenEscaped = true;
    } else {
      nextBoard = applyMoveOnBoard(nextBoard, finalMove);
    }
  } else {
    nextBoard = applyMoveOnBoard(nextBoard, finalMove);
  }

  // Update castling rights
  const castling = { ...state.castling };
  if (finalMove.piece.type === 'k') {
    if (attacker === 'w') {
      castling.wK = false;
      castling.wQ = false;
    } else {
      castling.bK = false;
      castling.bQ = false;
    }
  }
  if (finalMove.piece.type === 'r') {
    if (finalMove.from.r === 7 && finalMove.from.c === 7) castling.wK = false;
    if (finalMove.from.r === 7 && finalMove.from.c === 0) castling.wQ = false;
    if (finalMove.from.r === 0 && finalMove.from.c === 7) castling.bK = false;
    if (finalMove.from.r === 0 && finalMove.from.c === 0) castling.bQ = false;
  }
  if (capturedPiece?.type === 'r') {
    if (finalMove.to.r === 7 && finalMove.to.c === 7) castling.wK = false;
    if (finalMove.to.r === 7 && finalMove.to.c === 0) castling.wQ = false;
    if (finalMove.to.r === 0 && finalMove.to.c === 7) castling.bK = false;
    if (finalMove.to.r === 0 && finalMove.to.c === 0) castling.bQ = false;
  }

  // En passant target
  let enPassant: Pos | null = null;
  if (finalMove.piece.type === 'p' && Math.abs(finalMove.to.r - finalMove.from.r) === 2) {
    enPassant = {
      r: (finalMove.from.r + finalMove.to.r) / 2,
      c: finalMove.from.c,
    };
  }

  // Buffs update
  const nextBuffs = {
    w: [...state.buffs.w],
    b: [...state.buffs.b],
  };

  if (queenEscaped) {
    const idx = nextBuffs[defender].findIndex((b) => b.defId === 'queen_immortal');
    if (idx !== -1) nextBuffs[defender].splice(idx, 1);
  }

  // Consume limited-use buffs triggered by this move
  let nextPawnSprintActive = { ...state.pawnSprintActive };
  const attackerStartRow = attacker === 'w' ? 6 : 1;
  if (
    nextPawnSprintActive[attacker] &&
    finalMove.piece.type === 'p' &&
    finalMove.from.r !== attackerStartRow &&
    Math.abs(finalMove.to.r - finalMove.from.r) === 2
  ) {
    nextBuffs[attacker] = decrementBuffUse(nextBuffs[attacker], 'pawn_sprint');
    nextPawnSprintActive[attacker] = false;
  }

  if (finalMove.buffTag === 'Mã Cận Chiến') {
    nextBuffs[attacker] = decrementBuffUse(nextBuffs[attacker], 'knight_step');
  }

  if (finalMove.usedPierce && capturedPiece) {
    if (finalMove.piece.type === 'b') {
      nextBuffs[attacker] = decrementBuffUse(nextBuffs[attacker], 'bishop_pierce');
    } else if (finalMove.piece.type === 'r') {
      nextBuffs[attacker] = decrementBuffUse(nextBuffs[attacker], 'rook_pierce');
    }
  }

  const nextCapturedBy = {
    w: [...state.capturedBy.w],
    b: [...state.capturedBy.b],
  };

  let kingLost: Color | undefined;
  const nextProgress = {
    w: {
      common: { ...state.tierProgress.w.common },
      uncommon: { ...state.tierProgress.w.uncommon },
      rare: { ...state.tierProgress.w.rare },
      ultimate: { ...state.tierProgress.w.ultimate },
    },
    b: {
      common: { ...state.tierProgress.b.common },
      uncommon: { ...state.tierProgress.b.uncommon },
      rare: { ...state.tierProgress.b.rare },
      ultimate: { ...state.tierProgress.b.ultimate },
    },
  };
  const nextGroupProgress = {
    w: {
      common: [...(state.groupProgress?.w.common ?? [])],
      uncommon: [...(state.groupProgress?.w.uncommon ?? [])],
      rare: [...(state.groupProgress?.w.rare ?? [])],
      ultimate: [...(state.groupProgress?.w.ultimate ?? [])],
    },
    b: {
      common: [...(state.groupProgress?.b.common ?? [])],
      uncommon: [...(state.groupProgress?.b.uncommon ?? [])],
      rare: [...(state.groupProgress?.b.rare ?? [])],
      ultimate: [...(state.groupProgress?.b.ultimate ?? [])],
    },
  };
  const draftsQueue: NonNullable<GameState['pendingBuffQueue']> = [];

  if (capturedPiece) {
    nextCapturedBy[attacker].push(capturedPiece.type);

    if (capturedPiece.type === 'k') {
      kingLost = defender;
      nextBuffs[defender] = []; // Lose ALL buffs when King is captured!
    } else if (countPieces(nextBoard, defender) > 0) {
      const capKey = capturedPiece.type as CapturePieceKey;
      const tiers: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate'];

      for (const tier of tiers) {
        const cfg = state.settings.tierConfig[tier];
        if (!cfg.enabled || cfg.max <= 0) continue;
        const groups = getTierConditionGroups(cfg);
        if (groups.length === 0) continue;

        const gProg = nextGroupProgress[attacker][tier];
        while (gProg.length < groups.length) gProg.push(0);

        let updated = false;
        groups.forEach((g, idx) => {
          if (g.count > 0 && g.pieces.includes(capKey)) {
            gProg[idx] += 1;
            updated = true;
          }
        });
        if (!updated) continue;

        const hasPositiveGroup = groups.some((g) => g.count > 0 && g.pieces.length > 0);
        const satisfied =
          hasPositiveGroup &&
          groups.every((g, idx) => g.count <= 0 || gProg[idx] >= g.count);

        if (satisfied) {
          groups.forEach((g, idx) => {
            gProg[idx] = Math.max(0, gProg[idx] - g.count);
          });
          const choices = getThreeRandomBuffsForTier(tier, nextBuffs[attacker]);
          if (choices.length > 0) {
            draftsQueue.push({
              color: attacker,
              tier,
              choices,
              selectedNewBuff: null,
            });
          }
        }
      }
    }
  }
  const pendingBuffDraft: GameState['pendingBuffDraft'] = draftsQueue[0] ?? null;
  const pendingBuffQueue: GameState['pendingBuffQueue'] = draftsQueue.slice(1);

  // Handle turn progression (check double_turn OR queen_frenzy)
  const queenFrenzyTriggered =
    finalMove.piece.type === 'q' &&
    !!capturedPiece &&
    hasBuff(nextBuffs[attacker], 'queen_frenzy') &&
    hasQueenFrenzySupport(state.board, finalMove.from, attacker);
  const isExtraTurnTrigger = state.extraTurnPending || queenFrenzyTriggered;
  const nextTurn = isExtraTurnTrigger ? attacker : defender;
  const nextExtraTurnNoCapture = isExtraTurnTrigger;

  // Decrement frozen turns for the side that just finished moving
  nextBoard = decrementFrozenForColor(nextBoard, attacker);

  const nextHalfMove =
    finalMove.piece.type === 'p' || capturedPiece ? 0 : state.halfMoveClock + 1;
  const nextFullMove =
    attacker === 'b' && !isExtraTurnTrigger
      ? state.fullMoveNumber + 1
      : state.fullMoveNumber;

  const defKingPos = findKing(nextBoard, defender);
  const inCheckAfter = defKingPos
    ? isSquareAttacked(nextBoard, defKingPos, attacker, {
        castling,
        enPassant,
        buffs: nextBuffs,
        pawnForwardCaptureActive: false,
        pawnSprintActive: nextPawnSprintActive,
        turn: nextTurn,
      })
    : false;

  const san = buildSan(finalMove, inCheckAfter) + (queenEscaped ? ' (Hậu thoát!)' : '');
  const hash = boardHash(nextBoard, nextTurn);
  const nextCounts = {
    ...state.positionCounts,
    [hash]: (state.positionCounts[hash] || 0) + 1,
  };

  let nextState: GameState = {
    ...state,
    board: nextBoard,
    turn: nextTurn,
    castling,
    enPassant,
    halfMoveClock: nextHalfMove,
    fullMoveNumber: nextFullMove,
    buffs: nextBuffs,
    tierProgress: nextProgress,
    groupProgress: nextGroupProgress,
    pawnForwardCaptureActive: false,
    pawnSprintActive: nextPawnSprintActive,
    extraTurnPending: false,
    extraTurnNoCapture: nextExtraTurnNoCapture,
    capturedBy: nextCapturedBy,
    lastMove: { from: finalMove.from, to: finalMove.to },
    pendingPromotion: null,
    pendingBuffDraft,
    pendingBuffQueue,
    positionCounts: nextCounts,
    history: [
      ...state.history,
      {
        moveNumber: state.fullMoveNumber,
        color: attacker,
        san,
        boardSnapshot: cloneBoard(nextBoard),
        lastMove: { from: finalMove.from, to: finalMove.to },
        kingLost,
      },
    ],
  };

  nextState = refreshCheckAndStatus(nextState);

  // Prevent infinite loops via 3-fold repetition or 50-move rule
  if (nextState.status === 'playing') {
    if (nextCounts[hash] >= 3) {
      nextState.status = 'finished';
      nextState.result = { winner: 'draw', reason: 'Hòa do lặp lại thế cờ 3 lần!' };
    } else if (nextHalfMove >= 100) {
      nextState.status = 'finished';
      nextState.result = { winner: 'draw', reason: 'Hòa theo luật 50 nước!' };
    }
  }

  return nextState;
}

function advanceDraftQueue(state: GameState): GameState {
  if (state.pendingBuffQueue.length === 0) {
    return { ...state, pendingBuffDraft: null };
  }
  const [nextItem, ...rest] = state.pendingBuffQueue;
  const refreshedChoices = getThreeRandomBuffsForTier(
    nextItem.tier,
    state.buffs[nextItem.color]
  );
  if (refreshedChoices.length === 0) {
    return advanceDraftQueue({ ...state, pendingBuffQueue: rest });
  }
  return {
    ...state,
    pendingBuffDraft: {
      ...nextItem,
      choices: refreshedChoices,
    },
    pendingBuffQueue: rest,
  };
}

function createBuffInstance(def: BuffDef): BuffInstance {
  return {
    instanceId: nextId('buff'),
    defId: def.id,
    ...(def.maxUses !== undefined ? { usesLeft: def.maxUses } : {}),
  };
}

export function selectBuffFromDraft(state: GameState, chosen: BuffDef): GameState {
  if (!state.pendingBuffDraft) return state;
  const { color, tier } = state.pendingBuffDraft;
  const currentInTier = state.buffs[color].filter(
    (b) => BUFF_CATALOG[b.defId].tier === tier
  ).length;
  const tierMax = state.settings.tierConfig[tier].max;

  if (currentInTier < tierMax) {
    const nextBuffs = {
      w: [...state.buffs.w],
      b: [...state.buffs.b],
    };
    nextBuffs[color].push(createBuffInstance(chosen));

    const nextHistory = [...state.history];
    if (nextHistory.length > 0) {
      nextHistory[nextHistory.length - 1] = {
        ...nextHistory[nextHistory.length - 1],
        buffGained: { color, buff: chosen },
      };
    }

    return advanceDraftQueue({
      ...state,
      buffs: nextBuffs,
      history: nextHistory,
    });
  }

  // Tier is full -> enter step 2 (pick old buff to replace or discard)
  return {
    ...state,
    pendingBuffDraft: {
      ...state.pendingBuffDraft,
      selectedNewBuff: chosen,
    },
  };
}

export function replaceBuffFromDraft(
  state: GameState,
  replaceInstanceId: string | null
): GameState {
  if (!state.pendingBuffDraft || !state.pendingBuffDraft.selectedNewBuff) {
    return advanceDraftQueue(state);
  }
  const { color, selectedNewBuff } = state.pendingBuffDraft;
  const nextBuffs = {
    w: [...state.buffs.w],
    b: [...state.buffs.b],
  };

  if (replaceInstanceId) {
    const idx = nextBuffs[color].findIndex((b) => b.instanceId === replaceInstanceId);
    if (idx !== -1) {
      nextBuffs[color][idx] = createBuffInstance(selectedNewBuff);
    }
  }

  const nextHistory = [...state.history];
  if (replaceInstanceId && nextHistory.length > 0) {
    nextHistory[nextHistory.length - 1] = {
      ...nextHistory[nextHistory.length - 1],
      buffGained: { color, buff: selectedNewBuff },
    };
  }

  return advanceDraftQueue({
    ...state,
    buffs: nextBuffs,
    history: nextHistory,
  });
}

export function rejectBuffDraft(state: GameState): GameState {
  if (!state.pendingBuffDraft) return state;
  const { color } = state.pendingBuffDraft;
  return advanceDraftQueue({
    ...state,
    rerollsLeft: {
      ...state.rerollsLeft,
      [color]: state.rerollsLeft[color] + 1,
    },
  });
}

export function rerollBuffDraft(state: GameState): GameState {
  if (!state.pendingBuffDraft) return state;
  const { color, tier, choices } = state.pendingBuffDraft;
  if (state.rerollsLeft[color] <= 0) return state;

  const excludeIds = choices.map((c) => c.id);
  const nextChoices = getThreeRandomBuffsForTier(tier, state.buffs[color], excludeIds);

  return {
    ...state,
    rerollsLeft: {
      ...state.rerollsLeft,
      [color]: state.rerollsLeft[color] - 1,
    },
    pendingBuffDraft: {
      ...state.pendingBuffDraft,
      choices: nextChoices,
      selectedNewBuff: null,
    },
  };
}

export function consumeBuffInstance(
  state: GameState,
  color: Color,
  instanceId: string
): GameState['buffs'] {
  const nextBuffs = {
    w: [...state.buffs.w],
    b: [...state.buffs.b],
  };
  nextBuffs[color] = nextBuffs[color].filter((b) => b.instanceId !== instanceId);
  return nextBuffs;
}

function finalizeActiveTurnBuff(
  state: GameState,
  nextBoard: Board,
  nextBuffs: GameState['buffs'],
  nextCapturedBy: GameState['capturedBy'],
  san: string,
  buffName: string,
  costsTurn: boolean,
  _capturedPiece?: Piece | null,
  lastMovePos?: { from: Pos; to: Pos } | null
): GameState {
  const attacker = state.turn;
  const defender = opposite(attacker);
  const nextTurn = costsTurn ? (state.extraTurnPending ? attacker : defender) : attacker;

  const boardOut = costsTurn ? decrementFrozenForColor(nextBoard, attacker) : nextBoard;
  // Active kill buffs (e.g. Thiên Thạch, Bắn Tỉa) do NOT grant new buffs.
  const pendingBuffDraft: GameState['pendingBuffDraft'] = null;

  const nextState: GameState = {
    ...state,
    board: boardOut,
    turn: nextTurn,
    buffs: nextBuffs,
    capturedBy: nextCapturedBy,
    extraTurnPending: costsTurn ? false : state.extraTurnPending,
    extraTurnNoCapture: costsTurn && state.extraTurnPending ? true : false,
    pawnForwardCaptureActive: costsTurn ? false : state.pawnForwardCaptureActive,
    fullMoveNumber:
      costsTurn && attacker === 'b' && !state.extraTurnPending
        ? state.fullMoveNumber + 1
        : state.fullMoveNumber,
    lastMove: lastMovePos ?? state.lastMove,
    pendingBuffDraft,
    history: [
      ...state.history,
      {
        moveNumber: state.fullMoveNumber,
        color: attacker,
        san,
        boardSnapshot: cloneBoard(boardOut),
        lastMove: lastMovePos ?? state.lastMove,
        buffUsed: { color: attacker, buffName },
      },
    ],
  };

  return refreshCheckAndStatus(nextState);
}

// === ACTIVE BUFF EXECUTORS ===

export function activateFreeBuff(
  state: GameState,
  instanceId: string,
  defId: BuffId
): GameState {
  const color = state.turn;
  const buffName = BUFF_CATALOG[defId].name;

  if (defId === 'pawn_sprint') {
    if (state.pawnSprintActive[color]) return state;
    return {
      ...state,
      pawnSprintActive: { ...state.pawnSprintActive, [color]: true },
      history: [
        ...state.history,
        {
          moveNumber: state.fullMoveNumber,
          color,
          san: `[${buffName}]`,
          boardSnapshot: cloneBoard(state.board),
          lastMove: state.lastMove,
          buffUsed: { color, buffName },
        },
      ],
    };
  }

  const nextBuffs = consumeBuffInstance(state, color, instanceId);

  if (defId === 'double_turn') {
    return {
      ...state,
      buffs: nextBuffs,
      extraTurnPending: true,
      history: [
        ...state.history,
        {
          moveNumber: state.fullMoveNumber,
          color,
          san: `[${buffName}]`,
          boardSnapshot: cloneBoard(state.board),
          lastMove: state.lastMove,
          buffUsed: { color, buffName },
        },
      ],
    };
  }

  return state;
}

export function executePawnRetreatAssign(
  state: GameState,
  instanceId: string,
  pawnPositions: Pos[]
): GameState {
  const nextBoard = cloneBoard(state.board);
  for (const pos of pawnPositions) {
    const p = nextBoard[pos.r][pos.c];
    if (p && p.color === state.turn && p.type === 'p') {
      nextBoard[pos.r][pos.c] = { ...p, canRetreat: true };
    }
  }
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const label = pawnPositions.map(posToAlgebraic).join(', ');
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Lùi bước: ${label}]`,
    'Tốt Lùi Bước',
    false
  );
}

export function executePawnForwardCapture(
  state: GameState,
  instanceId: string,
  from: Pos,
  to: Pos
): GameState {
  const piece = state.board[from.r][from.c];
  const captured = state.board[to.r][to.c];
  if (!piece || !captured) return state;

  const consumedBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const stateWithConsumed: GameState = {
    ...state,
    buffs: consumedBuffs,
  };
  const next = executeMove(stateWithConsumed, {
    from,
    to,
    piece,
    captured,
    buffTag: 'Tốt Xung Phong',
  });
  if (next.history.length > state.history.length) {
    const nextHistory = [...next.history];
    nextHistory[nextHistory.length - 1] = {
      ...nextHistory[nextHistory.length - 1],
      buffUsed: { color: state.turn, buffName: 'Tốt Xung Phong' },
    };
    return { ...next, history: nextHistory };
  }
  return next;
}

export function executePawnSidestep(
  state: GameState,
  instanceId: string,
  from: Pos,
  to: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  nextBoard[to.r][to.c] = nextBoard[from.r][from.c];
  nextBoard[from.r][from.c] = null;
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[${posToAlgebraic(from)}→${posToAlgebraic(to)}]`,
    'Bước Nhảy Tốt',
    true,
    null,
    { from, to }
  );
}

export function executePawnRevive(
  state: GameState,
  instanceId: string,
  to: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  nextBoard[to.r][to.c] = { id: nextId(state.turn), type: 'p', color: state.turn };
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Hồi sinh ${posToAlgebraic(to)}]`,
    'Hồi Sinh Tốt',
    true,
    null,
    { from: to, to }
  );
}

export function executeSwapAllies(
  state: GameState,
  instanceId: string,
  pos1: Pos,
  pos2: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  const p1 = nextBoard[pos1.r][pos1.c];
  const p2 = nextBoard[pos2.r][pos2.c];
  nextBoard[pos1.r][pos1.c] = p2;
  nextBoard[pos2.r][pos2.c] = p1;
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Đổi ${posToAlgebraic(pos1)}↔${posToAlgebraic(pos2)}]`,
    'Hoán Đổi Vị Trí',
    true,
    null,
    { from: pos1, to: pos2 }
  );
}

export function executeFreezeEnemy(
  state: GameState,
  instanceId: string,
  target: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  const p = nextBoard[target.r][target.c];
  if (p) {
    nextBoard[target.r][target.c] = { ...p, frozenForTurns: 1 };
  }
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Đóng băng ${posToAlgebraic(target)}]`,
    'Đóng Băng',
    true
  );
}

export function executeSnipeOrMeteor(
  state: GameState,
  instanceId: string,
  defId: 'rook_snipe' | 'meteor_strike',
  target: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  const captured = nextBoard[target.r][target.c];
  nextBoard[target.r][target.c] = null;
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const nextCapturedBy = {
    w: [...state.capturedBy.w],
    b: [...state.capturedBy.b],
  };
  if (captured) {
    nextCapturedBy[state.turn].push(captured.type);
  }
  const name = BUFF_CATALOG[defId].name;
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    nextCapturedBy,
    `[${name} x${posToAlgebraic(target)}]`,
    name,
    true,
    captured,
    { from: target, to: target }
  );
}

export function executeInstantPromote(
  state: GameState,
  instanceId: string,
  target: Pos,
  sacMinor?: Pos,
  sacPawn1?: Pos,
  sacPawn2?: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  if (sacMinor) nextBoard[sacMinor.r][sacMinor.c] = null;
  if (sacPawn1) nextBoard[sacPawn1.r][sacPawn1.c] = null;
  if (sacPawn2) nextBoard[sacPawn2.r][sacPawn2.c] = null;
  const p = nextBoard[target.r][target.c];
  if (p) {
    nextBoard[target.r][target.c] = { ...p, type: 'q' };
  }
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[${posToAlgebraic(target)}=Q!]`,
    'Phong Hậu Tức Thì',
    true,
    null,
    { from: target, to: target }
  );
}

function areRooksConnected(board: Board, a: Pos, b: Pos): boolean {
  if (a.r !== b.r && a.c !== b.c) return false;
  if (a.r === b.r && a.c === b.c) return false;
  const dr = Math.sign(b.r - a.r);
  const dc = Math.sign(b.c - a.c);
  let nr = a.r + dr;
  let nc = a.c + dc;
  while (nr !== b.r || nc !== b.c) {
    if (board[nr][nc]) return false;
    nr += dr;
    nc += dc;
  }
  return true;
}

export function getRookSnipeTargets(board: Board, color: Color): Pos[] {
  const enemy = opposite(color);
  const backRank = color === 'w' ? 7 : 0;
  const rooks: Pos[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.type === 'r') {
        rooks.push({ r, c });
      }
    }
  }

  if (rooks.length < 2) return [];

  const targets: Pos[] = [];
  const seen = new Set<string>();

  for (const rk of rooks) {
    if (rk.r !== backRank) continue;
    const isConnected = rooks.some((other) => areRooksConnected(board, rk, other));
    if (!isConnected) continue;

    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let nr = rk.r + dr;
      let nc = rk.c + dc;
      while (inBounds(nr, nc)) {
        const t = board[nr][nc];
        if (t) {
          if (
            t.color === enemy &&
            (t.type === 'p' || t.type === 'n' || t.type === 'b')
          ) {
            const key = `${nr},${nc}`;
            if (!seen.has(key)) {
              seen.add(key);
              targets.push({ r: nr, c: nc });
            }
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  }
  return targets;
}
