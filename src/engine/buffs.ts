import type {
  BuffDef,
  BuffId,
  BuffInstance,
  BuffTier,
  CaptureRequirements,
  GameSettings,
  PieceType,
} from './types';

export const TIER_LIMITS: Record<BuffTier, number> = {
  common: 5,
  uncommon: 3,
  rare: 2,
  ultimate: 1,
};

export function emptyCaptureReq(): CaptureRequirements {
  return { p: 0, n: 0, b: 0, r: 0, q: 0 };
}

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  tierConfig: {
    common: { enabled: true, max: 5, requirements: { p: 1, n: 0, b: 0, r: 0, q: 0 } },
    uncommon: { enabled: true, max: 3, requirements: { p: 0, n: 1, b: 0, r: 0, q: 0 } },
    rare: { enabled: true, max: 2, requirements: { p: 0, n: 0, b: 0, r: 1, q: 0 } },
    ultimate: { enabled: true, max: 1, requirements: { p: 0, n: 0, b: 0, r: 0, q: 1 } },
  },
  maxRerolls: 3,
};

export const TIER_LABELS: Record<BuffTier, string> = {
  common: 'Sơ cấp',
  uncommon: 'Trung cấp',
  rare: 'Cao cấp',
  ultimate: 'Tối thượng',
};

export const TIER_SOURCE_LABEL: Record<BuffTier, string> = {
  common: 'Ăn Tốt',
  uncommon: 'Ăn Mã / Tượng',
  rare: 'Ăn Xe',
  ultimate: 'Ăn Hậu',
};

export const BUFF_CATALOG: Record<BuffId, BuffDef> = {
  // === SƠ CẤP (Common - max 5) ===
  pawn_sprint: {
    id: 'pawn_sprint',
    name: 'Tốt Thần Tốc',
    tier: 'common',
    kind: 'passive',
    shortDesc: 'Tốt đi 2 ô bất kỳ lúc nào',
    description: 'Nội tại: Mọi quân Tốt của bạn luôn có thể tiến 2 ô về phía trước nếu đường trống.',
    icon: '⚡',
  },
  pawn_retreat: {
    id: 'pawn_retreat',
    name: 'Tốt Lùi Bước',
    tier: 'common',
    kind: 'passive',
    shortDesc: 'Tốt có thể đi lùi 1 ô thẳng',
    description: 'Nội tại: Quân Tốt của bạn có thể đi lùi thẳng 1 ô vào ô trống để né đòn hoặc giữ thế.',
    icon: '↩️',
  },
  pawn_sidestep: {
    id: 'pawn_sidestep',
    name: 'Bước Nhảy Tốt',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Dịch 1 Tốt sang trái/phải (Free)',
    description: 'Chủ động (Không mất lượt): Chọn 1 quân Tốt và dịch chuyển sang ô trống ngay bên trái hoặc phải.',
    icon: '↔️',
  },
  pawn_forward_capture: {
    id: 'pawn_forward_capture',
    name: 'Tốt Xung Phong',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Lượt này Tốt ăn thẳng 1 ô (Free)',
    description: 'Chủ động (Không mất lượt): Kích hoạt để trong lượt này mọi quân Tốt có thể ăn thẳng 1 ô phía trước.',
    icon: '🗡️',
  },
  pawn_revive: {
    id: 'pawn_revive',
    name: 'Hồi Sinh Tốt',
    tier: 'common',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Triệu hồi 1 Tốt ở hàng xuất phát',
    description: 'Chủ động (Tốn lượt): Đặt 1 quân Tốt mới vào bất kỳ ô trống nào trên hàng xuất phát (hàng 2/7).',
    icon: '🌱',
  },

  // === TRUNG CẤP (Uncommon - max 3) ===
  knight_step: {
    id: 'knight_step',
    name: 'Mã Cận Chiến',
    tier: 'uncommon',
    kind: 'passive',
    shortDesc: 'Mã đi thêm 1 ô thẳng (không ăn)',
    description: 'Nội tại: Ngoài nước đi chữ L, quân Mã có thể đi 1 ô ngang hoặc dọc vào ô trống.',
    icon: '🐎',
  },
  bishop_pierce: {
    id: 'bishop_pierce',
    name: 'Tượng Bóng Tối',
    tier: 'uncommon',
    kind: 'passive',
    shortDesc: 'Tượng đi xuyên 1 quân Tốt',
    description: 'Nội tại: Quân Tượng có thể bay xuyên qua tối đa 1 quân Tốt (bất kể màu) trên đường chéo.',
    icon: '🔮',
  },
  swap_allies: {
    id: 'swap_allies',
    name: 'Hoán Đổi Vị Trí',
    tier: 'uncommon',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Đổi chỗ 2 quân đồng minh',
    description: 'Chủ động (Tốn lượt): Chọn 2 quân của bạn trên bàn cờ để hoán đổi vị trí cho nhau.',
    icon: '🔄',
  },
  freeze_enemy: {
    id: 'freeze_enemy',
    name: 'Đóng Băng',
    tier: 'uncommon',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Khóa 1 quân địch 1 lượt (Free)',
    description: 'Chủ động (Không mất lượt): Chọn 1 quân địch (trừ Vua). Quân đó bị đóng băng ở lượt kế tiếp.',
    icon: '❄️',
  },

  // === CAO CẤP (Rare - max 2) ===
  rook_pierce: {
    id: 'rook_pierce',
    name: 'Xe Xuyên Phá',
    tier: 'rare',
    kind: 'passive',
    shortDesc: 'Xe đi xuyên 1 Tốt đồng minh',
    description: 'Nội tại: Quân Xe có thể đi xuyên qua tối đa 1 quân Tốt đồng minh trên hàng hoặc cột.',
    icon: '🏰',
  },
  rook_armor: {
    id: 'rook_armor',
    name: 'Xe Bọc Thép',
    tier: 'rare',
    kind: 'passive',
    shortDesc: 'Xe miễn nhiễm bị Tốt ăn',
    description: 'Nội tại: Quân Tốt của đối phương không thể ăn được quân Xe của bạn.',
    icon: '🛡️',
  },
  rook_snipe: {
    id: 'rook_snipe',
    name: 'Bắn Tỉa',
    tier: 'rare',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Xe bắn hạ Tốt/Mã/Tượng trong tầm',
    description: 'Chủ động (Tốn lượt): Xe tiêu diệt từ xa 1 Tốt, Mã hoặc Tượng địch trong tầm chiếu mà không cần di chuyển.',
    icon: '🎯',
  },
  double_turn: {
    id: 'double_turn',
    name: 'Lượt Kép',
    tier: 'rare',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Đi 2 nước liên tiếp (Free)',
    description: 'Chủ động (Không mất lượt): Sau nước đi này, bạn được đi thêm 1 nước nữa (nước thứ 2 không được ăn quân).',
    icon: '⏩',
  },

  // === TỐI THƯỢNG (Ultimate - max 1) ===
  queen_immortal: {
    id: 'queen_immortal',
    name: 'Hậu Bất Tử',
    tier: 'ultimate',
    kind: 'passive',
    shortDesc: 'Hậu thoát chết 1 lần khi bị ăn',
    description: 'Nội tại (1 lần): Khi Hậu bị ăn, Hậu tự dịch chuyển về ô trống gần Vua/hàng đầu và tiêu hao buff này.',
    icon: '🛡️',
  },
  queen_frenzy: {
    id: 'queen_frenzy',
    name: 'Hậu Truy Kích',
    tier: 'ultimate',
    kind: 'passive',
    shortDesc: 'Hậu ăn quân xong được đi thêm 1 nước',
    description: 'Nội tại: Mỗi khi Hậu ăn được quân địch, bạn được đi thêm 1 nước ngay sau đó (không ăn quân ở nước thêm).',
    icon: '🔥',
  },
  meteor_strike: {
    id: 'meteor_strike',
    name: 'Thiên Thạch',
    tier: 'ultimate',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Tiêu diệt 1 quân địch bất kỳ',
    description: 'Chủ động (Tốn lượt): Phá hủy ngay lập tức 1 quân địch bất kỳ trên bàn cờ (trừ Vua).',
    icon: '☄️',
  },
  instant_promote: {
    id: 'instant_promote',
    name: 'Phong Hậu Tức Thì',
    tier: 'ultimate',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Biến 1 Tốt thành Hậu ngay',
    description: 'Chủ động (Tốn lượt): Chọn 1 quân Tốt bất kỳ của bạn để thăng cấp thành Hậu ngay tại chỗ.',
    icon: '👑',
  },
};

