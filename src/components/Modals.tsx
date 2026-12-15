import React, { useState } from 'react';
import { BUFF_CATALOG, TIER_LABELS } from '../engine/buffs';
import type {
  BuffDef,
  BuffInstance,
  BuffTier,
  CapturePieceKey,
  Color,
  GameSettings,
  GameState,
} from '../engine/types';

interface BuffDraftModalProps {
  draft: {
    color: Color;
    tier: BuffTier;
    choices: BuffDef[];
    selectedNewBuff: BuffDef | null;
  };
  tierMax: number;
  existingBuffs: BuffInstance[];
  rerollsLeft: number;
  maxRerolls: number;
  onSelectBuff: (buff: BuffDef) => void;
  onReroll: () => void;
  onReject: () => void;
  onChooseReplace: (replaceInstanceId: string | null) => void;
}

export const BuffDraftModal: React.FC<BuffDraftModalProps> = ({
  draft,
  tierMax,
  existingBuffs,
  rerollsLeft,
  maxRerolls,
  onSelectBuff,
  onReroll,
  onReject,
  onChooseReplace,
}) => {
  const tierBuffs = existingBuffs.filter(
    (b) => BUFF_CATALOG[b.defId].tier === draft.tier
  );
  const isTierFull = tierBuffs.length >= tierMax;

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ width: 680, maxWidth: '95vw' }}>
        {!draft.selectedNewBuff ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <div>
                <div
                  className={`buff-tier-label tier-${draft.tier}`}
                  style={{ width: 'auto', display: 'inline-flex', marginBottom: 4 }}
                >
                  ✨ BUFF {TIER_LABELS[draft.tier].toUpperCase()} ({tierBuffs.length}/
                  {tierMax})
                </div>
                <h3 style={{ margin: 0, fontSize: 18, color: '#fff' }}>
                  {draft.color === 'w' ? 'Trắng' : 'Đen'} — Chọn 1 trong 3 Buff
                </h3>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={onReject}
                  style={{
                    background: '#383531',
                    border: '1px solid #57524b',
                    color: '#fcd34d',
                    borderRadius: 5,
                    padding: '8px 12px',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  🚫 Từ chối (+1 Reroll)
                </button>
                <button
                  onClick={onReroll}
                  disabled={rerollsLeft <= 0}
                  style={{
                    background: rerollsLeft > 0 ? '#3f4b32' : '#2f2c28',
                    border:
                      rerollsLeft > 0 ? '1px solid #81b64c' : '1px solid #423e3a',
                    color: rerollsLeft > 0 ? '#fff' : '#7d7b78',
                    borderRadius: 5,
                    padding: '8px 12px',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: rerollsLeft > 0 ? 'pointer' : 'not-allowed',
                  }}
                >
                  🎲 Reroll ({rerollsLeft}/{maxRerolls})
                </button>
              </div>
            </div>

            {isTierFull && (
              <div
                style={{
                  background: 'rgba(245, 158, 11, 0.16)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: '#fcd34d',
                  borderRadius: 5,
                  padding: '6px 10px',
                  fontSize: 12,
                  marginBottom: 12,
                }}
              >
                ⚠️ Khay {TIER_LABELS[draft.tier]} đã đầy ({tierBuffs.length}/
                {tierMax}). Sau khi chọn, bạn sẽ chọn 1 Buff cũ để thay thế.
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${Math.max(1, draft.choices.length)}, 1fr)`,
                gap: 10,
              }}
            >
              {draft.choices.map((buff) => {
                const kindLabel =
                  buff.kind === 'passive'
                    ? 'Nội tại'
                    : buff.costsTurn
                    ? 'Chủ động (Tốn lượt)'
                    : 'Chủ động (Free)';
                return (
                  <button
                    key={buff.id}
                    onClick={() => onSelectBuff(buff)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      textAlign: 'left',
                      background: '#1e1c1a',
                      border: '1px solid #46423d',
                      borderRadius: 6,
                      padding: 12,
                      color: '#fff',
                      cursor: 'pointer',
                      transition: 'border-color 0.12s, transform 0.1s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = '#81b64c';
                      e.currentTarget.style.transform = 'translateY(-2px)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = '#46423d';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        width: '100%',
                        marginBottom: 8,
                      }}
                    >
                      <span style={{ fontSize: 24 }}>{buff.icon}</span>
                      <span
                        className={`buff-tier-label tier-${buff.tier}`}
                        style={{ width: 'auto', fontSize: 10 }}
                      >
                        {TIER_LABELS[buff.tier]}
                      </span>
                    </div>

                    <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>
                      {buff.name}
                    </div>

                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: 3,
                        marginBottom: 8,
                        background:
                          buff.kind === 'passive'
                            ? 'rgba(56, 189, 248, 0.16)'
                            : 'rgba(129, 182, 76, 0.2)',
                        color: buff.kind === 'passive' ? '#7dd3fc' : '#bef264',
                      }}
                    >
                      {kindLabel}
                    </div>

                    <div
                      style={{
                        fontSize: 12,
                        lineHeight: 1.45,
                        color: '#c7c5c2',
                        flex: 1,
                      }}
                    >
                      {buff.description}
                    </div>

                    <div
                      style={{
                        marginTop: 10,
                        width: '100%',
                        textAlign: 'center',
                        padding: '6px 0',
                        borderRadius: 4,
                        background: '#81b64c',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      Chọn Buff này
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#fcd34d', marginBottom: 4 }}>
              ✨ ĐẦY KHAY BUFF {TIER_LABELS[draft.tier].toUpperCase()}
            </div>
            <h3 style={{ margin: '0 0 10px 0', fontSize: 18 }}>
              Chọn Buff cũ để thay thế bằng {draft.selectedNewBuff.icon}{' '}
              {draft.selectedNewBuff.name}
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
              {tierBuffs.map((inst) => {
                const def = BUFF_CATALOG[inst.defId];
                return (
                  <button
                    key={inst.instanceId}
                    onClick={() => onChooseReplace(inst.instanceId)}
                    style={{
                      textAlign: 'left',
                      background: '#312e2b',
                      border: '1px solid #47433e',
                      borderRadius: 5,
                      padding: '8px 10px',
                      color: '#fff',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      Thay thế: {def.icon} {def.name}{' '}
                      <span style={{ color: '#9e9c9a', fontWeight: 500, fontSize: 11 }}>
                        ({def.kind === 'passive' ? 'Nội tại' : 'Chủ động'})
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: '#9e9c9a', marginTop: 2 }}>
                      {def.description}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="action-row">
              <button
                className="chess-btn-secondary"
                onClick={() => onChooseReplace(null)}
              >
                Bỏ qua
              </button>
              <button
                className="chess-btn-secondary"
                style={{ color: '#fcd34d' }}
                onClick={onReject}
              >
                🚫 Từ chối (+1 Reroll)
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

interface GameOverModalProps {
  game: GameState;
  onNewGame: () => void;
  onClose: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  game,
  onNewGame,
  onClose,
}) => {
  if (game.status !== 'finished' || !game.result) return null;

  const title =
    game.result.winner === 'draw'
      ? 'Ván đấu Hòa!'
      : game.result.winner === 'w'
      ? 'Trắng Thắng!'
      : 'Đen Thắng!';

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 38, marginBottom: 6 }}>
          {game.result.winner === 'draw' ? '🤝' : '🏆'}
        </div>
        <h2 style={{ margin: '0 0 6px 0', fontSize: 22 }}>{title}</h2>
        <p style={{ margin: '0 0 16px 0', color: '#bababa', fontSize: 14 }}>
          {game.result.reason}
        </p>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            background: '#1f1d1b',
            padding: 12,
            borderRadius: 6,
            marginBottom: 16,
            fontSize: 12.5,
          }}
        >
          <div>
            <div style={{ color: '#8b8987' }}>Tổng số nước</div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{game.history.length}</div>
          </div>
          <div>
            <div style={{ color: '#8b8987' }}>Vua đã mất</div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>
              {(game.kingCaptured.w ? 1 : 0) + (game.kingCaptured.b ? 1 : 0)}
            </div>
          </div>
        </div>

        <div className="action-row">
          <button className="chess-btn-secondary" onClick={onClose}>
            Xem bàn cờ
          </button>
          <button className="chess-btn-primary" style={{ flex: 1 }} onClick={onNewGame}>
            Ván mới
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameSettingsModalProps {
  currentSettings: GameSettings;
  currentMinutes: number | null;
  onStartGame: (settings: GameSettings, minutes: number | null) => void;
  onClose: () => void;
}

const ALL_TIERS: BuffTier[] = ['common', 'uncommon', 'rare', 'ultimate'];
const PIECE_KEYS: { key: CapturePieceKey; icon: string; label: string }[] = [
  { key: 'p', icon: '♟', label: 'Tốt' },
  { key: 'n', icon: '♞', label: 'Mã' },
  { key: 'b', icon: '♝', label: 'Tượng' },
  { key: 'r', icon: '♜', label: 'Xe' },
  { key: 'q', icon: '♛', label: 'Hậu' },
];

export const GameSettingsModal: React.FC<GameSettingsModalProps> = ({
  currentSettings,
  currentMinutes,
  onStartGame,
  onClose,
}) => {
  const [settings, setSettings] = useState<GameSettings>(() =>
    JSON.parse(JSON.stringify(currentSettings))
  );
  const [minutes, setMinutes] = useState<number | null>(currentMinutes);

  const toggleTier = (tier: BuffTier) => {
    setSettings((prev) => ({
      ...prev,
      tierConfig: {
        ...prev.tierConfig,
        [tier]: {
          ...prev.tierConfig[tier],
          enabled: !prev.tierConfig[tier].enabled,
        },
      },
    }));
  };

  const changeMax = (tier: BuffTier, delta: number) => {
    setSettings((prev) => {
      const nextVal = Math.min(10, Math.max(1, prev.tierConfig[tier].max + delta));
      return {
        ...prev,
        tierConfig: {
          ...prev.tierConfig,
          [tier]: { ...prev.tierConfig[tier], max: nextVal },
        },
      };
    });
  };

  const changeReq = (tier: BuffTier, key: CapturePieceKey, delta: number) => {
    setSettings((prev) => {
      const cur = prev.tierConfig[tier].requirements[key];
      const nextVal = Math.min(8, Math.max(0, cur + delta));
      return {
        ...prev,
        tierConfig: {
          ...prev.tierConfig,
          [tier]: {
            ...prev.tierConfig[tier],
            requirements: {
              ...prev.tierConfig[tier].requirements,
              [key]: nextVal,
            },
          },
        },
      };
    });
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ width: 560, maxWidth: '95vw', maxHeight: '92vh', overflowY: 'auto' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 18 }}>⚙️ Cài đặt trước khi vào trận</h3>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#9e9c9a',
              fontSize: 18,
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ fontSize: 12.5, color: '#bababa', marginBottom: 10 }}>
          Bật/Tắt từng cấp Buff, chỉnh số lượng tối đa và <strong>điều kiện quân cần ăn</strong> để nhận Buff:
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          {ALL_TIERS.map((tier) => {
            const cfg = settings.tierConfig[tier];
            return (
              <div
                key={tier}
                style={{
                  background: '#1e1c1a',
                  border: '1px solid #383531',
                  borderRadius: 6,
                  padding: '9px 12px',
                  opacity: cfg.enabled ? 1 : 0.55,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: cfg.enabled ? 8 : 0,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input
                      type="checkbox"
                      checked={cfg.enabled}
                      onChange={() => toggleTier(tier)}
                      style={{ width: 16, height: 16, accentColor: '#81b64c', cursor: 'pointer' }}
                    />
                    <span className={`buff-tier-label tier-${tier}`} style={{ width: 'auto' }}>
                      {TIER_LABELS[tier]}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, color: '#9e9c9a' }}>Tối đa:</span>
                    <button
                      disabled={!cfg.enabled || cfg.max <= 1}
                      onClick={() => changeMax(tier, -1)}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid #46423d',
                        background: '#312e2b',
                        color: '#fff',
                        cursor: cfg.enabled && cfg.max > 1 ? 'pointer' : 'not-allowed',
                      }}
                    >
                      −
                    </button>
                    <span style={{ width: 18, textAlign: 'center', fontWeight: 700, fontSize: 13 }}>
                      {cfg.enabled ? cfg.max : 0}
                    </span>
                    <button
                      disabled={!cfg.enabled || cfg.max >= 10}
                      onClick={() => changeMax(tier, 1)}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 4,
                        border: '1px solid #46423d',
                        background: '#312e2b',
                        color: '#fff',
                        cursor: cfg.enabled && cfg.max < 10 ? 'pointer' : 'not-allowed',
                      }}
                    >
                      +
                    </button>
                  </div>
                </div>

                {cfg.enabled && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(5, 1fr)',
                      gap: 6,
                      paddingTop: 6,
                      borderTop: '1px solid #2c2926',
                    }}
                  >
                    {PIECE_KEYS.map((pk) => {
                      const val = cfg.requirements[pk.key];
                      return (
                        <div
                          key={pk.key}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            background: val > 0 ? '#2b3324' : '#262421',
                            border: val > 0 ? '1px solid #638c3a' : '1px solid #35322e',
                            borderRadius: 4,
                            padding: '4px 2px',
                          }}
                        >
                          <div style={{ fontSize: 11, color: '#d6d4d0', marginBottom: 3 }}>
                            {pk.icon} {pk.label}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            <button
                              disabled={val <= 0}
                              onClick={() => changeReq(tier, pk.key, -1)}
                              style={{
                                width: 18,
                                height: 18,
                                fontSize: 11,
                                borderRadius: 3,
                                border: 'none',
                                background: '#383531',
                                color: '#fff',
                                cursor: val > 0 ? 'pointer' : 'not-allowed',
                              }}
                            >
                              −
                            </button>
                            <span style={{ fontWeight: 700, fontSize: 12, minWidth: 12, textAlign: 'center' }}>
                              {val}
                            </span>
                            <button
                              disabled={val >= 8}
                              onClick={() => changeReq(tier, pk.key, 1)}
                              style={{
                                width: 18,
                                height: 18,
                                fontSize: 11,
                                borderRadius: 3,
                                border: 'none',
                                background: '#383531',
                                color: '#fff',
                                cursor: val < 8 ? 'pointer' : 'not-allowed',
                              }}
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#1e1c1a',
            border: '1px solid #383531',
            borderRadius: 6,
            padding: '8px 12px',
            marginBottom: 14,
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 700 }}>🎲 Số lượt Reroll mỗi bên</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              disabled={settings.maxRerolls <= 0}
              onClick={() =>
                setSettings((p) => ({ ...p, maxRerolls: Math.max(0, p.maxRerolls - 1) }))
              }
              style={{
                width: 26,
                height: 26,
                borderRadius: 4,
                border: '1px solid #46423d',
                background: '#312e2b',
                color: '#fff',
                cursor: settings.maxRerolls > 0 ? 'pointer' : 'not-allowed',
              }}
            >
              −
            </button>
            <span style={{ width: 20, textAlign: 'center', fontWeight: 700 }}>
              {settings.maxRerolls}
            </span>
            <button
              disabled={settings.maxRerolls >= 10}
              onClick={() =>
                setSettings((p) => ({ ...p, maxRerolls: Math.min(10, p.maxRerolls + 1) }))
              }
              style={{
                width: 26,
                height: 26,
                borderRadius: 4,
                border: '1px solid #46423d',
                background: '#312e2b',
                color: '#fff',
                cursor: settings.maxRerolls < 10 ? 'pointer' : 'not-allowed',
              }}
            >
              +
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 12.5, color: '#bababa', marginBottom: 6 }}>⏱️ Thời gian:</div>
          <div className="time-select-row">
            {[
              { label: '3 phút', val: 3 },
              { label: '10 phút', val: 10 },
              { label: '30 phút', val: 30 },
              { label: 'Không giới hạn', val: null },
            ].map((t) => (
              <button
                key={t.label}
                className={`time-pill ${minutes === t.val ? 'active' : ''}`}
                onClick={() => setMinutes(t.val)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="action-row">
          <button className="chess-btn-secondary" onClick={onClose}>
            Hủy
          </button>
          <button
            className="chess-btn-primary"
            style={{ flex: 1 }}
            onClick={() => onStartGame(settings, minutes)}
          >
            Bắt đầu ván mới
          </button>
        </div>
      </div>
    </div>
  );
};
