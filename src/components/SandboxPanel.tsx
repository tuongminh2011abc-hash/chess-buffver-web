import React, { useState } from 'react';
import {
  DEFAULT_BOT_ELO,
  getEloLabel,
  MAX_BOT_ELO,
  MIN_BOT_ELO,
} from '../engine/botAI';
import { BUFF_CATALOG } from '../engine/buffs';
import { ALL_EVENTS } from '../engine/events';
import type { BuffDef, BuffTier, Color, EventId, PieceType } from '../engine/types';
import { ChessPieceSvg } from './ChessPieces';

export type SandboxTool = 'play' | 'erase' | { type: PieceType; color: Color };

interface SandboxPanelProps {
  tool: SandboxTool;
  onSelectTool: (tool: SandboxTool) => void;
  currentTurn: Color;
  onToggleTurn: () => void;
  onClearBoard: () => void;
  onKingsOnlyBoard: () => void;
  onResetStandardBoard: () => void;
  onGiveBuff: (color: Color, buff: BuffDef) => void;
  onClearBuffs: (color: Color) => void;
  onTriggerEvent: (eventId?: EventId) => void;
  onApplyEventNow: (eventId: EventId) => void;
  onClearEvents: () => void;
  playedEventIds?: EventId[];
  onExitSandbox: () => void;
  botActive?: boolean;
  botElo?: number;
  botColor?: Color;
  botThinking?: boolean;
  onChangeBotElo?: (elo: number) => void;
  onChangeBotColor?: (color: Color) => void;
  onStartSandboxBot?: () => void;
  onStopSandboxBot?: () => void;
}

const PIECE_TYPES: PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p'];

const TIER_FILTERS: { id: 'all' | BuffTier; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'special', label: 'Đặc biệt' },
  { id: 'ultimate', label: 'Tối thượng' },
  { id: 'rare', label: 'Cao cấp' },
  { id: 'uncommon', label: 'Trung cấp' },
  { id: 'common', label: 'Sơ cấp' },
];

const TIER_ORDER: Record<BuffTier, number> = {
  special: -1,
  ultimate: 0,
  rare: 1,
  uncommon: 2,
  common: 3,
};

