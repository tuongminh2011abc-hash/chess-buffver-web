import {
  getSkillUnavailableReason,
  getStalemateEscapingSkillsWithContext,
  pickEmergencySkillActionWithContext,
  type EmergencySkillResult,
  type SkillEngineContext,
} from './activeSkills';
import {
  applyEventEffect,
  createPendingEvent,
  EVENT_TRIGGER_INTERVAL,
} from './events';
import {
  buildHeroAscensionState,
  executeHeroSkillCore,
  getBoardCols,
  getHeroGiftCarriers,
  getTotalHeroGiftsHeld,
  tickHeroTurnEffects,
} from './heroEngine';
import type { HeroSkillId } from './types';

function decrementActiveEvent(state: GameState): GameState['activeEvent'] {
  if (!state.activeEvent || state.activeEvent.pliesLeft <= 1) return null;
  return { ...state.activeEvent, pliesLeft: state.activeEvent.pliesLeft - 1 };
}

function maybeAttachPendingEvent(nextState: GameState, prevState: GameState): GameState {
  const completedMoveNum = prevState.fullMoveNumber;
  if (
    nextState.status === 'playing' &&
    !nextState.pendingEvent &&
    nextState.fullMoveNumber > prevState.fullMoveNumber &&
    completedMoveNum % EVENT_TRIGGER_INTERVAL === 0 &&
    completedMoveNum !== (prevState.lastEventMoveNumber ?? 0)
  ) {
    const playedIds = (prevState.eventHistory ?? []).map((h) => h.eventId);
    const pending = createPendingEvent(
      completedMoveNum,
      playedIds,
      getBoardSize(nextState.board)
    );
    if (!pending) return nextState;
    return {
      ...nextState,
      pendingEvent: pending,
    };
  }
  return nextState;
}
import {
  BUFF_CATALOG,
  DEFAULT_GAME_SETTINGS,
  emptyCaptureReq,
  getEffectiveTierConditionGroups,
  getRandomBuffForTier,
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
  EventId,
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
        special: emptyCaptureReq(),
      },
      b: {
        common: emptyCaptureReq(),
        uncommon: emptyCaptureReq(),
        rare: emptyCaptureReq(),
        ultimate: emptyCaptureReq(),
        special: emptyCaptureReq(),
      },
    },
    groupProgress: {
      w: {
        common: getTierConditionGroups(settings.tierConfig.common).map(() => 0),
        uncommon: getTierConditionGroups(settings.tierConfig.uncommon).map(() => 0),
        rare: getTierConditionGroups(settings.tierConfig.rare).map(() => 0),
        ultimate: getTierConditionGroups(settings.tierConfig.ultimate).map(() => 0),
        special: [],
      },
      b: {
        common: getTierConditionGroups(settings.tierConfig.common).map(() => 0),
        uncommon: getTierConditionGroups(settings.tierConfig.uncommon).map(() => 0),
        rare: getTierConditionGroups(settings.tierConfig.rare).map(() => 0),
        ultimate: getTierConditionGroups(settings.tierConfig.ultimate).map(() => 0),
        special: [],
      },
    },
    rerollsLeft: { w: settings.maxRerolls, b: settings.maxRerolls },
    kingCaptured: { w: false, b: false },
    kingLostMoves: { w: 0, b: 0 },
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
    activeEvent: null,
    pendingEvent: null,
    lastEventMoveNumber: 0,
    eventHistory: [],
    boardSize: 8,
    giftBoxes: [],
    lastBoardExpandAt: null,
    lastMeteorRain: null,
    status: 'playing',
    result: null,
    settings,
  };
  return refreshCheckAndStatus(state);
}

export function getBoardSize(board: Board): number {
  return board.length || 8;
}

export function inBounds(r: number, c: number, rows = 8, cols = rows): boolean {
  return r >= 0 && r < rows && c >= 0 && c < cols;
}

export function posToAlgebraic(pos: Pos, size = 8): string {
  const files = 'abcdefghi';
  return `${files[pos.c] ?? '?'}${size - pos.r}`;
}

export function getFusionSquareColor(r: number, c: number): 'light' | 'dark' {
  return (r + c) % 2 === 0 ? 'light' : 'dark';
}

export function isFusedPiece(piece: Piece | null | undefined): boolean {
  return !!piece && !!piece.fusionTypes && piece.fusionTypes.length > 1;
}

export function getPieceTypes(piece: Piece): PieceType[] {
  return piece.fusionTypes && piece.fusionTypes.length > 0 ? piece.fusionTypes : [piece.type];
}

export function pieceHasType(
  piece: Piece | null | undefined,
  type: PieceType
): boolean {
  if (!piece) return false;
  return piece.type === type || !!piece.fusionTypes?.includes(type);
}

/**
 * Fusion rules:
 * - Same color only, neither piece may be King.
 * - Cannot fuse 2 identical pieces or pieces that already share any movement type.
 * - Queen may ONLY fuse with a Knight (and a Knight-only piece).
 * - Optional `maxTypes` (e.g. 2 in test/sandbox mode) prevents fusing 3+ pieces together.
 */
export function canFusePieces(
  p1: Piece | null | undefined,
  p2: Piece | null | undefined,
  options?: { maxTypes?: number }
): boolean {
  if (!p1 || !p2) return false;
  if (p1.color !== p2.color) return false;
  const t1 = getPieceTypes(p1);
  const t2 = getPieceTypes(p2);
  if (t1.includes('k') || t2.includes('k')) return false;
  // Cannot fuse 2 identical or overlapping piece types (e.g. p+p, n+n, b+b, r+r, (r+n)+r)
  if (t1.some((t) => t2.includes(t))) return false;
  if (options?.maxTypes && t1.length + t2.length > options.maxTypes) return false;
  const p1HasQ = t1.includes('q');
  const p2HasQ = t2.includes('q');
  if (p1HasQ) {
    return t2.length === 1 && t2[0] === 'n';
  }
  if (p2HasQ) {
    return t1.length === 1 && t1[0] === 'n';
  }
  return true;
}

export function isQueenKnightFusion(
  p1: Piece | null | undefined,
  p2: Piece | null | undefined
): boolean {
  if (!p1 || !p2) return false;
  const t1 = getPieceTypes(p1);
  const t2 = getPieceTypes(p2);
  const pair = new Set<PieceType>([...t1, ...t2]);
  return pair.size === 2 && pair.has('q') && pair.has('n');
}

export function canFusedBishopPawnPromote(piece: Piece, to: Pos): boolean {
  if (!piece.fusionTypes || piece.fusionTypes.length !== 2) return false;
  if (!piece.fusionTypes.includes('b') || !piece.fusionTypes.includes('p')) return false;
  if (!piece.fusionBishopColors || piece.fusionBishopColors.length === 0) return false;
  return !piece.fusionBishopColors.includes(getFusionSquareColor(to.r, to.c));
}

export function isValidQNFusionSacrifices(
  board: Board,
  color: Color,
  basePos: Pos,
  materialPos: Pos,
  sacrifices: Pos[]
): boolean {
  if (sacrifices.length === 0) return false;
  const seen = new Set<string>();
  const pieces: Piece[] = [];
  for (const sp of sacrifices) {
    if (
      (sp.r === basePos.r && sp.c === basePos.c) ||
      (sp.r === materialPos.r && sp.c === materialPos.c)
    ) {
      return false;
    }
    const key = `${sp.r},${sp.c}`;
    if (seen.has(key)) return false;
    seen.add(key);
    const p = board[sp.r]?.[sp.c];
    if (!p || p.color !== color || p.type === 'k') return false;
    pieces.push(p);
  }
  if (pieces.length === 1) {
    return ['n', 'b', 'r', 'q'].includes(pieces[0].type);
  }
  if (pieces.length === 2) {
    return pieces[0].type === 'p' && pieces[1].type === 'p';
  }
  return false;
}

export function canTargetWithCannon(
  board: Board,
  pos: Pos,
  shooterColor?: Color
): boolean {
  const size = getBoardSize(board);
  if (!inBounds(pos.r, pos.c, size)) return false;
  const p = board[pos.r]?.[pos.c];
  if (!p) return true;
  if (shooterColor && p.color === shooterColor) return true;
  if (isFusedPiece(p)) return false;
  if (
    p.type === 'k' ||
    p.type === 'q' ||
    p.type === 'r'
  ) {
    return false;
  }
  return true;
}

