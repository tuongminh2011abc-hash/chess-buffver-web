import type {
  BuffDef,
  BuffId,
  BuffInstance,
  BuffTier,
  BuffTierConfig,
  CaptureConditionGroup,
  CapturePieceKey,
  CaptureRequirements,
  GameSettings,
  PieceType,
} from './types';

export const CAPTURE_TIERS: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate'];

export const TIER_LIMITS: Record<BuffTier, number> = {
  common: 5,
  uncommon: 3,
  rare: 2,
  ultimate: 1,
  special: 10,
};

export function emptyCaptureReq(): CaptureRequirements {
  return { p: 0, n: 0, b: 0, r: 0, q: 0 };
}

export function getTierConditionGroups(cfg: BuffTierConfig): CaptureConditionGroup[] {
  if (cfg.conditionGroups && cfg.conditionGroups.length > 0) {
    return cfg.conditionGroups;
  }
  const keys: CapturePieceKey[] = ['p', 'n', 'b', 'r', 'q'];
  const activeKeys = keys.filter((k) => cfg.requirements[k] > 0);
  if (activeKeys.length === 0) return [];
  if (cfg.mode === 'or') {
    const count = Math.max(1, ...activeKeys.map((k) => cfg.requirements[k]));
    return [{ pieces: activeKeys, count }];
  }
  return activeKeys.map((k) => ({ pieces: [k], count: cfg.requirements[k] }));
}

export function getEffectiveTierConditionGroups(
  cfg: BuffTierConfig,
  kingCaptured: boolean
): CaptureConditionGroup[] {
  const base = getTierConditionGroups(cfg);
  if (!kingCaptured || !cfg.enabled || cfg.max <= 0 || base.length === 0) {
    return base;
  }
  const cloned = base.map((g) => ({ pieces: [...g.pieces], count: g.count }));
  const pawnOnlyGroup = cloned.find((g) => g.pieces.length === 1 && g.pieces[0] === 'p');
  if (pawnOnlyGroup) {
    pawnOnlyGroup.count += 1;
  } else {
    cloned.push({ pieces: ['p'], count: 1 });
  }
  return cloned;
}

export const STANDARD_GAME_SETTINGS: GameSettings = {
  mode: 'standard',
  maxRerolls: 3,
  tierConfig: {
    common: {
      enabled: true,
      max: 3,
      requirements: { p: 2, n: 0, b: 0, r: 0, q: 0 },
      conditionGroups: [{ pieces: ['p'], count: 2 }],
    },
    uncommon: {
      enabled: true,
      max: 2,
      requirements: { p: 2, n: 1, b: 1, r: 0, q: 0 },
      conditionGroups: [
        { pieces: ['p'], count: 2 },
        { pieces: ['n', 'b'], count: 1 },
      ],
    },
    rare: {
      enabled: true,
      max: 2,
      requirements: { p: 0, n: 1, b: 1, r: 1, q: 0 },
      conditionGroups: [
        { pieces: ['n', 'b'], count: 1 },
        { pieces: ['r'], count: 1 },
      ],
    },
    ultimate: {
      enabled: true,
      max: 1,
      requirements: { p: 2, n: 1, b: 1, r: 0, q: 1 },
      conditionGroups: [
        { pieces: ['q'], count: 1 },
        { pieces: ['p'], count: 2 },
        { pieces: ['n', 'b'], count: 1 },
      ],
    },
    special: {
      enabled: false,
      max: 0,
      requirements: emptyCaptureReq(),
      conditionGroups: [],
    },
  },
};

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  mode: 'custom',
  tierConfig: {
    common: {
      enabled: true,
      max: 5,
      requirements: { p: 1, n: 0, b: 0, r: 0, q: 0 },
      conditionGroups: [{ pieces: ['p'], count: 1 }],
    },
    uncommon: {
      enabled: true,
      max: 3,
      requirements: { p: 0, n: 1, b: 0, r: 0, q: 0 },
      conditionGroups: [{ pieces: ['n'], count: 1 }],
    },
    rare: {
      enabled: true,
      max: 2,
      requirements: { p: 0, n: 0, b: 0, r: 1, q: 0 },
      conditionGroups: [{ pieces: ['r'], count: 1 }],
    },
    ultimate: {
      enabled: true,
      max: 1,
      requirements: { p: 0, n: 0, b: 0, r: 0, q: 1 },
      conditionGroups: [{ pieces: ['q'], count: 1 }],
    },
    special: {
      enabled: false,
      max: 0,
      requirements: emptyCaptureReq(),
      conditionGroups: [],
    },
  },
  maxRerolls: 3,
};

