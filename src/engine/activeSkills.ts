import { BUFF_CATALOG } from './buffs';
import type {
  Board,
  BuffDef,
  BuffId,
  Color,
  GameState,
  Move,
  Piece,
  PieceType,
  Pos,
} from './types';

function hasType(piece: Piece | null | undefined, type: PieceType): boolean {
  if (!piece) return false;
  return piece.type === type || !!piece.fusionTypes?.includes(type);
}

export type StalemateRole =
  /** Skill ends/consumes the turn immediately, replacing a normal chess move. */
  | 'turn_move'
  /** Free skill that changes the board or movement rules and can unlock a legal move. */
  | 'unlocks_move'
  /** Skill cannot by itself resolve a stalemate (e.g. double_turn). */
  | 'never';

export interface SkillEngineContext {
  opposite: (color: Color) => Color;
  inBounds: (r: number, c: number, rows?: number, cols?: number) => boolean;
  findKing: (board: Board, color: Color) => Pos | null;
  isSquareAttacked: (
    board: Board,
    pos: Pos,
    byColor: Color,
    state: GameState
  ) => boolean;
  getLegalMovesForGame: (state: GameState) => Move[];
  getMovablePieceCount: (state: GameState, color: Color) => number;
  getKnightJumpTargets: (
    board: Board,
    pos: Pos,
    color: Color,
    emptyOnly: boolean,
    vacatedPos?: Pos
  ) => Pos[];
  getRookRampageTargets: (board: Board, rookPos: Pos, color: Color) => Pos[];
  getRookSnipeTargets: (board: Board, color: Color) => Pos[];
  activateFreeBuff: (
    state: GameState,
    instanceId: string,
    defId: BuffId
  ) => GameState;
  executePawnRetreatAssign: (
    state: GameState,
    instanceId: string,
    pawnPositions: Pos[]
  ) => GameState;
  executePawnForwardCapture: (
    state: GameState,
    instanceId: string,
    from: Pos,
    to: Pos
  ) => GameState;
  executePawnSidestep: (
    state: GameState,
    instanceId: string,
    from: Pos,
    to: Pos
  ) => GameState;
  executePawnRevive: (
    state: GameState,
    instanceId: string,
    to: Pos
  ) => GameState;
  executeSwapAllies: (
    state: GameState,
    instanceId: string,
    pos1: Pos,
    pos2: Pos
  ) => GameState;
  executePieceStep: (
    state: GameState,
    instanceId: string,
    defId: BuffId,
    from: Pos,
    to: Pos,
    costsTurn?: boolean
  ) => GameState;
  executeKnightDoubleJump: (
    state: GameState,
    instanceId: string,
    from: Pos,
    mid: Pos,
    to: Pos
  ) => GameState;
  executeRookCastleAny: (
    state: GameState,
    instanceId: string,
    rookPos: Pos
  ) => GameState;
  executeRookRampage: (
    state: GameState,
    instanceId: string,
    rookPos: Pos,
    targetPos: Pos
  ) => GameState;
  executeFreezeEnemy: (
    state: GameState,
    instanceId: string,
    target: Pos
  ) => GameState;
  executeSnipeOrMeteor: (
    state: GameState,
    instanceId: string,
    defId: 'rook_snipe' | 'meteor_strike',
    target: Pos
  ) => GameState;
  executeInstantPromote: (
    state: GameState,
    instanceId: string,
    target: Pos,
    sacrifices: Pos[]
  ) => GameState;
  executeVoidBanish: (
    state: GameState,
    instanceId: string,
    targets: Pos[]
  ) => GameState;
  executeCelestialJudgment: (
    state: GameState,
    instanceId: string,
    target: Pos
  ) => GameState;
  executePieceFusion: (
    state: GameState,
    instanceId: string,
    basePos: Pos,
    materialPos: Pos
  ) => GameState;
  canFusePieces: (
    p1: NonNullable<Board[number][number]>,
    p2: NonNullable<Board[number][number]>
  ) => boolean;
}

export interface EmergencySkillResult {
  nextState: GameState;
  label: string;
}

export interface ActiveSkillSpec {
  stalemateRole: StalemateRole;
  /** Returns null when usable now, or a localized warning message explaining why it cannot be used. */
  getUnavailableReason: (state: GameState, ctx: SkillEngineContext) => string | null;
  /**
   * Optional refined check for stalemate resolution.
   * For 'turn_move' skills, defaults to `getUnavailableReason === null`.
   * For 'unlocks_move' free skills, simulates whether using the skill actually opens a legal move.
   */
  canEscapeStalemate?: (state: GameState, ctx: SkillEngineContext) => boolean;
  /**
   * Optional guaranteed fallback executor used by Bot AI when `legalMoves.length === 0`
   * so the Bot never stalls on a stalemate-prevented turn.
   */
  pickEmergencyAction?: (
    state: GameState,
    instanceId: string,
    ctx: SkillEngineContext
  ) => EmergencySkillResult | null;
}

