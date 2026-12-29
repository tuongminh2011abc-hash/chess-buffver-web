import { BUFF_CATALOG } from './buffs';
import {
  activateFreeBuff,
  countPieces,
  executeCelestialJudgment,
  executeFreezeEnemy,
  executeKnightDoubleJump,
  executeMove,
  executePawnForwardCapture,
  executePawnRetreatAssign,
  executePawnRevive,
  executeRookRampage,
  executeSnipeOrMeteor,
  executeVoidBanish,
  findKing,
  getKnightJumpTargets,
  getEmergencySkillAction,
  getLegalMovesForGame,
  getMovablePieceCount,
  getRookRampageTargets,
  getRookSnipeTargets,
  inBounds,
  opposite,
  pieceHasType,
  rejectBuffDraft,
  replaceBuffFromDraft,
  selectBuffFromDraft,
} from './chessEngine';
import {
  stateToFen,
  stockfishClient,
  uciToMoveCoords,
  type BotDifficulty,
} from './stockfishWorker';
import type { Board, BuffId, Color, GameState, Move, PieceType, Pos } from './types';

export type { BotDifficulty };

export const MIN_BOT_ELO = 400;
export const MAX_BOT_ELO = 2600;
export const DEFAULT_BOT_ELO = 1200;

export interface BotConfig {
  enabled: boolean;
  color: Color;
  elo: number;
}

export interface EloParams {
  skillLevel: number;
  depth: number;
  moveTimeMs: number;
  skillUseChance: number;
  noise: number;
  isHard: boolean;
  isEasy: boolean;
}

export function getEloLabel(elo: number): string {
  if (elo < 700) return 'Tập sự';
  if (elo < 1050) return 'Mới chơi';
  if (elo < 1400) return 'Nghiệp dư';
  if (elo < 1750) return 'Khá';
  if (elo < 2100) return 'Mạnh';
  if (elo < 2400) return 'Kiện tướng';
  return 'Đại kiện tướng';
}

export function getEloParams(elo: number): EloParams {
  const clamped = Math.max(MIN_BOT_ELO, Math.min(MAX_BOT_ELO, elo));
  const t = (clamped - MIN_BOT_ELO) / (MAX_BOT_ELO - MIN_BOT_ELO); // 0..1
  return {
    skillLevel: Math.round(t * 20), // 0..20
    depth: Math.max(1, Math.round(1 + t * 13)), // 1..14
    moveTimeMs: Math.round(180 + t * 920), // 180..1100ms
    skillUseChance: 0.35 + t * 0.65, // 0.35..1.0
    noise: Math.round((1 - t) * 24), // 24..0
    isHard: clamped >= 1750,
    isEasy: clamped < 950,
  };
}

// Learning helpers kept dormant until core bot play is finalized
export function recordBotMatchOutcome(
  _buffIds: BuffId[],
  _result: 'win' | 'loss' | 'draw'
): number {
  return 0;
}

export function getBotLearningGames(): number {
  return 0;
}

export type BotTurnAction =
  | { kind: 'move'; move: Move; promotion?: PieceType; source: 'stockfish' | 'fallback' }
  | { kind: 'buff'; nextState: GameState; label: string }
  | { kind: 'none' };

const PIECE_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 900,
  k: 0, // Handled explicitly with variant King-capture trade-off logic
};

const BUFF_PRIORITY: Partial<Record<BuffId, number>> = {
  // Ultimate
  queen_immortal: 100,
  queen_frenzy: 96,
  meteor_strike: 95,
  instant_promote: 90,
  void_banish: 88,
  celestial_judgment: 80,
  // Rare
  rook_armor: 85,
  double_turn: 84,
  rook_rampage: 82,
  rook_pierce: 80,
  rook_snipe: 78,
  queen_blink: 70,
  // Uncommon
  bishop_pierce: 74,
  freeze_enemy: 72,
  knight_aura: 70,
  pawn_promote_early: 68,
  bishop_shadow: 65,
  knight_double_jump: 64,
  knight_step: 60,
  swap_allies: 56,
  rook_castle_any: 52,
  // Common
  pawn_sprint: 55,
  pawn_guard: 52,
  pawn_rally: 48,
  pawn_armor: 45,
  pawn_forward_capture: 44,
  pawn_double_step: 42,
  pawn_retreat: 40,
  pawn_revive: 38,
  pawn_sidestep: 36,
  pawn_diagonal_step: 35,
  bishop_step: 34,
  rook_nudge: 33,
  king_sidestep: 32,
};

// Lightweight piece-square bonuses (from White's perspective; mirrored for Black)
const PAWN_PST = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [12, 14, 22, 32, 32, 22, 14, 12],
  [6, 8, 14, 28, 28, 14, 8, 6],
  [2, 4, 8, 22, 22, 8, 4, 2],
  [4, -4, -6, 2, 2, -6, -4, 4],
  [6, 10, 10, -18, -18, 10, 10, 6],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST = [
  [-45, -35, -25, -25, -25, -25, -35, -45],
  [-35, -18, 0, 4, 4, 0, -18, -35],
  [-25, 4, 12, 18, 18, 12, 4, -25],
  [-25, 6, 18, 24, 24, 18, 6, -25],
  [-25, 4, 18, 24, 24, 18, 4, -25],
  [-25, 6, 14, 18, 18, 14, 6, -25],
  [-35, -18, 0, 6, 6, 0, -18, -35],
  [-45, -35, -25, -25, -25, -25, -35, -45],
];

