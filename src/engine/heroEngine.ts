import type {
  Board,
  BurningZoneSquare,
  Color,
  GameState,
  HeroSkillId,
  Piece,
  PieceType,
  Pos,
} from './types';

export interface HeroSkillDef {
  id: HeroSkillId;
  slot: number;
  name: string;
  shortName: string;
  icon: string;
  energyCost: number;
  targetMode: 'enemy_piece' | 'any_square_2x2' | 'instant' | 'locked';
  description: string;
}

export const HERO_METEOR_SKILLS: HeroSkillDef[] = [
  {
    id: 'meteor_burn',
    slot: 1,
    name: 'Hỏa Ám',
    shortName: 'Hỏa Ám',
    icon: '🔥',
    energyCost: 20,
    targetMode: 'enemy_piece',
    description: 'Ám hiệu ứng đốt lửa lên 1 quân địch: mất 5 máu mỗi nước đi của cả 2 bên (4 nước).',
  },
  {
    id: 'meteor_fire_zone',
    slot: 2,
    name: 'Lửa Trời 2×2',
    shortName: 'Lửa 2×2',
    icon: '🌋',
    energyCost: 30,
    targetMode: 'any_square_2x2',
    description: 'Phóng vùng lửa 2×2 đốt cháy 5 máu mỗi nước đi của cả 2 bên (3 nước).',
  },
  {
    id: 'meteor_rain_10',
    slot: 3,
    name: 'Mưa 10 Thiên Thạch',
    shortName: '10 Thiên Thạch',
    icon: '☄️',
    energyCost: 50,
    targetMode: 'instant',
    description: 'Thả 10 thiên thạch vào 10 quân địch bất kỳ: Tốt mất 70% máu, quân khác mất 30% máu.',
  },
  {
    id: 'meteor_strike',
    slot: 4,
    name: 'Thiên Thạch',
    shortName: 'Thiên Thạch',
    icon: '☄️',
    energyCost: 60,
    targetMode: 'enemy_piece',
    description: 'Giống Thiên Thạch tối thượng: chọn 1 quân địch (trừ Vua & Hậu) và tiêu diệt tức thì.',
  },
  {
    id: 'meteor_great_sword',
    slot: 5,
    name: 'Đại Kiếm Thiên Thạch',
    shortName: 'Đại Kiếm',
    icon: '⚔️',
    energyCost: 100,
    targetMode: 'instant',
    description: 'Triệu hồi đại kiếm giáng xuống đội hình địch: diệt 3 Tốt bất kỳ và gây 60% máu toàn quân.',
  },
];

const BASE_HP: Record<PieceType, number> = {
  k: 150,
  q: 70,
  r: 50,
  b: 30,
  n: 30,
  p: 15,
};

export function getBoardCols(board: Board): number {
  return board[0]?.length || 8;
}

export function getInitialPieceHp(piece: Piece): number {
  if (piece.isHero) return 100;
  const types =
    piece.fusionTypes && piece.fusionTypes.length > 0 ? piece.fusionTypes : [piece.type];
  let maxHp = 10;
  for (const t of types) {
    maxHp = Math.max(maxHp, BASE_HP[t] ?? 10);
  }
  return maxHp;
}

export function ensurePieceHp(piece: Piece): Piece {
  if (piece.hp !== undefined && piece.maxHp !== undefined) return piece;
  const maxHp = getInitialPieceHp(piece);
  return { ...piece, hp: maxHp, maxHp };
}

export function applyHeroHpToBoard(board: Board): Board {
  return board.map((row) =>
    row.map((p) => {
      if (!p) return null;
      return ensurePieceHp(p);
    })
  );
}

export function getHeroGiftCarriers(board: Board, color: Color): Pos[] {
  const out: Pos[] = [];
  for (let r = 0; r < board.length; r++) {
    const cols = board[r]?.length ?? 0;
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (p && p.color === color && (p.heroGiftsHeld ?? 0) > 0) {
        out.push({ r, c });
      }
    }
  }
  return out;
}

export function getTotalHeroGiftsHeld(board: Board, color: Color): number {
  let total = 0;
  for (let r = 0; r < board.length; r++) {
    const cols = board[r]?.length ?? 0;
    for (let c = 0; c < cols; c++) {
      const p = board[r][c];
      if (p && p.color === color && (p.heroGiftsHeld ?? 0) > 0) {
        total += p.heroGiftsHeld!;
      }
    }
  }
  return total;
}

