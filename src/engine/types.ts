export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type CapturePieceKey = 'p' | 'n' | 'b' | 'r' | 'q';
export type CaptureRequirements = Record<CapturePieceKey, number>;

export interface Pos {
  r: number; // 0 (rank 8) to 7 (rank 1)
  c: number; // 0 (file a) to 7 (file h)
}

export interface Piece {
  id: string;
  type: PieceType;
  color: Color;
  frozenForTurns?: number;
  canRetreat?: boolean;
  /** Fused piece movement types (length >= 2 means fused; cannot castle or promote). */
  fusionTypes?: PieceType[];
  /** Allowed board square color(s) for Bishop diagonal movement when fused with Bishop(s). */
  fusionBishopColors?: ('light' | 'dark')[];
  /** Piece HP stats (activated during Hero Gift Box event or for Hero pieces). */
  hp?: number;
  maxHp?: number;
  /** Number of Hero Gift Boxes currently carried by this piece. */
  heroGiftsHeld?: number;
  /** Remaining half-moves (plies) of Burn DoT (-5 HP per ply of both sides). */
  burnPliesLeft?: number;
  /** True if this piece is an ascended Hero piece. */
  isHero?: boolean;
  /** Elemental kit of the Hero piece. */
  heroElement?: 'meteor';
  /** Current & max energy used to cast Hero skills. */
  heroEnergy?: number;
  heroMaxEnergy?: number;
}

export type Board = (Piece | null)[][];

export type BuffTier = 'common' | 'uncommon' | 'rare' | 'ultimate' | 'special';
export type BuffKind = 'passive' | 'active';

export type EventId =
  | 'pawn_march'
  | 'double_sprint'
  | 'supply_reroll'
  | 'pawn_rebirth'
  | 'mutual_common_gift'
  | 'mutual_freeze_center'
  | 'mutual_pawn_shield'
  | 'swap_wings'
  | 'no_capture_truce'
  | 'swift_winds'
  | 'knight_swap_all'
  | 'mutual_uncommon_gift'
  | 'meteor_rain_pawns'
  | 'mutual_double_turn'
  | 'chaos_swap_pair'
  | 'expand_board_9x9'
  | 'mutual_fusion_gift'
  | 'cannon_siege'
  | 'hero_gift_box';

export interface CannonTeamState {
  ammoLeft: number;
  broken: boolean;
  cooldownMoves: number;
  readyThisTurn: boolean;
}

export interface EventDef {
  id: EventId;
  name: string;
  icon: string;
  shortDesc: string;
  description: string;
  /** Duration in half-moves (plies) if the event applies a timed global rule. */
  durationPlies?: number;
}

export interface GiftBox {
  id: string;
  r: number;
  c: number;
  tier: 'uncommon' | 'ultimate' | 'hero';
}

export interface BurningZoneSquare {
  r: number;
  c: number;
  owner: Color;
  pliesLeft: number;
}

export interface HeroAscensionPending {
  color: Color;
  carrierPositions: Pos[];
}

export type HeroSkillId =
  | 'meteor_burn'
  | 'meteor_fire_zone'
  | 'meteor_rain_10'
  | 'meteor_strike'
  | 'meteor_great_sword';

export interface ActiveEventState {
  id: EventId;
  name: string;
  icon: string;
  description: string;
  pliesLeft: number;
}

export interface PendingEventState {
  id: string;
  moveNumber: number;
  winnerId: EventId;
}

export type BuffId =
  // Sơ cấp (Common - max 5)
  | 'pawn_sprint'
  | 'pawn_retreat'
  | 'pawn_sidestep'
  | 'pawn_forward_capture'
  | 'pawn_revive'
  | 'pawn_armor'
  | 'pawn_double_step'
  | 'pawn_guard'
  | 'pawn_diagonal_step'
  | 'pawn_rally'
  | 'bishop_step'
  | 'rook_nudge'
  | 'king_sidestep'
  // Trung cấp (Uncommon - max 3)
  | 'knight_step'
  | 'bishop_pierce'
  | 'swap_allies'
  | 'freeze_enemy'
  | 'knight_double_jump'
  | 'bishop_shadow'
  | 'rook_castle_any'
  | 'knight_aura'
  | 'pawn_promote_early'
  // Cao cấp (Rare - max 2)
  | 'rook_pierce'
  | 'rook_armor'
  | 'rook_snipe'
  | 'double_turn'
  | 'rook_rampage'
  | 'queen_blink'
  // Tối thượng (Ultimate - max 1)
  | 'queen_immortal'
  | 'queen_frenzy'
  | 'meteor_strike'
  | 'instant_promote'
  | 'void_banish'
  | 'celestial_judgment'
  // Đặc biệt (Special - Event-exclusive)
  | 'piece_fusion';

export interface BuffDef {
  id: BuffId;
  name: string;
  tier: BuffTier;
  kind: BuffKind;
  costsTurn?: boolean;
  maxUses?: number;
  description: string;
  shortDesc: string;
  detailNotes?: string;
  icon: string;
}

export interface BuffInstance {
  instanceId: string;
  defId: BuffId;
  usesLeft?: number;
}

export interface CaptureConditionGroup {
  pieces: CapturePieceKey[];
  count: number;
}

export interface BuffTierConfig {
  enabled: boolean;
  max: number;
  mode?: 'and' | 'or';
  requirements: CaptureRequirements;
  conditionGroups?: CaptureConditionGroup[];
}

export type GameMode = 'standard' | 'custom';