function tickCannonAfterTurn(
  cannonState: GameState['cannonState'],
  moverColor: Color,
  usedCannon: boolean
): GameState['cannonState'] {
  if (!cannonState) return undefined;
  const cur = cannonState[moverColor];
  if (cur.broken) return cannonState;
  if (usedCannon) {
    const nextAmmo = Math.max(0, cur.ammoLeft - 1);
    return {
      ...cannonState,
      [moverColor]: {
        ammoLeft: nextAmmo,
        broken: nextAmmo <= 0,
        cooldownMoves: 0,
        readyThisTurn: false,
      },
    };
  }
  if (cur.readyThisTurn) {
    // Player skipped their ready shot on turn 5 -> forfeit window without losing ammo
    return {
      ...cannonState,
      [moverColor]: {
        ...cur,
        cooldownMoves: 0,
        readyThisTurn: false,
      },
    };
  }
  const nextCd = cur.cooldownMoves + 1;
  return {
    ...cannonState,
    [moverColor]: {
      ...cur,
      cooldownMoves: nextCd,
      readyThisTurn: nextCd >= 4,
    },
  };
}

function tickSanctifiedSquares(
  squares: GameState['sanctifiedSquares']
): GameState['sanctifiedSquares'] {
  if (!squares || squares.length === 0) return squares;
  const kept = squares
    .map((sq) =>
      sq.pliesLeft !== undefined ? { ...sq, pliesLeft: sq.pliesLeft - 1 } : sq
    )
    .filter((sq) => sq.pliesLeft === undefined || sq.pliesLeft > 0);
  return kept.length > 0 ? kept : undefined;
}

export function findKing(board: Board, color: Color): Pos | null {
  const rows = getBoardSize(board);
  const cols = getBoardCols(board);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r]?.[c];
      if (p && p.color === color && p.type === 'k') {
        return { r, c };
      }
    }
  }
  return null;
}

export function countPieces(board: Board, color: Color): number {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  let count = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r]?.[c]?.color === color) count += 1;
    }
  }
  return count;
}

function hasPawnGuardAroundKing(board: Board, kingPos: Pos, color: Color): boolean {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = kingPos.r + dr;
      const nc = kingPos.c + dc;
      if (!inBounds(nr, nc, size, cols)) continue;
      const p = board[nr][nc];
      if (p && p.color === color && pieceHasType(p, 'p')) return true;
    }
  }
  return false;
}

function isPawnRallied(board: Board, pos: Pos, color: Color): boolean {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  for (const dc of [-1, 1]) {
    const nc = pos.c + dc;
    if (!inBounds(pos.r, nc, size, cols)) continue;
    const p = board[pos.r][nc];
    if (p && p.color === color && pieceHasType(p, 'p')) return true;
  }
  return false;
}

