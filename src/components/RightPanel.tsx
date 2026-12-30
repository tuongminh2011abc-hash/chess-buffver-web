import React, { useEffect, useRef, useState } from 'react';
import type { OnlineSession } from '../firebase/onlineRoom';
import { SandboxPanel, type SandboxTool } from './SandboxPanel';
import {
  BUFF_CATALOG,
  getEffectiveTierConditionGroups,
  getTierConditionGroups,
  TIER_LABELS,
} from '../engine/buffs';
import {
  ALL_EVENTS,
  EVENT_TRIGGER_INTERVAL,
} from '../engine/events';
import {
  getEloLabel,
  MAX_BOT_ELO,
  MIN_BOT_ELO,
  type BotConfig,
} from '../engine/botAI';
import type {
  BuffDef,
  BuffInstance,
  BuffTier,
  BuffTierConfig,
  CapturePieceKey,
  EventId,
  Color,
  GameState,
} from '../engine/types';

const PIECE_ICON_MAP: Record<CapturePieceKey, string> = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
};

function formatGroupsProgress(
  cfg: BuffTierConfig,
  gProg: number[] = [],
  kingCaptured = false
): string {
  const groups = getEffectiveTierConditionGroups(cfg, kingCaptured);
  if (groups.length === 0) return '—';
  return groups
    .map((g, idx) => {
      const done = Math.min(g.count, gProg[idx] ?? 0);
      const icons = g.pieces.map((p) => PIECE_ICON_MAP[p]).join('/');
      const label = g.pieces.length > 1 ? `(${icons})` : icons;
      return `${done}/${g.count}${label}`;
    })
    .join(' + ');
}

function formatGroupsSummary(cfg: BuffTierConfig): string {
  const groups = getTierConditionGroups(cfg);
  if (groups.length === 0) return '—';
  return groups
    .map((g) => {
      const icons = g.pieces.map((p) => PIECE_ICON_MAP[p]).join('/');
      const label = g.pieces.length > 1 ? `(${icons})` : icons;
      return `${g.count}${label}`;
    })
    .join(' + ');
}

function getGroupsPercent(
  cfg: BuffTierConfig,
  gProg: number[] = [],
  kingCaptured = false
): number {
  const groups = getEffectiveTierConditionGroups(cfg, kingCaptured);
  let totalReq = 0;
  let totalDone = 0;
  groups.forEach((g, idx) => {
    if (g.count > 0) {
      totalReq += g.count;
      totalDone += Math.min(g.count, gProg[idx] ?? 0);
    }
  });
  if (totalReq === 0) return 0;
  return Math.round((totalDone / totalReq) * 100);
}

export interface ActiveBuffTargetState {
  instanceId: string;
  def: BuffDef;
  step: number;
  firstPos?: { r: number; c: number };
  selectedPositions?: { r: number; c: number }[];
}

interface RightPanelProps {
  game: GameState;
  activeTab: 'play' | 'setup' | 'edit' | 'rules';
  onChangeTab: (tab: 'play' | 'setup' | 'edit' | 'rules') => void;
  viewIndex: number | null;
  onSelectPly: (idx: number | null) => void;
  onFlipBoard: () => void;
  onNewGame: (minutes: number | null) => void;
  onOpenSettings: () => void;
  selectedMinutes: number | null;
  onResign: () => void;
  onDraw: () => void;
  activeBuffTarget: ActiveBuffTargetState | null;
  stalemateEscapeSkills?: BuffDef[];
  onTriggerActiveBuff: (inst: BuffInstance, def: BuffDef) => void;
  onCancelActiveBuff: () => void;
  onlineSession?: OnlineSession | null;
  onOpenOnline: () => void;
  onLeaveOnline: () => void;
  onStartOnlineMatch?: () => void;
  sandboxMode?: boolean;
  sandboxTool?: SandboxTool;
  onSelectSandboxTool?: (tool: SandboxTool) => void;
  onToggleSandboxMode?: () => void;
  onSandboxToggleTurn?: () => void;
  onSandboxClearBoard?: () => void;
  onSandboxKingsOnly?: () => void;
  onSandboxResetBoard?: () => void;
  onSandboxGiveBuff?: (color: Color, buff: BuffDef) => void;
  onSandboxClearBuffs?: (color: Color) => void;
  onSandboxTriggerEvent?: (eventId?: EventId) => void;
  onSandboxApplyEventNow?: (eventId: EventId) => void;
  onSandboxClearEvents?: () => void;
  sandboxBotActive?: boolean;
  onStartSandboxBot?: () => void;
  onStopSandboxBot?: () => void;
  botConfig?: BotConfig;
  botThinking?: boolean;
  botLearnedGames?: number;
  isMatchLocked?: boolean;
  matchStarted?: boolean;
  onStartMatch?: () => void;
  onToggleBot?: () => void;
  onChangeBotElo?: (elo: number) => void;
  onChangeBotColor?: (color: Color) => void;
}

const CAPTURE_TIERS: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate'];
const ALL_DISPLAY_TIERS: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate', 'special'];