export const TIER_LABELS: Record<BuffTier, string> = {
  common: 'Sơ cấp',
  uncommon: 'Trung cấp',
  rare: 'Cao cấp',
  ultimate: 'Tối thượng',
  special: 'Đặc biệt',
};

export const TIER_SOURCE_LABEL: Record<BuffTier, string> = {
  common: 'Ăn Tốt',
  uncommon: 'Ăn Mã / Tượng',
  rare: 'Ăn Xe',
  ultimate: 'Ăn Hậu',
  special: 'Độc quyền Event',
};

export const BUFF_CATALOG: Record<BuffId, BuffDef> = {
  // === SƠ CẤP (Common) ===
  pawn_sprint: {
    id: 'pawn_sprint',
    name: 'Tốt Thần Tốc',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Kích hoạt 1 lần: Tốt ngoài hàng 2 đi 2 ô',
    description: 'Chủ động (Không mất lượt): Kích hoạt để cho phép 1 quân Tốt bất kỳ (không ở hàng xuất phát 2/7) tiến 2 ô đúng 1 lần. Buff mất sau khi thực hiện nước đi 2 ô đó.',
    icon: '⚡',
  },
  pawn_retreat: {
    id: 'pawn_retreat',
    name: 'Tốt Lùi Bước',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Chọn 2 Tốt để lùi 1 ô vĩnh viễn',
    description: 'Chủ động (Không mất lượt): Chọn tối đa 2 quân Tốt của bạn trên bàn cờ để cấp khả năng đi lùi thẳng 1 ô vĩnh viễn cho chúng.',
    icon: '↩️',
  },
  pawn_sidestep: {
    id: 'pawn_sidestep',
    name: 'Bước Nhảy Tốt',
    tier: 'common',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Dịch 1 Tốt sang trái/phải (Tốn lượt)',
    description: 'Chủ động (Tốn lượt): Chọn 1 quân Tốt và dịch chuyển sang ô trống ngay bên trái hoặc phải.',
    icon: '↔️',
  },
  pawn_forward_capture: {
    id: 'pawn_forward_capture',
    name: 'Tốt Xung Phong',
    tier: 'common',
    kind: 'active',
    costsTurn: true,
    shortDesc: '1 Tốt ăn thẳng 1 ô (Tốn lượt, 1 lần)',
    description: 'Chủ động (Tốn lượt): Chọn 1 quân Tốt có quân địch ngay phía trước để ăn thẳng 1 ô. Buff tự mất sau khi ăn.',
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
  rook_armor: {
    id: 'rook_armor',
    name: 'Xe Bọc Thép',
    tier: 'common',
    kind: 'passive',
    shortDesc: 'Xe miễn nhiễm bị Tốt ăn',
    description: 'Nội tại: Quân Tốt của đối phương không thể ăn được quân Xe của bạn.',
    detailNotes: 'Chỉ chặn đòn ăn từ Tốt địch (kể cả Tốt Xung Phong). Các quân khác như Mã, Tượng, Xe, Hậu, Vua vẫn ăn Xe của bạn bình thường.',
    icon: '🛡️',
  },

  // === TRUNG CẤP (Uncommon) ===
  knight_step: {
    id: 'knight_step',
    name: 'Mã Cận Chiến',
    tier: 'uncommon',
    kind: 'passive',
    maxUses: 2,
    shortDesc: 'Mã đi thêm 1 ô thẳng (tối đa 2 lần)',
    description: 'Nội tại (2 lần): Ngoài nước đi chữ L, quân Mã có thể đi 1 ô ngang hoặc dọc vào ô trống (không ăn quân). Dùng tối đa 2 lần.',
    icon: '🐎',
  },
  bishop_pierce: {
    id: 'bishop_pierce',
    name: 'Tượng Bóng Tối',
    tier: 'uncommon',
    kind: 'passive',
    maxUses: 2,
    shortDesc: 'Tượng đi xuyên/ăn xuyên 1 quân mình (2 lần)',
    description: 'Nội tại (2 lần): Quân Tượng có thể bay xuyên qua tối đa 1 quân đồng minh trên đường chéo. Mỗi lần đi xuyên hoặc ăn xuyên qua quân mình đều trừ 1 lần dùng.',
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
    costsTurn: true,
    shortDesc: 'Khóa 1 quân địch 1 lượt (Tốn lượt)',
    description: 'Chủ động (Tốn lượt): Chọn 1 quân địch (trừ Vua). Quân đó bị đóng băng ở lượt kế tiếp. Chỉ dùng được khi đối phương có ít nhất 2 quân di chuyển được.',
    icon: '❄️',
  },

  // === CAO CẤP (Rare) ===
  rook_pierce: {
    id: 'rook_pierce',
    name: 'Xe Xuyên Phá',
    tier: 'rare',
    kind: 'passive',
    maxUses: 3,
    shortDesc: 'Xe xuyên 1 Tốt mình (ăn xuyên 3 lần)',
    description: 'Nội tại (3 lần ăn xuyên): Quân Xe có thể đi xuyên qua tối đa 1 quân Tốt đồng minh trên hàng/cột. Buff mất sau 3 lần ăn quân bằng đường xuyên.',
    icon: '🏰',
  },
  rook_snipe: {
    id: 'rook_snipe',
    name: 'Bắn Tỉa',
    tier: 'rare',
    kind: 'active',
    costsTurn: true,
    shortDesc: '2 Xe liên kết (1 Xe hàng cuối) bắn hạ Tốt/Mã/Tượng',
    description: 'Chủ động (Tốn lượt): Khi 2 Xe đang liên kết với nhau và có ít nhất 1 Xe đứng ở hàng ngang cuối cùng (hàng 1/8), CẢ HAI Xe đều có thể bắn hạ từ xa 1 Tốt, Mã hoặc Tượng địch trong tầm thẳng.',
    detailNotes: 'Điều kiện kích hoạt: (1) Còn đủ 2 Xe và giữa 2 Xe không có quân cản trên cùng hàng/cột (hiện dây nối xanh lam). (2) Ít nhất 1 trong 2 Xe đang đứng ở hàng cuối (hàng 1 với Trắng, hàng 8 với Đen). Cả 2 Xe liên kết đều bắn được Tốt/Mã/Tượng địch trên đường thẳng của mình.',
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

  // === TỐI THƯỢNG (Ultimate) ===
  queen_immortal: {
    id: 'queen_immortal',
    name: 'Hậu Bất Tử',
    tier: 'ultimate',
    kind: 'passive',
    maxUses: 1,
    shortDesc: 'Hậu thoát chết 1 lần khi bị ăn',
    description: 'Nội tại (1 lần): Khi Hậu bị ăn, Hậu tự dịch chuyển về ô trống an toàn (không bị đối phương kiểm soát) ở 2 hàng đầu và tiêu hao buff này.',
    icon: '🛡️',
  },
  queen_frenzy: {
    id: 'queen_frenzy',
    name: 'Hậu Truy Kích',
    tier: 'ultimate',
    kind: 'passive',
    shortDesc: 'Hậu ăn quân xong đi thêm 1 nước (cần 1 Mã/Tượng + 2 Tốt quanh Hậu)',
    description: 'Nội tại: Khi Hậu ăn quân địch, nếu trong phạm vi 3x3 quanh Hậu (trước khi ăn) có ít nhất 1 Mã hoặc Tượng và 2 Tốt đồng minh, bạn được đi thêm 1 nước không ăn quân.',
    icon: '🔥',
  },
  meteor_strike: {
    id: 'meteor_strike',
    name: 'Thiên Thạch',
    tier: 'ultimate',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Tiêu diệt 1 quân địch (trừ Vua & Hậu)',
    description: 'Chủ động (Tốn lượt): Phá hủy ngay lập tức 1 quân địch bất kỳ trên bàn cờ (không thể bắn Vua hoặc Hậu).',
    icon: '☄️',
  },
  instant_promote: {
    id: 'instant_promote',
    name: 'Phong Hậu Tức Thì',
    tier: 'ultimate',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Hy sinh (1 Mã/Tượng + 2 Tốt) hoặc (1 Xe + 1 Tốt) để phong Hậu',
    description: 'Chủ động (Tốn lượt): Chọn 1 Tốt để phong thành Hậu, hy sinh 1 Mã/Tượng + 2 Tốt hoặc 1 Xe + 1 Tốt. Mỗi lần dùng tiếp theo đòi hỏi thêm 1 Tốt.',
    icon: '👑',
  },
  void_banish: {
    id: 'void_banish',
    name: 'Phong Ấn Hư Không',
    tier: 'ultimate',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Trục xuất 2 quân địch (trừ Vua/Hậu) 6 lượt',
    description: 'Chủ động (Tốn lượt): Trục xuất 2 quân địch (trừ Vua & Hậu) khỏi bàn cờ. Sau 6 nước đi của địch, chúng trở lại theo quy tắc hàng 1 → hàng 2 → hàng 3 an toàn.',
    icon: '🌀',
  },
  celestial_judgment: {
    id: 'celestial_judgment',
    name: 'Thiên Phạt',
    tier: 'ultimate',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Khóa vĩnh viễn 1 ô trống (chỉ bạn đi được)',
    description: 'Chủ động (Tốn lượt): Giáng sét xuống 1 ô trống bất kỳ. Chỉ bạn mới có thể đi vào ô đó, đối phương vĩnh viễn không thể bước lên.',
    icon: '🌩️',
  },
  // === +10 SƠ CẤP MỚI ===
  pawn_armor: {
    id: 'pawn_armor',
    name: 'Tốt Giáp Sắt',
    tier: 'common',
    kind: 'passive',
    shortDesc: 'Tốt không bị bắt qua đường',
    description: 'Nội tại: Quân Tốt của bạn miễn nhiễm với đòn bắt qua đường (En Passant).',
    icon: '🪖',
  },
  pawn_double_step: {
    id: 'pawn_double_step',
    name: 'Tốt Đột Kích',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Đẩy 1 Tốt tiến thẳng 1 ô (Free)',
    description: 'Chủ động (Không mất lượt): Chọn 1 quân Tốt để tiến thẳng 1 ô vào ô trống.',
    icon: '⬆️',
  },
  pawn_guard: {
    id: 'pawn_guard',
    name: 'Tốt Hộ Vệ',
    tier: 'common',
    kind: 'passive',
    shortDesc: 'Tốt cạnh Vua che chắn chiếu từ Tốt địch',
    description: 'Nội tại: Tốt đứng trong vùng 3x3 quanh Vua giúp tăng phòng thủ.',
    detailNotes: 'Khi có ít nhất 1 Tốt đồng minh đứng trong vùng 3x3 (8 ô xung quanh Vua), Vua của bạn miễn nhiễm bị chiếu hoặc ăn bởi Tốt địch. Không chặn chiếu từ Mã, Tượng, Xe, Hậu.',
    icon: '🛡️',
  },
  pawn_diagonal_step: {
    id: 'pawn_diagonal_step',
    name: 'Tốt Chéo',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Đi chéo 1 ô vào ô trống (Free)',
    description: 'Chủ động (Không mất lượt): Chọn 1 Tốt để bước chéo 1 ô vào ô trống.',
    icon: '↗️',
  },
  pawn_rally: {
    id: 'pawn_rally',
    name: 'Tốt Đồng Tâm',
    tier: 'common',
    kind: 'passive',
    shortDesc: '2 Tốt đứng ngang cạnh nhau tăng sức bền',
    description: 'Nội tại: Hai quân Tốt đứng cạnh nhau theo hàng ngang hỗ trợ phòng ngự cho nhau.',
    detailNotes: 'Chỉ ngăn được TỐT ĐỊCH ăn (cả 2 quân Tốt đang nối dây vàng đều miễn nhiễm bị Tốt ăn). Các quân khác như Mã, Tượng, Xe, Hậu, Vua vẫn ăn được bình thường!',
    icon: '🤝',
  },
  bishop_step: {
    id: 'bishop_step',
    name: 'Tượng Lách',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Tượng bước 1 ô thẳng/ngang vào ô trống (Free)',
    description: 'Chủ động (Không mất lượt): Chọn 1 Tượng để bước 1 ô thẳng/ngang vào ô trống.',
    icon: '⛪',
  },
  rook_nudge: {
    id: 'rook_nudge',
    name: 'Xe Đẩy',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Xe bước chéo 1 ô vào ô trống (Free)',
    description: 'Chủ động (Không mất lượt): Chọn 1 Xe để bước chéo 1 ô vào ô trống.',
    icon: '🧱',
  },
  king_sidestep: {
    id: 'king_sidestep',
    name: 'Vua Né Đòn',
    tier: 'common',
    kind: 'active',
    costsTurn: false,
    shortDesc: 'Vua bước 1 ô an toàn (Free)',
    description: 'Chủ động (Không mất lượt): Vua dịch chuyển 1 ô vào ô trống.',
    icon: '🤴',
  },
  // === +5 TRUNG CẤP MỚI ===
  knight_double_jump: {
    id: 'knight_double_jump',
    name: 'Mã Song Hành',
    tier: 'uncommon',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Mã nhảy 2 lần liên tiếp',
    description: 'Chủ động (Tốn lượt): Mã thực hiện nước nhảy rồi đi tiếp thêm 1 nước không ăn quân.',
    icon: '🐎',
  },
  bishop_shadow: {
    id: 'bishop_shadow',
    name: 'Tượng Phản Chiếu',
    tier: 'uncommon',
    kind: 'passive',
    maxUses: 1,
    shortDesc: 'Tượng phản chiếu qua cạnh bàn cờ (1 lần)',
    description: 'Nội tại (1 lần): Tượng có thể nảy/phản chiếu đường chéo khi chạm biên dọc bàn cờ.',
    icon: '🪞',
  },
  rook_castle_any: {
    id: 'rook_castle_any',
    name: 'Nhập Thành Tự Do',
    tier: 'uncommon',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Đổi chỗ Vua và 1 Xe bất kỳ',
    description: 'Chủ động (Tốn lượt): Hoán đổi vị trí Vua và 1 Xe đồng minh.',
    icon: '🏰',
  },
  knight_aura: {
    id: 'knight_aura',
    name: 'Mã Uy Hiếp',
    tier: 'uncommon',
    kind: 'passive',
    shortDesc: 'Quân địch trong 3x3 quanh Mã chỉ đi tối đa 2 ô',
    description: 'Nội tại: Quân địch đứng trong vùng 3x3 (8 ô xung quanh) Mã của bạn bị áp lực: Xe/Tượng/Hậu chỉ đi được tối đa 2 ô, Tốt địch không thể tiến 2 ô (Mã & Vua không bị ảnh hưởng).',
    icon: '💢',
  },
  pawn_promote_early: {
    id: 'pawn_promote_early',
    name: 'Tốt Tiền Phong',
    tier: 'uncommon',
    kind: 'passive',
    shortDesc: 'Tốt phong cấp sớm ở hàng 7/2',
    description: 'Nội tại: Tốt của bạn được phong cấp ngay khi chạm hàng áp chót.',
    icon: '🚩',
  },
  // === +3 CAO CẤP MỚI ===
  rook_rampage: {
    id: 'rook_rampage',
    name: 'Xe Càn Quét',
    tier: 'rare',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Xe ăn ngay 1 quân trên đường thẳng (giữ nguyên vị trí)',
    description: 'Chủ động (Tốn lượt): Xe tiêu diệt ngay 1 quân địch trên đường thẳng mà vẫn giữ nguyên vị trí.',
    icon: '🚜',
  },
  queen_blink: {
    id: 'queen_blink',
    name: 'Hậu Tốc Biến',
    tier: 'rare',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Hậu dịch chuyển tức thời tới ô trống bất kỳ',
    description: 'Chủ động (Tốn lượt): Hậu dịch chuyển tới 1 ô trống an toàn.',
    icon: '✨',
  },
  // === ĐẶC BIỆT (Special - Độc quyền Event) ===
  piece_fusion: {
    id: 'piece_fusion',
    name: 'Dung Hợp',
    tier: 'special',
    kind: 'active',
    costsTurn: true,
    shortDesc: 'Dung hợp 2 quân khác loại (trừ Vua; Hậu chỉ ghép Mã)',
    description:
      'Chủ động (Tốn lượt, độc quyền Event): Chọn 2 quân đồng minh khác loại (không thể dung hợp 2 quân giống nhau/trùng loại, trừ Vua) để hợp thể thành 1 quân tại vị trí quân thứ nhất. Quân dung hợp sở hữu mọi nước đi của cả 2 quân, nhưng không được nhập thành và không được phong cấp. Hậu chỉ được phép dung hợp với Mã. Nếu dung hợp với Tượng đang đứng ô trắng/đen, quân đó chỉ đi chéo được khi đang đứng trên ô cùng màu đó.',
    icon: '🧬',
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
  const ownedUltimateCount = ownedBuffs.filter(
    (b) => BUFF_CATALOG[b.defId]?.tier === 'ultimate'
  ).length;
  const maxChoices = tier === 'ultimate' ? (ownedUltimateCount === 0 ? 2 : 1) : 3;

  const eligible = Object.values(BUFF_CATALOG).filter(
    (b) => b.tier === tier && !ownedIds.has(b.id)
  );
  const notInPrevDraft = eligible.filter((b) => !excludeIds.includes(b.id));
  const shuffle = (arr: BuffDef[]) => [...arr].sort(() => Math.random() - 0.5);

  const chosen: BuffDef[] = [];
  for (const b of shuffle(notInPrevDraft)) {
    if (chosen.length < maxChoices) chosen.push(b);
  }
  if (chosen.length < maxChoices) {
    for (const b of shuffle(eligible)) {
      if (chosen.length < maxChoices && !chosen.some((c) => c.id === b.id)) {
        chosen.push(b);
      }
    }
  }
  return chosen;
}

export function hasBuff(buffs: BuffInstance[], id: BuffId): boolean {
  return buffs.some((b) => b.defId === id);
}