const PIECE_VALUE_PRIORITY: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3.1,
  r: 5,
  q: 9,
  k: 100,
};

function findPositions(
  board: Board,
  predicate: (piece: NonNullable<Board[number][number]>, r: number, c: number) => boolean
): Pos[] {
  const rows = board.length;
  const cols = board[0]?.length || 8;
  const out: Pos[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (p && predicate(p, r, c)) out.push({ r, c });
    }
  }
  return out;
}

function findEmptySquares(board: Board): Pos[] {
  const rows = board.length;
  const cols = board[0]?.length || 8;
  const out: Pos[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!board[r][c]) out.push({ r, c });
    }
  }
  return out;
}

function simulateBoardStep(state: GameState, from: Pos, to: Pos): GameState {
  const nextBoard = state.board.map((row) => [...row]);
  const moving = nextBoard[from.r][from.c];
  if (!moving) return state;
  const rows = nextBoard.length;
  const hasEarlyPromote = state.buffs[state.turn].some(
    (b) => b.defId === 'pawn_promote_early'
  );
  const shouldAutoPromote =
    moving.type === 'p' &&
    ((moving.color === 'w' && (to.r === 0 || (hasEarlyPromote && to.r === 1))) ||
      (moving.color === 'b' && (to.r === rows - 1 || (hasEarlyPromote && to.r === rows - 2))));
  nextBoard[to.r][to.c] = shouldAutoPromote ? { ...moving, type: 'q' } : moving;
  nextBoard[from.r][from.c] = null;
  return { ...state, board: nextBoard };
}

function isSimInCheck(
  sim: GameState,
  color: Color,
  ctx: SkillEngineContext
): boolean {
  const kingPos = ctx.findKing(sim.board, color);
  if (!kingPos) return false;
  return ctx.isSquareAttacked(sim.board, kingPos, ctx.opposite(color), sim);
}

function getPieceStepSpec(
  targetType: PieceType,
  offsets: [number, number][],
  unavailableMsg: string,
  defId: BuffId,
  costsTurn: boolean
): ActiveSkillSpec {
  const findFirstMove = (
    state: GameState,
    ctx: SkillEngineContext,
    requireUnlocksMove: boolean
  ): { from: Pos; to: Pos } | null => {
    const rows = state.board.length;
    const cols = state.board[0]?.length || 8;
    const color = state.turn;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = state.board[r][c];
        if (!p || p.color !== color || !hasType(p, targetType)) continue;
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (!ctx.inBounds(nr, nc, rows, cols) || state.board[nr][nc]) continue;
          if (!requireUnlocksMove || costsTurn) {
            return { from: { r, c }, to: { r: nr, c: nc } };
          }
          const sim = simulateBoardStep(state, { r, c }, { r: nr, c: nc });
          if (!isSimInCheck(sim, color, ctx) && ctx.getLegalMovesForGame(sim).length > 0) {
            return { from: { r, c }, to: { r: nr, c: nc } };
          }
        }
      }
    }
    return null;
  };

  return {
    stalemateRole: costsTurn ? 'turn_move' : 'unlocks_move',
    getUnavailableReason: (state, ctx) =>
      findFirstMove(state, ctx, false) ? null : unavailableMsg,
    canEscapeStalemate: costsTurn
      ? undefined
      : (state, ctx) => findFirstMove(state, ctx, true) !== null,
    pickEmergencyAction: (state, instanceId, ctx) => {
      const pair = findFirstMove(state, ctx, !costsTurn);
      if (!pair) return null;
      return {
        nextState: ctx.executePieceStep(
          state,
          instanceId,
          defId,
          pair.from,
          pair.to,
          costsTurn
        ),
        label: BUFF_CATALOG[defId].name,
      };
    },
  };
}

function getPawnDirOffsets(color: Color, cols: number[]): [number, number][] {
  const dir = color === 'w' ? -1 : 1;
  return cols.map((dc) => [dir, dc]);
}

function findInstantPromotePlan(
  state: GameState
): { target: Pos; sacrifices: Pos[] } | null {
  const color = state.turn;
  const pawns = findPositions(state.board, (p) => p.color === color && p.type === 'p');
  const minors = findPositions(
    state.board,
    (p) => p.color === color && (p.type === 'n' || p.type === 'b')
  );
  const rooks = findPositions(state.board, (p) => p.color === color && p.type === 'r');
  const extra = state.instantPromoteUses?.[color] ?? 0;

  if (minors.length >= 1 && pawns.length >= 3 + extra) {
    return {
      target: pawns[0],
      sacrifices: [minors[0], ...pawns.slice(1, 3 + extra)],
    };
  }
  if (rooks.length >= 1 && pawns.length >= 2 + extra) {
    return {
      target: pawns[0],
      sacrifices: [rooks[0], ...pawns.slice(1, 2 + extra)],
    };
  }
  return null;
}

