import { BUFF_CATALOG } from './buffs';
import {
  activateFreeBuff,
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
  getLegalMovesForGame,
  getRookRampageTargets,
  getRookSnipeTargets,
  inBounds,
  opposite,
  rejectBuffDraft,
  replaceBuffFromDraft,
  rerollBuffDraft,
  selectBuffFromDraft,
} from './chessEngine';
import {
  stateToFen,
  stockfishClient,
  uciToMoveCoords,
  type BotDifficulty,
} from './stockfishWorker';
import type { BuffId, Color, GameState, Move, PieceType, Pos } from './types';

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

// === LIGHTWEIGHT PERSISTENT BUFF LEARNING (localStorage bandit weights) ===
const LEARNING_STORAGE_KEY = 'chessbuffer_bot_buff_weights_v1';

interface BuffLearningStore {
  games: number;
  stats: Partial<Record<BuffId, { wins: number; total: number }>>;
}

function loadLearningStore(): BuffLearningStore {
  try {
    const raw = localStorage.getItem(LEARNING_STORAGE_KEY);
    if (!raw) return { games: 0, stats: {} };
    const parsed = JSON.parse(raw) as BuffLearningStore;
    if (typeof parsed.games !== 'number' || !parsed.stats) {
      return { games: 0, stats: {} };
    }
    return parsed;
  } catch {
    return { games: 0, stats: {} };
  }
}

