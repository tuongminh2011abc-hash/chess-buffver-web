import { BUFF_CATALOG, hasBuff } from './buffs';
import { applyHeroHpToBoard, getBoardCols } from './heroEngine';
import type {
  Board,
  BuffId,
  Color,
  EventDef,
  EventId,
  GameState,
  GiftBox,
  PendingEventState,
  Pos,
} from './types';

export const EVENT_TRIGGER_INTERVAL = 15;

/**
 * Symmetric, balanced Event catalog (no rarity labels).
 * Every event affects both sides fairly so neither side gets an unfair edge.
 */
export const EVENT_CATALOG: Record<EventId, EventDef> = {
  pawn_march: {
    id: 'pawn_march',
    name: 'Lùi Quân Toàn Cục',
    icon: '↩️',
    shortDesc: 'Toàn bộ Tốt trên bàn cờ được đi lùi 1 ô',
    description:
      'Tất cả quân Tốt của cả Trắng và Đen trên bàn cờ đều nhận khả năng lùi thẳng 1 ô vĩnh viễn.',
  },
  double_sprint: {
    id: 'double_sprint',
    name: 'Thần Tốc Song Phương',
    icon: '⚡',
    shortDesc: 'Cả hai bên nhận 1 lượt Tốt đi 2 ô',
    description:
      'Cả Trắng và Đen đều được kích hoạt trạng thái Tốt Thần Tốc: lần tới mỗi bên có thể đẩy 1 Tốt ngoài hàng xuất phát tiến 2 ô.',
  },
  supply_reroll: {
    id: 'supply_reroll',
    name: 'Tiếp Tế Lượt Đổi',
    icon: '🎲',
    shortDesc: 'Cả hai bên nhận thêm +2 lượt đổi Buff',
    description:
      'Bổ sung ngay +2 lượt đổi (reroll) Buff cho cả Trắng và Đen.',
  },
  pawn_rebirth: {
    id: 'pawn_rebirth',
    name: 'Mầm Sống Hồi Sinh',
    icon: '🌱',
    shortDesc: 'Mỗi bên hồi sinh 1 Tốt ở hàng xuất phát',
    description:
      'Cả Trắng và Đen đều nhận 1 quân Tốt mới tại một ô trống ngẫu nhiên trên hàng xuất phát.',
  },
  mutual_common_gift: {
    id: 'mutual_common_gift',
    name: 'Kho Báu Trung Cấp',
    icon: '🎁',
    shortDesc: 'Xuất hiện 1 hộp quà Buff Trung cấp trên bàn cờ',
    description:
      'Thả 1 hộp quà Trung cấp vào ô trống trên bàn cờ. Ai đưa quân vào ăn hộp quà trước sẽ được chọn 1 Buff Trung cấp!',
  },
  mutual_uncommon_gift: {
    id: 'mutual_uncommon_gift',
    name: 'Kho Báu Tối Thượng',
    icon: '👑',
    shortDesc: 'Xuất hiện 1 hộp quà Buff Tối thượng (ngẫu nhiên)',
    description:
      'Thả 1 hộp quà Tối thượng vào ô trống trên bàn cờ. Ai ăn hộp quà trước sẽ nhận NGẪU NHIÊN 1 Buff Tối thượng (không được chọn)!',
  },
  mutual_freeze_center: {
    id: 'mutual_freeze_center',
    name: 'Sương Giá Trung Tâm',
    icon: '❄️',
    shortDesc: 'Đóng băng hàng 4 & 5 (trừ cột a và h)',
    description:
      'Tất cả quân cờ (trừ Vua) đang đứng trên hàng 4 và hàng 5 (trừ cột ngoài cùng a và h) bị đóng băng trong 1 lượt.',
  },
  mutual_pawn_shield: {
    id: 'mutual_pawn_shield',
    name: 'Đồng Tâm Chi Viện',
    icon: '🤝',
    shortDesc: 'Cả hai bên nhận nội tại Tốt Đồng Tâm',
    description:
      'Nếu chưa có, cả Trắng và Đen đều nhận nội tại Tốt Đồng Tâm (2 Tốt đứng ngang cạnh nhau miễn nhiễm bị Tốt địch ăn).',
  },
  swap_wings: {
    id: 'swap_wings',
    name: 'Đảo Cánh Gương',
    icon: '🪞',
    shortDesc: 'Lật đối xứng toàn bộ bàn cờ trái ↔ phải',
    description:
      'Toàn bộ bàn cờ bị lật gương theo chiều ngang. Quyền nhập thành bị hủy bỏ.',
  },
  no_capture_truce: {
    id: 'no_capture_truce',
    name: 'Hiệp Ước Đình Chiến',
    icon: '🕊️',
    shortDesc: 'Cấm ăn quân trong 3 nước mỗi bên',
    description:
      'Trong 6 nửa nước (3 nước mỗi bên) tiếp theo, cả hai bên không được ăn quân (trừ khi không còn nước nào khác).',
    durationPlies: 6,
  },
  swift_winds: {
    id: 'swift_winds',
    name: 'Áp Lực Trọng Trường',
    icon: '🌀',
    shortDesc: 'Quân trượt chỉ đi tối đa 3 ô (4 nước mỗi bên)',
    description:
      'Trong 8 nửa nước (4 nước mỗi bên) tiếp theo, Tượng, Xe và Hậu chỉ di chuyển được tối đa 3 ô mỗi nước.',
    durationPlies: 8,
  },
  knight_swap_all: {
    id: 'knight_swap_all',
    name: 'Hoán Đổi Kỵ Sĩ',
    icon: '🔁',
    shortDesc: 'Mọi quân Mã ↔ Tượng đổi loại cho nhau',
    description:
      'Tất cả quân Mã trên bàn cờ biến thành Tượng, và tất cả quân Tượng biến thành Mã cho cả hai bên.',
  },
  meteor_rain_pawns: {
    id: 'meteor_rain_pawns',
    name: 'Mưa Thiên Thạch',
    icon: '☄️',
    shortDesc: 'Thả thiên thạch ngẫu nhiên vào 4 ô (trừ Vua & Hậu)',
    description:
      'Chọn ngẫu nhiên 4 ô trên bàn cờ (bỏ qua ô có Vua và Hậu) để thả thiên thạch xuống. Quân đứng tại đó bị phá hủy; ô trống thì không trúng gì!',
  },
  mutual_double_turn: {
    id: 'mutual_double_turn',
    name: 'Thời Không Gia Tốc',
    icon: '⏩',
    shortDesc: 'Cả hai bên nhận 1 Buff Lượt Kép',
    description:
      'Cả Trắng và Đen đều được tặng ngay 1 Buff chủ động Lượt Kép (đi 2 nước liên tiếp, nước thứ 2 không ăn quân).',
  },
  chaos_swap_pair: {
    id: 'chaos_swap_pair',
    name: 'Hoán Vị Bí Ẩn',
    icon: '✨',
    shortDesc: 'Đổi chỗ 1 cặp quân ngẫu nhiên mỗi bên',
    description:
      'Trắng và Đen mỗi bên bị hoán đổi vị trí ngẫu nhiên giữa 2 quân cờ đồng minh (không tính Vua).',
  },
  expand_board_9x9: {
    id: 'expand_board_9x9',
    name: 'Mở Rộng Chiến Trường',
    icon: '📐',
    shortDesc: 'Mở rộng bàn cờ từ 8×8 lên 9×9',
    description:
      'Chiến trường phình to từ 8×8 lên 9×9: thêm 1 hàng trống ở chính giữa (giữ cân bằng cho 2 bên) và 1 cột mới bên phải (cột i)!',
  },
  mutual_fusion_gift: {
    id: 'mutual_fusion_gift',
    name: 'Dung Hợp Song Phương',
    icon: '🧬',
    shortDesc: 'Mỗi bên nhận 1 Buff Đặc biệt: Dung Hợp',
    description:
      'Cả Trắng và Đen đều nhận 1 Buff Đặc biệt (độc quyền Event) Dung Hợp: hợp thể 2 quân đồng minh khác loại (trừ Vua; Hậu chỉ ghép với Mã và cần hi sinh thêm 2 Tốt hoặc 1 quân nhẹ/nặng).',
  },
  cannon_siege: {
    id: 'cannon_siege',
    name: 'Pháo Đài 2×2',
    icon: '💣',
    shortDesc: 'Mỗi bên nhận 1 khẩu Pháo 3D (5 đạn, bắn mỗi 5 nước)',
    description:
      'Xuất hiện bàn cờ nhỏ 2×2 bên trái với khẩu Pháo cho cả hai đội (5 viên đạn). Cứ mỗi 5 nước của mỗi bên được bắn 1 phát chủ động (tốn lượt): tiêu diệt ngay 1 quân địch trên bàn (trừ Vua, Hậu, Xe và quân dung hợp) hoặc bắn vào ô trống / bất kỳ quân đồng minh nào (kể cả Vua, Hậu, Xe) để tạo hố cấm tương tự Thiên Phạt tồn tại 3 nước mỗi bên (6 nửa nước). Đến lượt 5 không bắn sẽ mất lượt bắn đó (không mất đạn), chờ 5 nước sau. Bắn hết 5 đạn pháo tự vỡ!',
  },
  hero_gift_box: {
    id: 'hero_gift_box',
    name: 'Hộp Quà Anh Hùng',
    icon: '🎁',
    shortDesc: 'Cấp máu toàn bàn, mở thêm 4 hàng giữa & thả 10 hộp quà Anh Hùng',
    description:
      'Mọi quân cờ trên bàn được cấp máu (Vua 150, Hậu 70, Xe 50, Mã/Tượng 30, Tốt 15). Mở thêm 4 hàng trống ở giữa bàn cờ và rải 10 hộp quà Anh Hùng ở 2 hàng chính giữa. Quân giữ hộp mất 2 máu khi đi, 1 máu khi đứng yên. Giữ đủ 4 hộp quà còn sống sẽ hi sinh 4 quân cầm quà để hồi sinh Anh Hùng (100 máu, 100 năng lượng, +5 NL/nước) ở ô trống an toàn bất kỳ!',
  },
};