const BISHOP_PST = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 4, 0, 0, 0, 0, 4, -10],
  [-10, 8, 10, 12, 12, 10, 8, -10],
  [-10, 4, 12, 14, 14, 12, 4, -10],
  [-10, 6, 10, 14, 14, 10, 6, -10],
  [-10, 10, 10, 10, 10, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const ROOK_PST = [
  [0, 0, 2, 6, 6, 2, 0, 0],
  [6, 12, 12, 12, 12, 12, 12, 6],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [0, 0, 4, 8, 8, 4, 0, 0],
];

function quickBoardHash(board: Board, turn: Color): string {
  return (
    turn +
    ':' +
    board
      .map((row) => row.map((p) => (p ? `${p.color}${p.type}` : '.')).join(''))
      .join('/')
  );
}

function getPieceCounts(board: Board, color: Color): Record<PieceType, number> {
  const rows = board.length;
  const cols = board[0]?.length || 8;
  const counts: Record<PieceType, number> = { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (p && p.color === color) counts[p.type] += 1;
    }
  }
  return counts;
}

function getMaterialScore(board: Board, perspective: Color): number {
  const rows = board.length;
  const cols = board[0]?.length || 8;
  let score = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (!p || p.type === 'k') continue;
      const pr = Math.min(7, Math.max(0, p.color === 'w' ? r : rows - 1 - r));
      const pc = Math.min(7, Math.max(0, c));
      let pst = 0;
      if (p.type === 'p') pst = PAWN_PST[pr][pc];
      else if (p.type === 'n') pst = KNIGHT_PST[pr][pc];
      else if (p.type === 'b') pst = BISHOP_PST[pr][pc];
      else if (p.type === 'r') pst = ROOK_PST[pr][pc];
      let val = PIECE_VALUE[p.type] + pst;
      if (p.fusionTypes && p.fusionTypes.length > 1) {
        val += 220;
      }
      score += p.color === perspective ? val : -val;
    }
  }
  return score;
}

function getTotalBuffValue(state: GameState, color: Color): number {
  return state.buffs[color].reduce((sum, b) => sum + (BUFF_PRIORITY[b.defId] ?? 30), 0);
}

function hasAdvancedPawn(board: Board, color: Color): boolean {
  const rows = board.length;
  const cols = board[0]?.length || 8;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (!p || p.color !== color || p.type !== 'p') continue;
      if ((color === 'w' && r <= 2) || (color === 'b' && r >= rows - 3)) return true;
    }
  }
  return false;
}

// Context-aware buff scoring based on actual board material, phase, and King status
function getBuffScore(id: BuffId, state?: GameState, color?: Color): number {
  const base = BUFF_PRIORITY[id] ?? 30;
  if (!state || !color) return base;

  const enemy = opposite(color);
  const my = getPieceCounts(state.board, color);
  const opp = getPieceCounts(state.board, enemy);
  const iLostKing = state.kingCaptured[color];
  const oppLostKing = state.kingCaptured[enemy];
  const matDiff = getMaterialScore(state.board, color);

  let bonus = 0;

  // Piece-availability scaling so bot never picks dead buffs
  if (id === 'queen_immortal' || id === 'queen_frenzy' || id === 'queen_blink') {
    if (my.q === 0) bonus -= 70;
    else if (id === 'queen_immortal' && matDiff < 200) bonus += 15;
  }
  if (
    id === 'rook_armor' ||
    id === 'rook_rampage' ||
    id === 'rook_pierce' ||
    id === 'rook_snipe' ||
    id === 'rook_castle_any' ||
    id === 'rook_nudge'
  ) {
    if (my.r === 0) bonus -= 60;
    else if (id === 'rook_snipe' && my.r < 2) bonus -= 55;
    else if (my.r >= 2) bonus += 8;
  }
  if (id === 'bishop_pierce' || id === 'bishop_shadow' || id === 'bishop_step') {
    if (my.b === 0) bonus -= 50;
    else if (my.b >= 2) bonus += 6;
  }
  if (id === 'knight_double_jump' || id === 'knight_aura' || id === 'knight_step') {
    if (my.n === 0) bonus -= 50;
    else if (my.n >= 2) bonus += 6;
  }
  if (
    id === 'pawn_sprint' ||
    id === 'pawn_guard' ||
    id === 'pawn_rally' ||
    id === 'pawn_armor' ||
    id === 'pawn_forward_capture' ||
    id === 'pawn_double_step' ||
    id === 'pawn_retreat' ||
    id === 'pawn_sidestep' ||
    id === 'pawn_diagonal_step'
  ) {
    if (my.p === 0) bonus -= 55;
    else if (my.p <= 2) bonus -= 22;
    else if (my.p >= 5) bonus += 8;
  }
  if (id === 'pawn_revive') {
    if (my.p <= 2) bonus += 24;
    else if (my.p >= 6) bonus -= 18;
  }
  if (id === 'instant_promote') {
    if (my.p >= 3 && my.q === 0) bonus += 28;
    else if (my.p < 3) bonus -= 45;
  }
  if (id === 'pawn_promote_early') {
    if (hasAdvancedPawn(state.board, color)) bonus += 25;
    else if (my.p <= 1) bonus -= 35;
  }

  // Target-availability scaling for offensive removal buffs
  if (id === 'meteor_strike' || id === 'void_banish' || id === 'freeze_enemy') {
    if (opp.q >= 1 || opp.r >= 1) bonus += 16;
    if (countPieces(state.board, enemy) <= 2) bonus -= 30;
  }

  // Variant phase adaptation
  if (oppLostKing) {
    // Enemy has 15 moves to checkmate us for a draw -> favor defense, stall, & removal
    if (
      id === 'pawn_guard' ||
      id === 'rook_armor' ||
      id === 'freeze_enemy' ||
      id === 'king_sidestep' ||
      id === 'queen_immortal' ||
      id === 'void_banish' ||
      id === 'meteor_strike' ||
      id === 'celestial_judgment'
    ) {
      bonus += 20;
    }
  } else if (iLostKing) {
    // We lost our King -> 15 moves to force checkmate for a draw -> favor aggression & mobility
    if (
      id === 'double_turn' ||
      id === 'meteor_strike' ||
      id === 'void_banish' ||
      id === 'rook_rampage' ||
      id === 'knight_double_jump' ||
      id === 'pawn_sprint' ||
      id === 'celestial_judgment' ||
      id === 'queen_frenzy'
    ) {
      bonus += 22;
    }
    if (id === 'pawn_guard' || id === 'king_sidestep' || id === 'rook_castle_any') {
      bonus -= 50; // Useless without our own King!
    }
  }

  // Don't pick king-only buffs when we already have no need or are way ahead
  if (id === 'king_sidestep' && my.k === 0) bonus -= 80;
  if (id === 'double_turn' && state.fullMoveNumber >= 10) bonus += 10;

  return base + bonus;
}