/**
 * Exhaustive single-source-of-truth registry for every BuffId.
 *
 * Adding a new BuffId to `types.ts` without registering it here is a compile-time
 * TypeScript error. Passive buffs map to `null`; every active buff must explicitly
 * declare its `stalemateRole`, `getUnavailableReason`, and (when applicable)
 * `canEscapeStalemate` / `pickEmergencyAction`.
 */
export const ACTIVE_SKILL_REGISTRY: Record<BuffId, ActiveSkillSpec | null> = {
  // === PASSIVES ===
  pawn_armor: null,
  pawn_guard: null,
  pawn_rally: null,
  knight_step: null,
  bishop_pierce: null,
  bishop_shadow: null,
  knight_aura: null,
  pawn_promote_early: null,
  rook_pierce: null,
  rook_armor: null,
  queen_immortal: null,
  queen_frenzy: null,

  // === ACTIVE: FREE (does not end turn by itself) ===
  double_turn: {
    stalemateRole: 'never',
    getUnavailableReason: () => null,
  },

  pawn_sprint: {
    stalemateRole: 'unlocks_move',
    getUnavailableReason: (state) =>
      state.pawnSprintActive[state.turn]
        ? '⚡ Tốt Thần Tốc đã được kích hoạt sẵn!'
        : null,
    canEscapeStalemate: (state, ctx) => {
      if (state.pawnSprintActive[state.turn]) return false;
      const sim: GameState = {
        ...state,
        pawnSprintActive: { ...state.pawnSprintActive, [state.turn]: true },
      };
      return ctx.getLegalMovesForGame(sim).length > 0;
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      if (state.pawnSprintActive[state.turn]) return null;
      const next = ctx.activateFreeBuff(state, instanceId, 'pawn_sprint');
      if (next === state) return null;
      return { nextState: next, label: BUFF_CATALOG.pawn_sprint.name };
    },
  },

  pawn_retreat: {
    stalemateRole: 'unlocks_move',
    getUnavailableReason: (state) => {
      const eligible = findPositions(
        state.board,
        (p) => p.color === state.turn && hasType(p, 'p') && !p.canRetreat
      );
      return eligible.length > 0
        ? null
        : '⚠️ Không có quân Tốt nào chưa có khả năng Lùi Bước!';
    },
    canEscapeStalemate: (state, ctx) => {
      const eligible = findPositions(
        state.board,
        (p) => p.color === state.turn && hasType(p, 'p') && !p.canRetreat
      );
      for (const pos of eligible) {
        const simBoard = state.board.map((row) => [...row]);
        const p = simBoard[pos.r][pos.c];
        if (!p) continue;
        simBoard[pos.r][pos.c] = { ...p, canRetreat: true };
        const sim: GameState = { ...state, board: simBoard };
        if (ctx.getLegalMovesForGame(sim).length > 0) return true;
      }
      return false;
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const eligible = findPositions(
        state.board,
        (p) => p.color === state.turn && hasType(p, 'p') && !p.canRetreat
      );
      const unlocking: Pos[] = [];
      for (const pos of eligible) {
        const simBoard = state.board.map((row) => [...row]);
        const p = simBoard[pos.r][pos.c];
        if (!p) continue;
        simBoard[pos.r][pos.c] = { ...p, canRetreat: true };
        if (ctx.getLegalMovesForGame({ ...state, board: simBoard }).length > 0) {
          unlocking.push(pos);
          if (unlocking.length >= 2) break;
        }
      }
      if (unlocking.length === 0) return null;
      return {
        nextState: ctx.executePawnRetreatAssign(state, instanceId, unlocking),
        label: BUFF_CATALOG.pawn_retreat.name,
      };
    },
  },

  pawn_double_step: {
    stalemateRole: 'unlocks_move',
    getUnavailableReason: (state, ctx) => {
      const size = state.board.length;
      const dir = state.turn === 'w' ? -1 : 1;
      const found = findPositions(
        state.board,
        (p, r, c) =>
          p.color === state.turn &&
          hasType(p, 'p') &&
          ctx.inBounds(r + dir, c, size) &&
          !state.board[r + dir][c]
      );
      return found.length > 0
        ? null
        : '⚠️ Không có quân Tốt nào có ô trống ngay phía trước!';
    },
    canEscapeStalemate: (state, ctx) => {
      const size = state.board.length;
      const dir = state.turn === 'w' ? -1 : 1;
      const found = findPositions(
        state.board,
        (p, r, c) =>
          p.color === state.turn &&
          hasType(p, 'p') &&
          ctx.inBounds(r + dir, c, size) &&
          !state.board[r + dir][c]
      );
      for (const from of found) {
        const sim = simulateBoardStep(state, from, { r: from.r + dir, c: from.c });
        if (!isSimInCheck(sim, state.turn, ctx) && ctx.getLegalMovesForGame(sim).length > 0) {
          return true;
        }
      }
      return false;
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const size = state.board.length;
      const dir = state.turn === 'w' ? -1 : 1;
      const found = findPositions(
        state.board,
        (p, r, c) =>
          p.color === state.turn &&
          hasType(p, 'p') &&
          ctx.inBounds(r + dir, c, size) &&
          !state.board[r + dir][c]
      );
      for (const from of found) {
        const to = { r: from.r + dir, c: from.c };
        const sim = simulateBoardStep(state, from, to);
        if (!isSimInCheck(sim, state.turn, ctx) && ctx.getLegalMovesForGame(sim).length > 0) {
          return {
            nextState: ctx.executePieceStep(
              state,
              instanceId,
              'pawn_double_step',
              from,
              to,
              false
            ),
            label: BUFF_CATALOG.pawn_double_step.name,
          };
        }
      }
      return null;
    },
  },

  pawn_diagonal_step: {
    stalemateRole: 'unlocks_move',
    getUnavailableReason: (state, ctx) => {
      const rows = state.board.length;
      const cols = state.board[0]?.length || 8;
      const offsets = getPawnDirOffsets(state.turn, [-1, 1]);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p = state.board[r][c];
          if (
            p &&
            p.color === state.turn &&
            hasType(p, 'p') &&
            offsets.some(([dr, dc]) => ctx.inBounds(r + dr, c + dc, rows, cols) && !state.board[r + dr][c + dc])
          ) {
            return null;
          }
        }
      }
      return '⚠️ Không có quân Tốt nào có ô trống chéo phía trước!';
    },
    canEscapeStalemate: (state, ctx) => {
      const rows = state.board.length;
      const cols = state.board[0]?.length || 8;
      const offsets = getPawnDirOffsets(state.turn, [-1, 1]);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'p')) continue;
          for (const [dr, dc] of offsets) {
            const nr = r + dr;
            const nc = c + dc;
            if (!ctx.inBounds(nr, nc, rows, cols) || state.board[nr][nc]) continue;
            const sim = simulateBoardStep(state, { r, c }, { r: nr, c: nc });
            if (!isSimInCheck(sim, state.turn, ctx) && ctx.getLegalMovesForGame(sim).length > 0) {
              return true;
            }
          }
        }
      }
      return false;
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const rows = state.board.length;
      const cols = state.board[0]?.length || 8;
      const offsets = getPawnDirOffsets(state.turn, [-1, 1]);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'p')) continue;
          for (const [dr, dc] of offsets) {
            const nr = r + dr;
            const nc = c + dc;
            if (!ctx.inBounds(nr, nc, rows, cols) || state.board[nr][nc]) continue;
            const sim = simulateBoardStep(state, { r, c }, { r: nr, c: nc });
            if (!isSimInCheck(sim, state.turn, ctx) && ctx.getLegalMovesForGame(sim).length > 0) {
              return {
                nextState: ctx.executePieceStep(
                  state,
                  instanceId,
                  'pawn_diagonal_step',
                  { r, c },
                  { r: nr, c: nc },
                  false
                ),
                label: BUFF_CATALOG.pawn_diagonal_step.name,
              };
            }
          }
        }
      }
      return null;
    },
  },

  bishop_step: getPieceStepSpec(
    'b',
    [[-1, 0], [1, 0], [0, -1], [0, 1]],
    '⚠️ Không có quân phù hợp có ô trống để dùng Tượng Lách!',
    'bishop_step',
    false
  ),

  rook_nudge: getPieceStepSpec(
    'r',
    [[-1, -1], [-1, 1], [1, -1], [1, 1]],
    '⚠️ Không có quân phù hợp có ô trống để dùng Xe Đẩy!',
    'rook_nudge',
    false
  ),

  king_sidestep: {
    stalemateRole: 'unlocks_move',
    getUnavailableReason: (state, ctx) => {
      const kingPos = ctx.findKing(state.board, state.turn);
      if (!kingPos) return '⚠️ Vua không còn trên bàn cờ!';
      const enemy = ctx.opposite(state.turn);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = kingPos.r + dr;
          const nc = kingPos.c + dc;
          if (
            ctx.inBounds(nr, nc, state.board.length) &&
            !state.board[nr][nc] &&
            !ctx.isSquareAttacked(state.board, { r: nr, c: nc }, enemy, state)
          ) {
            return null;
          }
        }
      }
      return '⚠️ Vua không có ô trống an toàn xung quanh!';
    },
    canEscapeStalemate: (state, ctx) => {
      const kingPos = ctx.findKing(state.board, state.turn);
      if (!kingPos) return false;
      const enemy = ctx.opposite(state.turn);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = kingPos.r + dr;
          const nc = kingPos.c + dc;
          if (
            ctx.inBounds(nr, nc, state.board.length) &&
            !state.board[nr][nc] &&
            !ctx.isSquareAttacked(state.board, { r: nr, c: nc }, enemy, state)
          ) {
            const sim = simulateBoardStep(state, kingPos, { r: nr, c: nc });
            if (!isSimInCheck(sim, state.turn, ctx) && ctx.getLegalMovesForGame(sim).length > 0) {
              return true;
            }
          }
        }
      }
      return false;
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const kingPos = ctx.findKing(state.board, state.turn);
      if (!kingPos) return null;
      const enemy = ctx.opposite(state.turn);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = kingPos.r + dr;
          const nc = kingPos.c + dc;
          if (
            ctx.inBounds(nr, nc, state.board.length) &&
            !state.board[nr][nc] &&
            !ctx.isSquareAttacked(state.board, { r: nr, c: nc }, enemy, state)
          ) {
            const sim = simulateBoardStep(state, kingPos, { r: nr, c: nc });
            if (!isSimInCheck(sim, state.turn, ctx) && ctx.getLegalMovesForGame(sim).length > 0) {
              return {
                nextState: ctx.executePieceStep(
                  state,
                  instanceId,
                  'king_sidestep',
                  kingPos,
                  { r: nr, c: nc },
                  false
                ),
                label: BUFF_CATALOG.king_sidestep.name,
              };
            }
          }
        }
      }
      return null;
    },
  },

  // === ACTIVE: TURN-CONSUMING (acts as a full chess move / turn) ===
  pawn_sidestep: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const size = state.board.length;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'p')) continue;
          if (
            (ctx.inBounds(r, c - 1, size) && !state.board[r][c - 1]) ||
            (ctx.inBounds(r, c + 1, size) && !state.board[r][c + 1])
          ) {
            return null;
          }
        }
      }
      return '⚠️ Không có quân Tốt nào có ô trống ngay bên trái hoặc phải!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const size = state.board.length;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'p')) continue;
          for (const dc of [-1, 1]) {
            if (ctx.inBounds(r, c + dc, size) && !state.board[r][c + dc]) {
              return {
                nextState: ctx.executePawnSidestep(
                  state,
                  instanceId,
                  { r, c },
                  { r, c: c + dc }
                ),
                label: BUFF_CATALOG.pawn_sidestep.name,
              };
            }
          }
        }
      }
      return null;
    },
  },

  pawn_forward_capture: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const size = state.board.length;
      const dir = state.turn === 'w' ? -1 : 1;
      const enemy = ctx.opposite(state.turn);
      const enemyHasRookArmor = state.buffs[enemy].some((b) => b.defId === 'rook_armor');
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'p') || !ctx.inBounds(r + dir, c, size)) {
            continue;
          }
          const t = state.board[r + dir][c];
          if (t && t.color === enemy && !(hasType(t, 'r') && enemyHasRookArmor)) {
            return null;
          }
        }
      }
      return '⚠️ Không có quân Tốt nào có quân địch ngay phía trước!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const size = state.board.length;
      const dir = state.turn === 'w' ? -1 : 1;
      const enemy = ctx.opposite(state.turn);
      const enemyHasRookArmor = state.buffs[enemy].some((b) => b.defId === 'rook_armor');
      let best: { from: Pos; to: Pos; val: number } | null = null;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'p') || !ctx.inBounds(r + dir, c, size)) {
            continue;
          }
          const t = state.board[r + dir][c];
          if (t && t.color === enemy && !(hasType(t, 'r') && enemyHasRookArmor)) {
            const val = PIECE_VALUE_PRIORITY[t.type];
            if (!best || val > best.val) {
              best = { from: { r, c }, to: { r: r + dir, c }, val };
            }
          }
        }
      }
      if (!best) return null;
      return {
        nextState: ctx.executePawnForwardCapture(state, instanceId, best.from, best.to),
        label: BUFF_CATALOG.pawn_forward_capture.name,
      };
    },
  },

  pawn_revive: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state) => {
      const rows = state.board.length;
      const cols = state.board[0]?.length || 8;
      const startRow = state.turn === 'w' ? rows - 2 : 1;
      for (let c = 0; c < cols; c++) {
        if (!state.board[startRow][c]) return null;
      }
      return '⚠️ Hàng xuất phát không còn ô trống để hồi sinh Tốt!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const rows = state.board.length;
      const cols = state.board[0]?.length || 8;
      const startRow = state.turn === 'w' ? rows - 2 : 1;
      for (let c = 0; c < cols; c++) {
        if (!state.board[startRow][c]) {
          return {
            nextState: ctx.executePawnRevive(state, instanceId, { r: startRow, c }),
            label: BUFF_CATALOG.pawn_revive.name,
          };
        }
      }
      return null;
    },
  },

  swap_allies: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state) => {
      const allies = findPositions(state.board, (p) => p.color === state.turn);
      return allies.length >= 2
        ? null
        : '⚠️ Cần ít nhất 2 quân đồng minh để Hoán Đổi Vị Trí!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const allies = findPositions(state.board, (p) => p.color === state.turn);
      if (allies.length < 2) return null;
      return {
        nextState: ctx.executeSwapAllies(state, instanceId, allies[0], allies[1]),
        label: BUFF_CATALOG.swap_allies.name,
      };
    },
  },

  freeze_enemy: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const enemy = ctx.opposite(state.turn);
      if (ctx.getMovablePieceCount(state, enemy) < 2) {
        return '⚠️ Đối phương cần ít nhất 2 quân di chuyển được mới dùng được Đóng Băng!';
      }
      const targets = findPositions(
        state.board,
        (p) => p.color === enemy && p.type !== 'k' && !p.frozenForTurns
      );
      return targets.length > 0
        ? null
        : '⚠️ Không có quân địch hợp lệ nào để Đóng Băng!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const enemy = ctx.opposite(state.turn);
      if (ctx.getMovablePieceCount(state, enemy) < 2) return null;
      const targets = findPositions(
        state.board,
        (p) => p.color === enemy && p.type !== 'k' && !p.frozenForTurns
      );
      if (targets.length === 0) return null;
      targets.sort((a, b) => {
        const pa = state.board[a.r][a.c];
        const pb = state.board[b.r][b.c];
        return (
          (pb ? PIECE_VALUE_PRIORITY[pb.type] : 0) -
          (pa ? PIECE_VALUE_PRIORITY[pa.type] : 0)
        );
      });
      return {
        nextState: ctx.executeFreezeEnemy(state, instanceId, targets[0]),
        label: BUFF_CATALOG.freeze_enemy.name,
      };
    },
  },

  rook_snipe: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) =>
      ctx.getRookSnipeTargets(state.board, state.turn).length > 0
        ? null
        : '⚠️ Cần 2 Xe liên kết và 1 Xe ở hàng cuối có mục tiêu trong tầm bắn!',
    pickEmergencyAction: (state, instanceId, ctx) => {
      const targets = ctx.getRookSnipeTargets(state.board, state.turn);
      if (targets.length === 0) return null;
      targets.sort((a, b) => {
        const pa = state.board[a.r][a.c];
        const pb = state.board[b.r][b.c];
        return (
          (pb ? PIECE_VALUE_PRIORITY[pb.type] : 0) -
          (pa ? PIECE_VALUE_PRIORITY[pa.type] : 0)
        );
      });
      return {
        nextState: ctx.executeSnipeOrMeteor(state, instanceId, 'rook_snipe', targets[0]),
        label: BUFF_CATALOG.rook_snipe.name,
      };
    },
  },

  meteor_strike: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const enemy = ctx.opposite(state.turn);
      const targets = findPositions(
        state.board,
        (p) => p.color === enemy && p.type !== 'k' && p.type !== 'q'
      );
      return targets.length > 0
        ? null
        : '⚠️ Đối phương không còn quân nào (trừ Vua & Hậu) để bắn Thiên Thạch!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const enemy = ctx.opposite(state.turn);
      const targets = findPositions(
        state.board,
        (p) => p.color === enemy && p.type !== 'k' && p.type !== 'q'
      );
      if (targets.length === 0) return null;
      targets.sort((a, b) => {
        const pa = state.board[a.r][a.c];
        const pb = state.board[b.r][b.c];
        return (
          (pb ? PIECE_VALUE_PRIORITY[pb.type] : 0) -
          (pa ? PIECE_VALUE_PRIORITY[pa.type] : 0)
        );
      });
      return {
        nextState: ctx.executeSnipeOrMeteor(
          state,
          instanceId,
          'meteor_strike',
          targets[0]
        ),
        label: BUFF_CATALOG.meteor_strike.name,
      };
    },
  },

  instant_promote: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state) => {
      if (findInstantPromotePlan(state)) return null;
      const extra = state.instantPromoteUses?.[state.turn] ?? 0;
      return `⚠️ Cần ít nhất (1 Mã/Tượng + ${3 + extra} Tốt) hoặc (1 Xe + ${2 + extra} Tốt) để Phong Hậu Tức Thì!`;
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const plan = findInstantPromotePlan(state);
      if (!plan) return null;
      return {
        nextState: ctx.executeInstantPromote(
          state,
          instanceId,
          plan.target,
          plan.sacrifices
        ),
        label: BUFF_CATALOG.instant_promote.name,
      };
    },
  },

  void_banish: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const enemy = ctx.opposite(state.turn);
      const targets = findPositions(
        state.board,
        (p) => p.color === enemy && p.type !== 'k' && p.type !== 'q'
      );
      return targets.length > 0
        ? null
        : '⚠️ Đối phương không còn quân nào (trừ Vua & Hậu) để Phong Ấn Hư Không!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const enemy = ctx.opposite(state.turn);
      const targets = findPositions(
        state.board,
        (p) => p.color === enemy && p.type !== 'k' && p.type !== 'q'
      );
      if (targets.length === 0) return null;
      targets.sort((a, b) => {
        const pa = state.board[a.r][a.c];
        const pb = state.board[b.r][b.c];
        return (
          (pb ? PIECE_VALUE_PRIORITY[pb.type] : 0) -
          (pa ? PIECE_VALUE_PRIORITY[pa.type] : 0)
        );
      });
      return {
        nextState: ctx.executeVoidBanish(state, instanceId, targets.slice(0, 2)),
        label: BUFF_CATALOG.void_banish.name,
      };
    },
  },

  celestial_judgment: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state) =>
      findEmptySquares(state.board).length > 0
        ? null
        : '⚠️ Không còn ô trống nào trên bàn cờ để giáng Thiên Phạt!',
    pickEmergencyAction: (state, instanceId, ctx) => {
      const empties = findEmptySquares(state.board);
      if (empties.length === 0) return null;
      const enemyKing = ctx.findKing(state.board, ctx.opposite(state.turn));
      if (enemyKing) {
        empties.sort(
          (a, b) =>
            Math.abs(a.r - enemyKing.r) +
            Math.abs(a.c - enemyKing.c) -
            (Math.abs(b.r - enemyKing.r) + Math.abs(b.c - enemyKing.c))
        );
      }
      return {
        nextState: ctx.executeCelestialJudgment(state, instanceId, empties[0]),
        label: BUFF_CATALOG.celestial_judgment.name,
      };
    },
  },

  knight_double_jump: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      for (let r = 0; r < state.board.length; r++) {
        for (let c = 0; c < state.board.length; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'n')) continue;
          const firstJumps = ctx.getKnightJumpTargets(state.board, { r, c }, state.turn, false);
          if (
            firstJumps.some(
              (mid) =>
                ctx.getKnightJumpTargets(state.board, mid, state.turn, true, { r, c })
                  .length > 0
            )
          ) {
            return null;
          }
        }
      }
      return '⚠️ Không có Mã nào có thể nhảy 2 bước hợp lệ!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      for (let r = 0; r < state.board.length; r++) {
        for (let c = 0; c < state.board.length; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'n')) continue;
          const mids = ctx.getKnightJumpTargets(state.board, { r, c }, state.turn, false);
          for (const mid of mids) {
            const ends = ctx.getKnightJumpTargets(state.board, mid, state.turn, true, {
              r,
              c,
            });
            if (ends.length > 0) {
              return {
                nextState: ctx.executeKnightDoubleJump(
                  state,
                  instanceId,
                  { r, c },
                  mid,
                  ends[0]
                ),
                label: BUFF_CATALOG.knight_double_jump.name,
              };
            }
          }
        }
      }
      return null;
    },
  },

  rook_castle_any: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const kingPos = ctx.findKing(state.board, state.turn);
      const rooks = findPositions(
        state.board,
        (p) => p.color === state.turn && hasType(p, 'r')
      );
      return kingPos && rooks.length > 0
        ? null
        : '⚠️ Cần có Vua và ít nhất 1 Xe đồng minh!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const kingPos = ctx.findKing(state.board, state.turn);
      const rooks = findPositions(
        state.board,
        (p) => p.color === state.turn && hasType(p, 'r')
      );
      if (!kingPos || rooks.length === 0) return null;
      return {
        nextState: ctx.executeRookCastleAny(state, instanceId, rooks[0]),
        label: BUFF_CATALOG.rook_castle_any.name,
      };
    },
  },

  rook_rampage: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      for (let r = 0; r < state.board.length; r++) {
        for (let c = 0; c < state.board.length; c++) {
          const p = state.board[r][c];
          if (
            p &&
            p.color === state.turn &&
            hasType(p, 'r') &&
            ctx.getRookRampageTargets(state.board, { r, c }, state.turn).length > 0
          ) {
            return null;
          }
        }
      }
      return '⚠️ Không có Xe nào có quân địch trên đường thẳng!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      let best: { rook: Pos; target: Pos; val: number } | null = null;
      for (let r = 0; r < state.board.length; r++) {
        for (let c = 0; c < state.board.length; c++) {
          const p = state.board[r][c];
          if (!p || p.color !== state.turn || !hasType(p, 'r')) continue;
          for (const t of ctx.getRookRampageTargets(state.board, { r, c }, state.turn)) {
            const tp = state.board[t.r][t.c];
            const val = tp ? PIECE_VALUE_PRIORITY[tp.type] : 0;
            if (!best || val > best.val) {
              best = { rook: { r, c }, target: t, val };
            }
          }
        }
      }
      if (!best) return null;
      return {
        nextState: ctx.executeRookRampage(state, instanceId, best.rook, best.target),
        label: BUFF_CATALOG.rook_rampage.name,
      };
    },
  },

  queen_blink: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const queens = findPositions(
        state.board,
        (p) => p.color === state.turn && hasType(p, 'q')
      );
      if (queens.length === 0) {
        return '⚠️ Cần có Hậu và ít nhất 1 ô trống an toàn!';
      }
      const enemy = ctx.opposite(state.turn);
      const safeSq = findEmptySquares(state.board).some(
        (sq) => !ctx.isSquareAttacked(state.board, sq, enemy, state)
      );
      return safeSq ? null : '⚠️ Cần có Hậu và ít nhất 1 ô trống an toàn!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const queens = findPositions(
        state.board,
        (p) => p.color === state.turn && hasType(p, 'q')
      );
      if (queens.length === 0) return null;
      const enemy = ctx.opposite(state.turn);
      const safeSq = findEmptySquares(state.board).find(
        (sq) => !ctx.isSquareAttacked(state.board, sq, enemy, state)
      );
      if (!safeSq) return null;
      return {
        nextState: ctx.executePieceStep(
          state,
          instanceId,
          'queen_blink',
          queens[0],
          safeSq,
          true
        ),
        label: BUFF_CATALOG.queen_blink.name,
      };
    },
  },
  piece_fusion: {
    stalemateRole: 'turn_move',
    getUnavailableReason: (state, ctx) => {
      const allies = findPositions(
        state.board,
        (p) => p.color === state.turn && p.type !== 'k'
      );
      for (let i = 0; i < allies.length; i++) {
        const p1 = state.board[allies[i].r][allies[i].c];
        if (!p1) continue;
        for (let j = i + 1; j < allies.length; j++) {
          const p2 = state.board[allies[j].r][allies[j].c];
          if (p2 && ctx.canFusePieces(p1, p2)) return null;
        }
      }
      return '⚠️ Cần ít nhất 2 quân đồng minh khác loại để Dung Hợp (không trùng loại, trừ Vua; Hậu chỉ ghép với Mã)!';
    },
    pickEmergencyAction: (state, instanceId, ctx) => {
      const allies = findPositions(
        state.board,
        (p) => p.color === state.turn && p.type !== 'k'
      );
      for (let i = 0; i < allies.length; i++) {
        const p1 = state.board[allies[i].r][allies[i].c];
        if (!p1) continue;
        for (let j = i + 1; j < allies.length; j++) {
          const p2 = state.board[allies[j].r][allies[j].c];
          if (p2 && ctx.canFusePieces(p1, p2)) {
            return {
              nextState: ctx.executePieceFusion(
                state,
                instanceId,
                allies[i],
                allies[j]
              ),
              label: BUFF_CATALOG.piece_fusion.name,
            };
          }
        }
      }
      return null;
    },
  },
};