export interface GameSettings {
  mode?: GameMode;
  tierConfig: Record<BuffTier, BuffTierConfig>;
  maxRerolls: number;
}

export interface Move {
  from: Pos;
  to: Pos;
  piece: Piece;
  captured?: Piece | null;
  isCastle?: 'K' | 'Q';
  isEnPassant?: boolean;
  promotion?: PieceType;
  buffTag?: string;
  usedPierce?: boolean;
  usedShadow?: boolean;
}

export interface HistoryEntry {
  moveNumber: number;
  color: Color;
  san: string;
  boardSnapshot: Board;
  lastMove: { from: Pos; to: Pos } | null;
  buffGained?: { color: Color; buff: BuffDef };
  buffUsed?: { color: Color; buffName: string };
  kingLost?: Color;
}

export interface UltimateAnimEvent {
  id: string;
  type:
    | 'instant_promote'
    | 'meteor_strike'
    | 'meteor_rain'
    | 'queen_immortal'
    | 'queen_frenzy'
    | 'void_banish'
    | 'celestial_judgment'
    | 'piece_fusion'
    | 'cannon_strike'
    | 'hero_ascend'
    | 'hero_burn_mark'
    | 'hero_fire_zone'
    | 'hero_meteor_10'
    | 'hero_great_sword';
  color: Color;
  instantPromote?: {
    pawnPos: Pos;
    sacrifices: Pos[];
  };
  meteorStrike?: {
    targetPos: Pos;
  };
  meteorRain?: {
    targets: Pos[];
  };
  queenImmortal?: {
    fromPos: Pos;
    toPos: Pos;
  };
  queenFrenzy?: {
    queenPos: Pos;
    allies: Pos[];
  };
  voidBanish?: {
    targetPos: Pos;
  };
  celestialJudgment?: {
    targetPos: Pos;
  };
  pieceFusion?: {
    basePos: Pos;
    materialPos: Pos;
    baseType: PieceType;
    materialType: PieceType;
    resultType: PieceType;
    resultTypes: PieceType[];
    resultBishopColors?: ('light' | 'dark')[];
    isRoyalFusion?: boolean;
    sacrifices?: Pos[];
  };
  cannonStrike?: {
    targetPos: Pos;
    destroyed: boolean;
  };
  heroAscend?: {
    heroPos: Pos;
    sacrifices: Pos[];
  };
  heroBurnMark?: {
    targetPos: Pos;
  };
  heroFireZone?: {
    topLeft: Pos;
  };
  heroMeteor10?: {
    targets: Pos[];
  };
  heroGreatSword?: {
    centerPos: Pos;
    killedPawns: Pos[];
    damagedTargets: Pos[];
  };
}

export interface GameState {
  board: Board;
  turn: Color;
  castling: {
    wK: boolean;
    wQ: boolean;
    bK: boolean;
    bQ: boolean;
  };
  enPassant: Pos | null;
  halfMoveClock: number;
  fullMoveNumber: number;
  buffs: {
    w: BuffInstance[];
    b: BuffInstance[];
  };
  tierProgress: {
    w: Record<BuffTier, CaptureRequirements>;
    b: Record<BuffTier, CaptureRequirements>;
  };
  groupProgress?: {
    w: Record<BuffTier, number[]>;
    b: Record<BuffTier, number[]>;
  };
  rerollsLeft: {
    w: number;
    b: number;
  };
  kingCaptured: {
    w: boolean;
    b: boolean;
  };
  kingLostMoves?: {
    w: number;
    b: number;
  };
  inCheck: {
    w: boolean;
    b: boolean;
  };
  isCheckmateIgnoreKing: boolean;
  pawnForwardCaptureActive: boolean;
  pawnSprintActive: { w: boolean; b: boolean };
  extraTurnPending: boolean;
  extraTurnNoCapture: boolean;
  instantPromoteUses?: { w: number; b: number };
  banishedPieces?: {
    piece: Piece;
    owner: Color;
    turnsLeft: number;
    originalSquareColor?: 'light' | 'dark';
  }[];
  sanctifiedSquares?: { r: number; c: number; owner: Color; pliesLeft?: number }[];
  burningZones?: BurningZoneSquare[];
  heroAscensionPending?: HeroAscensionPending | null;
  cannonState?: { w: CannonTeamState; b: CannonTeamState };
  lastUltimateAnim?: UltimateAnimEvent | null;
  capturedBy: {
    w: PieceType[];
    b: PieceType[];
  };
  history: HistoryEntry[];
  positionCounts: Record<string, number>;
  lastMove: { from: Pos; to: Pos } | null;
  pendingPromotion: { from: Pos; to: Pos; color: Color; isCastle?: 'K' | 'Q'; isEnPassant?: boolean } | null;
  pendingBuffDraft: {
    color: Color;
    tier: BuffTier;
    choices: BuffDef[];
    selectedNewBuff: BuffDef | null;
  } | null;
  pendingBuffQueue: {
    color: Color;
    tier: BuffTier;
    choices: BuffDef[];
    selectedNewBuff: null;
  }[];
  activeEvent?: ActiveEventState | null;
  pendingEvent?: PendingEventState | null;
  lastEventMoveNumber?: number;
  eventHistory?: { moveNumber: number; eventId: EventId }[];
  boardSize?: number;
  giftBoxes?: GiftBox[];
  lastBoardExpandAt?: number | null;
  lastMeteorRain?: { id: string; targets: Pos[] } | null;
  status: 'playing' | 'finished';
  result: { winner: Color | 'draw'; reason: string } | null;
  settings: GameSettings;
}