export function chooseBotBuffDraftAction(
  state: GameState,
  elo: number
): GameState {
  const draft = state.pendingBuffDraft;
  if (!draft) return state;
  const params = getEloParams(elo);

  const resolveReplace = (s: GameState): GameState => {
    const d = s.pendingBuffDraft;
    if (!d || !d.selectedNewBuff) return s;
    const newScore = getBuffScore(d.selectedNewBuff.id, s, d.color);
    const sameTier = s.buffs[d.color].filter(
      (b) => BUFF_CATALOG[b.defId].tier === d.tier
    );
    if (sameTier.length === 0) {
      return replaceBuffFromDraft(s, null);
    }
    let weakest = sameTier[0];
    for (const b of sameTier) {
      if (getBuffScore(b.defId, s, d.color) < getBuffScore(weakest.defId, s, d.color)) {
        weakest = b;
      }
    }
    return replaceBuffFromDraft(
      s,
      newScore > getBuffScore(weakest.defId, s, d.color) ? weakest.instanceId : null
    );
  };

  // Step 2: already in replace state
  if (draft.selectedNewBuff) {
    const res = resolveReplace(state);
    return res.pendingBuffDraft === state.pendingBuffDraft
      ? rejectBuffDraft(state)
      : res;
  }

  // Step 1: always pick a buff cleanly (no reroll loops that can stall)
  const choices = draft.choices;
  if (!choices || choices.length === 0) {
    return rejectBuffDraft(state);
  }

  const sorted = [...choices].sort(
    (a, b) => getBuffScore(b.id, state, draft.color) - getBuffScore(a.id, state, draft.color)
  );
  const chosen =
    params.isEasy && choices.length > 1 && Math.random() < 0.45
      ? choices[Math.floor(Math.random() * choices.length)]
      : sorted[0];

  let next = selectBuffFromDraft(state, chosen);
  if (next.pendingBuffDraft?.selectedNewBuff) {
    next = resolveReplace(next);
  }
  if (next.pendingBuffDraft === state.pendingBuffDraft) {
    next = rejectBuffDraft(state);
  }
  return next;
}

function findEnemyPieces(state: GameState, enemy: Color): { pos: Pos; value: number; type: PieceType }[] {
  const rows = state.board.length;
  const cols = state.board[0]?.length || 8;
  const list: { pos: Pos; value: number; type: PieceType }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p = state.board[r][c];
      if (p && p.color === enemy) {
        list.push({ pos: { r, c }, value: PIECE_VALUE[p.type], type: p.type });
      }
    }
  }
  list.sort((a, b) => b.value - a.value);
  return list;
}

