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
}

export type Board = (Piece | null)[][];

export type BuffTier = 'common' | 'uncommon' | 'rare' | 'ultimate';
export type BuffKind = 'passive' | 'active';

export type BuffId =
  // Sơ cấp (Common - max 5)
  | 'pawn_sprint'
  | 'pawn_retreat'
  | 'pawn_sidestep'
  | 'pawn_forward_capture'
  | 'pawn_revive'
  // Trung cấp (Uncommon - max 3)
  | 'knight_step'
  | 'bishop_pierce'
  | 'swap_allies'
  | 'freeze_enemy'
  // Cao cấp (Rare - max 2)
  | 'rook_pierce'
  | 'rook_armor'
  | 'rook_snipe'
  | 'double_turn'
  // Tối thượng (Ultimate - max 1)
  | 'queen_immortal'
  | 'queen_frenzy'
  | 'meteor_strike'
  | 'instant_promote';

export interface BuffDef {
  id: BuffId;
  name: string;
  tier: BuffTier;
  kind: BuffKind;
  costsTurn?: boolean;
  maxUses?: number;
  description: string;
  shortDesc: string;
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
  inCheck: {
    w: boolean;
    b: boolean;
  };
  isCheckmateIgnoreKing: boolean;
  pawnForwardCaptureActive: boolean;
  pawnSprintActive: { w: boolean; b: boolean };
  extraTurnPending: boolean;
  extraTurnNoCapture: boolean;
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
  status: 'playing' | 'finished';
  result: { winner: Color | 'draw'; reason: string } | null;
  settings: GameSettings;
}