export const SandboxPanel: React.FC<SandboxPanelProps> = ({
  tool,
  onSelectTool,
  currentTurn,
  onToggleTurn,
  onClearBoard,
  onKingsOnlyBoard,
  onResetStandardBoard,
  onGiveBuff,
  onClearBuffs,
  onTriggerEvent,
  onApplyEventNow,
  onClearEvents,
  playedEventIds = [],
  onExitSandbox,
  botActive = false,
  botElo = DEFAULT_BOT_ELO,
  botColor = 'b',
  botThinking = false,
  onChangeBotElo,
  onChangeBotColor,
  onStartSandboxBot,
  onStopSandboxBot,
}) => {
  const [buffTargetColor, setBuffTargetColor] = useState<Color>(currentTurn);
  const [tierFilter, setTierFilter] = useState<'all' | BuffTier>('all');
  const [showBotControls, setShowBotControls] = useState(botActive);

  const allBuffs = Object.values(BUFF_CATALOG)
    .filter((b) => tierFilter === 'all' || b.tier === tierFilter)
    .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]);

  const isPieceSelected = (type: PieceType, color: Color) =>
    typeof tool === 'object' && tool.type === type && tool.color === color;

  return (
    <div className="sandbox-panel">
      <div className="sandbox-header">
        <div>
          <div className="sandbox-title">🧪 Chế độ Test (Sandbox)</div>
          <div className="sandbox-sub">Tự do đặt/thu hồi quân &amp; chọn bất kỳ Buff nào</div>
        </div>
        <button className="sandbox-exit-btn" onClick={onExitSandbox}>
          ✖ Thoát
        </button>
      </div>

      {/* Sandbox Bot Integration */}
      <div className="sandbox-section">
        <div className="sandbox-mode-row" style={{ alignItems: 'center' }}>
          <button
            type="button"
            className={`sandbox-tool-btn${showBotControls || botActive ? ' active' : ''}`}
            onClick={() => setShowBotControls((v) => !v)}
            style={{ flex: 1 }}
          >
            {botActive
              ? botThinking
                ? `🤖 Bot (${botElo}) đang nghĩ...`
                : `🤖 Bot (${botElo}) đang bật`
              : '🤖 Bot (Chọn Elo)'}
          </button>
          {botActive && onStopSandboxBot && (
            <button
              type="button"
              className="sandbox-tool-btn danger"
              onClick={onStopSandboxBot}
            >
              ⏹️ Dừng
            </button>
          )}
        </div>

        {(showBotControls || botActive) && (
          <div
            style={{
              marginTop: 8,
              padding: '10px',
              background: '#1e1d1b',
              border: '1px solid #3c3a36',
              borderRadius: 6,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12 }}>
              <span style={{ color: '#cbd5e1', fontWeight: 600 }}>Mức Elo Bot</span>
              <span style={{ color: '#a3d96c', fontWeight: 700 }}>
                {botElo} Elo ({getEloLabel(botElo)})
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 10.5, color: '#9ca3af' }}>{MIN_BOT_ELO}</span>
              <input
                type="range"
                min={MIN_BOT_ELO}
                max={MAX_BOT_ELO}
                step={50}
                value={botElo}
                onChange={(e) => onChangeBotElo?.(Number(e.target.value))}
                style={{ flex: 1, accentColor: '#81b64c', cursor: 'pointer' }}
              />
              <span style={{ fontSize: 10.5, color: '#9ca3af' }}>{MAX_BOT_ELO}</span>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              {(['b', 'w'] as Color[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`time-pill ${botColor === c ? 'active' : ''}`}
                  style={{ flex: 1, padding: '4px 6px', fontSize: 11.5 }}
                  onClick={() => onChangeBotColor?.(c)}
                >
                  {c === 'b' ? 'Bot cầm Đen' : 'Bot cầm Trắng'}
                </button>
              ))}
            </div>
            {botActive ? (
              <button
                type="button"
                className="sandbox-tool-btn danger"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={onStopSandboxBot}
              >
                ⏹️ Dừng Bot
              </button>
            ) : (
              <button
                type="button"
                className="primary-btn"
                style={{ width: '100%', padding: '8px 10px', fontSize: 13 }}
                onClick={onStartSandboxBot}
              >
                ▶️ Bắt đầu đấu Bot
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tool mode selector */}
      <div className="sandbox-section">
        <div className="sandbox-section-label">1. Công cụ bàn cờ</div>
        <div className="sandbox-mode-row">
          <button
            className={`sandbox-tool-btn${tool === 'play' ? ' active' : ''}`}
            onClick={() => onSelectTool('play')}
          >
            🖱️ Di chuyển / Tung chiêu
          </button>
          <button
            className={`sandbox-tool-btn danger${tool === 'erase' ? ' active' : ''}`}
            onClick={() => onSelectTool('erase')}
          >
            🗑️ Thu hồi quân
          </button>
        </div>

        {/* Piece palette */}
        <div className="sandbox-piece-grid">
          {(['w', 'b'] as Color[]).map((color) =>
            PIECE_TYPES.map((type) => (
              <button
                key={`${color}-${type}`}
                className={`sandbox-piece-btn${isPieceSelected(type, color) ? ' active' : ''}`}
                onClick={() => onSelectTool({ type, color })}
                title={`Đặt ${color === 'w' ? 'Trắng' : 'Đen'} (${type.toUpperCase()})`}
              >
                <ChessPieceSvg type={type} color={color} />
              </button>
            ))
          )}
        </div>

        {/* Quick board actions */}
        <div className="sandbox-quick-row">
          <button className="sandbox-mini-btn" onClick={onToggleTurn}>
            🔄 Lượt: <strong>{currentTurn === 'w' ? 'Trắng' : 'Đen'}</strong>
          </button>
          <button className="sandbox-mini-btn" onClick={onKingsOnlyBoard}>
            👑 Chỉ 2 Vua
          </button>
          <button className="sandbox-mini-btn" onClick={onClearBoard}>
            🧹 Xóa sạch
          </button>
          <button className="sandbox-mini-btn" onClick={onResetStandardBoard}>
            ♟️ Xếp chuẩn
          </button>
        </div>
      </div>

      {/* Unlimited Buff Armory */}
      <div className="sandbox-section sandbox-armory">
        <div className="sandbox-armory-head">
          <div className="sandbox-section-label">2. Kho Buff (Không điều kiện)</div>
          <div className="sandbox-color-switch">
            <button
              className={`sandbox-color-pill${buffTargetColor === 'w' ? ' active' : ''}`}
              onClick={() => setBuffTargetColor('w')}
            >
              ⚪ Trắng
            </button>
            <button
              className={`sandbox-color-pill${buffTargetColor === 'b' ? ' active' : ''}`}
              onClick={() => setBuffTargetColor('b')}
            >
              ⚫ Đen
            </button>
            <button
              className="sandbox-color-pill danger"
              onClick={() => onClearBuffs(buffTargetColor)}
              title="Xóa hết buff của phe đang chọn"
            >
              🗑️
            </button>
          </div>
        </div>

        <div className="sandbox-tier-tabs">
          {TIER_FILTERS.map((tf) => (
            <button
              key={tf.id}
              className={`sandbox-tier-tab${tierFilter === tf.id ? ' active' : ''}`}
              onClick={() => setTierFilter(tf.id)}
            >
              {tf.label}
            </button>
          ))}
        </div>

        <div className="sandbox-buff-list">
          {allBuffs.map((buff) => (
            <button
              key={buff.id}
              className={`sandbox-buff-item tier-${buff.tier}`}
              onClick={() => onGiveBuff(buffTargetColor, buff)}
              title={buff.description}
            >
              <span className="sandbox-buff-icon">{buff.icon}</span>
              <span className="sandbox-buff-info">
                <span className="sandbox-buff-name">{buff.name}</span>
                <span className="sandbox-buff-desc">{buff.shortDesc}</span>
              </span>
              <span className="sandbox-buff-add">+ Thêm</span>
            </button>
          ))}
        </div>
      </div>

      {/* Event Tester */}
      <div className="sandbox-section">
        <div className="sandbox-armory-head">
          <div className="sandbox-section-label">3. Test Event ({ALL_EVENTS.length})</div>
          <div className="sandbox-color-switch">
            <button
              className="sandbox-color-pill active"
              onClick={() => onTriggerEvent()}
              title="Hiện thông báo 3s rồi quay hòm CS2 ngẫu nhiên"
            >
              🎰 Quay ngẫu nhiên
            </button>
            <button
              className="sandbox-color-pill danger"
              onClick={onClearEvents}
              title="Xóa Event đang chạy, hộp quà & pending event"
            >
              🧹
            </button>
          </div>
        </div>

        <div className="sandbox-buff-list" style={{ maxHeight: 220 }}>
          {ALL_EVENTS.map((ev) => {
            const alreadyPlayed = playedEventIds.includes(ev.id);
            return (
              <div
                key={ev.id}
                className="sandbox-buff-item"
                style={{ cursor: 'default', opacity: alreadyPlayed ? 0.55 : 1 }}
                title={alreadyPlayed ? `${ev.description} (Đã ra trong ván này)` : ev.description}
              >
                <span className="sandbox-buff-icon">{ev.icon}</span>
                <span className="sandbox-buff-info">
                  <span className="sandbox-buff-name">
                    {ev.name}
                    {alreadyPlayed && (
                      <span style={{ marginLeft: 6, fontSize: 10, color: '#9ca3af', fontWeight: 600 }}>
                        (Đã ra)
                      </span>
                    )}
                  </span>
                  <span className="sandbox-buff-desc">{ev.shortDesc}</span>
                </span>
                <span style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="sandbox-mini-btn"
                    style={{ padding: '3px 6px', fontSize: 10.5 }}
                    disabled={alreadyPlayed}
                    onClick={() => onTriggerEvent(ev.id)}
                    title={alreadyPlayed ? 'Event này đã ra (mỗi event chỉ ra 1 lần)' : 'Hiện thông báo 3s + quay hòm CS2 trúng Event này'}
                  >
                    🎰
                  </button>
                  <button
                    type="button"
                    className="sandbox-mini-btn"
                    style={{ padding: '3px 7px', fontSize: 10.5, borderColor: alreadyPlayed ? '#4b5563' : '#facc15', color: alreadyPlayed ? '#9ca3af' : '#fde047' }}
                    disabled={alreadyPlayed}
                    onClick={() => onApplyEventNow(ev.id)}
                    title={alreadyPlayed ? 'Event này đã ra (mỗi event chỉ ra 1 lần)' : 'Áp dụng ngay Event này không cần chờ quay'}
                  >
                    {alreadyPlayed ? 'Đã ra' : 'Chạy'}
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