export function getSkillUnavailableReason(
  state: GameState,
  defId: BuffId,
  ctx: SkillEngineContext
): string | null {
  const spec = ACTIVE_SKILL_REGISTRY[defId];
  if (!spec) return null;
  return spec.getUnavailableReason(state, ctx);
}

/**
 * Returns all currently owned active skills for `state.turn` that can legally be
 * played to avoid stalemate (either by replacing the turn or by unlocking a move).
 */
export function getStalemateEscapingSkillsWithContext(
  state: GameState,
  ctx: SkillEngineContext
): BuffDef[] {
  if (state.status !== 'playing' || state.pendingBuffDraft || state.pendingPromotion) {
    return [];
  }
  const seen = new Set<BuffId>();
  const out: BuffDef[] = [];
  for (const inst of state.buffs[state.turn]) {
    if (seen.has(inst.defId)) continue;
    const def = BUFF_CATALOG[inst.defId];
    if (!def || def.kind !== 'active') continue;
    const spec = ACTIVE_SKILL_REGISTRY[inst.defId];
    if (!spec || spec.stalemateRole === 'never') continue;

    const canEscape = spec.canEscapeStalemate
      ? spec.canEscapeStalemate(state, ctx)
      : spec.getUnavailableReason(state, ctx) === null;

    if (canEscape) {
      seen.add(inst.defId);
      out.push(def);
    }
  }
  return out;
}

/**
 * Executes a guaranteed legal skill action when the current player has 0 chess moves.
 * Prefers turn-consuming skills over free unlocking skills.
 */
export function pickEmergencySkillActionWithContext(
  state: GameState,
  ctx: SkillEngineContext
): EmergencySkillResult | null {
  if (state.status !== 'playing' || state.pendingBuffDraft || state.pendingPromotion) {
    return null;
  }
  const owned = state.buffs[state.turn];
  const phases: StalemateRole[] = ['turn_move', 'unlocks_move'];
  for (const role of phases) {
    for (const inst of owned) {
      const def = BUFF_CATALOG[inst.defId];
      if (!def || def.kind !== 'active') continue;
      const spec = ACTIVE_SKILL_REGISTRY[inst.defId];
      if (!spec || spec.stalemateRole !== role || !spec.pickEmergencyAction) continue;
      const res = spec.pickEmergencyAction(state, inst.instanceId, ctx);
      if (res && res.nextState !== state) return res;
    }
  }
  return null;
}
