import React, { useEffect, useRef, useState } from 'react';
import type { OnlineSession } from '../firebase/onlineRoom';
import {
  BUFF_CATALOG,
  getTierConditionGroups,
  TIER_LABELS,
} from '../engine/buffs';
import type {
  BuffDef,
  BuffInstance,
  BuffTier,
  BuffTierConfig,
  CapturePieceKey,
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

function formatGroupsProgress(cfg: BuffTierConfig, gProg: number[] = []): string {
  const groups = getTierConditionGroups(cfg);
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

function getGroupsPercent(cfg: BuffTierConfig, gProg: number[] = []): number {
  const groups = getTierConditionGroups(cfg);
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
  activeTab: 'play' | 'rules';
  onChangeTab: (tab: 'play' | 'rules') => void;
  viewIndex: number | null;
  onSelectPly: (idx: number | null) => void;
  onFlipBoard: () => void;
  onNewGame: (minutes: number | null) => void;
  onOpenSettings: () => void;
  selectedMinutes: number | null;
  onResign: () => void;
  onDraw: () => void;
  activeBuffTarget: ActiveBuffTargetState | null;
  onTriggerActiveBuff: (inst: BuffInstance, def: BuffDef) => void;
  onCancelActiveBuff: () => void;
  onlineSession?: OnlineSession | null;
  onOpenOnline: () => void;
  onLeaveOnline: () => void;
}

const TIERS: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate'];

export const RightPanel: React.FC<RightPanelProps> = ({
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
  onTriggerActiveBuff,
  onCancelActiveBuff,
  onlineSession,
  onOpenOnline,
  onLeaveOnline,
}) => {
  const [trayFlipped, setTrayFlipped] = useState(false); // false = Đen trên / Trắng dưới, true = Trắng trên / Đen dưới
  const [hoveredBuff, setHoveredBuff] = useState<BuffDef | null>(null);
  const movesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (viewIndex === null && movesEndRef.current) {
      movesEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
          {TIERS.map((tier) => {
            const cfg = game.settings.tierConfig[tier];
            const gProg = game.groupProgress?.[color][tier] ?? [];
            const ownedCount = ownerBuffs.filter(
              (inst) => BUFF_CATALOG[inst.defId].tier === tier
            ).length;
            const pct = cfg.enabled ? getGroupsPercent(cfg, gProg) : 0;

            return (
              <div
                key={tier}
                className={`tier-prog-card ${!cfg.enabled ? 'disabled' : ''}`}
                title={`${TIER_LABELS[tier]}: ${
                  cfg.enabled
                    ? `Đang có ${ownedCount}/${cfg.max} • Tiến độ: ${formatGroupsProgress(
                        cfg,
                        gProg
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
                  {cfg.enabled ? formatGroupsProgress(cfg, gProg) : 'Đã tắt'}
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
          className={`panel-tab ${activeTab === 'rules' ? 'active' : ''}`}
          onClick={() => onChangeTab('rules')}
        >
          📖 Luật & Buff
        </button>
      </div>

      {activeTab === 'play' ? (
        <>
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
                  : activeBuffTarget.def.id === 'pawn_sidestep' && activeBuffTarget.step === 1
                  ? 'Chọn 1 quân Tốt của bạn'
                  : activeBuffTarget.def.id === 'pawn_sidestep' && activeBuffTarget.step === 2
                  ? 'Chọn ô trống bên trái/phải'
                  : activeBuffTarget.def.id === 'pawn_retreat' && activeBuffTarget.step === 1
                  ? 'Chọn quân Tốt thứ 1 để gắn Lùi Bước vĩnh viễn'
                  : activeBuffTarget.def.id === 'pawn_retreat' && activeBuffTarget.step === 2
                  ? 'Chọn quân Tốt thứ 2 để gắn Lùi Bước vĩnh viễn'
                  : activeBuffTarget.def.id === 'pawn_forward_capture' && activeBuffTarget.step === 1
                  ? 'Chọn quân Tốt có địch ngay phía trước'
                  : activeBuffTarget.def.id === 'pawn_forward_capture' && activeBuffTarget.step === 2
                  ? 'Chọn quân địch ngay phía trước để ăn'
                  : activeBuffTarget.def.id === 'instant_promote' && activeBuffTarget.step === 1
                  ? 'Bước 1/4: Chọn quân Tốt muốn phong thành Hậu'
                  : activeBuffTarget.def.id === 'instant_promote' && activeBuffTarget.step === 2
                  ? 'Bước 2/4: Chọn 1 Mã hoặc Tượng để hy sinh'
                  : activeBuffTarget.def.id === 'instant_promote' && activeBuffTarget.step === 3
                  ? 'Bước 3/4: Chọn quân Tốt thứ 1 để hy sinh'
                  : activeBuffTarget.def.id === 'instant_promote' && activeBuffTarget.step === 4
                  ? 'Bước 4/4: Chọn quân Tốt thứ 2 để hy sinh'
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
          <div className="moves-container">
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

          {/* BOTTOM ACTIONS */}
          <div className="panel-actions">
            {!onlineSession && (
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
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
            <div className="action-row">
              <button
                className="chess-btn-secondary"
                onClick={onDraw}
                disabled={game.status !== 'playing' || onlineSession?.status === 'waiting'}
              >
                🤝 Cầu hòa
              </button>
              <button
                className="chess-btn-secondary"
                onClick={onResign}
                disabled={game.status !== 'playing' || onlineSession?.status === 'waiting'}
              >
                🏳️ Đầu hàng
              </button>
            </div>
            <div className="action-row">
              {!onlineSession && (
                <button
                  className="chess-btn-secondary"
                  onClick={onOpenSettings}
                  style={{ flex: 1 }}
                >
                  {game.settings.mode === 'standard' ? '⚖️ Chế độ / Cài đặt' : '⚙️ Cài đặt Buff'}
                </button>
              )}
              <button
                className="chess-btn-secondary"
                onClick={onOpenOnline}
                style={{ flex: 1 }}
              >
                🌐 Chơi Online
              </button>
              {!onlineSession && (
                <button
                  className="chess-btn-primary"
                  style={{ flex: 1 }}
                  onClick={() => onNewGame(selectedMinutes)}
                >
                  Ván mới
                </button>
              )}
            </div>
          </div>
        </>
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
              <strong>Mất Vua:</strong> Nếu Vua bị ăn, Vua biến mất và bên bị ăn Vua sẽ <strong>mất toàn bộ Buff</strong> đang sở hữu (ăn Vua không nhận Buff).
            </li>
            <li>
              <strong>Luật hòa:</strong> Bỏ luật hòa thiếu quân và stalemate. Chỉ hòa khi thỏa thuận, lặp thế cờ 3 lần hoặc luật 50 nước.
            </li>
          </ul>

          <h4 style={{ color: '#81b64c', margin: '12px 0 6px 0' }}>
            ✨ Danh sách Buff theo Cấp Bậc
          </h4>
          {TIERS.map((tier) => {
            const list = Object.values(BUFF_CATALOG).filter((b) => b.tier === tier);
            const cfg = game.settings.tierConfig[tier];
            return (
              <div key={tier} style={{ marginBottom: 14 }}>
                <div
                  className={`buff-tier-label tier-${tier}`}
                  style={{ width: 'auto', display: 'inline-flex', gap: 8, marginBottom: 6 }}
                >
                  <span>
                    {TIER_LABELS[tier]} ({formatGroupsSummary(cfg)})
                  </span>
                  <span>{cfg.enabled ? `Tối đa ${cfg.max}` : 'Đã tắt'}</span>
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
    </aside>
  );
};