export const RightPanel: React.FC<RightPanelProps> = React.memo(({
  game,
  activeTab,
  onChangeTab,
  viewIndex,
  onSelectPly,
  onFlipBoard,
  onNewGame,
  onOpenSettings,
  selectedMinutes,
  onResign,
  onDraw,
  activeBuffTarget,
  stalemateEscapeSkills = [],
  onTriggerActiveBuff,
  onCancelActiveBuff,
  onlineSession,
  onOpenOnline,
  onLeaveOnline,
  onStartOnlineMatch,
  sandboxMode = false,
  sandboxTool = 'play',
  onSelectSandboxTool,
  onToggleSandboxMode,
  onSandboxToggleTurn,
  onSandboxClearBoard,
  onSandboxKingsOnly,
  onSandboxResetBoard,
  onSandboxGiveBuff,
  onSandboxClearBuffs,
  onSandboxTriggerEvent,
  onSandboxApplyEventNow,
  onSandboxClearEvents,
  sandboxBotActive = false,
  onStartSandboxBot,
  onStopSandboxBot,
  botConfig,
  botThinking = false,
  botLearnedGames = 0,
  isMatchLocked = false,
  matchStarted = false,
  onStartMatch,
  onToggleBot,
  onChangeBotElo,
  onChangeBotColor,
}) => {
  const [trayFlipped, setTrayFlipped] = useState(false); // false = Đen trên / Trắng dưới, true = Trắng trên / Đen dưới
  const [hoveredBuff, setHoveredBuff] = useState<BuffDef | null>(null);
  const [infoBuff, setInfoBuff] = useState<BuffDef | null>(null);
  const [resignConfirm, setResignConfirm] = useState(false);
  const movesListRef = useRef<HTMLDivElement | null>(null);
  const movesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hoveredBuff) return;
    const stillExists =
      game.buffs.w.some((b) => b.defId === hoveredBuff.id) ||
      game.buffs.b.some((b) => b.defId === hoveredBuff.id);
    if (!stillExists) {
      setHoveredBuff(null);
    }
  }, [game.buffs.w, game.buffs.b, hoveredBuff]);

  useEffect(() => {
    if (!resignConfirm) return;
    const t = setTimeout(() => setResignConfirm(false), 3500);
    return () => clearTimeout(t);
  }, [resignConfirm]);

  useEffect(() => {
    // Scroll ONLY the internal moves container (never the browser viewport on mobile)
    if (viewIndex === null && movesListRef.current) {
      movesListRef.current.scrollTop = movesListRef.current.scrollHeight;
    }
  }, [game.history.length, viewIndex]);

  const moveRows: {
    num: number;
    w?: { idx: number; san: string; hasBuff: boolean };
    b?: { idx: number; san: string; hasBuff: boolean };
  }[] = [];
  for (let i = 0; i < game.history.length; i++) {
    const h = game.history[i];
    const hasBuff = !!(h.buffGained || h.buffUsed || h.kingLost);
    if (h.color === 'w') {
      moveRows.push({
        num: h.moveNumber,
        w: { idx: i, san: h.san, hasBuff },
      });
    } else {
      const last = moveRows[moveRows.length - 1];
      if (last && !last.b) {
        last.b = { idx: i, san: h.san, hasBuff };
      } else {
        moveRows.push({
          num: h.moveNumber,
          b: { idx: i, san: h.san, hasBuff },
        });
      }
    }
  }

  const currentPly = viewIndex === null ? game.history.length - 1 : viewIndex;
  const trayOrder: Color[] = trayFlipped ? ['w', 'b'] : ['b', 'w'];

  const renderPlayerTray = (color: Color) => {
    const ownerBuffs = game.buffs[color];
    const isTurn = game.turn === color && game.status === 'playing';
    const canUseBuffs =
      isTurn &&
      viewIndex === null &&
      !game.pendingBuffDraft &&
      !game.pendingEvent &&
      !game.pendingPromotion;

    return (
      <div
        key={color}
        className={`buff-player-box ${isTurn ? 'active-turn' : ''}`}
      >
        <div className="buff-player-header">
          <span>
            {color === 'w' ? '♔ Trắng' : '♚ Đen'}{' '}
            {isTurn && (
              <span style={{ color: '#81b64c', fontSize: 10.5 }}>(Đang đi)</span>
            )}
          </span>
          <span style={{ fontSize: 10.5, color: '#9e9c9a' }}>
            🎲 {game.rerollsLeft[color]}/{game.settings.maxRerolls} • Tổng: {ownerBuffs.length}
          </span>
        </div>

        {/* Thanh trạng thái điều kiện nhận buff từ Sơ cấp -> Tối thượng */}
        <div className="tier-progress-strip">
          {CAPTURE_TIERS.map((tier) => {
            const cfg = game.settings.tierConfig[tier];
            const gProg = game.groupProgress?.[color][tier] ?? [];
            const ownedCount = ownerBuffs.filter(
              (inst) => BUFF_CATALOG[inst.defId].tier === tier
            ).length;
            const pct = cfg.enabled
              ? getGroupsPercent(cfg, gProg, game.kingCaptured[color])
              : 0;

            return (
              <div
                key={tier}
                className={`tier-prog-card ${!cfg.enabled ? 'disabled' : ''}`}
                title={`${TIER_LABELS[tier]}: ${
                  cfg.enabled
                    ? `Đang có ${ownedCount}/${cfg.max} • Tiến độ: ${formatGroupsProgress(
                        cfg,
                        gProg,
                        game.kingCaptured[color]
                      )}`
                    : 'Đã tắt'
                }`}
              >
                <div className="tier-prog-top">
                  <span
                    className={`tier-${tier}`}
                    style={{ background: 'transparent', padding: 0 }}
                  >
                    {TIER_LABELS[tier]}
                  </span>
                  <span style={{ color: '#9e9c9a' }}>
                    {cfg.enabled ? `${ownedCount}/${cfg.max}` : 'Tắt'}
                  </span>
                </div>
                <div className="tier-prog-req">
                  {cfg.enabled
                    ? formatGroupsProgress(cfg, gProg, game.kingCaptured[color])
                    : 'Đã tắt'}
                </div>
                <div className="tier-prog-bar-bg">
                  <div
                    className="tier-prog-bar-fill"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Owned Buff Chips */}
        {ownerBuffs.length > 0 && (
          <div className="buff-chips">
            {ownerBuffs.map((inst) => {
              const def = BUFF_CATALOG[inst.defId];
              const isTargetingThis = activeBuffTarget?.instanceId === inst.instanceId;
              const isSprintArmed =
                def.id === 'pawn_sprint' && game.pawnSprintActive[color];
              return (
                <div
                  key={inst.instanceId}
                  className={`buff-chip ${def.kind === 'active' ? 'active-buff' : ''} ${
                    isTargetingThis ? 'targeting' : ''
                  }`}
                  onMouseEnter={() => setHoveredBuff(def)}
                  onMouseLeave={() => setHoveredBuff(null)}
                >
                  <span>{def.icon}</span>
                  <span>
                    {def.name}
                    {inst.usesLeft !== undefined ? ` (${inst.usesLeft})` : ''}
                  </span>
                  {def.kind === 'active' && (
                    <button
                      className="buff-use-btn"
                      disabled={!canUseBuffs || isSprintArmed}
                      onClick={() =>
                        isTargetingThis
                          ? onCancelActiveBuff()
                          : onTriggerActiveBuff(inst, def)
                      }
                    >
                      {isSprintArmed ? 'Đang bật' : isTargetingThis ? 'Hủy' : 'Dùng'}
                    </button>
                  )}
                  <button
                    type="button"
                    title="Xem chi tiết cách dùng"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInfoBuff(def);
                    }}
                    style={{
                      width: 17,
                      height: 17,
                      borderRadius: '50%',
                      border: '1px solid #6b7280',
                      background: 'rgba(255,255,255,0.08)',
                      color: '#d1d5db',
                      fontSize: 10,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    i
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <aside className="right-panel">
      <div className="panel-tabs">
        <button
          className={`panel-tab ${activeTab === 'play' ? 'active' : ''}`}
          onClick={() => onChangeTab('play')}
        >
          ♟️ Ván đấu
        </button>
        <button
          className={`panel-tab ${activeTab === 'setup' ? 'active' : ''}`}
          onClick={() => onChangeTab('setup')}
        >
          ⚙️ Thiết lập
        </button>
        {sandboxMode && (
          <button
            className={`panel-tab ${activeTab === 'edit' ? 'active' : ''}`}
            onClick={() => onChangeTab('edit')}
          >
            🧪 Chỉnh sửa
          </button>
        )}
        <button
          className={`panel-tab ${activeTab === 'rules' ? 'active' : ''}`}
          onClick={() => onChangeTab('rules')}
        >
          📖 Luật & Buff
        </button>
      </div>

      {activeTab === 'edit' && sandboxMode ? (
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
          {onSelectSandboxTool &&
            onToggleSandboxMode &&
            onSandboxToggleTurn &&
            onSandboxClearBoard &&
            onSandboxKingsOnly &&
            onSandboxResetBoard &&
            onSandboxGiveBuff &&
            onSandboxClearBuffs &&
            onSandboxTriggerEvent &&
            onSandboxApplyEventNow &&
            onSandboxClearEvents && (
              <SandboxPanel
                tool={sandboxTool}
                onSelectTool={onSelectSandboxTool}
                currentTurn={game.turn}
                onToggleTurn={onSandboxToggleTurn}
                onClearBoard={onSandboxClearBoard}
                onKingsOnlyBoard={onSandboxKingsOnly}
                onResetStandardBoard={onSandboxResetBoard}
                onGiveBuff={onSandboxGiveBuff}
                onClearBuffs={onSandboxClearBuffs}
                onTriggerEvent={onSandboxTriggerEvent}
                onApplyEventNow={onSandboxApplyEventNow}
                onClearEvents={onSandboxClearEvents}
                playedEventIds={(game.eventHistory ?? []).map((e) => e.eventId)}
                onExitSandbox={onToggleSandboxMode}
                botActive={sandboxBotActive}
                botElo={botConfig?.elo}
                botColor={botConfig?.color}
                botThinking={botThinking}
                onChangeBotElo={onChangeBotElo}
                onChangeBotColor={onChangeBotColor}
                onStartSandboxBot={onStartSandboxBot}
                onStopSandboxBot={onStopSandboxBot}
              />
            )}
        </div>
      ) : activeTab === 'play' ? (
        <>
          {sandboxMode && sandboxBotActive && botConfig && (
            <div
              className="variant-banner info"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12 }}>
                {botThinking
                  ? `🤖 Bot ${botConfig.elo} Elo đang suy nghĩ...`
                  : `🤖 Bot ${botConfig.elo} Elo đang bật (${botConfig.color === 'b' ? 'Đen' : 'Trắng'})`}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="sandbox-mini-btn"
                  style={{ padding: '3px 8px', fontSize: 11 }}
                  onClick={() => onChangeTab('edit')}
                >
                  🧪 Sửa
                </button>
                {onStopSandboxBot && (
                  <button
                    type="button"
                    className="sandbox-mini-btn"
                    style={{ padding: '3px 8px', fontSize: 11, borderColor: '#ef4444', color: '#fca5a5' }}
                    onClick={onStopSandboxBot}
                  >
                    ⏹️ Dừng Bot
                  </button>
                )}
              </div>
            </div>
          )}
          {onlineSession && (
            <div
              className="variant-banner info"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12 }}>
                🌐 Mã phòng: <strong style={{ letterSpacing: 1.5, color: '#fff' }}>{onlineSession.code}</strong>{' '}
                • Bạn cầm <strong>{onlineSession.myColor === 'w' ? 'Trắng' : 'Đen'}</strong>
                {onlineSession.status === 'waiting' && ' (Đang chờ bạn bè...)'}
                {onlineSession.status === 'ready' &&
                  (onlineSession.isHost
                    ? ' (Sẵn sàng — Bấm Bắt đầu!)'
                    : ' (Chờ chủ phòng bấm Bắt đầu...)')}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  onClick={() => navigator.clipboard?.writeText(onlineSession.code)}
                  style={{
                    background: '#2b3324',
                    border: '1px solid #638c3a',
                    color: '#a3d96c',
                    borderRadius: 4,
                    padding: '2px 7px',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  Copy
                </button>
                <button
                  onClick={onLeaveOnline}
                  style={{
                    background: 'rgba(0,0,0,0.35)',
                    border: '1px solid rgba(255,255,255,0.2)',
                    color: '#ff9b94',
                    borderRadius: 4,
                    padding: '2px 7px',
                    cursor: 'pointer',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  Rời
                </button>
              </div>
            </div>
          )}

          {activeBuffTarget && (
            <div className="variant-banner targeting">
              <span>
                {activeBuffTarget.def.icon} <strong>{activeBuffTarget.def.name}:</strong>{' '}
                {activeBuffTarget.def.id === 'swap_allies' && activeBuffTarget.step === 1
                  ? 'Chọn quân đồng minh thứ 1'
                  : activeBuffTarget.def.id === 'swap_allies' && activeBuffTarget.step === 2
                  ? 'Chọn quân đồng minh thứ 2 để đổi chỗ'
                  : activeBuffTarget.def.id === 'piece_fusion' && activeBuffTarget.step === 1
                  ? 'Bước 1: Chọn quân đồng minh gốc (trừ Vua)'
                  : activeBuffTarget.def.id === 'piece_fusion' && activeBuffTarget.step === 2
                  ? 'Bước 2: Chọn quân khác loại để hợp thể (Hậu chỉ ghép Mã)'
                  : activeBuffTarget.def.id === 'piece_fusion' && activeBuffTarget.step === 3
                  ? 'Bước 3 (Hậu+Mã): Hi sinh 1 quân nhẹ/nặng HOẶC chọn Tốt thứ 1/2'
                  : activeBuffTarget.def.id === 'piece_fusion' && activeBuffTarget.step === 4
                  ? 'Bước 4 (Hậu+Mã): Chọn quân Tốt thứ 2 để hi sinh'
                  : activeBuffTarget.def.id === 'pawn_sidestep' && activeBuffTarget.step === 1
                  ? 'Chọn 1 quân Tốt của bạn'
                  : activeBuffTarget.def.id === 'pawn_sidestep' && activeBuffTarget.step === 2
                  ? 'Chọn ô trống bên trái/phải'
                  : activeBuffTarget.def.id === 'pawn_diagonal_step' && activeBuffTarget.step === 1
                  ? 'Chọn 1 quân Tốt của bạn'
                  : activeBuffTarget.def.id === 'pawn_diagonal_step' && activeBuffTarget.step === 2
                  ? 'Chọn ô trống chéo phía trước'
                  : (activeBuffTarget.def.id === 'bishop_step' ||
                      activeBuffTarget.def.id === 'rook_nudge') &&
                    activeBuffTarget.step === 1
                  ? 'Chọn quân cờ của bạn để bước 1 ô'
                  : (activeBuffTarget.def.id === 'bishop_step' ||
                      activeBuffTarget.def.id === 'rook_nudge') &&
                    activeBuffTarget.step === 2
                  ? 'Chọn ô trống được tô sáng để bước tới'
                  : activeBuffTarget.def.id === 'queen_blink' && activeBuffTarget.step === 1
                  ? 'Chọn quân Hậu của bạn'
                  : activeBuffTarget.def.id === 'queen_blink' && activeBuffTarget.step === 2
                  ? 'Chọn ô trống an toàn để dịch chuyển'
                  : activeBuffTarget.def.id === 'knight_double_jump' && activeBuffTarget.step === 1
                  ? 'Bước 1/3: Chọn quân Mã của bạn'
                  : activeBuffTarget.def.id === 'knight_double_jump' && activeBuffTarget.step === 2
                  ? 'Bước 2/3: Chọn nước nhảy thứ 1'
                  : activeBuffTarget.def.id === 'knight_double_jump' && activeBuffTarget.step === 3
                  ? 'Bước 3/3: Chọn nước nhảy thứ 2 (không ăn quân)'
                  : activeBuffTarget.def.id === 'rook_castle_any'
                  ? 'Chọn 1 quân Xe đồng minh để đổi chỗ với Vua'
                  : activeBuffTarget.def.id === 'rook_rampage' && activeBuffTarget.step === 1
                  ? 'Chọn quân Xe của bạn'
                  : activeBuffTarget.def.id === 'rook_rampage' && activeBuffTarget.step === 2
                  ? 'Chọn quân địch trên đường thẳng để tiêu diệt'
                  : activeBuffTarget.def.id === 'pawn_retreat' && activeBuffTarget.step === 1
                  ? 'Chọn quân Tốt thứ 1 để gắn Lùi Bước vĩnh viễn'
                  : activeBuffTarget.def.id === 'pawn_retreat' && activeBuffTarget.step === 2
                  ? 'Chọn quân Tốt thứ 2 để gắn Lùi Bước vĩnh viễn'
                  : activeBuffTarget.def.id === 'pawn_forward_capture' && activeBuffTarget.step === 1
                  ? 'Chọn quân Tốt có địch ngay phía trước'
                  : activeBuffTarget.def.id === 'pawn_forward_capture' && activeBuffTarget.step === 2
                  ? 'Chọn quân địch ngay phía trước để ăn'
                  : activeBuffTarget.def.id === 'instant_promote' && activeBuffTarget.step === 1
                  ? 'Bước 1: Chọn quân Tốt muốn phong thành Hậu'
                  : activeBuffTarget.def.id === 'instant_promote' && activeBuffTarget.step === 2
                  ? 'Bước 2: Chọn 1 Mã/Tượng hoặc 1 Xe để hy sinh'
                  : activeBuffTarget.def.id === 'instant_promote' && activeBuffTarget.step >= 3
                  ? `Bước ${activeBuffTarget.step}: Chọn quân Tốt tiếp theo để hy sinh`
                  : 'Chọn ô mục tiêu được tô sáng trên bàn cờ'}
              </span>
              <button
                onClick={onCancelActiveBuff}
                style={{
                  background: 'rgba(0,0,0,0.35)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#fff',
                  borderRadius: 4,
                  padding: '2px 8px',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                Hủy
              </button>
            </div>
          )}

          {!activeBuffTarget && game.extraTurnPending && (
            <div className="variant-banner info">
              <span>⏩ Lượt Kép đang bật: Sau nước này bạn được đi thêm 1 nước!</span>
            </div>
          )}

          {!activeBuffTarget && game.extraTurnNoCapture && (
            <div className="variant-banner info">
              <span>⏩ Nước đi thứ 2 (Lượt Kép): Không được ăn quân ở nước này.</span>
            </div>
          )}

          {!activeBuffTarget && game.pawnSprintActive[game.turn] && (
            <div className="variant-banner info">
              <span>⚡ Tốt Thần Tốc đang bật: 1 Tốt ngoài hàng xuất phát được tiến 2 ô!</span>
            </div>
          )}

          {!activeBuffTarget && game.pawnForwardCaptureActive && (
            <div className="variant-banner info">
              <span>🗡️ Tốt Xung Phong: Lượt này Tốt có thể ăn thẳng 1 ô!</span>
            </div>
          )}

          {!activeBuffTarget && game.isCheckmateIgnoreKing && (
            <div className="variant-banner warning">
              <span>⚠️ Vua bị chiếu hết! Bạn có thể bỏ qua Vua và đi quân khác.</span>
            </div>
          )}

          {!activeBuffTarget &&
            game.status === 'playing' &&
            !game.inCheck[game.turn] &&
            stalemateEscapeSkills.length > 0 && (
              <div className="variant-banner info">
                <span>
                  ⚡ Hết nước đi thường! Hãy dùng kỹ năng ({stalemateEscapeSkills.map((s) => `${s.icon} ${s.name}`).join(', ')}) để thay cho lượt của bạn.
                </span>
              </div>
            )}

          {game.activeEvent && game.activeEvent.pliesLeft > 0 && (
            <div
              className="variant-banner info"
              style={{
                borderColor: '#facc15',
                background: 'rgba(250, 204, 21, 0.14)',
              }}
            >
              <span>
                {game.activeEvent.icon}{' '}
                <strong>Event {game.activeEvent.name}</strong> (còn{' '}
                {game.activeEvent.pliesLeft} nửa nước): {game.activeEvent.description}
              </span>
            </div>
          )}

          {game.banishedPieces && game.banishedPieces.length > 0 && (
            <div
              className="variant-banner info"
              style={{
                borderColor: '#a855f7',
                background: 'rgba(168, 85, 247, 0.16)',
                flexDirection: 'column',
                alignItems: 'flex-start',
                gap: 4,
              }}
            >
              <span>
                🌀 <strong>Phong Ấn Hư Không</strong> — Quân đang bị trục xuất:
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {game.banishedPieces.map((entry, idx) => {
                  const icon =
                    entry.piece.type === 'k'
                      ? '♚'
                      : entry.piece.type === 'q'
                      ? '♛'
                      : entry.piece.type === 'r'
                      ? '♜'
                      : entry.piece.type === 'b'
                      ? '♝'
                      : entry.piece.type === 'n'
                      ? '♞'
                      : '♟';
                  const ownerLabel = entry.owner === 'w' ? 'Trắng' : 'Đen';
                  return (
                    <span
                      key={`${entry.piece.id}-${idx}`}
                      style={{
                        background: 'rgba(0,0,0,0.35)',
                        border: '1px solid rgba(168, 85, 247, 0.55)',
                        borderRadius: 6,
                        padding: '2px 8px',
                        fontSize: 12,
                        fontWeight: 600,
                        color: '#f3e8ff',
                      }}
                    >
                      {icon} {ownerLabel} · còn {entry.turnsLeft} lượt
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* DUAL BUFF TRAYS */}
          <div className="buff-tray">
            <div className="buff-tray-header">
              <div className="buff-tray-title">
                <span>✨ Khay Buff & Tiến Độ</span>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 4,
                    marginLeft: 6,
                    background:
                      game.settings.mode === 'standard' ? '#2b3324' : '#2b2926',
                    border:
                      game.settings.mode === 'standard'
                        ? '1px solid #638c3a'
                        : '1px solid #46423d',
                    color:
                      game.settings.mode === 'standard' ? '#a3d96c' : '#bababa',
                  }}
                >
                  {game.settings.mode === 'standard'
                    ? '⚖️ Tiêu chuẩn (Khóa)'
                    : '⚙️ Tùy chỉnh'}
                </span>
              </div>
              <button
                onClick={() => setTrayFlipped((f) => !f)}
                style={{
                  border: '1px solid #46423d',
                  background: '#2b2926',
                  color: '#e6e4e1',
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 4,
                  cursor: 'pointer',
                }}
                title="Đảo thứ tự trên/dưới của 2 khay Buff"
              >
                ⇅ {trayFlipped ? 'Trắng trên' : 'Đen trên'}
              </button>
            </div>

            {trayOrder.map((c) => renderPlayerTray(c))}

            <div className="buff-desc-bar">
              {hoveredBuff ? (
                <>
                  <strong>
                    {hoveredBuff.icon} {hoveredBuff.name}:
                  </strong>{' '}
                  {hoveredBuff.description}
                </>
              ) : (
                <span style={{ color: '#8b8987' }}>
                  Di chuột vào Buff để xem chi tiết. Thanh tiến độ cập nhật đồng thời cho mọi cấp!
                </span>
              )}
            </div>
          </div>

          {/* MOVES LIST */}
          <div className="moves-container" ref={movesListRef}>
            {moveRows.length === 0 ? (
              <div
                style={{
                  padding: '20px 16px',
                  textAlign: 'center',
                  color: '#7d7b78',
                  fontSize: 13,
                }}
              >
                Trắng đi trước. Ăn quân để tích lũy điều kiện mở Buff!
              </div>
            ) : (
              moveRows.map((row, i) => (
                <div key={i} className="move-row">
                  <span className="move-num">{row.num}.</span>
                  {row.w ? (
                    <div
                      className={`move-cell ${currentPly === row.w.idx ? 'active-ply' : ''}`}
                      onClick={() =>
                        onSelectPly(
                          row.w!.idx === game.history.length - 1 ? null : row.w!.idx
                        )
                      }
                    >
                      <span>{row.w.san}</span>
                      {row.w.hasBuff && <span className="move-buff-dot">✨</span>}
                    </div>
                  ) : (
                    <div />
                  )}
                  {row.b ? (
                    <div
                      className={`move-cell ${currentPly === row.b.idx ? 'active-ply' : ''}`}
                      onClick={() =>
                        onSelectPly(
                          row.b!.idx === game.history.length - 1 ? null : row.b!.idx
                        )
                      }
                    >
                      <span>{row.b.san}</span>
                      {row.b.hasBuff && <span className="move-buff-dot">✨</span>}
                    </div>
                  ) : (
                    <div />
                  )}
                </div>
              ))
            )}
            <div ref={movesEndRef} />
          </div>

          {/* PLAYBACK CONTROLS */}
          <div className="playback-bar">
            <button
              className="playback-btn"
              disabled={game.history.length === 0 || currentPly <= 0}
              onClick={() => onSelectPly(0)}
              title="Nước đầu tiên"
            >
              |&lt;
            </button>
            <button
              className="playback-btn"
              disabled={game.history.length === 0 || currentPly <= 0}
              onClick={() => onSelectPly(Math.max(0, currentPly - 1))}
              title="Lùi 1 nước"
            >
              &lt;
            </button>
            <button
              className="playback-btn"
              disabled={viewIndex === null}
              onClick={() => {
                if (viewIndex === null) return;
                if (viewIndex + 1 >= game.history.length - 1) onSelectPly(null);
                else onSelectPly(viewIndex + 1);
              }}
              title="Tiến 1 nước"
            >
              &gt;
            </button>
            <button
              className="playback-btn"
              disabled={viewIndex === null}
              onClick={() => onSelectPly(null)}
              title="Nước mới nhất"
            >
              &gt;|
            </button>
            <button
              className="playback-btn"
              onClick={onFlipBoard}
              title="Xoay bàn cờ"
            >
              ⇅
            </button>
          </div>

          {/* COMPACT IN-MATCH ACTIONS (keeps move list clearly visible!) */}
          <div className="panel-actions in-match-compact">
            <div className="action-row">
              {onlineSession?.status === 'ready' && onlineSession.isHost && (
                <button
                  className="chess-btn-primary"
                  style={{ flex: 2 }}
                  onClick={onStartOnlineMatch}
                >
                  ▶️ Bắt đầu trận đấu
                </button>
              )}
              {game.status === 'playing' &&
                (onlineSession ? onlineSession.status === 'playing' : sandboxMode || matchStarted) && (
                  <>
                    <button
                      className="chess-btn-secondary"
                      onClick={onDraw}
                    >
                      🤝 Cầu hòa
                    </button>
                    <button
                      className="chess-btn-secondary"
                      onClick={() => {
                        if (!resignConfirm) {
                          setResignConfirm(true);
                        } else {
                          setResignConfirm(false);
                          onResign();
                        }
                      }}
                      style={
                        resignConfirm
                          ? { background: '#7a2727', borderColor: '#ff7b72', color: '#fff' }
                          : undefined
                      }
                    >
                      {resignConfirm ? '⚠️ Xác nhận đầu hàng?' : '🏳️ Đầu hàng'}
                    </button>
                  </>
                )}
              {!isMatchLocked && !onlineSession && (
                <>
                  <button
                    className="chess-btn-secondary"
                    style={{ flex: 1 }}
                    onClick={() => onChangeTab('setup')}
                  >
                    ⚙️ Thiết lập ván
                  </button>
                  {!sandboxMode && (
                    <button
                      className="chess-btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => onStartMatch?.()}
                    >
                      ▶️ {matchStarted && game.status === 'finished' ? 'Chơi lại' : 'Bắt đầu'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      ) : activeTab === 'setup' ? (
        <div className="setup-tab-scroll">
          <h3 style={{ marginTop: 0, marginBottom: 6, color: '#fff', fontSize: 15 }}>
            ⚙️ Thiết lập trận đấu & Chế độ
          </h3>
          <p style={{ fontSize: 12, color: '#9ca3af', marginTop: 0, marginBottom: 12 }}>
            Chọn thời gian, chế độ chơi, Bot AI hoặc chơi Online. Khi vào trận, bảng Ván đấu sẽ gọn gàng hơn để hiển thị đầy đủ lịch sử nước đi.
          </p>

          <div className="panel-actions setup-panel-card">
            {!onlineSession && (
              <>
                <div className="setup-section-label">⏱️ Thời gian</div>
                <div className="time-select-row">
                  {[
                    { label: '3 phút', val: 3 },
                    { label: '10 phút', val: 10 },
                    { label: '30 phút', val: 30 },
                    { label: 'Không giới hạn', val: null },
                  ].map((t) => (
                    <button
                      key={t.label}
                      className={`time-pill ${selectedMinutes === t.val ? 'active' : ''}`}
                      onClick={() => onNewGame(t.val)}
                      disabled={isMatchLocked}
                      style={isMatchLocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="setup-section-label" style={{ marginTop: 10 }}>
              🎮 Chế độ chơi
            </div>
            <div className="setup-mode-grid">
              {!onlineSession && (
                <button
                  className="chess-btn-secondary"
                  onClick={onOpenSettings}
                  style={isMatchLocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                  disabled={isMatchLocked}
                >
                  {game.settings.mode === 'standard' ? '⚖️ Chế độ / Cài đặt' : '⚙️ Cài đặt Buff'}
                </button>
              )}
              <button
                className="chess-btn-secondary"
                onClick={onOpenOnline}
                style={isMatchLocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                disabled={isMatchLocked}
              >
                🌐 Chơi Online
              </button>
              {!onlineSession && onToggleSandboxMode && (
                <button
                  className={`chess-btn-secondary${sandboxMode ? ' active' : ''}`}
                  onClick={onToggleSandboxMode}
                  style={isMatchLocked ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}
                  disabled={isMatchLocked}
                >
                  {sandboxMode ? '🧪 Đang Test' : '🧪 Chế độ Test'}
                </button>
              )}
              {!onlineSession && onToggleBot && (
                <button
                  className={`chess-btn-secondary${botConfig?.enabled ? ' active' : ''}`}
                  onClick={onToggleBot}
                  disabled={isMatchLocked}
                  style={{
                    ...(botConfig?.enabled
                      ? { background: '#2d4a22', borderColor: '#81b64c', color: '#fff' }
                      : {}),
                    ...(isMatchLocked ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                  }}
                >
                  {botConfig?.enabled ? '🤖 Đang đấu Bot' : '🤖 Đấu Bot'}
                </button>
              )}
            </div>

            <div className="action-row" style={{ marginTop: 10 }}>
              {onlineSession?.status === 'ready' && onlineSession.isHost && (
                <button
                  className="chess-btn-primary"
                  style={{ flex: 2 }}
                  onClick={onStartOnlineMatch}
                >
                  ▶️ Bắt đầu trận đấu
                </button>
              )}
              {!onlineSession && !sandboxMode && (
                !isMatchLocked ? (
                  <button
                    className="chess-btn-primary"
                    style={{ flex: 1 }}
                    onClick={() => {
                      onStartMatch?.();
                      onChangeTab('play');
                    }}
                  >
                    ▶️ {matchStarted && game.status === 'finished' ? 'Chơi lại' : 'Bắt đầu'}
                  </button>
                ) : (
                  <button
                    className="chess-btn-primary"
                    style={{ flex: 1, opacity: 0.5, cursor: 'not-allowed' }}
                    disabled
                  >
                    🔒 Đang đấu
                  </button>
                )
              )}
              {!onlineSession && sandboxMode && (
                <button
                  className="chess-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => onNewGame(selectedMinutes)}
                >
                  Ván mới
                </button>
              )}
            </div>

            {isMatchLocked && (
              <div
                style={{
                  marginTop: 8,
                  fontSize: 11.5,
                  color: '#fbbf24',
                  textAlign: 'center',
                }}
              >
                🔒 Đang trong trận — hãy bấm Đầu hàng ở tab Ván đấu để đổi chế độ hoặc chơi ván mới.
              </div>
            )}

            {!onlineSession && !sandboxMode && botConfig?.enabled && (
              <div
                style={{
                  marginTop: 10,
                  padding: '10px',
                  background: '#1e1d1b',
                  border: '1px solid #3c3a36',
                  borderRadius: 6,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 7,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
                  <span style={{ color: '#cbd5e1', fontWeight: 600 }}>
                    {botThinking ? '🤖 Bot đang suy nghĩ...' : '🤖 Bot Hybrid (Stockfish + AI)'}
                  </span>
                  <span style={{ color: '#a3d96c', fontWeight: 700 }}>
                    {botConfig.elo} Elo ({getEloLabel(botConfig.elo)})
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 10.5, color: '#9ca3af' }}>{MIN_BOT_ELO}</span>
                  <input
                    type="range"
                    min={MIN_BOT_ELO}
                    max={MAX_BOT_ELO}
                    step={50}
                    value={botConfig.elo}
                    disabled={isMatchLocked}
                    onChange={(e) => onChangeBotElo?.(Number(e.target.value))}
                    style={{
                      flex: 1,
                      accentColor: '#81b64c',
                      cursor: isMatchLocked ? 'not-allowed' : 'pointer',
                    }}
                  />
                  <span style={{ fontSize: 10.5, color: '#9ca3af' }}>{MAX_BOT_ELO}</span>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {(['b', 'w'] as Color[]).map((c) => (
                    <button
                      key={c}
                      className={`time-pill ${botConfig.color === c ? 'active' : ''}`}
                      style={{
                        flex: 1,
                        padding: '4px 6px',
                        fontSize: 11.5,
                        ...(isMatchLocked ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                      }}
                      disabled={isMatchLocked}
                      onClick={() => onChangeBotColor?.(c)}
                    >
                      {c === 'b' ? 'Bot cầm Đen' : 'Bot cầm Trắng'}
                    </button>
                  ))}
                </div>
                {botLearnedGames > 0 && (
                  <div style={{ fontSize: 10.5, color: '#94a3b8', textAlign: 'right' }}>
                    🧠 Đã tự học trọng số Buff qua {botLearnedGames} ván
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rules-scroll">
          <h3 style={{ marginTop: 0, color: '#fff', fontSize: 16 }}>
            ♟️ Luật Cờ Vua Biến Thể Buff
          </h3>
          <ul style={{ paddingLeft: 18, margin: '8px 0 16px 0' }}>
            <li>
              <strong>Điều kiện thắng:</strong> Ăn sạch toàn bộ quân đối phương (hoặc đối phương hết giờ / đầu hàng).
            </li>
            <li>
              <strong>Luật Vua đặc biệt:</strong> Khi bị chiếu vẫn phải cứu Vua. Nhưng nếu bị <strong>chiếu hết</strong>, Vua không được đi và bạn được quyền đi quân khác.
            </li>
            <li>
              <strong>Mất Vua:</strong> Nếu Vua bị ăn, Vua biến mất và bên bị ăn Vua sẽ <strong>mất toàn bộ Buff</strong> đang sở hữu, <strong>tất cả điều kiện nhận Buff tăng thêm 1 Tốt</strong>, và chỉ được đi thêm tối đa <strong>15 nước</strong> (tới nước thứ 16 tự động thua; nếu chiếu hết được đối phương trong 15 nước này thì ván cờ <strong>Hòa</strong>). (Ăn Vua không nhận Buff).
            </li>
            <li>
              <strong>Luật hòa:</strong> Bỏ luật hòa thiếu quân. Stalemate (hết nước) chỉ hòa khi người tới lượt không còn cả nước đi hợp lệ lẫn kỹ năng có thể dùng để thay lượt hoặc mở nước đi (ví dụ: <strong>Thiên Thạch</strong>, <strong>Tốt Xung Phong</strong>, <strong>Hồi Sinh Tốt</strong>...). Ngoài ra hòa khi thỏa thuận, lặp thế cờ 3 lần hoặc luật 50 nước.
            </li>
          </ul>

          <h4 style={{ color: '#81b64c', margin: '16px 0 6px 0' }}>
            🎁 Danh sách Event (Mỗi {EVENT_TRIGGER_INTERVAL} nước quay 1 lần)
          </h4>
          <p style={{ fontSize: 12, color: '#bdbab5', margin: '0 0 8px 0' }}>
            Tất cả Event đều đối xứng và cân bằng cho cả hai bên, chỉ giúp ván đấu kịch tính hơn.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
            {ALL_EVENTS.map((ev) => (
              <div
                key={ev.id}
                style={{
                  padding: '7px 10px',
                  borderRadius: 6,
                  background: 'rgba(255,255,255,0.03)',
                  borderLeft: '3px solid #facc15',
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 700, color: '#fff', display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span>{ev.icon}</span>
                  <span>{ev.name}</span>
                </div>
                <div style={{ color: '#c4c1bc', marginTop: 2 }}>{ev.description}</div>
              </div>
            ))}
          </div>

          <h4 style={{ color: '#81b64c', margin: '12px 0 6px 0' }}>
            ✨ Danh sách Buff theo Cấp Bậc
          </h4>
          {ALL_DISPLAY_TIERS.map((tier) => {
            const list = Object.values(BUFF_CATALOG).filter((b) => b.tier === tier);
            const cfg = game.settings.tierConfig[tier];
            return (
              <div key={tier} style={{ marginBottom: 14 }}>
                <div
                  className={`buff-tier-label tier-${tier}`}
                  style={{ width: 'auto', display: 'inline-flex', gap: 8, marginBottom: 6 }}
                >
                  <span>
                    {TIER_LABELS[tier]}{' '}
                    {tier === 'special'
                      ? '(Độc quyền Event)'
                      : `(${formatGroupsSummary(cfg)})`}
                  </span>
                  <span>
                    {tier === 'special'
                      ? 'Chỉ nhận qua Event'
                      : cfg.enabled
                      ? `Tối đa ${cfg.max}`
                      : 'Đã tắt'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {list.map((b) => (
                    <div
                      key={b.id}
                      style={{
                        background: '#211f1d',
                        padding: '6px 8px',
                        borderRadius: 4,
                        border: '1px solid #35322e',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#fff', fontSize: 12.5 }}>
                        {b.icon} {b.name}{' '}
                        <span style={{ color: '#8b8987', fontWeight: 500, fontSize: 11 }}>
                          ({b.kind === 'passive' ? 'Nội tại' : b.costsTurn ? 'Chủ động - Tốn lượt' : 'Chủ động - Free'})
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: '#bababa', marginTop: 2 }}>
                        {b.description}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {infoBuff && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.65)',
            zIndex: 120,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setInfoBuff(null)}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 420,
              background: '#1e1c1a',
              border: '1.5px solid #4b5563',
              borderRadius: 12,
              padding: '16px 18px',
              color: '#f3f4f6',
              boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>
                {infoBuff.icon} {infoBuff.name}
              </div>
              <button
                type="button"
                onClick={() => setInfoBuff(null)}
                style={{
                  background: '#33302c',
                  border: '1px solid #4b5563',
                  color: '#e5e7eb',
                  borderRadius: 6,
                  padding: '2px 8px',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                ✕
              </button>
            </div>
            <div style={{ fontSize: 12, color: '#a8a29e', marginBottom: 10 }}>
              Bậc: <strong>{TIER_LABELS[infoBuff.tier]}</strong> • Loại:{' '}
              <strong>
                {infoBuff.kind === 'active'
                  ? infoBuff.costsTurn
                    ? 'Chủ động (Tốn lượt)'
                    : 'Chủ động (Không mất lượt)'
                  : infoBuff.maxUses
                  ? `Nội tại (${infoBuff.maxUses} lần)`
                  : 'Nội tại (Vĩnh viễn)'}
              </strong>
            </div>
            <div style={{ fontSize: 13.5, lineHeight: 1.5, marginBottom: 10 }}>{infoBuff.description}</div>
            <div
              style={{
                background: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                borderRadius: 8,
                padding: '8px 10px',
                fontSize: 12.5,
                lineHeight: 1.45,
                color: '#fde68a',
              }}
            >
              <strong>📌 Chi tiết & Lưu ý:</strong>{' '}
              {infoBuff.detailNotes ?? infoBuff.description}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
});