function hasEnemyKnightAura(board: Board, pos: Pos, enemy: Color): boolean {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = pos.r + dr;
      const nc = pos.c + dc;
      if (!inBounds(nr, nc, size, cols)) continue;
      const p = board[nr][nc];
      if (p && p.color === enemy && pieceHasType(p, 'n')) return true;
    }
  }
  return false;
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

  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  const color = piece.color;
  const enemy = opposite(color);
  const playerBuffs = state.buffs[color];
  const enemyBuffs = state.buffs[enemy];
  const auraSlowed =
    !forAttackCheck &&
    hasBuff(enemyBuffs, 'knight_aura') &&
    hasEnemyKnightAura(board, pos, enemy);
  const moves: Move[] = [];
  const seenTargets = new Set<string>();
  const fused = isFusedPiece(piece);
  const types = getPieceTypes(piece);

  const addMove = (toR: number, toC: number, extra?: Partial<Move>) => {
    const key = `${toR},${toC},${extra?.isEnPassant ? 'ep' : ''}`;
    if (seenTargets.has(key)) return;
    seenTargets.add(key);
    moves.push({
      from: pos,
      to: { r: toR, c: toC },
      piece,
      captured: board[toR][toC],
      ...extra,
    });
  };

  for (const pType of types) {
    if (pType === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? size - 2 : 1;

      if (!forAttackCheck) {
        // Forward 1
        const r1 = pos.r + dir;
        if (inBounds(r1, pos.c, size)) {
          if (!board[r1][pos.c]) {
            addMove(r1, pos.c);
            // Forward 2 (start row OR active pawn_sprint buff)
            const r2 = pos.r + 2 * dir;
            const canSprint =
              !auraSlowed &&
              (pos.r === startRow || (state.pawnSprintActive?.[color] && color === state.turn));
            if (canSprint && inBounds(r2, pos.c, size) && !board[r2][pos.c]) {
              addMove(r2, pos.c, {
                buffTag: pos.r !== startRow ? 'Tốt Thần Tốc' : undefined,
              });
            }
          } else if (
            state.pawnForwardCaptureActive &&
            color === state.turn &&
            board[r1][pos.c]?.color === enemy &&
            !(pieceHasType(board[r1][pos.c], 'r') && hasBuff(enemyBuffs, 'rook_armor')) &&
            !(
              pieceHasType(board[r1][pos.c], 'p') &&
              hasBuff(enemyBuffs, 'pawn_rally') &&
              isPawnRallied(board, { r: r1, c: pos.c }, enemy)
            )
          ) {
            addMove(r1, pos.c, { buffTag: 'Tốt Xung Phong' });
          }
        }

        // Retreat 1 (only pawns marked with canRetreat)
        if (piece.canRetreat) {
          const rb = pos.r - dir;
          if (inBounds(rb, pos.c, size) && !board[rb][pos.c]) {
            addMove(rb, pos.c, { buffTag: 'Tốt Lùi Bước' });
          }
        }
      }

      // Diagonal captures
      for (const dc of [-1, 1]) {
        const nr = pos.r + dir;
        const nc = pos.c + dc;
        if (!inBounds(nr, nc, size, cols)) continue;
        if (forAttackCheck) {
          addMove(nr, nc);
        } else {
          const target = board[nr][nc];
          const guardedKing =
            target?.type === 'k' &&
            hasBuff(enemyBuffs, 'pawn_guard') &&
            hasPawnGuardAroundKing(board, { r: nr, c: nc }, enemy);
          const ralliedPawn =
            pieceHasType(target, 'p') &&
            hasBuff(enemyBuffs, 'pawn_rally') &&
            isPawnRallied(board, { r: nr, c: nc }, enemy);
          if (
            target &&
            target.color === enemy &&
            !(pieceHasType(target, 'r') && hasBuff(enemyBuffs, 'rook_armor')) &&
            !guardedKing &&
            !ralliedPawn
          ) {
            addMove(nr, nc);
          } else if (
            state.enPassant &&
            state.enPassant.r === nr &&
            state.enPassant.c === nc &&
            !hasBuff(enemyBuffs, 'pawn_armor')
          ) {
            const epTarget = board[pos.r][nc];
            if (epTarget && epTarget.color === enemy && epTarget.type === 'p') {
              addMove(nr, nc, { isEnPassant: true, captured: epTarget });
            }
          }
        }
      }
      continue;
    }

    if (pType === 'n') {
      const jumps = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of jumps) {
        const nr = pos.r + dr;
        const nc = pos.c + dc;
        if (!inBounds(nr, nc, size, cols)) continue;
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
          if (inBounds(nr, nc, size, cols) && !board[nr][nc]) {
            addMove(nr, nc, { buffTag: 'Mã Cận Chiến' });
          }
        }
      }
      continue;
    }

    if (pType === 'b' || pType === 'r' || pType === 'q') {
      // Color-bound rule for fused Bishop: diagonal moves only work when standing on the fused Bishop's square color!
      if (
        pType === 'b' &&
        fused &&
        piece.fusionBishopColors &&
        piece.fusionBishopColors.length > 0 &&
        !piece.fusionBishopColors.includes(getFusionSquareColor(pos.r, pos.c))
      ) {
        continue;
      }

      const dirs: [number, number][] = [];
      if (pType === 'b' || pType === 'q') {
        dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      }
      if (pType === 'r' || pType === 'q') {
        dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      }

      const bishopPierce = pType === 'b' && hasBuff(playerBuffs, 'bishop_pierce');
      const bishopShadow = !forAttackCheck && pType === 'b' && hasBuff(playerBuffs, 'bishop_shadow');
      const rookPierce = pType === 'r' && hasBuff(playerBuffs, 'rook_pierce');
      const maxSteps = auraSlowed ? 2 : size;

      for (const [dr, dc] of dirs) {
        let curDc = dc;
        let nr = pos.r + dr;
        let nc = pos.c + curDc;
        let pierced = false;
        let bounced = false;
        let steps = 0;

        while (inBounds(nr, nc, size, cols) && steps < maxSteps) {
          steps += 1;
          const target = board[nr][nc];
          const extra: Partial<Move> | undefined = bounced
            ? { buffTag: 'Tượng Phản Chiếu', usedShadow: true }
            : pierced
            ? {
                buffTag: pType === 'b' ? 'Tượng Bóng Tối' : 'Xe Xuyên Phá',
                usedPierce: true,
              }
            : undefined;
          if (!target) {
            addMove(nr, nc, extra);
            if (bishopShadow && !bounced && (nc === 0 || nc === cols - 1)) {
              curDc = -curDc;
              bounced = true;
            }
          } else {
            if (target.color === enemy) {
              addMove(nr, nc, extra);
            }
            const canBishopPierce = bishopPierce && !pierced && target.color === color;
            const canRookPierce = rookPierce && !pierced && target.type === 'p' && target.color === color;
            if (canBishopPierce || canRookPierce) {
              pierced = true;
            } else {
              break;
            }
          }
          nr += dr;
          nc += curDc;
        }
      }
      continue;
    }

    if (pType === 'k') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = pos.r + dr;
          const nc = pos.c + dc;
          if (!inBounds(nr, nc, size, cols)) continue;
          const target = board[nr][nc];
          if (!target || target.color === enemy) {
            addMove(nr, nc);
          }
        }
      }

      // Castling (disabled for fused pieces)
      if (!forAttackCheck && !fused) {
        const homeRow = color === 'w' ? size - 1 : 0;
        if (pos.r === homeRow && pos.c === 4) {
          const canK = color === 'w' ? state.castling.wK : state.castling.bK;
          const canQ = color === 'w' ? state.castling.wQ : state.castling.bQ;

          if (
            canK &&
            !board[homeRow][5] &&
            !board[homeRow][6] &&
            board[homeRow][7]?.type === 'r' &&
            !isFusedPiece(board[homeRow][7]) &&
            board[homeRow][7]?.color === color &&
            !isSquareAttacked(board, { r: homeRow, c: 4 }, enemy, state, { ignoreFused: true }) &&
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
            !isFusedPiece(board[homeRow][0]) &&
            board[homeRow][0]?.color === color &&
            !isSquareAttacked(board, { r: homeRow, c: 4 }, enemy, state, { ignoreFused: true }) &&
            !isSquareAttacked(board, { r: homeRow, c: 3 }, enemy, state) &&
            !isSquareAttacked(board, { r: homeRow, c: 2 }, enemy, state)
          ) {
            addMove(homeRow, 2, { isCastle: 'Q' });
          }
        }
      }
      continue;
    }
  }

  if (!forAttackCheck && isFusedPiece(piece)) {
    return moves.filter((m) => m.captured?.type !== 'k');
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
  >,
  options?: { ignoreFused?: boolean }
): boolean {
  const rows = getBoardSize(board);
  const cols = getBoardCols(board);
  const targetPiece = board[target.r]?.[target.c];
  const kingGuardedByPawn =
    targetPiece?.type === 'k' &&
    targetPiece.color !== byColor &&
    hasBuff(state.buffs[targetPiece.color], 'pawn_guard') &&
    hasPawnGuardAroundKing(board, target, targetPiece.color);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r]?.[c];
      if (!p || p.color !== byColor) continue;
      if (options?.ignoreFused && isFusedPiece(p)) continue;
      if (kingGuardedByPawn && p.type === 'p') continue;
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

  // Handle promotion if specified (clears any fused traits)
  if (move.promotion) {
    moving.type = move.promotion;
    delete moving.fusionTypes;
    delete moving.fusionBishopColors;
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
  if (
    state.status !== 'playing' ||
    state.pendingPromotion ||
    state.pendingBuffDraft ||
    state.pendingEvent
  ) {
    return [];
  }

  const size = getBoardSize(state.board);
  const cols = getBoardCols(state.board);
  const color = state.turn;
  const enemy = opposite(color);
  let allPseudo: Move[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < cols; c++) {
      const p = state.board[r]?.[c];
      if (p && p.color === color) {
        allPseudo.push(...getPseudoMovesForPiece(state.board, { r, c }, state, false));
      }
    }
  }

  if (state.sanctifiedSquares && state.sanctifiedSquares.length > 0) {
    allPseudo = allPseudo.filter(
      (m) => !state.sanctifiedSquares!.some((sq) => sq.r === m.to.r && sq.c === m.to.c && sq.owner !== color)
    );
  }

  if (state.extraTurnNoCapture) {
    allPseudo = allPseudo.filter((m) => !m.captured);
  }

  // Active timed symmetric Events
  if (state.activeEvent && state.activeEvent.pliesLeft > 0) {
    if (state.activeEvent.id === 'no_capture_truce') {
      const nonCaps = allPseudo.filter((m) => !m.captured);
      if (nonCaps.length > 0) allPseudo = nonCaps;
    } else if (state.activeEvent.id === 'swift_winds') {
      const capped = allPseudo.filter((m) => {
        const types = getPieceTypes(m.piece);
        const isSlider = types.includes('b') || types.includes('r') || types.includes('q');
        if (!isSlider) {
          return true;
        }
        const dist = Math.max(Math.abs(m.to.r - m.from.r), Math.abs(m.to.c - m.from.c));
        return dist <= 3;
      });
      if (capped.length > 0) allPseudo = capped;
    }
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
    const ignoreFused = m.piece.type !== 'k';
    return !isSquareAttacked(nextBoard, nextKing, enemy, state, { ignoreFused });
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
    w: wKing ? isSquareAttacked(next.board, wKing, 'b', next, { ignoreFused: true }) : false,
    b: bKing ? isSquareAttacked(next.board, bKing, 'w', next, { ignoreFused: true }) : false,
  };

  // Check if current turn is in checkmate (in check and 0 safe moves)
  next.isCheckmateIgnoreKing = false;
  if (next.status === 'playing' && next.inCheck[next.turn]) {
    const size = getBoardSize(next.board);
    const cols = getBoardCols(next.board);
    const enemy = opposite(next.turn);
    let hasSafe = false;
    for (let r = 0; r < size && !hasSafe; r++) {
      for (let c = 0; c < cols && !hasSafe; c++) {
        const p = next.board[r][c];
        if (p && p.color === next.turn) {
          const pseudo = getPseudoMovesForPiece(next.board, { r, c }, next, false);
          for (const m of pseudo) {
            const nb = applyMoveOnBoard(next.board, m);
            const nk = findKing(nb, next.turn);
            const ignoreFused = m.piece.type !== 'k';
            if (nk && !isSquareAttacked(nb, nk, enemy, next, { ignoreFused })) {
              hasSafe = true;
              break;
            }
          }
        }
      }
    }
    if (!hasSafe) {
      next.isCheckmateIgnoreKing = true;
      const attacker = opposite(next.turn);
      if (
        next.kingCaptured[attacker] &&
        (next.kingLostMoves?.[attacker] ?? 0) <= 15
      ) {
        next.status = 'finished';
        next.result = {
          winner: 'draw',
          reason: `Hòa! ${attacker === 'w' ? 'Trắng' : 'Đen'} (đã mất Vua) chiếu hết đối phương trong vòng 15 nước!`,
        };
      } else if (countPieces(next.board, next.turn) === 1) {
        next.status = 'finished';
        next.result = {
          winner: attacker,
          reason: `Chiếu hết! ${attacker === 'w' ? 'Trắng' : 'Đen'} thắng (${next.turn === 'w' ? 'Trắng' : 'Đen'} chỉ còn mỗi Vua)!`,
        };
      }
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

  // Auto-loss if kingless player has already used all 15 moves and reaches their 16th turn
  if (
    next.status === 'playing' &&
    next.kingCaptured[next.turn] &&
    (next.kingLostMoves?.[next.turn] ?? 0) >= 15
  ) {
    const loser = next.turn;
    const winner = opposite(loser);
    next.status = 'finished';
    next.result = {
      winner,
      reason: `${loser === 'w' ? 'Trắng' : 'Đen'} đã đi đủ 15 nước sau khi mất Vua — tới nước thứ 16 tự động thua!`,
    };
  }

  // Stalemate / no legal moves left (including when kingless and all remaining pieces are blocked)
  // Skip stalemate if the player owns any usable active skill that can replace their turn or unlock a move.
  if (
    next.status === 'playing' &&
    !next.pendingBuffDraft &&
    !next.pendingEvent &&
    !next.pendingPromotion &&
    !next.inCheck[next.turn] &&
    countPieces(next.board, next.turn) > 0 &&
    getLegalMovesForGame(next).length === 0 &&
    !canEscapeStalemateWithSkill(next)
  ) {
    next.status = 'finished';
    next.result = {
      winner: 'draw',
      reason: `Hòa! ${next.turn === 'w' ? 'Trắng' : 'Đen'} không còn nước đi hoặc kỹ năng hợp lệ (hết nước / Stalemate)!`,
    };
  }

  return next;
}

function buildSan(move: Move, inCheckAfter: boolean, boardSize = 8): string {
  if (move.isCastle === 'K') return inCheckAfter ? 'O-O+' : 'O-O';
  if (move.isCastle === 'Q') return inCheckAfter ? 'O-O-O+' : 'O-O-O';

  const pieceChar = move.piece.type === 'p' ? '' : move.piece.type.toUpperCase();
  const fromFile = posToAlgebraic(move.from, boardSize)[0];
  const toSq = posToAlgebraic(move.to, boardSize);
  const captureChar = move.captured ? 'x' : '';
  const prefix = move.piece.type === 'p' && move.captured ? fromFile : pieceChar;
  const promo = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  const checkSuffix = inCheckAfter ? '+' : '';
  return `${prefix}${captureChar}${toSq}${promo}${checkSuffix}`;
}

function tryQueenImmortalEscape(board: Board, color: Color, state: GameState): Pos | null {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  const enemy = opposite(color);
  const backRow = color === 'w' ? size - 1 : 0;
  for (let c = 0; c < cols; c++) {
    const pos = { r: backRow, c };
    if (!board[backRow][c] && !isSquareAttacked(board, pos, enemy, state)) return pos;
  }
  const secondRow = color === 'w' ? size - 2 : 1;
  for (let c = 0; c < cols; c++) {
    const pos = { r: secondRow, c };
    if (!board[secondRow][c] && !isSquareAttacked(board, pos, enemy, state)) return pos;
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
    board.length +
    ':' +
    board
      .map((row) =>
        row
          .map((p) =>
            p
              ? `${p.color}${p.fusionTypes ? [...p.fusionTypes].sort().join('+') : p.type}`
              : '.'
          )
          .join('')
      )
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

export function hasQueenFrenzySupport(board: Board, queenPos: Pos, color: Color): boolean {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  let minorCount = 0;
  let pawnCount = 0;
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = queenPos.r + dr;
      const nc = queenPos.c + dc;
      if (!inBounds(nr, nc, size, cols)) continue;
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
  const size = getBoardSize(state.board);
  // Check if pawn promotion is needed (fused pieces cannot promote, EXCEPT Bishop+Pawn landing on opposite color!)
  const hasEarlyPromote = hasBuff(state.buffs[move.piece.color], 'pawn_promote_early');
  const onBackRank =
    (move.piece.color === 'w' && move.to.r === 0) ||
    (move.piece.color === 'b' && move.to.r === size - 1);
  const isPawnPromo =
    (!isFusedPiece(move.piece) &&
      move.piece.type === 'p' &&
      ((move.piece.color === 'w' && (move.to.r === 0 || (hasEarlyPromote && move.to.r === 1))) ||
        (move.piece.color === 'b' && (move.to.r === size - 1 || (hasEarlyPromote && move.to.r === size - 2))))) ||
    (onBackRank && canFusedBishopPawnPromote(move.piece, move.to));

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
  let queenEscapePos: Pos | null = null;

  // Queen Immortal check
  if (
    capturedPiece &&
    capturedPiece.type === 'q' &&
    hasBuff(state.buffs[defender], 'queen_immortal')
  ) {
    // Apply move first without queen, then see if queen can teleport
    const tempBoard = applyMoveOnBoard(nextBoard, finalMove);
    const escapePos = tryQueenImmortalEscape(tempBoard, defender, state);
    if (escapePos) {
      tempBoard[escapePos.r][escapePos.c] = { ...capturedPiece };
      nextBoard = tempBoard;
      capturedPiece = null;
      queenEscaped = true;
      queenEscapePos = escapePos;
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
  if (finalMove.piece.type === 'r' && !isFusedPiece(finalMove.piece)) {
    if (finalMove.from.r === size - 1 && finalMove.from.c === 7) castling.wK = false;
    if (finalMove.from.r === size - 1 && finalMove.from.c === 0) castling.wQ = false;
    if (finalMove.from.r === 0 && finalMove.from.c === 7) castling.bK = false;
    if (finalMove.from.r === 0 && finalMove.from.c === 0) castling.bQ = false;
  }
  if (capturedPiece?.type === 'r') {
    if (finalMove.to.r === size - 1 && finalMove.to.c === 7) castling.wK = false;
    if (finalMove.to.r === size - 1 && finalMove.to.c === 0) castling.wQ = false;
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
  } else if (
    capturedPiece?.type === 'q' &&
    hasBuff(nextBuffs[defender], 'queen_immortal')
  ) {
    // Both back rank & 2nd rank are full: convert queen_immortal into instant_promote
    const idx = nextBuffs[defender].findIndex((b) => b.defId === 'queen_immortal');
    if (idx !== -1) {
      nextBuffs[defender][idx] = {
        ...nextBuffs[defender][idx],
        defId: 'instant_promote',
      };
    }
  }

  // Consume limited-use buffs triggered by this move
  let nextPawnSprintActive = { ...state.pawnSprintActive };
  const attackerStartRow = attacker === 'w' ? size - 2 : 1;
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

  if (
    finalMove.usedPierce &&
    (finalMove.buffTag === 'Tượng Bóng Tối' || finalMove.piece.type === 'b')
  ) {
    nextBuffs[attacker] = decrementBuffUse(nextBuffs[attacker], 'bishop_pierce');
  } else if (
    finalMove.usedPierce &&
    capturedPiece &&
    (finalMove.buffTag === 'Xe Xuyên Phá' || finalMove.piece.type === 'r')
  ) {
    nextBuffs[attacker] = decrementBuffUse(nextBuffs[attacker], 'rook_pierce');
  }

  if (finalMove.usedShadow) {
    nextBuffs[attacker] = decrementBuffUse(nextBuffs[attacker], 'bishop_shadow');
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
      special: { ...(state.tierProgress.w.special ?? emptyCaptureReq()) },
    },
    b: {
      common: { ...state.tierProgress.b.common },
      uncommon: { ...state.tierProgress.b.uncommon },
      rare: { ...state.tierProgress.b.rare },
      ultimate: { ...state.tierProgress.b.ultimate },
      special: { ...(state.tierProgress.b.special ?? emptyCaptureReq()) },
    },
  };
  const nextGroupProgress = {
    w: {
      common: [...(state.groupProgress?.w.common ?? [])],
      uncommon: [...(state.groupProgress?.w.uncommon ?? [])],
      rare: [...(state.groupProgress?.w.rare ?? [])],
      ultimate: [...(state.groupProgress?.w.ultimate ?? [])],
      special: [...(state.groupProgress?.w.special ?? [])],
    },
    b: {
      common: [...(state.groupProgress?.b.common ?? [])],
      uncommon: [...(state.groupProgress?.b.uncommon ?? [])],
      rare: [...(state.groupProgress?.b.rare ?? [])],
      ultimate: [...(state.groupProgress?.b.ultimate ?? [])],
      special: [...(state.groupProgress?.b.special ?? [])],
    },
  };
  const draftsQueue: NonNullable<GameState['pendingBuffQueue']> = [];
  let nextSanctifiedSquares = state.sanctifiedSquares ? [...state.sanctifiedSquares] : undefined;

  if (capturedPiece) {
    nextCapturedBy[attacker].push(capturedPiece.type);

    if (capturedPiece.type === 'k') {
      kingLost = defender;
      // Lose ALL buffs & lingering buff effects when King is captured!
      nextBuffs[defender] = [];
      nextPawnSprintActive[defender] = false;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < getBoardCols(nextBoard); c++) {
          const p = nextBoard[r][c];
          if (p && p.color === defender && p.canRetreat) {
            nextBoard[r][c] = { ...p, canRetreat: false };
          }
        }
      }
      if (nextSanctifiedSquares) {
        nextSanctifiedSquares = nextSanctifiedSquares.filter((sq) => sq.owner !== defender);
      }
    } else if (countPieces(nextBoard, defender) > 0) {
      const capKey = capturedPiece.type as CapturePieceKey;
      const tiers: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate'];

      for (const tier of tiers) {
        const cfg = state.settings.tierConfig[tier];
        if (!cfg.enabled || cfg.max <= 0) continue;
        const groups = getEffectiveTierConditionGroups(cfg, state.kingCaptured[attacker]);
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
  // Check Gift Box pickup on destination square
  let nextGiftBoxes = state.giftBoxes ? [...state.giftBoxes] : [];
  let giftBuffGained: { color: Color; buff: BuffDef } | undefined;
  const hitGiftIdx = nextGiftBoxes.findIndex(
    (g) => g.r === finalMove.to.r && g.c === finalMove.to.c
  );
  if (hitGiftIdx !== -1) {
    const gift = nextGiftBoxes[hitGiftIdx];
    nextGiftBoxes.splice(hitGiftIdx, 1);
    if (gift.tier === 'hero') {
      const mover = nextBoard[finalMove.to.r]?.[finalMove.to.c];
      if (mover) {
        nextBoard[finalMove.to.r][finalMove.to.c] = {
          ...mover,
          heroGiftsHeld: (mover.heroGiftsHeld ?? 0) + 1,
        };
      }
    } else if (gift.tier === 'uncommon') {
      const choices = getThreeRandomBuffsForTier('uncommon', nextBuffs[attacker]);
      if (choices.length > 0) {
        draftsQueue.push({
          color: attacker,
          tier: 'uncommon',
          choices,
          selectedNewBuff: null,
        });
      }
    } else if (gift.tier === 'ultimate') {
      // Ultimate gift box grants a RANDOM Ultimate buff directly (cannot choose!)
      const granted = getRandomBuffForTier('ultimate', nextBuffs[attacker]);
      nextBuffs[attacker].push({
        instanceId: nextId(`gift_${attacker}`),
        defId: granted.id,
        ...(granted.maxUses !== undefined ? { usesLeft: granted.maxUses } : {}),
      });
      giftBuffGained = { color: attacker, buff: granted };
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

  // Increment kingLostMoves if attacker already lost their King before this move
  const nextKingLostMoves = {
    w: state.kingLostMoves?.w ?? 0,
    b: state.kingLostMoves?.b ?? 0,
  };
  if (state.kingCaptured[attacker]) {
    nextKingLostMoves[attacker] += 1;
  }

  // Decrement frozen turns for the side that just finished moving
  nextBoard = decrementFrozenForColor(nextBoard, attacker);

  // Tick Hero Gift HP drain, Burn DoT, Burning Zones, and Hero energy regen
  const heroTick = tickHeroTurnEffects(
    nextBoard,
    state.burningZones,
    attacker,
    finalMove.to
  );
  nextBoard = heroTick.board;
  const nextBurningZones = heroTick.burningZones;
  for (const dead of heroTick.deaths) {
    const opp = opposite(dead.color);
    nextCapturedBy[opp].push(dead.type);
  }

  // Check if attacker now holds >= 4 living Hero Gifts -> trigger Hero Ascension!
  let nextHeroAscensionPending = state.heroAscensionPending ?? null;
  if (!nextHeroAscensionPending && getTotalHeroGiftsHeld(nextBoard, attacker) >= 4) {
    nextHeroAscensionPending = {
      color: attacker,
      carrierPositions: getHeroGiftCarriers(nextBoard, attacker),
    };
  }

  // Decrement banishedPieces for attacker and respawn if turnsLeft <= 0
  let nextBanished = state.banishedPieces ? [...state.banishedPieces] : [];
  let voidRespawned = false;
  if (nextBanished.length > 0) {
    const remaining: typeof nextBanished = [];
    for (const entry of nextBanished) {
      if (entry.owner !== attacker) {
        remaining.push(entry);
        continue;
      }
      const left = entry.turnsLeft - 1;
      if (left > 0) {
        remaining.push({ ...entry, turnsLeft: left });
      } else {
        // Respawn using Queen Immortal rule: Rank 1 -> Rank 2 -> Rank 3 (safe) -> Any empty
        const r1 = entry.owner === 'w' ? size - 1 : 0;
        const r2 = entry.owner === 'w' ? size - 2 : 1;
        const r3 = entry.owner === 'w' ? size - 3 : 2;
        const opp = opposite(entry.owner);
        const pickRandom = (arr: Pos[]) => arr[Math.floor(Math.random() * arr.length)];
        const emptyInRow = (row: number) => {
          const res: Pos[] = [];
          const rowCols = getBoardCols(nextBoard);
          for (let c = 0; c < rowCols; c++) if (!nextBoard[row][c]) res.push({ r: row, c });
          return res;
        };
        const requiredColor =
          entry.piece.type === 'b' && entry.originalSquareColor
            ? entry.originalSquareColor
            : null;
        const filterByBishopColor = (arr: Pos[]) => {
          if (!requiredColor) return arr;
          const matching = arr.filter(
            (pos) => getFusionSquareColor(pos.r, pos.c) === requiredColor
          );
          return matching;
        };
        let spot: Pos | null = null;
        const row1Spots = filterByBishopColor(emptyInRow(r1));
        if (row1Spots.length > 0) spot = pickRandom(row1Spots);
        else {
          const row2Spots = filterByBishopColor(emptyInRow(r2));
          if (row2Spots.length > 0) spot = pickRandom(row2Spots);
          else {
            const row3Safe = filterByBishopColor(
              emptyInRow(r3).filter(
                (pos) =>
                  !isSquareAttacked(nextBoard, pos, opp, {
                    castling,
                    enPassant,
                    buffs: nextBuffs,
                    pawnForwardCaptureActive: false,
                    pawnSprintActive: nextPawnSprintActive,
                    turn: nextTurn,
                  })
              )
            );
            if (row3Safe.length > 0) spot = pickRandom(row3Safe);
            else {
              const allEmpty: Pos[] = [];
              const boardCols = getBoardCols(nextBoard);
              for (let r = 0; r < size; r++) {
                for (let c = 0; c < boardCols; c++) if (!nextBoard[r][c]) allEmpty.push({ r, c });
              }
              const colorFilteredAll = filterByBishopColor(allEmpty);
              if (colorFilteredAll.length > 0) spot = pickRandom(colorFilteredAll);
              else if (allEmpty.length > 0) spot = pickRandom(allEmpty);
            }
          }
        }
        if (spot) {
          nextBoard[spot.r][spot.c] = { ...entry.piece };
          voidRespawned = true;
        }
      }
    }
    nextBanished = remaining;
  }

  const nextHalfMove =
    finalMove.piece.type === 'p' || capturedPiece ? 0 : state.halfMoveClock + 1;
  const nextFullMove =
    attacker === 'b' && !isExtraTurnTrigger
      ? state.fullMoveNumber + 1
      : state.fullMoveNumber;

  const defKingPos = findKing(nextBoard, defender);
  const inCheckAfter = defKingPos
    ? isSquareAttacked(
        nextBoard,
        defKingPos,
        attacker,
        {
          castling,
          enPassant,
          buffs: nextBuffs,
          pawnForwardCaptureActive: false,
          pawnSprintActive: nextPawnSprintActive,
          turn: nextTurn,
        },
        { ignoreFused: true }
      )
    : false;

  const san = buildSan(finalMove, inCheckAfter, size) + (queenEscaped ? ' (Hậu thoát!)' : '');
  const passiveBuffNames: string[] = [];
  if (finalMove.buffTag) passiveBuffNames.push(finalMove.buffTag);
  if (queenEscaped) passiveBuffNames.push('Hậu Bất Tử');
  if (queenFrenzyTriggered) passiveBuffNames.push('Hậu Truy Kích');
  if (
    finalMove.piece.type === 'p' &&
    finalMove.promotion &&
    ((attacker === 'w' && finalMove.to.r === 1) || (attacker === 'b' && finalMove.to.r === 6))
  ) {
    passiveBuffNames.push('Tốt Tiền Phong');
  }
  if (state.extraTurnNoCapture) {
    passiveBuffNames.push('Lượt phụ (Buff)');
  }
  if (voidRespawned) {
    passiveBuffNames.push('Phong Ấn Hư Không (Hồi quân)');
  }
  const uniqueBuffNames = Array.from(new Set(passiveBuffNames));
  const moveBuffUsed =
    uniqueBuffNames.length > 0
      ? { color: attacker, buffName: uniqueBuffNames.join(', ') }
      : undefined;

  const hash = boardHash(nextBoard, nextTurn);
  const nextCounts = {
    ...state.positionCounts,
    [hash]: (state.positionCounts[hash] || 0) + 1,
  };

  const nextActiveEvent = decrementActiveEvent(state);

  let nextState: GameState = {
    ...state,
    board: nextBoard,
    turn: nextTurn,
    castling,
    enPassant,
    halfMoveClock: nextHalfMove,
    fullMoveNumber: nextFullMove,
    buffs: nextBuffs,
    kingLostMoves: nextKingLostMoves,
    tierProgress: nextProgress,
    groupProgress: nextGroupProgress,
    pawnForwardCaptureActive: false,
    pawnSprintActive: nextPawnSprintActive,
    extraTurnPending: false,
    extraTurnNoCapture: nextExtraTurnNoCapture,
    banishedPieces: nextBanished,
    sanctifiedSquares: tickSanctifiedSquares(nextSanctifiedSquares),
    burningZones: nextBurningZones,
    heroAscensionPending: nextHeroAscensionPending,
    cannonState: tickCannonAfterTurn(state.cannonState, attacker, false),
    giftBoxes: nextGiftBoxes,
    boardSize: size,
    activeEvent: nextActiveEvent,
    lastUltimateAnim: queenEscaped && queenEscapePos
      ? {
          id: `${Date.now()}_immortal_${Math.random().toString(36).slice(2, 6)}`,
          type: 'queen_immortal',
          color: defender,
          queenImmortal: { fromPos: finalMove.to, toPos: queenEscapePos },
        }
      : queenFrenzyTriggered
      ? {
          id: `${Date.now()}_frenzy_${Math.random().toString(36).slice(2, 6)}`,
          type: 'queen_frenzy',
          color: attacker,
          queenFrenzy: { queenPos: finalMove.to, allies: [] },
        }
      : null,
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
        ...(giftBuffGained ? { buffGained: giftBuffGained } : {}),
        ...(moveBuffUsed ? { buffUsed: moveBuffUsed } : {}),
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

  // Trigger a CS2-style Event roulette every 15 completed full moves
  return maybeAttachPendingEvent(nextState, state);
}

function advanceDraftQueue(state: GameState): GameState {
  if (state.pendingBuffQueue.length === 0) {
    return refreshCheckAndStatus({ ...state, pendingBuffDraft: null });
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
  const nextKingLostMoves = {
    w: state.kingLostMoves?.w ?? 0,
    b: state.kingLostMoves?.b ?? 0,
  };
  if (costsTurn && state.kingCaptured[attacker]) {
    nextKingLostMoves[attacker] += 1;
  }
  // Active kill buffs (e.g. Thiên Thạch, Bắn Tỉa) do NOT grant new buffs.
  const pendingBuffDraft: GameState['pendingBuffDraft'] = null;

  const nextState: GameState = {
    ...state,
    board: boardOut,
    turn: nextTurn,
    buffs: nextBuffs,
    kingLostMoves: nextKingLostMoves,
    capturedBy: nextCapturedBy,
    extraTurnPending: costsTurn ? false : state.extraTurnPending,
    extraTurnNoCapture: costsTurn && state.extraTurnPending ? true : false,
    pawnForwardCaptureActive: costsTurn ? false : state.pawnForwardCaptureActive,
    sanctifiedSquares: costsTurn ? tickSanctifiedSquares(state.sanctifiedSquares) : state.sanctifiedSquares,
    cannonState: costsTurn ? tickCannonAfterTurn(state.cannonState, attacker, false) : state.cannonState,
    fullMoveNumber:
      costsTurn && attacker === 'b' && !state.extraTurnPending
        ? state.fullMoveNumber + 1
        : state.fullMoveNumber,
    activeEvent: costsTurn ? decrementActiveEvent(state) : state.activeEvent,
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

  return maybeAttachPendingEvent(refreshCheckAndStatus(nextState), state);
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
  const size = getBoardSize(state.board);
  const label = pawnPositions.map((p) => posToAlgebraic(p, size)).join(', ');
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
  const size = getBoardSize(state.board);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[${posToAlgebraic(from, size)}→${posToAlgebraic(to, size)}]`,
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
  const size = getBoardSize(state.board);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Hồi sinh ${posToAlgebraic(to, size)}]`,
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
  pos2: Pos,
  defId: 'swap_allies' = 'swap_allies'
): GameState {
  const nextBoard = cloneBoard(state.board);
  const p1 = nextBoard[pos1.r][pos1.c];
  const p2 = nextBoard[pos2.r][pos2.c];
  nextBoard[pos1.r][pos1.c] = p2;
  nextBoard[pos2.r][pos2.c] = p1;
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const def = BUFF_CATALOG[defId];
  const size = getBoardSize(state.board);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Đổi ${posToAlgebraic(pos1, size)}↔${posToAlgebraic(pos2, size)}]`,
    def.name,
    def.costsTurn ?? true,
    null,
    { from: pos1, to: pos2 }
  );
}

export function executePieceStep(
  state: GameState,
  instanceId: string,
  defId: BuffId,
  from: Pos,
  to: Pos,
  costsTurn?: boolean
): GameState {
  const size = getBoardSize(state.board);
  const nextBoard = cloneBoard(state.board);
  const moving = nextBoard[from.r][from.c];
  if (!moving) return state;

  const hasEarlyPromote = hasBuff(state.buffs[state.turn], 'pawn_promote_early');
  const shouldAutoPromote =
    !isFusedPiece(moving) &&
    moving.type === 'p' &&
    ((moving.color === 'w' && (to.r === 0 || (hasEarlyPromote && to.r === 1))) ||
      (moving.color === 'b' && (to.r === size - 1 || (hasEarlyPromote && to.r === size - 2))));

  nextBoard[to.r][to.c] = shouldAutoPromote ? { ...moving, type: 'q' } : moving;
  nextBoard[from.r][from.c] = null;

  const castling = { ...state.castling };
  if (moving.type === 'k') {
    if (state.turn === 'w') {
      castling.wK = false;
      castling.wQ = false;
    } else {
      castling.bK = false;
      castling.bQ = false;
    }
  } else if (moving.type === 'r' && !isFusedPiece(moving)) {
    if (from.r === size - 1 && from.c === 7) castling.wK = false;
    if (from.r === size - 1 && from.c === 0) castling.wQ = false;
    if (from.r === 0 && from.c === 7) castling.bK = false;
    if (from.r === 0 && from.c === 0) castling.bQ = false;
  }

  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const def = BUFF_CATALOG[defId];
  const turnCost = costsTurn ?? def.costsTurn ?? false;
  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[${posToAlgebraic(from, size)}→${posToAlgebraic(to, size)}]`,
    def.name,
    turnCost,
    null,
    { from, to }
  );
  return { ...res, castling };
}

export function executeKnightDoubleJump(
  state: GameState,
  instanceId: string,
  from: Pos,
  mid: Pos,
  to: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  const knight = nextBoard[from.r][from.c];
  if (!knight) return state;
  const captured = nextBoard[mid.r][mid.c];
  nextBoard[from.r][from.c] = null;
  nextBoard[mid.r][mid.c] = null;
  nextBoard[to.r][to.c] = knight;

  const nextCapturedBy = {
    w: [...state.capturedBy.w],
    b: [...state.capturedBy.b],
  };
  if (captured) {
    nextCapturedBy[state.turn].push(captured.type);
  }
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const size = getBoardSize(state.board);
  const attacker = state.turn;
  const defender = opposite(attacker);

  const nextGroupProgress = {
    w: {
      common: [...(state.groupProgress?.w.common ?? [])],
      uncommon: [...(state.groupProgress?.w.uncommon ?? [])],
      rare: [...(state.groupProgress?.w.rare ?? [])],
      ultimate: [...(state.groupProgress?.w.ultimate ?? [])],
      special: [...(state.groupProgress?.w.special ?? [])],
    },
    b: {
      common: [...(state.groupProgress?.b.common ?? [])],
      uncommon: [...(state.groupProgress?.b.uncommon ?? [])],
      rare: [...(state.groupProgress?.b.rare ?? [])],
      ultimate: [...(state.groupProgress?.b.ultimate ?? [])],
      special: [...(state.groupProgress?.b.special ?? [])],
    },
  };
  const draftsQueue: NonNullable<GameState['pendingBuffQueue']> = [];
  if (captured && captured.type !== 'k' && countPieces(nextBoard, defender) > 0) {
    const capKey = captured.type as CapturePieceKey;
    const tiers: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate'];
    for (const tier of tiers) {
      const cfg = state.settings.tierConfig[tier];
      if (!cfg.enabled || cfg.max <= 0) continue;
      const groups = getEffectiveTierConditionGroups(cfg, state.kingCaptured[attacker]);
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

  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    nextCapturedBy,
    `[Mã ${posToAlgebraic(from, size)}→${posToAlgebraic(mid, size)}→${posToAlgebraic(to, size)}]`,
    BUFF_CATALOG.knight_double_jump.name,
    true,
    captured,
    { from, to }
  );
  return {
    ...res,
    groupProgress: nextGroupProgress,
    pendingBuffDraft: draftsQueue[0] ?? null,
    pendingBuffQueue: draftsQueue.slice(1),
  };
}

export function executeRookCastleAny(
  state: GameState,
  instanceId: string,
  rookPos: Pos
): GameState {
  const kingPos = findKing(state.board, state.turn);
  if (!kingPos) return state;
  const nextBoard = cloneBoard(state.board);
  const king = nextBoard[kingPos.r][kingPos.c];
  const rook = nextBoard[rookPos.r][rookPos.c];
  if (!king || !rook) return state;

  nextBoard[kingPos.r][kingPos.c] = rook;
  nextBoard[rookPos.r][rookPos.c] = king;

  const castling = { ...state.castling };
  if (state.turn === 'w') {
    castling.wK = false;
    castling.wQ = false;
  } else {
    castling.bK = false;
    castling.bQ = false;
  }

  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const size = getBoardSize(state.board);
  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Nhập thành ${posToAlgebraic(kingPos, size)}↔${posToAlgebraic(rookPos, size)}]`,
    BUFF_CATALOG.rook_castle_any.name,
    true,
    null,
    { from: kingPos, to: rookPos }
  );
  return { ...res, castling };
}

export function executeRookRampage(
  state: GameState,
  instanceId: string,
  rookPos: Pos,
  targetPos: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  const rook = nextBoard[rookPos.r][rookPos.c];
  const captured = nextBoard[targetPos.r][targetPos.c];
  if (!rook || !captured) return state;

  // Destroy the enemy piece on the straight line while keeping the rook in place
  nextBoard[targetPos.r][targetPos.c] = null;

  const nextCapturedBy = {
    w: [...state.capturedBy.w],
    b: [...state.capturedBy.b],
  };
  nextCapturedBy[state.turn].push(captured.type);

  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const size = getBoardSize(state.board);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    nextCapturedBy,
    `[Càn Quét x${posToAlgebraic(targetPos, size)}]`,
    BUFF_CATALOG.rook_rampage.name,
    true,
    captured,
    { from: rookPos, to: targetPos }
  );
}

export function getRookRampageTargets(board: Board, rookPos: Pos, color: Color): Pos[] {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  const enemy = opposite(color);
  const out: Pos[] = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let nr = rookPos.r + dr;
    let nc = rookPos.c + dc;
    while (inBounds(nr, nc, size, cols)) {
      const t = board[nr][nc];
      if (t) {
        if (t.color === enemy && t.type !== 'k') {
          out.push({ r: nr, c: nc });
        }
        break;
      }
      nr += dr;
      nc += dc;
    }
  }
  return out;
}

export function getKnightJumpTargets(
  board: Board,
  pos: Pos,
  color: Color,
  emptyOnly: boolean,
  vacatedPos?: Pos
): Pos[] {
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  const enemy = opposite(color);
  const jumps = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  const out: Pos[] = [];
  for (const [dr, dc] of jumps) {
    const nr = pos.r + dr;
    const nc = pos.c + dc;
    if (!inBounds(nr, nc, size, cols)) continue;
    const isVacated = vacatedPos && vacatedPos.r === nr && vacatedPos.c === nc;
    const t = isVacated ? null : board[nr][nc];
    if (emptyOnly) {
      if (!t) out.push({ r: nr, c: nc });
    } else {
      if (!t || (t.color === enemy && t.type !== 'k')) {
        out.push({ r: nr, c: nc });
      }
    }
  }
  return out;
}

export function getMovablePieceCount(state: GameState, color: Color): number {
  const checkState: GameState =
    state.turn === color
      ? state
      : {
          ...state,
          turn: color,
          status: 'playing',
          pendingBuffDraft: null,
          pendingPromotion: null,
        };
  const moves = getLegalMovesForGame(checkState);
  const uniquePieces = new Set<string>();
  for (const m of moves) {
    uniquePieces.add(`${m.from.r},${m.from.c}`);
  }
  return uniquePieces.size;
}

export function executeFreezeEnemy(
  state: GameState,
  instanceId: string,
  target: Pos
): GameState {
  const enemy = opposite(state.turn);
  const p = state.board[target.r]?.[target.c];
  if (!p || p.color !== enemy || p.type === 'k') return state;
  if (getMovablePieceCount(state, enemy) < 2) return state;

  const nextBoard = cloneBoard(state.board);
  nextBoard[target.r][target.c] = { ...p, frozenForTurns: 1 };
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const size = getBoardSize(state.board);
  return finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Đóng băng ${posToAlgebraic(target, size)}]`,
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
  const size = getBoardSize(state.board);
  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    nextCapturedBy,
    `[${name} x${posToAlgebraic(target, size)}]`,
    name,
    true,
    captured,
    { from: target, to: target }
  );
  if (defId === 'meteor_strike') {
    return {
      ...res,
      lastUltimateAnim: {
        id: `${Date.now()}_meteor_${Math.random().toString(36).slice(2, 6)}`,
        type: 'meteor_strike',
        color: state.turn,
        meteorStrike: { targetPos: target },
      },
    };
  }
  return { ...res, lastUltimateAnim: null };
}

export function executeInstantPromote(
  state: GameState,
  instanceId: string,
  target: Pos,
  sacrifices: Pos[]
): GameState {
  const nextBoard = cloneBoard(state.board);
  for (const s of sacrifices) {
    nextBoard[s.r][s.c] = null;
  }
  const p = nextBoard[target.r][target.c];
  if (p) {
    nextBoard[target.r][target.c] = { ...p, type: 'q' };
  }
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const prevUses = state.instantPromoteUses ?? { w: 0, b: 0 };
  const nextUses = {
    ...prevUses,
    [state.turn]: prevUses[state.turn] + 1,
  };
  const size = getBoardSize(state.board);
  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[${posToAlgebraic(target, size)}=Q!]`,
    'Phong Hậu Tức Thì',
    true,
    null,
    { from: target, to: target }
  );
  return {
    ...res,
    instantPromoteUses: nextUses,
    lastUltimateAnim: {
      id: `${Date.now()}_promote_${Math.random().toString(36).slice(2, 6)}`,
      type: 'instant_promote',
      color: state.turn,
      instantPromote: { pawnPos: target, sacrifices },
    },
  };
}

export function executeVoidBanish(
  state: GameState,
  instanceId: string,
  targets: Pos[]
): GameState {
  const nextBoard = cloneBoard(state.board);
  const enemy = opposite(state.turn);
  const newlyBanished: {
    piece: Piece;
    owner: Color;
    turnsLeft: number;
    originalSquareColor?: 'light' | 'dark';
  }[] = [];
  for (const t of targets) {
    const p = nextBoard[t.r][t.c];
    if (p) {
      newlyBanished.push({
        piece: p,
        owner: enemy,
        turnsLeft: 6,
        originalSquareColor: getFusionSquareColor(t.r, t.c),
      });
      nextBoard[t.r][t.c] = null;
    }
  }
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Hư Không x${targets.length}]`,
    'Phong Ấn Hư Không',
    true,
    null,
    targets[0] ? { from: targets[0], to: targets[0] } : undefined
  );
  return {
    ...res,
    banishedPieces: [...(state.banishedPieces ?? []), ...newlyBanished],
    lastUltimateAnim: {
      id: `${Date.now()}_void_${Math.random().toString(36).slice(2, 6)}`,
      type: 'void_banish',
      color: state.turn,
      voidBanish: { targetPos: targets[0] },
    },
  };
}

export function executeCelestialJudgment(
  state: GameState,
  instanceId: string,
  target: Pos
): GameState {
  const nextBoard = cloneBoard(state.board);
  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const size = getBoardSize(state.board);
  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    `[Thiên Phạt ${posToAlgebraic(target, size)}]`,
    'Thiên Phạt',
    true,
    null,
    { from: target, to: target }
  );
  return {
    ...res,
    sanctifiedSquares: [
      ...(state.sanctifiedSquares ?? []),
      { r: target.r, c: target.c, owner: state.turn },
    ],
    lastUltimateAnim: {
      id: `${Date.now()}_celestial_${Math.random().toString(36).slice(2, 6)}`,
      type: 'celestial_judgment',
      color: state.turn,
      celestialJudgment: { targetPos: target },
    },
  };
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
  const size = getBoardSize(board);
  const cols = getBoardCols(board);
  const enemy = opposite(color);
  const backRank = color === 'w' ? size - 1 : 0;
  const rooks: Pos[] = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (p && p.color === color && pieceHasType(p, 'r')) {
        rooks.push({ r, c });
      }
    }
  }

  if (rooks.length < 2) return [];

  const targets: Pos[] = [];
  const seen = new Set<string>();

  for (const rk of rooks) {
    // Allow sniping from EITHER connected rook as long as at least one of the pair is on the back rank
    const hasConnectedBackRankPair = rooks.some(
      (other) =>
        areRooksConnected(board, rk, other) &&
        (rk.r === backRank || other.r === backRank)
    );
    if (!hasConnectedBackRankPair) continue;

    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      let nr = rk.r + dr;
      let nc = rk.c + dc;
      while (inBounds(nr, nc, size, cols)) {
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

export function executePieceFusion(
  state: GameState,
  instanceId: string,
  basePos: Pos,
  materialPos: Pos,
  sacrifices: Pos[] = [],
  options?: { maxTypes?: number }
): GameState {
  const size = getBoardSize(state.board);
  if (basePos.r === materialPos.r && basePos.c === materialPos.c) return state;
  const p1 = state.board[basePos.r]?.[basePos.c];
  const p2 = state.board[materialPos.r]?.[materialPos.c];
  if (!p1 || !p2 || p1.color !== state.turn || !canFusePieces(p1, p2, options)) return state;

  const isRoyalFusion = isQueenKnightFusion(p1, p2);
  if (isRoyalFusion && !isValidQNFusionSacrifices(state.board, state.turn, basePos, materialPos, sacrifices)) {
    return state;
  }

  const nextBoard = cloneBoard(state.board);
  const valueOrder: PieceType[] = ['q', 'r', 'b', 'n', 'p'];
  const mergedTypes = Array.from(
    new Set<PieceType>([...getPieceTypes(p1), ...getPieceTypes(p2)])
  ).sort((a, b) => valueOrder.indexOf(a) - valueOrder.indexOf(b));

  // Compute bishop square color restriction(s) if either piece brings Bishop movement
  const bishopColors = new Set<'light' | 'dark'>();
  const addBishopColors = (p: Piece, pos: Pos) => {
    if (!getPieceTypes(p).includes('b')) return;
    if (p.fusionBishopColors && p.fusionBishopColors.length > 0) {
      for (const col of p.fusionBishopColors) bishopColors.add(col);
    } else {
      bishopColors.add(getFusionSquareColor(pos.r, pos.c));
    }
  };
  addBishopColors(p1, basePos);
  addBishopColors(p2, materialPos);

  // Choose highest-value primary visual type for the fused piece icon
  const primaryType =
    valueOrder.find((t) => mergedTypes.includes(t)) ?? p1.type;
  const resultBishopColors =
    bishopColors.size > 0 ? Array.from(bishopColors) : undefined;

  nextBoard[basePos.r][basePos.c] = {
    ...p1,
    type: primaryType,
    fusionTypes: mergedTypes,
    ...(resultBishopColors ? { fusionBishopColors: resultBishopColors } : {}),
  };
  nextBoard[materialPos.r][materialPos.c] = null;

  // Remove sacrifice pieces for Queen + Knight fusion
  if (isRoyalFusion) {
    for (const sp of sacrifices) {
      nextBoard[sp.r][sp.c] = null;
    }
  }

  // Disable castling rights if a rook on a corner was fused or sacrificed
  const castling = { ...state.castling };
  for (const pos of [basePos, materialPos, ...(isRoyalFusion ? sacrifices : [])]) {
    if (pos.r === size - 1 && pos.c === 7) castling.wK = false;
    if (pos.r === size - 1 && pos.c === 0) castling.wQ = false;
    if (pos.r === 0 && pos.c === 7) castling.bK = false;
    if (pos.r === 0 && pos.c === 0) castling.bQ = false;
  }

  const nextBuffs = consumeBuffInstance(state, state.turn, instanceId);
  const res = finalizeActiveTurnBuff(
    state,
    nextBoard,
    nextBuffs,
    state.capturedBy,
    isRoyalFusion
      ? `[Dung hợp Hoàng Gia ${posToAlgebraic(basePos, size)}+${posToAlgebraic(materialPos, size)}]`
      : `[Dung hợp ${posToAlgebraic(basePos, size)}+${posToAlgebraic(materialPos, size)}]`,
    BUFF_CATALOG.piece_fusion.name,
    true,
    null,
    { from: materialPos, to: basePos }
  );
  return {
    ...res,
    castling,
    lastUltimateAnim: {
      id: `${Date.now()}_fusion_${Math.random().toString(36).slice(2, 6)}`,
      type: 'piece_fusion',
      color: state.turn,
      pieceFusion: {
        basePos,
        materialPos,
        baseType: p1.type,
        materialType: p2.type,
        resultType: primaryType,
        resultTypes: mergedTypes,
        ...(resultBishopColors ? { resultBishopColors } : {}),
        ...(isRoyalFusion ? { isRoyalFusion: true, sacrifices } : {}),
      },
    },
  };
}

export function executeCannonStrike(
  state: GameState,
  target: Pos
): GameState {
  const color = state.turn;
  const teamCannon = state.cannonState?.[color];
  if (!teamCannon || teamCannon.broken || !teamCannon.readyThisTurn) return state;
  if (!canTargetWithCannon(state.board, target, color)) return state;

  const size = getBoardSize(state.board);
  const nextBoard = cloneBoard(state.board);
  const victim = nextBoard[target.r]?.[target.c] ?? null;
  const nextCapturedBy = {
    w: [...state.capturedBy.w],
    b: [...state.capturedBy.b],
  };

  let nextSanctified = state.sanctifiedSquares ? [...state.sanctifiedSquares] : [];
  const isAlly = !!victim && victim.color === color;
  const destroyedEnemy = !!victim && !isAlly;
  if (destroyedEnemy) {
    nextBoard[target.r][target.c] = null;
    nextCapturedBy[color].push(victim!.type);
  } else {
    // Empty square OR ally piece: create a protective Thiên Phạt-like crater lasting 3 moves per side (6 plies)
    nextSanctified = nextSanctified.filter((sq) => !(sq.r === target.r && sq.c === target.c));
    nextSanctified.push({ r: target.r, c: target.c, owner: color, pliesLeft: 6 });
  }

  const nextStateForFinalize: GameState = {
    ...state,
    sanctifiedSquares: nextSanctified.length > 0 ? nextSanctified : undefined,
  };

  const res = finalizeActiveTurnBuff(
    nextStateForFinalize,
    nextBoard,
    state.buffs,
    nextCapturedBy,
    destroyedEnemy
      ? `[Pháo bắn ${posToAlgebraic(target, size)}!]`
      : isAlly
      ? `[Pháo bảo hộ ${posToAlgebraic(target, size)}]`
      : `[Pháo tạo hố ${posToAlgebraic(target, size)}]`,
    'Pháo Đài 2×2',
    true,
    destroyedEnemy ? victim : null,
    { from: target, to: target }
  );

  // Override cannonState to decrement ammo & reset cooldown properly (instead of skip penalty)
  const nextCannonState = tickCannonAfterTurn(state.cannonState, color, true);
  return {
    ...res,
    cannonState: nextCannonState,
    lastUltimateAnim: {
      id: `${Date.now()}_cannon_${Math.random().toString(36).slice(2, 6)}`,
      type: 'cannon_strike',
      color,
      cannonStrike: {
        targetPos: target,
        destroyed: destroyedEnemy,
      },
    },
  };
}

// === ACTIVE SKILL REGISTRY ADAPTERS (SINGLE SOURCE OF TRUTH) ===

function getSkillEngineContext(): SkillEngineContext {
  return {
    opposite,
    inBounds,
    findKing,
    isSquareAttacked,
    getLegalMovesForGame,
    getMovablePieceCount,
    getKnightJumpTargets,
    getRookRampageTargets,
    getRookSnipeTargets,
    activateFreeBuff,
    executePawnRetreatAssign,
    executePawnForwardCapture,
    executePawnSidestep,
    executePawnRevive,
    executeSwapAllies,
    executePieceStep,
    executeKnightDoubleJump,
    executeRookCastleAny,
    executeRookRampage,
    executeFreezeEnemy,
    executeSnipeOrMeteor,
    executeInstantPromote,
    executeVoidBanish,
    executeCelestialJudgment,
    executePieceFusion,
    canFusePieces,
  };
}

export function getActiveSkillUnavailableReason(
  state: GameState,
  defId: BuffId
): string | null {
  return getSkillUnavailableReason(state, defId, getSkillEngineContext());
}

export function getStalemateEscapingSkills(state: GameState): BuffDef[] {
  return getStalemateEscapingSkillsWithContext(state, getSkillEngineContext());
}

export function canEscapeStalemateWithSkill(state: GameState): boolean {
  return getStalemateEscapingSkills(state).length > 0;
}

export function getEmergencySkillAction(
  state: GameState
): EmergencySkillResult | null {
  return pickEmergencySkillActionWithContext(state, getSkillEngineContext());
}

export function isSquareControlledByAny(state: GameState, board: Board, pos: Pos): boolean {
  return (
    isSquareAttacked(board, pos, 'w', state) ||
    isSquareAttacked(board, pos, 'b', state)
  );
}

export function getLegalHeroAscensionSquares(state: GameState): Pos[] {
  const pending = state.heroAscensionPending;
  if (!pending) return [];
  const enemy = opposite(pending.color);
  const rows = state.board.length;
  const cols = getBoardCols(state.board);
  const out: Pos[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (state.board[r]?.[c]) continue;
      if (!isSquareAttacked(state.board, { r, c }, enemy, state)) {
        out.push({ r, c });
      }
    }
  }
  return out;
}

export function executeHeroAscension(state: GameState, targetPos: Pos): GameState {
  const pending = state.heroAscensionPending;
  if (!pending) return state;
  const enemy = opposite(pending.color);
  if (state.board[targetPos.r]?.[targetPos.c]) return state;
  if (isSquareAttacked(state.board, targetPos, enemy, state)) return state;
  return refreshCheckAndStatus(buildHeroAscensionState(state, targetPos));
}

export function executeHeroSkill(
  state: GameState,
  heroPos: Pos,
  skillId: HeroSkillId,
  targetPos?: Pos
): { nextState: GameState; label: string; ok: boolean; error?: string } {
  const res = executeHeroSkillCore(state, heroPos, skillId, targetPos);
  if (!res.ok) return res;
  return { ...res, nextState: refreshCheckAndStatus(res.nextState) };
}

export function applyEventWithEngine(
  state: GameState,
  eventId: EventId,
  moveNumber: number
): { state: GameState; summary: string } {
  if ((state.eventHistory ?? []).some((h) => h.eventId === eventId)) {
    return {
      state,
      summary: 'Event này đã xuất hiện trước đó — không thể kích hoạt lại!',
    };
  }
  const applied = applyEventEffect(state, eventId, moveNumber, (b, pos) =>
    isSquareControlledByAny(state, b, pos)
  );
  return {
    state: refreshCheckAndStatus(applied.state),
    summary: applied.summary,
  };
}

export function applyPendingEvent(
  state: GameState
): { state: GameState; summary: string } {
  if (!state.pendingEvent) {
    return { state, summary: '' };
  }
  const { winnerId, moveNumber } = state.pendingEvent;
  return applyEventWithEngine(state, winnerId, moveNumber);
}