function tryChooseActiveBuff(
  state: GameState,
  params: EloParams,
  legalMoves: Move[],
  forceUseSkill = false
): BotTurnAction | null {
  if (!forceUseSkill && Math.random() > params.skillUseChance) return null;

  const color = state.turn;
  const enemy = opposite(color);
  const myBuffs = state.buffs[color];
  if (myBuffs.length === 0) return null;

  const inCheck = state.inCheck[color];
  const kingLost = state.kingCaptured[color];
  const enemyPiecesNonKing = findEnemyPieces(state, enemy).filter(
    (e) => e.type !== 'k' && !(state.board[e.pos.r][e.pos.c]?.frozenForTurns)
  );
  const enemyTargetsNoQueen = enemyPiecesNonKing.filter((e) => e.type !== 'q');
  const minTargetVal = params.isHard ? 320 : 500;

  // 1. Free buff: pawn_sprint (doesn't cost turn!)
  const sprint = myBuffs.find((b) => b.defId === 'pawn_sprint');
  if (sprint && !state.pawnSprintActive[color]) {
    const rows = state.board.length;
    const cols = state.board[0]?.length || 8;
    const startRow = color === 'w' ? rows - 2 : 1;
    const dir = color === 'w' ? -1 : 1;
    const hasSprintPawn = (() => {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p = state.board[r][c];
          if (p && p.color === color && p.type === 'p' && r !== startRow) {
            const r1 = r + dir;
            const r2 = r + 2 * dir;
            if (inBounds(r2, c, rows, cols) && !state.board[r1][c] && !state.board[r2][c]) {
              return true;
            }
          }
        }
      }
      return false;
    })();
    if (hasSprintPawn && Math.random() < (params.isHard ? 0.9 : 0.6)) {
      const next = activateFreeBuff(state, sprint.instanceId, 'pawn_sprint');
      if (next !== state) {
        return { kind: 'buff', nextState: next, label: 'Tốt Thần Tốc' };
      }
    }
  }

  // 2. Free buff: double_turn (arm extra turn when tactically worthwhile)
  const dbl = myBuffs.find((b) => b.defId === 'double_turn');
  if (dbl && !state.extraTurnPending && (state.fullMoveNumber >= 4 || kingLost)) {
    const hasStrongCapture = legalMoves.some(
      (m) => m.captured && (m.captured.type === 'k' || PIECE_VALUE[m.captured.type] >= 320)
    );
    if (hasStrongCapture || kingLost || (params.isHard && state.inCheck[color])) {
      const next = activateFreeBuff(state, dbl.instanceId, 'double_turn');
      if (next !== state) {
        return { kind: 'buff', nextState: next, label: 'Nhân Đôi Lượt Đi' };
      }
    }
  }

  // If our King is in check, only use a turn-costing skill if it actually resolves the check!
  const resolvesCheck = (next: GameState) => !inCheck || !next.inCheck[color];

  // If there's an immediate safe piece win (e.g. free Queen) don't waste a turn on a minor skill
  const hasFreeQueenCapture = legalMoves.some(
    (m) => m.captured && m.captured.type === 'q' && m.piece.type !== 'q'
  );

  // 3. meteor_strike: snipe enemy Rook / high-value piece (non-King, non-Queen per UI rules)
  const meteor = myBuffs.find((b) => b.defId === 'meteor_strike');
  if (meteor && enemyTargetsNoQueen.length > 0 && !hasFreeQueenCapture) {
    const bestTarget = enemyTargetsNoQueen[0];
    if (bestTarget.value >= minTargetVal) {
      const next = executeSnipeOrMeteor(state, meteor.instanceId, 'meteor_strike', bestTarget.pos);
      if (resolvesCheck(next)) {
        return { kind: 'buff', nextState: next, label: 'Thiên Thạch' };
      }
    }
  }

  // 4. void_banish: banish top 1-2 enemy pieces (non-King, non-Queen per UI rules)
  const voidBuff = myBuffs.find((b) => b.defId === 'void_banish');
  if (voidBuff && enemyTargetsNoQueen.length > 0 && !hasFreeQueenCapture && enemyTargetsNoQueen[0].value >= 335) {
    const targets = enemyTargetsNoQueen.slice(0, 2).map((e) => e.pos);
    const next = executeVoidBanish(state, voidBuff.instanceId, targets);
    if (resolvesCheck(next)) {
      return { kind: 'buff', nextState: next, label: 'Phong Ấn Hư Không' };
    }
  }

  // 5. rook_snipe: connected back-rank rooks sniping enemy piece
  const snipe = myBuffs.find((b) => b.defId === 'rook_snipe');
  if (snipe && !hasFreeQueenCapture) {
    const targets = getRookSnipeTargets(state.board, color);
    if (targets.length > 0) {
      targets.sort((a, b) => {
        const pa = state.board[a.r][a.c];
        const pb = state.board[b.r][b.c];
        return (pb ? PIECE_VALUE[pb.type] : 0) - (pa ? PIECE_VALUE[pa.type] : 0);
      });
      const best = targets[0];
      const bp = state.board[best.r][best.c];
      if (bp && PIECE_VALUE[bp.type] >= (params.isHard ? 100 : 320)) {
        const next = executeSnipeOrMeteor(state, snipe.instanceId, 'rook_snipe', best);
        if (resolvesCheck(next)) {
          return { kind: 'buff', nextState: next, label: 'Pháo Đài Bắn Tỉa' };
        }
      }
    }
  }

  // 6. rook_rampage: destroy enemy piece in straight line without moving rook
  const rampage = myBuffs.find((b) => b.defId === 'rook_rampage');
  if (rampage && !hasFreeQueenCapture) {
    let bestPair: { rook: Pos; target: Pos; value: number } | null = null;
    for (let r = 0; r < state.board.length; r++) {
      for (let c = 0; c < state.board.length; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && pieceHasType(p, 'r') && !p.frozenForTurns) {
          const ts = getRookRampageTargets(state.board, { r, c }, color);
          for (const t of ts) {
            const tp = state.board[t.r][t.c];
            const val = tp ? PIECE_VALUE[tp.type] : 0;
            if (val >= 320 && (!bestPair || val > bestPair.value)) {
              bestPair = { rook: { r, c }, target: t, value: val };
            }
          }
        }
      }
    }
    if (bestPair) {
      const next = executeRookRampage(state, rampage.instanceId, bestPair.rook, bestPair.target);
      if (resolvesCheck(next)) {
        return { kind: 'buff', nextState: next, label: 'Xe Càn Quét' };
      }
    }
  }

  // 7. freeze_enemy: freeze enemy Queen/Rook if enemy has at least 2 movable pieces
  const freeze = myBuffs.find((b) => b.defId === 'freeze_enemy');
  if (
    freeze &&
    enemyPiecesNonKing.length > 0 &&
    !hasFreeQueenCapture &&
    enemyPiecesNonKing[0].value >= 500 &&
    getMovablePieceCount(state, enemy) >= 2
  ) {
    const next = executeFreezeEnemy(state, freeze.instanceId, enemyPiecesNonKing[0].pos);
    if (next !== state && resolvesCheck(next)) {
      return { kind: 'buff', nextState: next, label: 'Đóng Băng' };
    }
  }

  // Don't waste turn on minor active buffs when currently in check
  if (inCheck) return null;

  // 8. pawn_forward_capture: capture a piece directly in front of a pawn
  const pfc = myBuffs.find((b) => b.defId === 'pawn_forward_capture');
  if (pfc) {
    const dir = color === 'w' ? -1 : 1;
    let bestCap: { from: Pos; to: Pos; value: number } | null = null;
    for (let r = 0; r < state.board.length; r++) {
      for (let c = 0; c < state.board.length; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && p.type === 'p' && !p.frozenForTurns) {
          const nr = r + dir;
          if (!inBounds(nr, c, state.board.length)) continue;
          const t = state.board[nr][c];
          if (t && t.color === enemy) {
            const val = PIECE_VALUE[t.type];
            if (!bestCap || val > bestCap.value) {
              bestCap = { from: { r, c }, to: { r: nr, c }, value: val };
            }
          }
        }
      }
    }
    if (bestCap && bestCap.value >= 320) {
      const next = executePawnForwardCapture(state, pfc.instanceId, bestCap.from, bestCap.to);
      return { kind: 'buff', nextState: next, label: 'Tốt Xung Phong' };
    }
  }

  // 9. knight_double_jump: capture a piece on the mid square
  const kdj = myBuffs.find((b) => b.defId === 'knight_double_jump');
  if (kdj) {
    let bestJump: { from: Pos; mid: Pos; to: Pos; value: number } | null = null;
    for (let r = 0; r < state.board.length; r++) {
      for (let c = 0; c < state.board.length; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && pieceHasType(p, 'n') && !p.frozenForTurns) {
          const mids = getKnightJumpTargets(state.board, { r, c }, color, false);
          for (const mid of mids) {
            const tp = state.board[mid.r][mid.c];
            if (!tp || tp.color !== enemy) continue;
            const val = PIECE_VALUE[tp.type];
            if (val < 320) continue;
            const ends = getKnightJumpTargets(state.board, mid, color, true, { r, c });
            if (ends.length > 0 && (!bestJump || val > bestJump.value)) {
              bestJump = { from: { r, c }, mid, to: ends[0], value: val };
            }
          }
        }
      }
    }
    if (bestJump) {
      const next = executeKnightDoubleJump(
        state,
        kdj.instanceId,
        bestJump.from,
        bestJump.mid,
        bestJump.to
      );
      return { kind: 'buff', nextState: next, label: 'Mã Phi Đúp' };
    }
  }

  // 10. celestial_judgment: sanctify an empty square near enemy king
  const celestial = myBuffs.find((b) => b.defId === 'celestial_judgment');
  if (celestial && !hasFreeQueenCapture && Math.random() < (kingLost ? 0.55 : 0.35)) {
    const rows = state.board.length;
    const cols = state.board[0]?.length || 8;
    const enemyKing = findKing(state.board, enemy);
    const candidates: Pos[] = [];
    for (let r = 1; r <= rows - 2; r++) {
      for (let c = 1; c <= cols - 2; c++) {
        if (!state.board[r][c]) candidates.push({ r, c });
      }
    }
    if (candidates.length > 0) {
      if (enemyKing) {
        candidates.sort(
          (a, b) =>
            Math.abs(a.r - enemyKing.r) +
            Math.abs(a.c - enemyKing.c) -
            (Math.abs(b.r - enemyKing.r) + Math.abs(b.c - enemyKing.c))
        );
      }
      const next = executeCelestialJudgment(state, celestial.instanceId, candidates[0]);
      return { kind: 'buff', nextState: next, label: 'Thiên Phạt' };
    }
  }

  // 11. pawn_revive: if low on pawns, revive one on own start row
  const revive = myBuffs.find((b) => b.defId === 'pawn_revive');
  if (revive && !hasFreeQueenCapture) {
    let pawnCount = 0;
    const rows = state.board.length;
    const cols = state.board[0]?.length || 8;
    const startRow = color === 'w' ? rows - 2 : 1;
    const emptySpots: Pos[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && p.type === 'p') pawnCount += 1;
        if (r === startRow && !p) emptySpots.push({ r, c });
      }
    }
    if (pawnCount <= 3 && emptySpots.length > 0 && Math.random() < 0.45) {
      const spot = emptySpots[Math.floor(Math.random() * emptySpots.length)];
      const next = executePawnRevive(state, revive.instanceId, spot);
      return { kind: 'buff', nextState: next, label: 'Hồi Sinh Tốt' };
    }
  }

  // 12. pawn_retreat: assign retreat to an advanced pawn (free / doesn't cost turn)
  const retreat = myBuffs.find((b) => b.defId === 'pawn_retreat');
  if (retreat && state.fullMoveNumber >= 6) {
    const candidates: Pos[] = [];
    for (let r = 0; r < state.board.length; r++) {
      for (let c = 0; c < state.board.length; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && p.type === 'p' && !p.canRetreat) {
          candidates.push({ r, c });
        }
      }
    }
    if (candidates.length > 0) {
      const next = executePawnRetreatAssign(
        state,
        retreat.instanceId,
        candidates.slice(0, 2)
      );
      return { kind: 'buff', nextState: next, label: 'Tốt Lùi Bước' };
    }
  }

  return null;
}