export function recordBotMatchOutcome(
  buffIds: BuffId[],
  result: 'win' | 'loss' | 'draw'
): number {
  const store = loadLearningStore();
  store.games += 1;
  const uniqueIds = Array.from(new Set(buffIds));
  const scoreVal = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
  for (const id of uniqueIds) {
    const cur = store.stats[id] ?? { wins: 0, total: 0 };
    store.stats[id] = { wins: cur.wins + scoreVal, total: cur.total + 1 };
  }
  try {
    localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
  return store.games;
}

export function getBotLearningGames(): number {
  return loadLearningStore().games;
}

function getLearnedBuffDelta(id: BuffId): number {
  const entry = loadLearningStore().stats[id];
  if (!entry || entry.total === 0) return 0;
  // Smoothed win-rate deviation from 50%, capped to [-15, +15]
  const winRate = (entry.wins + 1) / (entry.total + 2);
  return Math.max(-15, Math.min(15, (winRate - 0.5) * 30));
}

export type BotTurnAction =
  | { kind: 'move'; move: Move; promotion?: PieceType; source: 'stockfish' | 'fallback' }
  | { kind: 'buff'; nextState: GameState; label: string }
  | { kind: 'none' };

const PIECE_VALUE: Record<PieceType, number> = {
  p: 10,
  n: 32,
  b: 33,
  r: 50,
  q: 90,
  k: 1000,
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

function getBuffScore(id: BuffId): number {
  return (BUFF_PRIORITY[id] ?? 30) + getLearnedBuffDelta(id);
}

export function chooseBotBuffDraftAction(
  state: GameState,
  elo: number
): GameState {
  const draft = state.pendingBuffDraft;
  if (!draft) return state;
  const params = getEloParams(elo);

  // Step 2: need to replace an existing buff in full tier
  if (draft.selectedNewBuff) {
    const newScore = getBuffScore(draft.selectedNewBuff.id);
    const sameTier = state.buffs[draft.color].filter(
      (b) => BUFF_CATALOG[b.defId].tier === draft.tier
    );
    if (sameTier.length === 0) {
      return replaceBuffFromDraft(state, null);
    }
    let weakest = sameTier[0];
    for (const b of sameTier) {
      if (getBuffScore(b.defId) < getBuffScore(weakest.defId)) {
        weakest = b;
      }
    }
    if (newScore > getBuffScore(weakest.defId)) {
      return replaceBuffFromDraft(state, weakest.instanceId);
    }
    return replaceBuffFromDraft(state, null);
  }

  // Step 1: pick one of the choices (or reroll at high Elo if all low)
  const choices = draft.choices;
  if (choices.length === 0) return rejectBuffDraft(state);

  const sorted = [...choices].sort((a, b) => getBuffScore(b.id) - getBuffScore(a.id));
  if (
    params.isHard &&
    state.rerollsLeft[draft.color] > 0 &&
    getBuffScore(sorted[0].id) < 42
  ) {
    return rerollBuffDraft(state);
  }

  if (params.isEasy && choices.length > 1 && Math.random() < 0.5) {
    const pick = choices[Math.floor(Math.random() * choices.length)];
    return selectBuffFromDraft(state, pick);
  }

  return selectBuffFromDraft(state, sorted[0]);
}

function findEnemyPieces(state: GameState, enemy: Color): { pos: Pos; value: number; type: PieceType }[] {
  const list: { pos: Pos; value: number; type: PieceType }[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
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
  params: EloParams
): BotTurnAction | null {
  if (Math.random() > params.skillUseChance) return null;

  const color = state.turn;
  const enemy = opposite(color);
  const myBuffs = state.buffs[color];
  if (myBuffs.length === 0) return null;

  const enemyPiecesNonKing = findEnemyPieces(state, enemy).filter(
    (e) => e.type !== 'k' && !(state.board[e.pos.r][e.pos.c]?.frozenForTurns)
  );
  const minTargetVal = params.isHard ? 32 : 50;

  // 1. Free buff: pawn_sprint (doesn't cost turn!)
  const sprint = myBuffs.find((b) => b.defId === 'pawn_sprint');
  if (sprint && !state.pawnSprintActive[color]) {
    const startRow = color === 'w' ? 6 : 1;
    const dir = color === 'w' ? -1 : 1;
    const hasSprintPawn = (() => {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = state.board[r][c];
          if (p && p.color === color && p.type === 'p' && r !== startRow) {
            const r1 = r + dir;
            const r2 = r + 2 * dir;
            if (inBounds(r2, c) && !state.board[r1][c] && !state.board[r2][c]) {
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

  // 2. meteor_strike: snipe enemy Queen / Rook / high-value piece
  const meteor = myBuffs.find((b) => b.defId === 'meteor_strike');
  if (meteor && enemyPiecesNonKing.length > 0) {
    const bestTarget = enemyPiecesNonKing[0];
    if (bestTarget.value >= minTargetVal) {
      const next = executeSnipeOrMeteor(state, meteor.instanceId, 'meteor_strike', bestTarget.pos);
      return { kind: 'buff', nextState: next, label: 'Thiên Thạch' };
    }
  }

  // 3. void_banish: banish top 1-2 enemy pieces
  const voidBuff = myBuffs.find((b) => b.defId === 'void_banish');
  if (voidBuff && enemyPiecesNonKing.length > 0 && enemyPiecesNonKing[0].value >= 50) {
    const targets = enemyPiecesNonKing.slice(0, 2).map((e) => e.pos);
    const next = executeVoidBanish(state, voidBuff.instanceId, targets);
    return { kind: 'buff', nextState: next, label: 'Phong Ấn Hư Không' };
  }

  // 4. rook_snipe: connected back-rank rooks sniping enemy piece
  const snipe = myBuffs.find((b) => b.defId === 'rook_snipe');
  if (snipe) {
    const targets = getRookSnipeTargets(state.board, color);
    if (targets.length > 0) {
      targets.sort((a, b) => {
        const pa = state.board[a.r][a.c];
        const pb = state.board[b.r][b.c];
        return (pb ? PIECE_VALUE[pb.type] : 0) - (pa ? PIECE_VALUE[pa.type] : 0);
      });
      const best = targets[0];
      const bp = state.board[best.r][best.c];
      if (bp && PIECE_VALUE[bp.type] >= (params.isHard ? 10 : 32)) {
        const next = executeSnipeOrMeteor(state, snipe.instanceId, 'rook_snipe', best);
        return { kind: 'buff', nextState: next, label: 'Pháo Đài Bắn Tỉa' };
      }
    }
  }

  // 5. rook_rampage: destroy enemy piece in straight line without moving rook
  const rampage = myBuffs.find((b) => b.defId === 'rook_rampage');
  if (rampage) {
    let bestPair: { rook: Pos; target: Pos; value: number } | null = null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && p.type === 'r' && !p.frozenForTurns) {
          const ts = getRookRampageTargets(state.board, { r, c }, color);
          for (const t of ts) {
            const tp = state.board[t.r][t.c];
            const val = tp ? PIECE_VALUE[tp.type] : 0;
            if (val >= 32 && (!bestPair || val > bestPair.value)) {
              bestPair = { rook: { r, c }, target: t, value: val };
            }
          }
        }
      }
    }
    if (bestPair) {
      const next = executeRookRampage(state, rampage.instanceId, bestPair.rook, bestPair.target);
      return { kind: 'buff', nextState: next, label: 'Xe Càn Quét' };
    }
  }

  // 6. freeze_enemy: freeze enemy Queen/Rook if available
  const freeze = myBuffs.find((b) => b.defId === 'freeze_enemy');
  if (freeze && enemyPiecesNonKing.length > 0 && enemyPiecesNonKing[0].value >= 50) {
    const next = executeFreezeEnemy(state, freeze.instanceId, enemyPiecesNonKing[0].pos);
    return { kind: 'buff', nextState: next, label: 'Đóng Băng' };
  }

  // 7. double_turn: arm extra turn when we have pieces & not already pending
  const dbl = myBuffs.find((b) => b.defId === 'double_turn');
  if (dbl && !state.extraTurnPending && state.fullMoveNumber >= 4) {
    const hasCapture = getLegalMovesForGame(state).some((m) => !!m.captured);
    if (hasCapture || params.isHard) {
      const next = activateFreeBuff(state, dbl.instanceId, 'double_turn');
      if (next !== state) {
        return { kind: 'buff', nextState: next, label: 'Nhân Đôi Lượt Đi' };
      }
    }
  }

  // 8. pawn_forward_capture: capture a piece directly in front of a pawn
  const pfc = myBuffs.find((b) => b.defId === 'pawn_forward_capture');
  if (pfc) {
    const dir = color === 'w' ? -1 : 1;
    let bestCap: { from: Pos; to: Pos; value: number } | null = null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && p.type === 'p' && !p.frozenForTurns) {
          const nr = r + dir;
          if (!inBounds(nr, c)) continue;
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
    if (bestCap && bestCap.value >= 10) {
      const next = executePawnForwardCapture(state, pfc.instanceId, bestCap.from, bestCap.to);
      return { kind: 'buff', nextState: next, label: 'Tốt Xung Phong' };
    }
  }

  // 9. knight_double_jump: capture a piece on the mid square
  const kdj = myBuffs.find((b) => b.defId === 'knight_double_jump');
  if (kdj) {
    let bestJump: { from: Pos; mid: Pos; to: Pos; value: number } | null = null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && p.type === 'n' && !p.frozenForTurns) {
          const mids = getKnightJumpTargets(state.board, { r, c }, color, false);
          for (const mid of mids) {
            const tp = state.board[mid.r][mid.c];
            if (!tp || tp.color !== enemy) continue;
            const val = PIECE_VALUE[tp.type];
            if (val < 32) continue;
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
  if (celestial && Math.random() < 0.35) {
    const enemyKing = findKing(state.board, enemy);
    const candidates: Pos[] = [];
    for (let r = 2; r <= 5; r++) {
      for (let c = 2; c <= 5; c++) {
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
  if (revive) {
    let pawnCount = 0;
    const startRow = color === 'w' ? 6 : 1;
    const emptySpots: Pos[] = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = state.board[r][c];
        if (p && p.color === color && p.type === 'p') pawnCount += 1;
        if (r === startRow && !p) emptySpots.push({ r, c });
      }
    }
    if (pawnCount <= 4 && emptySpots.length > 0 && Math.random() < 0.4) {
      const spot = emptySpots[Math.floor(Math.random() * emptySpots.length)];
      const next = executePawnRevive(state, revive.instanceId, spot);
      return { kind: 'buff', nextState: next, label: 'Hồi Sinh Tốt' };
    }
  }

  // 12. pawn_retreat: assign retreat to an advanced pawn
  const retreat = myBuffs.find((b) => b.defId === 'pawn_retreat');
  if (retreat && state.fullMoveNumber >= 6 && Math.random() < 0.3) {
    const candidates: Pos[] = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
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

function chooseFallbackMove(
  state: GameState,
  legalMoves: Move[],
  params: EloParams
): { move: Move; promotion?: PieceType } {
  const color = state.turn;
  const enemy = opposite(color);
  const kingLost = state.kingCaptured[color];
  const enemyKing = findKing(state.board, enemy);

  let bestScore = -Infinity;
  let bestChoices: { move: Move; promotion?: PieceType }[] = [];

  for (const move of legalMoves) {
    let score = 0;

    // Immediate King capture!
    if (move.captured?.type === 'k') {
      return { move, promotion: undefined };
    }

    // Material capture bonus
    if (move.captured) {
      score += PIECE_VALUE[move.captured.type] * 1.4;
      // Reward winning trades slightly more
      score -= PIECE_VALUE[move.piece.type] * 0.1;
    }

    // Promotion bonus
    const promoRow = color === 'w' ? 0 : 7;
    const isPromo = move.piece.type === 'p' && move.to.r === promoRow;
    if (isPromo) score += 80;

    // Center control / development
    const centerDist = Math.abs(move.to.r - 3.5) + Math.abs(move.to.c - 3.5);
    score += (7 - centerDist) * 0.4;

    // Advance pawns
    if (move.piece.type === 'p') {
      score += (color === 'w' ? 6 - move.to.r : move.to.r - 1) * 0.6;
    }

    // Distance to enemy king (especially useful when we already lost our King!)
    if (enemyKing && kingLost) {
      const dBefore = Math.abs(move.from.r - enemyKing.r) + Math.abs(move.from.c - enemyKing.c);
      const dAfter = Math.abs(move.to.r - enemyKing.r) + Math.abs(move.to.c - enemyKing.c);
      score += (dBefore - dAfter) * 2.5;
    }

    // Simple 1-ply safety / check check (only evaluate when manageable)
    if (legalMoves.length <= 45 || move.captured || isPromo) {
      const promoType: PieceType | undefined = isPromo ? 'q' : undefined;
      const after = executeMove(state, move, promoType);
      if (after.status === 'finished') {
        if (after.result?.winner === color) score += 5000;
        else if (after.result?.winner === 'draw') score += kingLost ? 500 : -20;
      }
      if (after.inCheck[enemy]) {
        score += kingLost ? 30 : 8;
      }
      // Penalize hanging our piece to an immediate enemy recapture
      const enemyReplies = getLegalMovesForGame(after);
      let maxLoss = 0;
      for (const em of enemyReplies) {
        if (em.captured && em.captured.color === color) {
          const val = PIECE_VALUE[em.captured.type];
          if (val > maxLoss) maxLoss = val;
        }
      }
      score -= maxLoss * 0.85;
    }

    if (params.noise > 0) {
      score += (Math.random() * 2 - 1) * params.noise;
    }

    if (score > bestScore + 0.01) {
      bestScore = score;
      bestChoices = [{ move, promotion: isPromo ? 'q' : undefined }];
    } else if (Math.abs(score - bestScore) <= 0.01) {
      bestChoices.push({ move, promotion: isPromo ? 'q' : undefined });
    }
  }

  return bestChoices[Math.floor(Math.random() * bestChoices.length)] ?? {
    move: legalMoves[0],
  };
}

export async function computeBotTurn(
  state: GameState,
  elo: number
): Promise<BotTurnAction> {
  if (state.status !== 'playing' || state.pendingBuffDraft || state.pendingPromotion) {
    return { kind: 'none' };
  }
  const params = getEloParams(elo);

  // 1. Check lightweight Buff/Skill AI first
  const buffAction = tryChooseActiveBuff(state, params);
  if (buffAction) return buffAction;

  const legalMoves = getLegalMovesForGame(state);
  if (legalMoves.length === 0) return { kind: 'none' };

  // 2. Try Stockfish WASM if both Kings are on the board
  const fen = stateToFen(state);
  if (fen) {
    const uciMoves = await stockfishClient.getBestMoves(fen, {
      skillLevel: params.skillLevel,
      depth: params.depth,
      moveTimeMs: params.moveTimeMs,
      multiPv: 4,
    });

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
        const promoRow = state.turn === 'w' ? 0 : 7;
        const needsPromo = match.piece.type === 'p' && match.to.r === promoRow;
        return {
          kind: 'move',
          move: match,
          promotion: needsPromo ? coords.promo ?? 'q' : undefined,
          source: 'stockfish',
        };
      }
    }
  }

  // 3. Fallback native JS evaluator (handles missing King & buff-illegal Stockfish moves)
  const fallback = chooseFallbackMove(state, legalMoves, params);
  return {
    kind: 'move',
    move: fallback.move,
    promotion: fallback.promotion,
    source: 'fallback',
  };
}
