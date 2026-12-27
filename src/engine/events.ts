import { BUFF_CATALOG, getRandomBuffForTier, hasBuff } from './buffs';
import type {
  Board,
  BuffId,
  Color,
  EventDef,
  EventId,
  EventRarity,
  GameState,
  PendingEventState,
  Pos,
} from './types';

export const EVENT_TRIGGER_INTERVAL = 15;

export const EVENT_RARITY_META: Record<
  EventRarity,
  { label: string; color: string; bg: string; glow: string; weight: number }
> = {
  common: {
    label: 'Phổ thông',
    color: '#4b69ff',
    bg: 'rgba(75, 105, 255, 0.16)',
    glow: 'rgba(75, 105, 255, 0.55)',
    weight: 30,
  },
  uncommon: {
    label: 'Hiếm vừa',
    color: '#8847ff',
    bg: 'rgba(136, 71, 255, 0.18)',
    glow: 'rgba(136, 71, 255, 0.6)',
    weight: 24,
  },
  rare: {
    label: 'Hiếm',
    color: '#d32ce6',
    bg: 'rgba(211, 44, 230, 0.18)',
    glow: 'rgba(211, 44, 230, 0.6)',
    weight: 20,
  },
  epic: {
    label: 'Sử thi',
    color: '#eb4b4b',
    bg: 'rgba(235, 75, 75, 0.18)',
    glow: 'rgba(235, 75, 75, 0.65)',
    weight: 16,
  },
  legendary: {
    label: 'Huyền thoại',
    color: '#ffd700',
    bg: 'rgba(255, 215, 0, 0.18)',
    glow: 'rgba(255, 215, 0, 0.72)',
    weight: 10,
  },
};

/**
 * Symmetric, balanced event catalog (15 initial events).
 * Every event affects both sides fairly so neither side gets an unfair advantage.
 */