/**
 * Evaluate a finished-ply GameState from `botColor`'s perspective using variant rules:
 * - Material + PST
 * - Real buff-stripping value when capturing enemy King
 * - Strong penalty for losing our own Queen or high material to take the King
 * - Anti-check-loop & repetition penalty when bot still has its King
 * - Aggressive checkmate / King-hunt bonus when bot has lost its King (15-move draw goal)
 */
function evaluateStateForBot(
  state: GameState,
  botColor: Color,
  prevState?: GameState
): number {
  const enemy = opposite(botColor);

  if (state.status === 'finished') {
    if (state.result?.winner === botColor) return 100000;
    if (state.result?.winner === enemy) return -100000;
    // Draw: great if we already lost our King, undesirable if we are winning in material
    if (state.kingCaptured[botColor]) return 8000;
    const mat = getMaterialScore(state.board, botColor);
    return mat > 150 ? -2500 : mat < -150 ? 2500 : 0;
  }

  let score = getMaterialScore(state.board, botColor);

  const botKingLost = state.kingCaptured[botColor];
  const oppKingLost = state.kingCaptured[enemy];

  // Buff value difference (captures stripped buffs when King is taken!)
  const myBuffVal = getTotalBuffValue(state, botColor);
  const oppBuffVal = getTotalBuffValue(state, enemy);
  score += (myBuffVal - oppBuffVal) * 1.4;

  // King-capture strategic evaluation (not blindly infinite!)
  if (oppKingLost) {
    const oppMovesUsed = state.kingLostMoves?.[enemy] ?? 0;
    const matDiff = getMaterialScore(state.board, botColor);
    // Stripping the enemy King is good when we keep a material lead or neutralize dangerous buffs,
    // and gets better as the opponent's 15-move timer runs out.
    score += 220 + oppMovesUsed * 20;
    // If we just gave up a huge chunk of material to capture the King, matDiff already penalizes it!
    // Also add slight caution if we are down in material and still have our King (opponent can hunt us freely).
    if (matDiff < -200) {
      score -= 180;
    }
    // Penalty if we are right next to being checkmated / in check by a kingless enemy
    if (state.inCheck[botColor]) {
      score -= 160;
    }
    if (state.isCheckmateIgnoreKing && state.turn === botColor) {
      score -= 900;
    }
  }

  if (botKingLost) {
    const myMovesUsed = state.kingLostMoves?.[botColor] ?? 0;
    score -= 350 + myMovesUsed * 25;
    // When we lost our King, forcing check / checkmate within 15 moves is our top tactical objective!
    if (state.inCheck[enemy]) score += 180;
    if (state.isCheckmateIgnoreKing && state.turn === enemy) score += 9000;

    // Encourage moving closer to the enemy King
    const enemyKing = findKing(state.board, enemy);
    if (enemyKing && state.lastMove) {
      const movedFrom = state.lastMove.from;
      const movedTo = state.lastMove.to;
      const dBefore = Math.abs(movedFrom.r - enemyKing.r) + Math.abs(movedFrom.c - enemyKing.c);
      const dAfter = Math.abs(movedTo.r - enemyKing.r) + Math.abs(movedTo.c - enemyKing.c);
      score += (dBefore - dAfter) * 28;
    }
  } else {
    // Normal phase (bot still has its King):
    // Do NOT obsess over checking the opponent if it doesn't improve position!
    if (state.inCheck[enemy]) {
      // Only a tiny bonus — material/tactics come first
      score += 12;
    }
    if (state.inCheck[botColor]) {
      score -= 40;
    }
    // Avoid check/position repetition loops when we still have our King
    if (prevState) {
      const hash = quickBoardHash(state.board, state.turn);
      const seenCount = prevState.positionCounts[hash] ?? 0;
      if (seenCount >= 1) {
        score -= 180 * seenCount;
      }
    }
  }

  return score;
}