/**
 * Applies per-turn HP/Energy/Burn/BurningZone ticks on the board after a move:
 * - Mover's piece holding Hero Gift loses 2 HP; other gift-holding pieces of mover's side lose 1 HP.
 * - Any piece with burnPliesLeft > 0 loses 5 HP on BOTH sides' moves (every ply).
 * - Any piece inside a burning zone loses 5 HP on BOTH sides' moves (every ply).
 * - Living Hero pieces of moverColor gain +5 energy (capped at heroMaxEnergy).
 * - Any piece whose HP drops <= 0 is removed from the board.
 */
export interface TickHeroTurnOptions {
  skipBurnTargets?: Set<string>;
  skipZoneCoords?: Set<string>;
  skipEnergyHeroId?: string;
}

export function tickHeroTurnEffects(
  board: Board,
  burningZones: BurningZoneSquare[] | undefined,
  moverColor: Color,
  movedToPos: Pos | null,
  options?: TickHeroTurnOptions
): { board: Board; burningZones: BurningZoneSquare[] | undefined; deaths: Piece[] } {
  const rows = board.length;
  const cols = getBoardCols(board);
  const deaths: Piece[] = [];
  const skipBurn = options?.skipBurnTargets;
  const skipZone = options?.skipZoneCoords;
  const skipEnergyHeroId = options?.skipEnergyHeroId;
  const zoneSet = new Set(
    (burningZones ?? []).filter((z) => z.pliesLeft > 0).map((z) => `${z.r},${z.c}`)
  );

  const nextBoard: Board = board.map((row, r) =>
    row.map((cell, c) => {
      if (!cell) return null;
      let p: Piece = { ...cell };

      let damage = 0;

      // Hero gift drain (on owner's turn only)
      if (p.color === moverColor && (p.heroGiftsHeld ?? 0) > 0) {
        const isMovedPiece = !!movedToPos && movedToPos.r === r && movedToPos.c === c;
        damage += isMovedPiece ? 2 : 1;
      }

      // Burn DoT (on both sides' moves, skipped on the turn it was just applied)
      if ((p.burnPliesLeft ?? 0) > 0 && !skipBurn?.has(`${r},${c}`)) {
        damage += 5;
        const nextBurn = (p.burnPliesLeft ?? 0) - 1;
        p.burnPliesLeft = nextBurn > 0 ? nextBurn : undefined;
      }

      // Burning 2x2 zone (on both sides' moves, skipped on the turn it was just placed)
      if (zoneSet.has(`${r},${c}`) && !skipZone?.has(`${r},${c}`)) {
        damage += 5;
      }

      if (damage > 0) {
        const ensured = ensurePieceHp(p);
        p = { ...ensured, hp: (ensured.hp ?? ensured.maxHp ?? 10) - damage };
      }

      // Energy regen for living Hero of moverColor (skipped for hero that just cast a skill)
      if (
        p.isHero &&
        p.color === moverColor &&
        (p.hp ?? 100) > 0 &&
        (!skipEnergyHeroId || p.id !== skipEnergyHeroId)
      ) {
        const maxE = p.heroMaxEnergy ?? 100;
        p.heroEnergy = Math.min(maxE, (p.heroEnergy ?? 0) + 5);
        p.heroMaxEnergy = maxE;
      }

      if (p.hp !== undefined && p.hp <= 0) {
        deaths.push(p);
        return null;
      }
      return p;
    })
  );

  // Guard cols in case of odd shapes
  void rows;
  void cols;

  const nextZones = burningZones
    ?.map((z) =>
      skipZone?.has(`${z.r},${z.c}`) ? { ...z } : { ...z, pliesLeft: z.pliesLeft - 1 }
    )
    .filter((z) => z.pliesLeft > 0);

  return {
    board: nextBoard,
    burningZones: nextZones && nextZones.length > 0 ? nextZones : undefined,
    deaths,
  };
}

export function get2x2ZoneCoords(
  topLeft: Pos,
  rows: number,
  cols: number
): Pos[] {
  const startR = Math.min(Math.max(0, topLeft.r), Math.max(0, rows - 2));
  const startC = Math.min(Math.max(0, topLeft.c), Math.max(0, cols - 2));
  const out: Pos[] = [];
  for (let dr = 0; dr < 2; dr++) {
    for (let dc = 0; dc < 2; dc++) {
      const r = startR + dr;
      const c = startC + dc;
      if (r >= 0 && r < rows && c >= 0 && c < cols) {
        out.push({ r, c });
      }
    }
  }
  return out;
}