export const EVENT_CATALOG: Record<EventId, EventDef> = {
  pawn_march: {
    id: 'pawn_march',
    name: 'Lùi Quân Toàn Cục',
    rarity: 'common',
    icon: '↩️',
    shortDesc: 'Toàn bộ Tốt trên bàn cờ được đi lùi 1 ô',
    description:
      'Tất cả quân Tốt của cả Trắng và Đen trên bàn cờ đều nhận khả năng lùi thẳng 1 ô vĩnh viễn.',
  },
  double_sprint: {
    id: 'double_sprint',
    name: 'Thần Tốc Song Phương',
    rarity: 'common',
    icon: '⚡',
    shortDesc: 'Cả hai bên nhận 1 lượt Tốt đi 2 ô',
    description:
      'Cả Trắng và Đen đều được kích hoạt trạng thái Tốt Thần Tốc: lần tới mỗi bên có thể đẩy 1 Tốt ngoài hàng xuất phát tiến 2 ô.',
  },
  supply_reroll: {
    id: 'supply_reroll',
    name: 'Tiếp Tế Lượt Đổi',
    rarity: 'common',
    icon: '🎲',
    shortDesc: 'Cả hai bên nhận thêm +2 lượt đổi Buff',
    description:
      'Bổ sung ngay +2 lượt đổi (reroll) Buff cho cả Trắng và Đen.',
  },
  pawn_rebirth: {
    id: 'pawn_rebirth',
    name: 'Mầm Sống Hồi Sinh',
    rarity: 'common',
    icon: '🌱',
    shortDesc: 'Mỗi bên hồi sinh 1 Tốt ở hàng xuất phát',
    description:
      'Cả Trắng và Đen đều nhận 1 quân Tốt mới tại một ô trống ngẫu nhiên trên hàng xuất phát (hàng 2 / hàng 7).',
  },
  mutual_common_gift: {
    id: 'mutual_common_gift',
    name: 'Kho Báu Sơ Cấp',
    rarity: 'uncommon',
    icon: '📦',
    shortDesc: 'Cả hai bên nhận 1 Buff Sơ cấp ngẫu nhiên',
    description:
      'Trắng và Đen đồng thời được trao ngẫu nhiên 1 Buff cấp Sơ cấp (ưu tiên Buff chưa sở hữu).',
  },
  mutual_freeze_center: {
    id: 'mutual_freeze_center',
    name: 'Sương Giá Trung Tâm',
    rarity: 'uncommon',
    icon: '❄️',
    shortDesc: 'Đóng băng mọi quân (trừ Vua) ở 4 ô trung tâm',
    description:
      'Tất cả quân cờ (trừ Vua) đang đứng trên d4, d5, e4, e5 bị đóng băng trong 1 lượt.',
  },
  mutual_pawn_shield: {
    id: 'mutual_pawn_shield',
    name: 'Đồng Tâm Chi Viện',
    rarity: 'uncommon',
    icon: '🤝',
    shortDesc: 'Cả hai bên nhận nội tại Tốt Đồng Tâm',
    description:
      'Nếu chưa có, cả Trắng và Đen đều nhận nội tại Tốt Đồng Tâm (2 Tốt đứng ngang cạnh nhau miễn nhiễm bị Tốt địch ăn).',
  },
  swap_wings: {
    id: 'swap_wings',
    name: 'Đảo Cánh Gương',
    rarity: 'rare',
    icon: '🪞',
    shortDesc: 'Lật đối xứng toàn bộ bàn cờ trái ↔ phải',
    description:
      'Toàn bộ bàn cờ bị lật gương theo chiều ngang (cột a↔h, b↔g, c↔f, d↔e). Quyền nhập thành bị hủy bỏ.',
  },
  no_capture_truce: {
    id: 'no_capture_truce',
    name: 'Hiệp Ước Đình Chiến',
    rarity: 'rare',
    icon: '🕊️',
    shortDesc: 'Cấm ăn quân trong 2 vòng nước kế tiếp',
    description:
      'Trong 4 nửa nước (2 nước mỗi bên) tiếp theo, cả hai bên không được ăn quân (trừ khi không còn nước nào khác).',
    durationPlies: 4,
  },
  swift_winds: {
    id: 'swift_winds',
    name: 'Áp Lực Trọng Trường',
    rarity: 'rare',
    icon: '🌀',
    shortDesc: 'Quân trượt chỉ đi tối đa 3 ô (2 vòng)',
    description:
      'Trong 4 nửa nước (2 nước mỗi bên) tiếp theo, Tượng, Xe và Hậu chỉ di chuyển được tối đa 3 ô mỗi nước.',
    durationPlies: 4,
  },
  knight_swap_all: {
    id: 'knight_swap_all',
    name: 'Hoán Đổi Kỵ Sĩ',
    rarity: 'epic',
    icon: '🔁',
    shortDesc: 'Mọi quân Mã ↔ Tượng đổi loại cho nhau',
    description:
      'Tất cả quân Mã trên bàn cờ biến thành Tượng, và tất cả quân Tượng biến thành Mã cho cả hai bên.',
  },
  mutual_uncommon_gift: {
    id: 'mutual_uncommon_gift',
    name: 'Kho Báu Trung Cấp',
    rarity: 'epic',
    icon: '🎁',
    shortDesc: 'Cả hai bên nhận 1 Buff Trung cấp ngẫu nhiên',
    description:
      'Trắng và Đen đồng thời được trao ngẫu nhiên 1 Buff cấp Trung cấp (ưu tiên Buff chưa sở hữu).',
  },
  meteor_rain_pawns: {
    id: 'meteor_rain_pawns',
    name: 'Mưa Thiên Thạch',
    rarity: 'epic',
    icon: '☄️',
    shortDesc: 'Phá hủy 1 Tốt ngẫu nhiên của mỗi bên',
    description:
      'Một cơn mưa thiên thạch rơi xuống phá hủy ngẫu nhiên 1 quân Tốt của Trắng và 1 quân Tốt của Đen (nếu cả hai còn Tốt).',
  },
  mutual_double_turn: {
    id: 'mutual_double_turn',
    name: 'Thời Không Gia Tốc',
    rarity: 'legendary',
    icon: '⏩',
    shortDesc: 'Cả hai bên nhận 1 Buff Lượt Kép',
    description:
      'Cả Trắng và Đen đều được tặng ngay 1 Buff chủ động Lượt Kép (đi 2 nước liên tiếp, nước thứ 2 không ăn quân).',
  },
  chaos_swap_pair: {
    id: 'chaos_swap_pair',
    name: 'Hoán Vị Bí Ẩn',
    rarity: 'legendary',
    icon: '✨',
    shortDesc: 'Đổi chỗ 1 cặp quân ngẫu nhiên mỗi bên',
    description:
      'Trắng và Đen mỗi bên bị hoán đổi vị trí ngẫu nhiên giữa 2 quân cờ đồng minh (không tính Vua).',
  },
};

export const ALL_EVENTS: EventDef[] = Object.values(EVENT_CATALOG);

export function getEventDef(id: EventId): EventDef {
  return EVENT_CATALOG[id];
}

export function rollRandomEvent(excludeLastId?: EventId): EventDef {
  const pool = excludeLastId
    ? ALL_EVENTS.filter((e) => e.id !== excludeLastId)
    : ALL_EVENTS;
  const totalWeight = pool.reduce(
    (sum, ev) => sum + EVENT_RARITY_META[ev.rarity].weight,
    0
  );
  let r = Math.random() * totalWeight;
  for (const ev of pool) {
    r -= EVENT_RARITY_META[ev.rarity].weight;
    if (r <= 0) return ev;
  }
  return pool[pool.length - 1];
}