function quickMoveOrderScore(move: Move, color: Color): number {
  let s = 0;
  if (move.captured) {
    s += move.captured.type === 'k' ? 600 : PIECE_VALUE[move.captured.type] * 2 - PIECE_VALUE[move.piece.type] * 0.25;
  }
  const promoRow = color === 'w' ? 0 : 7;
  if (move.piece.type === 'p' && move.to.r === promoRow) s += 850;
  return s;
}

/**
 * Score a candidate move for `botColor` using 2-ply tactical lookahead:
 * Bot move -> Opponent's strongest legal reply (including recapturing Queen/King!)
 * Automatically handles:
 * - Avoiding Queen sacrifices when capturing the enemy King
 * - Skipping fake checks that hang material or loop
 * - All variant buffs (rook_armor, pawn_guard, queen_immortal, kingless 15-move rule)
 */
function scoreCandidateMove(
  state: GameState,
  move: Move,
  promotion: PieceType | undefined,
  botColor: Color,
  depth2Limit: number
): number {
  const after = executeMove(state, move, promotion);
  if (after.status === 'finished') {
    return evaluateStateForBot(after, botColor, state);
  }

  const nextToMove = after.turn;
  const enemyReplies = getLegalMovesForGame(after);
  if (enemyReplies.length === 0) {
    return evaluateStateForBot(after, botColor, state);
  }

  // Handle extraTurn (double_turn / queen_frenzy) where it's still our turn
  if (nextToMove === botColor) {
    const ordered = [...enemyReplies].sort(
      (a, b) => quickMoveOrderScore(b, botColor) - quickMoveOrderScore(a, botColor)
    );
    let best = -Infinity;
    for (const m2 of ordered.slice(0, Math.min(12, ordered.length))) {
      const promoRow = botColor === 'w' ? 0 : state.board.length - 1;
      const p2: PieceType | undefined = m2.piece.type === 'p' && m2.to.r === promoRow ? 'q' : undefined;
      const s = evaluateStateForBot(executeMove(after, m2, p2), botColor, state);
      if (s > best) best = s;
    }
    return best;
  }

  // Opponent's reply (assume opponent plays their strongest move against us!)
  const orderedReplies = [...enemyReplies].sort(
    (a, b) => quickMoveOrderScore(b, nextToMove) - quickMoveOrderScore(a, nextToMove)
  );
  // Always inspect all captures/promotions + top positional replies up to depth2Limit
  const criticalReplies = orderedReplies.filter((m) => !!m.captured || m.piece.type === 'p' && (m.to.r === 0 || m.to.r === 7));
  const repliesToCheck =
    criticalReplies.length >= depth2Limit
      ? criticalReplies.slice(0, depth2Limit + 6)
      : [
          ...criticalReplies,
          ...orderedReplies.filter((m) => !m.captured).slice(0, Math.max(4, depth2Limit - criticalReplies.length)),
        ];

  let worstForBot = Infinity;
  for (const em of repliesToCheck) {
    const ePromoRow = nextToMove === 'w' ? 0 : 7;
    const ePromo: PieceType | undefined = em.piece.type === 'p' && em.to.r === ePromoRow ? 'q' : undefined;
    const afterReply = executeMove(after, em, ePromo);
    const val = evaluateStateForBot(afterReply, botColor, state);
    if (val < worstForBot) {
      worstForBot = val;
    }
  }

  // Small tie-breaker favoring immediate King-capture if everything else is equal & safe
  const immediateVal = evaluateStateForBot(after, botColor, state);
  return worstForBot * 0.85 + immediateVal * 0.15;
}