export function createMeteorHero(color: Color, idSuffix = ''): Piece {
  return {
    id: `hero_${color}_${Date.now()}_${idSuffix || Math.random().toString(36).slice(2, 6)}`,
    type: 'q',
    color,
    hp: 100,
    maxHp: 100,
    isHero: true,
    heroElement: 'meteor',
    heroEnergy: 0,
    heroMaxEnergy: 100,
  };
}

export function buildHeroAscensionState(
  state: GameState,
  targetPos: Pos
): GameState {
  const pending = state.heroAscensionPending;
  if (!pending) return state;
  const { color } = pending;
  const nextBoard = state.board.map((row) => row.map((p) => (p ? { ...p } : null)));
  const carriers = getHeroGiftCarriers(nextBoard, color);

  // Sacrifice 4 living gift-holding pieces (if fewer than 4 distinct carriers
  // exist because a piece holds multiple gifts, sacrifice until >= 4 gifts are paid).
  const sacrificed: Pos[] = [];
  if (carriers.length >= 4) {
    const sorted = [...carriers].sort((a, b) => {
      const ga = nextBoard[a.r]?.[a.c]?.heroGiftsHeld ?? 0;
      const gb = nextBoard[b.r]?.[b.c]?.heroGiftsHeld ?? 0;
      return ga - gb;
    });
    for (let i = 0; i < 4; i++) {
      const cp = sorted[i];
      if (!nextBoard[cp.r]?.[cp.c]) continue;
      nextBoard[cp.r][cp.c] = null;
      sacrificed.push(cp);
    }
  } else {
    let giftsPaid = 0;
    for (const cp of carriers) {
      if (giftsPaid >= 4) break;
      const piece = nextBoard[cp.r]?.[cp.c];
      if (!piece) continue;
      giftsPaid += piece.heroGiftsHeld ?? 0;
      nextBoard[cp.r][cp.c] = null;
      sacrificed.push(cp);
    }
  }

  const hero = createMeteorHero(color);
  nextBoard[targetPos.r][targetPos.c] = hero;

  return {
    ...state,
    board: nextBoard,
    heroAscensionPending: null,
    lastUltimateAnim: {
      id: `${Date.now()}_hero_ascend_${Math.random().toString(36).slice(2, 6)}`,
      type: 'hero_ascend',
      color,
      heroAscend: { heroPos: targetPos, sacrifices: sacrificed },
    },
    history: [
      ...state.history,
      {
        moveNumber: state.fullMoveNumber,
        color,
        san: `[Anh Hùng Giáng Thế!]`,
        boardSnapshot: nextBoard.map((row) => row.map((p) => (p ? { ...p } : null))),
        lastMove: { from: targetPos, to: targetPos },
        buffUsed: { color, buffName: '🦸 Anh Hùng Thiên Thạch' },
      },
    ],
  };
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], seedKey: string): T[] {
  const copy = [...arr];
  const rand = mulberry32(hashSeed(seedKey));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function executeHeroSkillCore(
  state: GameState,
  heroPos: Pos,
  skillId: HeroSkillId,
  targetPos?: Pos
): { nextState: GameState; label: string; ok: boolean; error?: string } {
  const skill = HERO_METEOR_SKILLS.find((s) => s.id === skillId);
  if (!skill || skill.targetMode === 'locked') {
    return { nextState: state, label: '', ok: false, error: 'Kỹ năng này chưa mở khóa!' };
  }

  const nextBoard = state.board.map((row) => row.map((p) => (p ? { ...p } : null)));
  const hero = nextBoard[heroPos.r]?.[heroPos.c];
  if (!hero || !hero.isHero || hero.color !== state.turn) {
    return { nextState: state, label: skill.name, ok: false, error: 'Không tìm thấy Anh Hùng hợp lệ!' };
  }

  const curEnergy = hero.heroEnergy ?? 0;
  if (curEnergy < skill.energyCost) {
    return {
      nextState: state,
      label: skill.name,
      ok: false,
      error: `Không đủ năng lượng (${curEnergy}/${skill.energyCost})!`,
    };
  }

  const rows = nextBoard.length;
  const cols = getBoardCols(nextBoard);
  const color = state.turn;
  const enemy: Color = color === 'w' ? 'b' : 'w';
  let nextBurningZones = state.burningZones ? [...state.burningZones] : [];
  const nextCapturedBy = {
    w: [...state.capturedBy.w],
    b: [...state.capturedBy.b],
  };

  hero.heroEnergy = curEnergy - skill.energyCost;
  nextBoard[heroPos.r][heroPos.c] = hero;

  let anim: GameState['lastUltimateAnim'] = null;
  let san = `[${skill.name}]`;
  const skipBurnTargets = new Set<string>();
  const skipZoneCoords = new Set<string>();
  const seedKey = `${state.fullMoveNumber}|${state.history.length}|${color}|${heroPos.r},${heroPos.c}|${skillId}`;

  if (skillId === 'meteor_burn') {
    if (!targetPos) {
      return { nextState: state, label: skill.name, ok: false, error: 'Hãy chọn 1 quân địch để ám lửa!' };
    }
    const target = nextBoard[targetPos.r]?.[targetPos.c];
    if (!target || target.color !== enemy) {
      return { nextState: state, label: skill.name, ok: false, error: 'Mục tiêu phải là quân địch!' };
    }
    const ensured = ensurePieceHp(target);
    nextBoard[targetPos.r][targetPos.c] = {
      ...ensured,
      burnPliesLeft: 4, // loses 5 HP on each move of both sides for 4 moves
    };
    skipBurnTargets.add(`${targetPos.r},${targetPos.c}`);
    anim = {
      id: `${Date.now()}_hero_burn_${Math.random().toString(36).slice(2, 6)}`,
      type: 'hero_burn_mark',
      color,
      heroBurnMark: { targetPos },
    };
    san = `[Hỏa Ám]`;
  } else if (skillId === 'meteor_fire_zone') {
    if (!targetPos) {
      return { nextState: state, label: skill.name, ok: false, error: 'Hãy chọn vị trí đặt vùng lửa 2×2!' };
    }
    const cells = get2x2ZoneCoords(targetPos, rows, cols);
    for (const cell of cells) {
      nextBurningZones = nextBurningZones.filter((z) => !(z.r === cell.r && z.c === cell.c));
      nextBurningZones.push({ r: cell.r, c: cell.c, owner: color, pliesLeft: 3 });
      skipZoneCoords.add(`${cell.r},${cell.c}`);
    }
    anim = {
      id: `${Date.now()}_hero_zone_${Math.random().toString(36).slice(2, 6)}`,
      type: 'hero_fire_zone',
      color,
      heroFireZone: { topLeft: targetPos },
    };
    san = `[Lửa Trời 2×2]`;
  } else if (skillId === 'meteor_rain_10') {
    const enemies: Pos[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = nextBoard[r][c];
        if (p && p.color === enemy) enemies.push({ r, c });
      }
    }
    if (enemies.length === 0) {
      return { nextState: state, label: skill.name, ok: false, error: 'Không có quân địch trên bàn!' };
    }
    const targets = seededShuffle(enemies, `${seedKey}|${enemies.length}`).slice(0, 10);
    for (const tp of targets) {
      const p = nextBoard[tp.r][tp.c];
      if (!p) continue;
      const ensured = ensurePieceHp(p);
      const maxHp = ensured.maxHp ?? getInitialPieceHp(ensured);
      const pct = ensured.type === 'p' && !ensured.isHero ? 0.7 : 0.3;
      const dmg = Math.max(1, Math.round(maxHp * pct));
      const newHp = (ensured.hp ?? maxHp) - dmg;
      if (newHp <= 0) {
        nextBoard[tp.r][tp.c] = null;
        nextCapturedBy[color].push(p.type);
      } else {
        nextBoard[tp.r][tp.c] = { ...ensured, hp: newHp };
      }
    }
    anim = {
      id: `${Date.now()}_hero_m10_${Math.random().toString(36).slice(2, 6)}`,
      type: 'hero_meteor_10',
      color,
      heroMeteor10: { targets },
    };
    san = `[Mưa 10 Thiên Thạch x${targets.length}]`;
  } else if (skillId === 'meteor_strike') {
    if (!targetPos) {
      return { nextState: state, label: skill.name, ok: false, error: 'Hãy chọn 1 quân địch (trừ Vua & Hậu) để thả Thiên Thạch!' };
    }
    const target = nextBoard[targetPos.r]?.[targetPos.c];
    if (!target || target.color !== enemy) {
      return { nextState: state, label: skill.name, ok: false, error: 'Mục tiêu phải là quân địch!' };
    }
    if (target.type === 'k' || target.type === 'q') {
      return { nextState: state, label: skill.name, ok: false, error: 'Thiên Thạch không thể nhắm vào Vua hoặc Hậu!' };
    }
    nextCapturedBy[color].push(target.type);
    nextBoard[targetPos.r][targetPos.c] = null;
    anim = {
      id: `${Date.now()}_hero_meteor_${Math.random().toString(36).slice(2, 6)}`,
      type: 'meteor_strike',
      color,
      meteorStrike: { targetPos },
    };
    san = `[Thiên Thạch]`;
  } else if (skillId === 'meteor_great_sword') {
    const enemyPawns: Pos[] = [];
    const allEnemies: Pos[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = nextBoard[r][c];
        if (p && p.color === enemy) {
          allEnemies.push({ r, c });
          if (p.type === 'p' && !p.isHero) enemyPawns.push({ r, c });
        }
      }
    }
    if (allEnemies.length === 0) {
      return { nextState: state, label: skill.name, ok: false, error: 'Không có quân địch trên bàn!' };
    }

    // 1. Kill 3 random enemy pawns instantly
    const killedPawns = seededShuffle(enemyPawns, `${seedKey}|${enemyPawns.length}|${allEnemies.length}`).slice(0, 3);
    const killedKeys = new Set(killedPawns.map((k) => `${k.r},${k.c}`));
    for (const kp of killedPawns) {
      const p = nextBoard[kp.r][kp.c];
      if (p) {
        nextCapturedBy[color].push(p.type);
        nextBoard[kp.r][kp.c] = null;
      }
    }

    // 2. Deal 60% max HP damage to ALL remaining enemy pieces
    const damagedTargets: Pos[] = [];
    for (const ep of allEnemies) {
      if (killedKeys.has(`${ep.r},${ep.c}`)) continue;
      const p = nextBoard[ep.r][ep.c];
      if (!p) continue;
      const ensured = ensurePieceHp(p);
      const maxHp = ensured.maxHp ?? getInitialPieceHp(ensured);
      const dmg = Math.max(1, Math.round(maxHp * 0.6));
      const newHp = (ensured.hp ?? maxHp) - dmg;
      damagedTargets.push(ep);
      if (newHp <= 0) {
        nextBoard[ep.r][ep.c] = null;
        nextCapturedBy[color].push(p.type);
      } else {
        nextBoard[ep.r][ep.c] = { ...ensured, hp: newHp };
      }
    }

    const avgR = Math.round(allEnemies.reduce((s, p) => s + p.r, 0) / allEnemies.length);
    const avgC = Math.round(allEnemies.reduce((s, p) => s + p.c, 0) / allEnemies.length);
    anim = {
      id: `${Date.now()}_hero_sword_${Math.random().toString(36).slice(2, 6)}`,
      type: 'hero_great_sword',
      color,
      heroGreatSword: {
        centerPos: { r: avgR, c: avgC },
        killedPawns,
        damagedTargets,
      },
    };
    san = `[Đại Kiếm Thiên Thạch!]`;
  }

  // Advance turn & apply hero turn tick (existing burn/zones & other heroes' energy regen)
  // Skip newly applied burn/zone so they last their full duration starting next ply,
  // and skip energy regen on the hero that just cast this skill.
  const ticked = tickHeroTurnEffects(nextBoard, nextBurningZones, color, null, {
    skipBurnTargets: skipBurnTargets.size > 0 ? skipBurnTargets : undefined,
    skipZoneCoords: skipZoneCoords.size > 0 ? skipZoneCoords : undefined,
    skipEnergyHeroId: hero.id,
  });
  for (const dead of ticked.deaths) {
    const opp: Color = dead.color === 'w' ? 'b' : 'w';
    nextCapturedBy[opp].push(dead.type);
  }

  const nextState: GameState = {
    ...state,
    board: ticked.board,
    burningZones: ticked.burningZones,
    capturedBy: nextCapturedBy,
    turn: enemy,
    fullMoveNumber: color === 'b' ? state.fullMoveNumber + 1 : state.fullMoveNumber,
    lastUltimateAnim: anim,
    lastMove: { from: heroPos, to: targetPos ?? heroPos },
    history: [
      ...state.history,
      {
        moveNumber: state.fullMoveNumber,
        color,
        san,
        boardSnapshot: ticked.board.map((row) => row.map((p) => (p ? { ...p } : null))),
        lastMove: { from: heroPos, to: targetPos ?? heroPos },
        buffUsed: { color, buffName: `${skill.icon} ${skill.name}` },
      },
    ],
  };

  return { nextState, label: skill.name, ok: true };
}