export const ALL_EVENTS: EventDef[] = Object.values(EVENT_CATALOG);

export function getEventDef(id: EventId): EventDef {
  return EVENT_CATALOG[id];
}

export function rollRandomEvent(
  excludeIds: EventId[] | EventId = [],
  boardSize = 8
): EventDef | null {
  const excluded = new Set(Array.isArray(excludeIds) ? excludeIds : [excludeIds]);
  let pool = ALL_EVENTS.filter((e) => !excluded.has(e.id));
  if (boardSize >= 9) {
    pool = pool.filter((e) => e.id !== 'expand_board_9x9');
  }
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function createPendingEvent(
  moveNumber: number,
  excludeIds: EventId[] | EventId = [],
  boardSize = 8
): PendingEventState | null {
  const winner = rollRandomEvent(excludeIds, boardSize);
  if (!winner) return null;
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
}

function pickGiftBoxSquare(
  board: Board,
  existing: GiftBox[],
  isControlled?: (board: Board, pos: Pos) => boolean
): Pos | null {
  const size = board.length;
  const cols = getBoardCols(board);
  const occupiedGift = new Set(existing.map((g) => `${g.r},${g.c}`));

  // Build row priority bands:
  // - Standard 8x8: center 2 rows [3, 4], then [2, 5], [1, 6], [0, 7]
  // - Expanded 9x9: exact center row [4], then [3, 5], [2, 6], [1, 7], [0, 8]
  const rowBands: number[][] = [];
  if (size % 2 === 1) {
    const mid = Math.floor(size / 2);
    rowBands.push([mid]);
    for (let d = 1; mid - d >= 0 || mid + d < size; d++) {
      const band: number[] = [];
      if (mid - d >= 0) band.push(mid - d);
      if (mid + d < size) band.push(mid + d);
      rowBands.push(band);
    }
  } else {
    const low = size / 2 - 1;
    const high = size / 2;
    rowBands.push([low, high]);
    for (let d = 1; low - d >= 0 || high + d < size; d++) {
      const band: number[] = [];
      if (low - d >= 0) band.push(low - d);
      if (high + d < size) band.push(high + d);
      rowBands.push(band);
    }
  }

  // Pass 1: empty AND not controlled by either side (center rows first, then outward)
  if (isControlled) {
    for (const band of rowBands) {
      const safe: Pos[] = [];
      for (const r of band) {
        for (let c = 0; c < cols; c++) {
          if (board[r][c] || occupiedGift.has(`${r},${c}`)) continue;
          if (!isControlled(board, { r, c })) {
            safe.push({ r, c });
          }
        }
      }
      if (safe.length > 0) return pickOne(safe);
    }
  }

  // Pass 2: fallback to empty squares (still preferring center rows first)
  for (const band of rowBands) {
    const empties: Pos[] = [];
    for (const r of band) {
      for (let c = 0; c < cols; c++) {
        if (!board[r][c] && !occupiedGift.has(`${r},${c}`)) {
          empties.push({ r, c });
        }
      }
    }
    if (empties.length > 0) return pickOne(empties);
  }
  return null;
}

function posToAlg(pos: Pos, size: number): string {
  const files = 'abcdefghi';
  return `${files[pos.c] ?? '?'}${size - pos.r}`;
}

/**
 * Purely applies a resolved EventDef to GameState.
 * Caller runs `refreshCheckAndStatus` afterward so check/stalemate stay consistent.
 */
export function applyEventEffect(
  state: GameState,
  eventId: EventId,
  moveNumber: number,
  isControlled?: (board: Board, pos: Pos) => boolean
): { state: GameState; summary: string } {
  const def = EVENT_CATALOG[eventId];
  let board = cloneBoardLocal(state.board);
  let size = board.length;
  let cols = getBoardCols(board);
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
  let burningZones = state.burningZones
    ? state.burningZones.map((z) => ({ ...z }))
    : undefined;
  let giftBoxes: GiftBox[] = state.giftBoxes
    ? state.giftBoxes.map((g) => ({ ...g }))
    : [];
  let activeEvent = state.activeEvent ?? null;
  let lastBoardExpandAt = state.lastBoardExpandAt ?? null;
  let lastMeteorRain: GameState['lastMeteorRain'] = null;
  let lastUltimateAnim: GameState['lastUltimateAnim'] = state.lastUltimateAnim ?? null;
  let summary = `${def.icon} Event: ${def.name} — ${def.shortDesc}`;

  switch (eventId) {
    case 'pawn_march': {
      let count = 0;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < cols; c++) {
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
        const startRow = color === 'w' ? size - 2 : 1;
        const empties: number[] = [];
        for (let c = 0; c < cols; c++) {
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
      const sq = pickGiftBoxSquare(board, giftBoxes, isControlled);
      if (sq) {
        giftBoxes.push({
          id: `gift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          r: sq.r,
          c: sq.c,
          tier: 'uncommon',
        });
        summary = `${def.icon} ${def.name}: Hộp quà Trung cấp xuất hiện tại ${posToAlg(sq, size)}!`;
      } else {
        summary = `${def.icon} ${def.name}: Bàn cờ đã kín, không thể thả hộp quà!`;
      }
      break;
    }

    case 'mutual_uncommon_gift': {
      const sq = pickGiftBoxSquare(board, giftBoxes, isControlled);
      if (sq) {
        giftBoxes.push({
          id: `gift_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          r: sq.r,
          c: sq.c,
          tier: 'ultimate',
        });
        summary = `${def.icon} ${def.name}: Hộp quà Tối thượng (ngẫu nhiên) xuất hiện tại ${posToAlg(sq, size)}!`;
      } else {
        summary = `${def.icon} ${def.name}: Bàn cờ đã kín, không thể thả hộp quà!`;
      }
      break;
    }

    case 'mutual_freeze_center': {
      // Ranks 4 & 5 (on 8x8: r=4, r=3; on 9x9: r=5, r=4), excluding files a (0) and h/last (size-1)
      const rank4Row = size - 4;
      const rank5Row = size - 5;
      let frozen = 0;
      for (const r of [rank5Row, rank4Row]) {
        if (r < 0 || r >= size) continue;
        for (let c = 1; c < cols - 1; c++) {
          const p = board[r][c];
          if (p && p.type !== 'k') {
            board[r][c] = { ...p, frozenForTurns: Math.max(1, p.frozenForTurns ?? 0) };
            frozen++;
          }
        }
      }
      summary =
        frozen > 0
          ? `${def.icon} ${def.name}: Đã đóng băng ${frozen} quân trên dãy 4 & 5 (trừ cột biên)!`
          : `${def.icon} ${def.name}: Không có quân nào trên dãy 4 & 5 (trừ cột biên)!`;
      break;
    }

    case 'mutual_pawn_shield': {
      for (const color of ['w', 'b'] as Color[]) {
        if (!hasBuff(buffs[color], 'pawn_rally')) {
          addBuffInstance(buffs, color, 'pawn_rally');
        }
      }
      break;
    }

    case 'swap_wings': {
      const flipped = Array.from({ length: size }, () => Array(cols).fill(null)) as Board;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < cols; c++) {
          flipped[r][cols - 1 - c] = board[r][c];
        }
      }
      board = flipped;
      castling = { wK: false, wQ: false, bK: false, bQ: false };
      enPassant = null;
      if (lastMove) {
        lastMove = {
          from: { r: lastMove.from.r, c: cols - 1 - lastMove.from.c },
          to: { r: lastMove.to.r, c: cols - 1 - lastMove.to.c },
        };
      }
      if (sanctifiedSquares) {
        sanctifiedSquares = sanctifiedSquares.map((sq) => ({
          ...sq,
          c: cols - 1 - sq.c,
        }));
      }
      if (burningZones) {
        burningZones = burningZones.map((z) => ({
          ...z,
          c: cols - 1 - z.c,
        }));
      }
      giftBoxes = giftBoxes.map((g) => ({
        ...g,
        c: cols - 1 - g.c,
      }));
      break;
    }

    case 'no_capture_truce':
    case 'swift_winds': {
      activeEvent = {
        id: def.id,
        name: def.name,
        icon: def.icon,
        description: def.shortDesc,
        pliesLeft: def.durationPlies ?? (eventId === 'no_capture_truce' ? 6 : 8),
      };
      break;
    }

    case 'knight_swap_all': {
      let swapped = 0;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < cols; c++) {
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
      const eligible: Pos[] = [];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < cols; c++) {
          const p = board[r][c];
          if (p && (p.type === 'k' || p.type === 'q')) continue;
          if (p?.fusionTypes?.includes('q') || p?.fusionTypes?.includes('k')) continue;
          eligible.push({ r, c });
        }
      }
      // Shuffle & take 4 random squares (may be empty = miss)
      for (let i = eligible.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
      }
      const hits = eligible.slice(0, Math.min(4, eligible.length));
      const destroyed: string[] = [];
      for (const h of hits) {
        const p = board[h.r][h.c];
        if (p) {
          destroyed.push(posToAlg(h, size));
          board[h.r][h.c] = null;
        }
      }
      lastMeteorRain = {
        id: `rain_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        targets: hits,
      };
      lastUltimateAnim = {
        id: `rain_vfx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'meteor_rain',
        color: state.turn,
        meteorRain: { targets: hits },
      };
      const hitLabels = hits.map((h) => posToAlg(h, size)).join(', ');
      summary =
        destroyed.length > 0
          ? `${def.icon} ${def.name}: Rơi tại [${hitLabels}] — phá hủy ${destroyed.length} quân (${destroyed.join(', ')})!`
          : `${def.icon} ${def.name}: Rơi tại [${hitLabels}] — may mắn không trúng quân nào!`;
      break;
    }

    case 'mutual_double_turn': {
      addBuffInstance(buffs, 'w', 'double_turn');
      addBuffInstance(buffs, 'b', 'double_turn');
      break;
    }

    case 'chaos_swap_pair': {
      let pairs = 0;
      for (const color of ['w', 'b'] as Color[]) {
        const candidates: Pos[] = [];
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < cols; c++) {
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

    case 'expand_board_9x9': {
      if (size < 9) {
        const splitRow = Math.floor(size / 2); // 4 on 8x8: symmetric between Black & White halves
        const newSize = 9;
        const expanded: Board = Array.from({ length: newSize }, () =>
          Array(newSize).fill(null)
        );
        for (let r = 0; r < size; r++) {
          const dstR = r >= splitRow ? r + 1 : r;
          for (let c = 0; c < size; c++) {
            expanded[dstR][c] = board[r][c];
          }
        }
        const shiftR = (r: number) => (r >= splitRow ? r + 1 : r);
        board = expanded;
        size = newSize;
        cols = newSize;
        if (enPassant) {
          enPassant = { r: shiftR(enPassant.r), c: enPassant.c };
        }
        if (lastMove) {
          lastMove = {
            from: { r: shiftR(lastMove.from.r), c: lastMove.from.c },
            to: { r: shiftR(lastMove.to.r), c: lastMove.to.c },
          };
        }
        if (sanctifiedSquares) {
          sanctifiedSquares = sanctifiedSquares.map((sq) => ({
            ...sq,
            r: shiftR(sq.r),
          }));
        }
        if (burningZones) {
          burningZones = burningZones.map((z) => ({
            ...z,
            r: shiftR(z.r),
          }));
        }
        giftBoxes = giftBoxes.map((g) => ({
          ...g,
          r: shiftR(g.r),
        }));
        lastBoardExpandAt = Date.now();
        summary = `${def.icon} ${def.name}: Bàn cờ đã mở rộng lên 9×9 (thêm hàng giữa & cột i)!`;
      }
      break;
    }

    case 'mutual_fusion_gift': {
      addBuffInstance(buffs, 'w', 'piece_fusion');
      addBuffInstance(buffs, 'b', 'piece_fusion');
      summary = `${def.icon} ${def.name}: Cả hai bên nhận 1 Buff Đặc biệt — Dung Hợp!`;
      break;
    }

    case 'cannon_siege': {
      summary = `${def.icon} ${def.name}: Hai khẩu Pháo 3D đã xuất kích bên trái bàn cờ (5 đạn, mỗi 5 nước bắn 1 lần)!`;
      break;
    }

    case 'hero_gift_box': {
      const oldRows = board.length;
      const cols = getBoardCols(board);
      const splitRow = Math.floor(oldRows / 2);
      const extraRows = 4;
      const newRows = oldRows + extraRows;
      const expanded: Board = Array.from({ length: newRows }, () =>
        Array(cols).fill(null)
      );
      for (let r = 0; r < oldRows; r++) {
        const dstR = r >= splitRow ? r + extraRows : r;
        for (let c = 0; c < cols; c++) {
          expanded[dstR][c] = board[r][c];
        }
      }
      const shiftR = (r: number) => (r >= splitRow ? r + extraRows : r);
      board = applyHeroHpToBoard(expanded);
      if (enPassant) enPassant = { r: shiftR(enPassant.r), c: enPassant.c };
      if (lastMove) {
        lastMove = {
          from: { r: shiftR(lastMove.from.r), c: lastMove.from.c },
          to: { r: shiftR(lastMove.to.r), c: lastMove.to.c },
        };
      }
      if (sanctifiedSquares) {
        sanctifiedSquares = sanctifiedSquares.map((sq) => ({ ...sq, r: shiftR(sq.r) }));
      }
      if (burningZones) {
        burningZones = burningZones.map((z) => ({ ...z, r: shiftR(z.r) }));
      }
      size = newRows;
      giftBoxes = giftBoxes.map((g) => ({ ...g, r: shiftR(g.r) }));

      // Place 10 Hero Gift Boxes in the middle 2 rows of the 4 newly added empty rows
      const midRow1 = splitRow + 1;
      const midRow2 = splitRow + 2;
      const colsRow1 =
        cols === 8
          ? [0, 2, 3, 5, 7]
          : Array.from({ length: 5 }, (_, i) => Math.min(cols - 1, Math.floor((i * cols) / 5 + cols / 10)));
      const colsRow2 =
        cols === 8
          ? [0, 2, 4, 5, 7]
          : Array.from({ length: 5 }, (_, i) => Math.min(cols - 1, Math.floor((i * cols) / 5 + cols / 10)));
      for (let i = 0; i < colsRow1.length; i++) {
        giftBoxes.push({
          id: `hero_gift_${Date.now()}_1_${i}`,
          r: midRow1,
          c: colsRow1[i],
          tier: 'hero',
        });
      }
      for (let i = 0; i < colsRow2.length; i++) {
        giftBoxes.push({
          id: `hero_gift_${Date.now()}_2_${i}`,
          r: midRow2,
          c: colsRow2[i],
          tier: 'hero',
        });
      }
      lastBoardExpandAt = Date.now();
      summary = `${def.icon} ${def.name}: Cấp máu toàn bàn, thêm 4 hàng giữa & rải 10 hộp quà Anh Hùng!`;
      break;
    }
  }

  const nextCannonState =
    eventId === 'cannon_siege'
      ? {
          w: { ammoLeft: 5, broken: false, cooldownMoves: 0, readyThisTurn: false },
          b: { ammoLeft: 5, broken: false, cooldownMoves: 0, readyThisTurn: false },
        }
      : state.cannonState;

  return {
    state: {
      ...state,
      board,
      boardSize: size,
      buffs,
      cannonState: nextCannonState,
      pawnSprintActive,
      rerollsLeft,
      castling,
      enPassant,
      lastMove,
      sanctifiedSquares,
      burningZones,
      giftBoxes,
      activeEvent,
      lastBoardExpandAt,
      lastMeteorRain,
      lastUltimateAnim,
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