function chooseFallbackMove(
  state: GameState,
  legalMoves: Move[],
  params: EloParams
): { move: Move; promotion?: PieceType; score: number } {
  const color = state.turn;
  const promoRow = color === 'w' ? 0 : state.board.length - 1;

  const ordered = [...legalMoves].sort(
    (a, b) => quickMoveOrderScore(b, color) - quickMoveOrderScore(a, color)
  );
  // Evaluate more candidates on higher Elo
  const maxCandidates = params.isHard ? 28 : params.isEasy ? 14 : 20;
  const depth2Limit = params.isHard ? 16 : params.isEasy ? 8 : 12;
  const candidates = ordered.slice(0, Math.min(ordered.length, maxCandidates));

  let bestScore = -Infinity;
  let bestChoices: { move: Move; promotion?: PieceType; score: number }[] = [];

  for (const move of candidates) {
    const isPromo = move.piece.type === 'p' && move.to.r === promoRow;
    const promotion: PieceType | undefined = isPromo ? 'q' : undefined;
    let score = scoreCandidateMove(state, move, promotion, color, depth2Limit);

    if (params.noise > 0) {
      score += (Math.random() * 2 - 1) * (params.noise * 6);
    }

    if (score > bestScore + 1) {
      bestScore = score;
      bestChoices = [{ move, promotion, score }];
    } else if (Math.abs(score - bestScore) <= 1) {
      bestChoices.push({ move, promotion, score });
    }
  }

  return bestChoices[Math.floor(Math.random() * bestChoices.length)] ?? {
    move: legalMoves[0],
    score: 0,
  };
}