export function createPendingEvent(
  moveNumber: number,
  excludeLastId?: EventId
): PendingEventState {
  const winner = rollRandomEvent(excludeLastId);
  return {
    id: `evt_${moveNumber}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    moveNumber,
    winnerId: winner.id,
  };
}

function cloneBoardLocal(board: Board): Board {
  return board.map((row) => row.map((c) => (c ? { ...c } : null)));
}

function pickOne<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function addBuffInstance(
  state: GameState,
  buffs: GameState['buffs'],
  color: Color,
  defId: BuffId
) {
  const def = BUFF_CATALOG[defId];
  buffs[color].push({
    instanceId: `evb_${color}_${defId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    defId,
    ...(def.maxUses !== undefined ? { usesLeft: def.maxUses } : {}),
  });
  return state;
}

/**
 * Purely applies a resolved EventDef to GameState (board, buffs, activeEvent, history).
 * Caller runs `refreshCheckAndStatus` afterward so check/stalemate stay consistent.
 */
export function applyEventEffect(
  state: GameState,
  eventId: EventId,
  moveNumber: number
): { state: GameState; summary: string } {
  const def = EVENT_CATALOG[eventId];
  let board = cloneBoardLocal(state.board);
  const buffs: GameState['buffs'] = {
    w: [...state.buffs.w],
    b: [...state.buffs.b],
  };
  let pawnSprintActive = { ...state.pawnSprintActive };
  let rerollsLeft = { ...state.rerollsLeft };
  let castling = { ...state.castling };
  let enPassant = state.enPassant;
  let lastMove = state.lastMove;
  let sanctifiedSquares = state.sanctifiedSquares
    ? state.sanctifiedSquares.map((s) => ({ ...s }))
    : undefined;
  let activeEvent = state.activeEvent ?? null;
  let summary = `${def.icon} Event: ${def.name} — ${def.shortDesc}`;

  switch (eventId) {
    case 'pawn_march': {
      let count = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (p && p.type === 'p' && !p.canRetreat) {
            board[r][c] = { ...p, canRetreat: true };
            count++;
          }
        }
      }
      summary = `${def.icon} ${def.name}: ${count} Tốt được cấp khả năng đi lùi!`;
      break;
    }

    case 'double_sprint': {
      pawnSprintActive = { w: true, b: true };
      break;
    }

    case 'supply_reroll': {
      rerollsLeft = { w: rerollsLeft.w + 2, b: rerollsLeft.b + 2 };
      break;
    }

    case 'pawn_rebirth': {
      let spawned = 0;
      for (const color of ['w', 'b'] as Color[]) {
        const startRow = color === 'w' ? 6 : 1;
        const empties: number[] = [];
        for (let c = 0; c < 8; c++) {
          if (!board[startRow][c]) empties.push(c);
        }
        if (empties.length > 0) {
          const col = pickOne(empties);
          board[startRow][col] = {
            id: `evp_${color}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'p',
            color,
          };
          spawned++;
        }
      }
      summary = `${def.icon} ${def.name}: Đã hồi sinh ${spawned} quân Tốt!`;
      break;
    }

    case 'mutual_common_gift': {
      const wPick = getRandomBuffForTier('common', buffs.w);
      const bPick = getRandomBuffForTier('common', buffs.b);
      addBuffInstance(state, buffs, 'w', wPick.id);
      addBuffInstance(state, buffs, 'b', bPick.id);
      summary = `${def.icon} ${def.name}: Trắng nhận ${wPick.name}, Đen nhận ${bPick.name}!`;
      break;
    }

    case 'mutual_uncommon_gift': {
      const wPick = getRandomBuffForTier('uncommon', buffs.w);
      const bPick = getRandomBuffForTier('uncommon', buffs.b);
      addBuffInstance(state, buffs, 'w', wPick.id);
      addBuffInstance(state, buffs, 'b', bPick.id);
      summary = `${def.icon} ${def.name}: Trắng nhận ${wPick.name}, Đen nhận ${bPick.name}!`;
      break;
    }

    case 'mutual_freeze_center': {
      const centers: Pos[] = [
        { r: 3, c: 3 },
        { r: 3, c: 4 },
        { r: 4, c: 3 },
        { r: 4, c: 4 },
      ];
      let frozen = 0;
      for (const { r, c } of centers) {
        const p = board[r][c];
        if (p && p.type !== 'k') {
          board[r][c] = { ...p, frozenForTurns: Math.max(1, p.frozenForTurns ?? 0) };
          frozen++;
        }
      }
      summary =
        frozen > 0
          ? `${def.icon} ${def.name}: Đã đóng băng ${frozen} quân ở trung tâm!`
          : `${def.icon} ${def.name}: Trung tâm trống, không quân nào bị đóng băng!`;
      break;
    }

    case 'mutual_pawn_shield': {
      for (const color of ['w', 'b'] as Color[]) {
        if (!hasBuff(buffs[color], 'pawn_rally')) {
          addBuffInstance(state, buffs, color, 'pawn_rally');
        }
      }
      break;
    }

    case 'swap_wings': {
      const flipped = Array.from({ length: 8 }, () => Array(8).fill(null)) as Board;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          flipped[r][7 - c] = board[r][c];
        }
      }
      board = flipped;
      castling = { wK: false, wQ: false, bK: false, bQ: false };
      enPassant = null;
      if (lastMove) {
        lastMove = {
          from: { r: lastMove.from.r, c: 7 - lastMove.from.c },
          to: { r: lastMove.to.r, c: 7 - lastMove.to.c },
        };
      }
      if (sanctifiedSquares) {
        sanctifiedSquares = sanctifiedSquares.map((sq) => ({
          ...sq,
          c: 7 - sq.c,
        }));
      }
      break;
    }

    case 'no_capture_truce':
    case 'swift_winds': {
      activeEvent = {
        id: def.id,
        name: def.name,
        icon: def.icon,
        rarity: def.rarity,
        description: def.shortDesc,
        pliesLeft: def.durationPlies ?? 4,
      };
      break;
    }

    case 'knight_swap_all': {
      let swapped = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (!p) continue;
          if (p.type === 'n') {
            board[r][c] = { ...p, type: 'b' };
            swapped++;
          } else if (p.type === 'b') {
            board[r][c] = { ...p, type: 'n' };
            swapped++;
          }
        }
      }
      summary = `${def.icon} ${def.name}: ${swapped} quân Mã/Tượng đã đổi dạng!`;
      break;
    }

    case 'meteor_rain_pawns': {
      const wPawns: Pos[] = [];
      const bPawns: Pos[] = [];
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = board[r][c];
          if (p?.type === 'p') {
            if (p.color === 'w') wPawns.push({ r, c });
            else bPawns.push({ r, c });
          }
        }
      }
      if (wPawns.length > 0 && bPawns.length > 0) {
        const wp = pickOne(wPawns);
        const bp = pickOne(bPawns);
        board[wp.r][wp.c] = null;
        board[bp.r][bp.c] = null;
        summary = `${def.icon} ${def.name}: Đã phá hủy 1 Tốt của mỗi bên!`;
      } else {
        summary = `${def.icon} ${def.name}: Một bên đã hết Tốt nên cơn mưa đi chệch!`;
      }
      break;
    }

    case 'mutual_double_turn': {
      addBuffInstance(state, buffs, 'w', 'double_turn');
      addBuffInstance(state, buffs, 'b', 'double_turn');
      break;
    }

    case 'chaos_swap_pair': {
      let pairs = 0;
      for (const color of ['w', 'b'] as Color[]) {
        const candidates: Pos[] = [];
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (p && p.color === color && p.type !== 'k') {
              candidates.push({ r, c });
            }
          }
        }
        if (candidates.length >= 2) {
          const i = Math.floor(Math.random() * candidates.length);
          let j = Math.floor(Math.random() * (candidates.length - 1));
          if (j >= i) j += 1;
          const p1 = candidates[i];
          const p2 = candidates[j];
          const tmp = board[p1.r][p1.c];
          board[p1.r][p1.c] = board[p2.r][p2.c];
          board[p2.r][p2.c] = tmp;
          pairs++;
        }
      }
      summary = `${def.icon} ${def.name}: Đã hoán đổi ngẫu nhiên ${pairs} cặp quân!`;
      break;
    }
  }

  return {
    state: {
      ...state,
      board,
      buffs,
      pawnSprintActive,
      rerollsLeft,
      castling,
      enPassant,
      lastMove,
      sanctifiedSquares,
      activeEvent,
      pendingEvent: null,
      lastEventMoveNumber: moveNumber,
      eventHistory: [...(state.eventHistory ?? []), { moveNumber, eventId }],
      history: [
        ...state.history,
        {
          moveNumber: state.fullMoveNumber,
          color: state.turn,
          san: `[Event: ${def.name}]`,
          boardSnapshot: cloneBoardLocal(board),
          lastMove,
          buffUsed: { color: state.turn, buffName: `${def.icon} Event: ${def.name}` },
        },
      ],
    },
    summary,
  };
}