export function getTierForCapturedPiece(type: PieceType): BuffTier | null {
  switch (type) {
    case 'p':
      return 'common';
    case 'n':
    case 'b':
      return 'uncommon';
    case 'r':
      return 'rare';
    case 'q':
      return 'ultimate';
    case 'k':
      return null;
  }
}

export function getRandomBuffForTier(tier: BuffTier, existing: BuffInstance[]): BuffDef {
  const pool = Object.values(BUFF_CATALOG).filter((b) => b.tier === tier);
  const ownedIds = new Set(existing.map((b) => b.defId));
  const unowned = pool.filter((b) => !ownedIds.has(b.id));
  const candidates = unowned.length > 0 ? unowned : pool;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function getThreeRandomBuffsForTier(
  tier: BuffTier,
  ownedBuffs: BuffInstance[] = [],
  excludeIds: BuffId[] = []
): BuffDef[] {
  const ownedIds = new Set(ownedBuffs.map((b) => b.defId));
  const eligible = Object.values(BUFF_CATALOG).filter(
    (b) => b.tier === tier && !ownedIds.has(b.id)
  );
  const notInPrevDraft = eligible.filter((b) => !excludeIds.includes(b.id));
  const shuffle = (arr: BuffDef[]) => [...arr].sort(() => Math.random() - 0.5);

  const chosen: BuffDef[] = [];
  for (const b of shuffle(notInPrevDraft)) {
    if (chosen.length < 3) chosen.push(b);
  }
  if (chosen.length < 3) {
    for (const b of shuffle(eligible)) {
      if (chosen.length < 3 && !chosen.some((c) => c.id === b.id)) {
        chosen.push(b);
      }
    }
  }
  return chosen;
}

export function hasBuff(buffs: BuffInstance[], id: BuffId): boolean {
  return buffs.some((b) => b.defId === id);
}