export async function computeBotTurn(
  state: GameState,
  elo: number
): Promise<BotTurnAction> {
  if (
    state.status !== 'playing' ||
    state.pendingBuffDraft ||
    state.pendingEvent ||
    state.pendingPromotion
  ) {
    return { kind: 'none' };
  }
  const params = getEloParams(elo);
  const color = state.turn;
  const legalMoves = getLegalMovesForGame(state);

  // 1. Check context-aware Buff/Skill AI (also runs when legalMoves is empty
  //    so the Bot can use a turn-saving skill instead of stalling on stalemate!)
  const buffAction = tryChooseActiveBuff(state, params, legalMoves, legalMoves.length === 0);
  if (buffAction) return buffAction;

  if (legalMoves.length === 0) {
    const emergency = getEmergencySkillAction(state);
    if (emergency) {
      return {
        kind: 'buff',
        nextState: emergency.nextState,
        label: emergency.label,
      };
    }
    return { kind: 'none' };
  }

  const kingCaptureMoves = legalMoves.filter((m) => m.captured?.type === 'k');
  // Also prioritize capturing a gift box if one is reachable!
  const giftMove = (state.giftBoxes?.length ?? 0) > 0
    ? legalMoves.find((m) =>
        state.giftBoxes!.some((g) => g.r === m.to.r && g.c === m.to.c)
      )
    : undefined;
  if (giftMove && kingCaptureMoves.length === 0) {
    const promoRowGift = color === 'w' ? 0 : state.board.length - 1;
    return {
      kind: 'move',
      move: giftMove,
      promotion: giftMove.piece.type === 'p' && giftMove.to.r === promoRowGift ? 'q' : undefined,
      source: 'fallback',
    };
  }

  const promoRow = color === 'w' ? 0 : state.board.length - 1;

  // 2. If Stockfish FEN is legal (both Kings alive & opponent King NOT currently in check),
  //    get top MultiPV tactical candidates from Stockfish.
  const fen = stateToFen(state);
  if (fen) {
    const uciMoves = await stockfishClient.getBestMoves(fen, {
      skillLevel: params.skillLevel,
      depth: params.depth,
      moveTimeMs: params.moveTimeMs,
      multiPv: 4,
    });

    const sfCandidates: { move: Move; promotion?: PieceType }[] = [];
    for (const uci of uciMoves) {
      const coords = uciToMoveCoords(uci);
      if (!coords) continue;
      const match = legalMoves.find(
        (m) =>
          m.from.r === coords.from.r &&
          m.from.c === coords.from.c &&
          m.to.r === coords.to.r &&
          m.to.c === coords.to.c
      );
      if (match) {
        const needsPromo = match.piece.type === 'p' && match.to.r === promoRow;
        sfCandidates.push({
          move: match,
          promotion: needsPromo ? coords.promo ?? 'q' : undefined,
        });
      }
    }

    if (sfCandidates.length > 0) {
      // Compare Stockfish's best candidates against any King-capture move OR repetition risk
      // using our variant-aware tactical scorer!
      const candidatesToCompare: { move: Move; promotion?: PieceType; source: 'stockfish' | 'fallback' }[] =
        sfCandidates.map((c) => ({ ...c, source: 'stockfish' as const }));

      for (const km of kingCaptureMoves) {
        const already = candidatesToCompare.some(
          (c) =>
            c.move.from.r === km.from.r &&
            c.move.from.c === km.from.c &&
            c.move.to.r === km.to.r &&
            c.move.to.c === km.to.c
        );
        if (!already) {
          candidatesToCompare.push({ move: km, source: 'fallback' });
        }
      }

      // Fast path: if no King capture available and top Stockfish move doesn't repeat a position
      // or get flagged by buff defenses, trust Stockfish's deep search directly.
      const topSf = sfCandidates[0];
      const topSfAfter = executeMove(state, topSf.move, topSf.promotion);
      const topSfRepeats = (state.positionCounts[quickBoardHash(topSfAfter.board, topSfAfter.turn)] ?? 0) >= 1;

      if (kingCaptureMoves.length === 0 && !topSfRepeats) {
        return {
          kind: 'move',
          move: topSf.move,
          promotion: topSf.promotion,
          source: 'stockfish',
        };
      }

      // Re-rank all candidates with variant-aware tactical lookahead
      const depth2Limit = params.isHard ? 14 : 10;
      let bestChoice = candidatesToCompare[0];
      let bestScore = -Infinity;
      for (const cand of candidatesToCompare) {
        const s = scoreCandidateMove(state, cand.move, cand.promotion, color, depth2Limit);
        if (s > bestScore) {
          bestScore = s;
          bestChoice = cand;
        }
      }

      return {
        kind: 'move',
        move: bestChoice.move,
        promotion: bestChoice.promotion,
        source: bestChoice.source,
      };
    }
  }

  // 3. Variant-aware 2-ply tactical evaluator
  //    (handles missing King, opponent ignoring checkmate, King-capture trade-offs & buff-illegal moves)
  const fallback = chooseFallbackMove(state, legalMoves, params);
  return {
    kind: 'move',
    move: fallback.move,
    promotion: fallback.promotion,
    source: 'fallback',
  };
}
