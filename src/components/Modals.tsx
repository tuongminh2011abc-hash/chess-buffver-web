import React, { useState } from 'react';
import { isFirebaseConfigured } from '../firebase/config';
import {
  createOnlineRoom,
  getSavedPlayerName,
  joinOnlineRoom,
  type OnlineSession,
} from '../firebase/onlineRoom';
import {
  BUFF_CATALOG,
  DEFAULT_GAME_SETTINGS,
  STANDARD_GAME_SETTINGS,
  TIER_LABELS,
  getTierConditionGroups,
} from '../engine/buffs';
import type {
  BuffDef,
  BuffInstance,
  BuffTier,
  CaptureConditionGroup,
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
  timeLeft?: number | null;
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
  timeLeft,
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
                {timeLeft !== null && timeLeft !== undefined && (
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: timeLeft <= 3 ? '#ff7b72' : '#f5d487',
                      background: '#2a241b',
                      border: `1px solid ${timeLeft <= 3 ? '#ff7b72' : '#a67c2e'}`,
                      borderRadius: 5,
                      padding: '2px 8px',
                      marginLeft: 8,
                    }}
                  >
                    ⏱️ {timeLeft}s
                  </span>
                )}
                <h3 style={{ margin: 0, fontSize: 18, color: '#fff' }}>
                  {draft.color === 'w' ? 'Trắng' : 'Đen'} —{' '}
                  {draft.choices.length <= 1
                    ? 'Nhận 1 Buff'
                    : `Chọn 1 trong ${draft.choices.length} Buff`}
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
  isOnline?: boolean;
  rematchPending?: boolean;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  game,
  onNewGame,
  onClose,
  isOnline,
  rematchPending,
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
            Xem lại ván cờ
          </button>
          <button
            className="chess-btn-primary"
            style={{ flex: 1 }}
            disabled={isOnline && rematchPending}
            onClick={onNewGame}
          >
            {isOnline
              ? rematchPending
                ? '⏳ Đang chờ đối thủ...'
                : '🔄 Tái đấu'
              : 'Ván mới'}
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
  const [mode, setMode] = useState<'standard' | 'custom'>(
    currentSettings.mode === 'custom' ? 'custom' : 'standard'
  );
  const [customSettings, setCustomSettings] = useState<GameSettings>(() =>
    currentSettings.mode === 'custom'
      ? JSON.parse(JSON.stringify(currentSettings))
      : JSON.parse(JSON.stringify(DEFAULT_GAME_SETTINGS))
  );
  const [minutes, setMinutes] = useState<number | null>(currentMinutes);

  const settings = mode === 'standard' ? STANDARD_GAME_SETTINGS : customSettings;

  const toggleTier = (tier: BuffTier) => {
    setCustomSettings((prev) => ({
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
    setCustomSettings((prev) => {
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

  const updateTierGroups = (
    tier: BuffTier,
    updater: (groups: CaptureConditionGroup[]) => CaptureConditionGroup[]
  ) => {
    setCustomSettings((prev) => {
      const curCfg = prev.tierConfig[tier];
      const curGroups = getTierConditionGroups(curCfg);
      const nextGroups = updater(curGroups);
      return {
        ...prev,
        tierConfig: {
          ...prev.tierConfig,
          [tier]: {
            ...curCfg,
            conditionGroups: nextGroups,
          },
        },
      };
    });
  };

  const toggleGroupPiece = (tier: BuffTier, groupIdx: number, key: CapturePieceKey) => {
    updateTierGroups(tier, (groups) =>
      groups.map((g, idx) => {
        if (idx !== groupIdx) return g;
        const exists = g.pieces.includes(key);
        if (exists && g.pieces.length <= 1) return g; // Keep at least 1 piece in group
        const nextPieces = exists
          ? g.pieces.filter((p) => p !== key)
          : [...g.pieces, key];
        return { ...g, pieces: nextPieces };
      })
    );
  };

  const changeGroupCount = (tier: BuffTier, groupIdx: number, delta: number) => {
    updateTierGroups(tier, (groups) =>
      groups.map((g, idx) =>
        idx === groupIdx
          ? { ...g, count: Math.min(8, Math.max(1, g.count + delta)) }
          : g
      )
    );
  };

  const addConditionGroup = (tier: BuffTier) => {
    updateTierGroups(tier, (groups) => [...groups, { pieces: ['n', 'b'], count: 1 }]);
  };

  const removeConditionGroup = (tier: BuffTier, groupIdx: number) => {
    updateTierGroups(tier, (groups) =>
      groups.length <= 1 ? groups : groups.filter((_, idx) => idx !== groupIdx)
    );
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

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginBottom: 14,
          }}
        >
          <button
            onClick={() => setMode('standard')}
            style={{
              padding: '9px 10px',
              borderRadius: 6,
              border: mode === 'standard' ? '1.5px solid #81b64c' : '1px solid #3c3935',
              background: mode === 'standard' ? '#2b3324' : '#1e1c1a',
              color: mode === 'standard' ? '#b8eb84' : '#bababa',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            ⚖️ Chế độ Tiêu chuẩn 🔒
          </button>
          <button
            onClick={() => setMode('custom')}
            style={{
              padding: '9px 10px',
              borderRadius: 6,
              border: mode === 'custom' ? '1.5px solid #81b64c' : '1px solid #3c3935',
              background: mode === 'custom' ? '#2b3324' : '#1e1c1a',
              color: mode === 'custom' ? '#b8eb84' : '#bababa',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            ⚙️ Chế độ Tùy chỉnh
          </button>
        </div>

        {mode === 'standard' ? (
          <div
            style={{
              background: '#1e1c1a',
              border: '1px solid #4d6b2d',
              borderRadius: 8,
              padding: '12px 14px',
              marginBottom: 14,
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, color: '#a3d96c', marginBottom: 6 }}>
              🔒 Thiết lập khóa cứng — Cân bằng tối đa
            </div>
            <div style={{ fontSize: 12, color: '#bababa', marginBottom: 10 }}>
              Chế độ Tiêu chuẩn là chế độ riêng biệt không thể chỉnh sửa thông số:
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 8px', background: '#262421', borderRadius: 5 }}>
                <span><strong className="tier-common" style={{ background: 'transparent', padding: 0 }}>Sơ cấp</strong> (Tối đa 3)</span>
                <span style={{ color: '#e6e4e1' }}>Ăn 2 Tốt</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 8px', background: '#262421', borderRadius: 5 }}>
                <span><strong className="tier-uncommon" style={{ background: 'transparent', padding: 0 }}>Trung cấp</strong> (Tối đa 2)</span>
                <span style={{ color: '#e6e4e1' }}>Ăn 2 Tốt <strong>VÀ</strong> 1 Mã/Tượng</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 8px', background: '#262421', borderRadius: 5 }}>
                <span><strong className="tier-rare" style={{ background: 'transparent', padding: 0 }}>Cao cấp</strong> (Tối đa 2)</span>
                <span style={{ color: '#e6e4e1' }}>Ăn 1 Mã/Tượng <strong>VÀ</strong> 1 Xe</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 8px', background: '#262421', borderRadius: 5 }}>
                <span><strong className="tier-ultimate" style={{ background: 'transparent', padding: 0 }}>Tối thượng</strong> (Tối đa 1)</span>
                <span style={{ color: '#e6e4e1' }}>Ăn 1 Hậu <strong>VÀ</strong> 2 Tốt <strong>VÀ</strong> 1 Mã/Tượng</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 8px', background: '#262421', borderRadius: 5 }}>
                <span>🎲 Reroll mỗi bên</span>
                <span style={{ color: '#e6e4e1', fontWeight: 700 }}>{STANDARD_GAME_SETTINGS.maxRerolls} lượt</span>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12.5, color: '#bababa', marginBottom: 10 }}>
              Bật/Tắt từng cấp Buff, chọn <strong>VÀ / HOẶC</strong> và điều kiện quân cần ăn:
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
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      paddingTop: 8,
                      borderTop: '1px solid #2c2926',
                    }}
                  >
                    {getTierConditionGroups(cfg).map((group, gIdx, arr) => (
                      <React.Fragment key={gIdx}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            background: '#262421',
                            border: '1px solid #35322e',
                            borderRadius: 5,
                            padding: '5px 8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                            {PIECE_KEYS.map((pk, pIdx) => {
                              const active = group.pieces.includes(pk.key);
                              return (
                                <React.Fragment key={pk.key}>
                                  {pIdx > 0 && active && group.pieces.slice(0, pIdx).some((prevK) => PIECE_KEYS.some((x) => x.key === prevK)) && (
                                    <span style={{ fontSize: 10, color: '#fbbf24', fontWeight: 700, display: 'none' }} />
                                  )}
                                  <button
                                    onClick={() => toggleGroupPiece(tier, gIdx, pk.key)}
                                    style={{
                                      padding: '3px 6px',
                                      borderRadius: 4,
                                      fontSize: 11.5,
                                      cursor: 'pointer',
                                      border: active ? '1px solid #638c3a' : '1px solid #383531',
                                      background: active ? '#2b3324' : '#1e1c1a',
                                      color: active ? '#e5f5d3' : '#8a8885',
                                      fontWeight: active ? 600 : 400,
                                    }}
                                    title={`Chọn nhiều quân trong cùng 1 hàng = HOẶC`}
                                  >
                                    {pk.icon} {pk.label}
                                  </button>
                                </React.Fragment>
                              );
                            })}
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: 11, color: '#9e9c9a' }}>×</span>
                            <button
                              disabled={group.count <= 1}
                              onClick={() => changeGroupCount(tier, gIdx, -1)}
                              style={{
                                width: 20,
                                height: 20,
                                fontSize: 12,
                                borderRadius: 3,
                                border: 'none',
                                background: '#383531',
                                color: '#fff',
                                cursor: group.count > 1 ? 'pointer' : 'not-allowed',
                              }}
                            >
                              −
                            </button>
                            <span style={{ fontWeight: 700, fontSize: 12.5, minWidth: 14, textAlign: 'center' }}>
                              {group.count}
                            </span>
                            <button
                              disabled={group.count >= 8}
                              onClick={() => changeGroupCount(tier, gIdx, 1)}
                              style={{
                                width: 20,
                                height: 20,
                                fontSize: 12,
                                borderRadius: 3,
                                border: 'none',
                                background: '#383531',
                                color: '#fff',
                                cursor: group.count < 8 ? 'pointer' : 'not-allowed',
                              }}
                            >
                              +
                            </button>
                            {arr.length > 1 && (
                              <button
                                onClick={() => removeConditionGroup(tier, gIdx)}
                                style={{
                                  marginLeft: 2,
                                  background: 'transparent',
                                  border: 'none',
                                  color: '#9e9c9a',
                                  cursor: 'pointer',
                                  fontSize: 13,
                                }}
                                title="Xóa điều kiện này"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </div>
                        {gIdx < arr.length - 1 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 6 }}>
                            <span
                              style={{
                                fontSize: 10.5,
                                fontWeight: 700,
                                color: '#a3d96c',
                                background: '#2b3324',
                                border: '1px solid #4d6b2d',
                                borderRadius: 3,
                                padding: '1px 6px',
                              }}
                            >
                              VÀ
                            </span>
                            <span style={{ fontSize: 11, color: '#7c7a77' }}>
                              (Chọn nhiều quân trong 1 hàng = HOẶC)
                            </span>
                          </div>
                        )}
                      </React.Fragment>
                    ))}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
                      <span style={{ fontSize: 11, color: '#8a8885' }}>
                        💡 Trong 1 hàng: chọn nhiều quân = <strong>HOẶC</strong> • Nhiều hàng = <strong>VÀ</strong>
                      </span>
                      <button
                        onClick={() => addConditionGroup(tier)}
                        style={{
                          background: '#2a2724',
                          border: '1px solid #46423d',
                          color: '#d6d4d0',
                          borderRadius: 4,
                          padding: '3px 8px',
                          fontSize: 11.5,
                          cursor: 'pointer',
                        }}
                      >
                        + Thêm điều kiện VÀ
                      </button>
                    </div>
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
                setCustomSettings((p) => ({ ...p, maxRerolls: Math.max(0, p.maxRerolls - 1) }))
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
                setCustomSettings((p) => ({ ...p, maxRerolls: Math.min(10, p.maxRerolls + 1) }))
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
          </>
        )}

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
            onClick={() =>
              onStartGame(
                mode === 'standard'
                  ? STANDARD_GAME_SETTINGS
                  : { ...customSettings, mode: 'custom' },
                minutes
              )
            }
          >
            {mode === 'standard' ? 'Bắt đầu Chế độ Tiêu chuẩn' : 'Bắt đầu Chế độ Tùy chỉnh'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface OnlineRoomModalProps {
  currentSettings: GameSettings;
  currentMinutes: number | null;
  onRoomCreated: (
    session: OnlineSession,
    initialState: GameState,
    clocks: { w: number | null; b: number | null }
  ) => void;
  onRoomJoined: (
    session: OnlineSession,
    gameState: GameState,
    clocks: { w: number | null; b: number | null }
  ) => void;
  onClose: () => void;
}

export const OnlineRoomModal: React.FC<OnlineRoomModalProps> = ({
  currentSettings,
  currentMinutes,
  onRoomCreated,
  onRoomJoined,
  onClose,
}) => {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [playerName, setPlayerName] = useState<string>(() => getSavedPlayerName());
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [mode, setMode] = useState<'standard' | 'custom'>(
    currentSettings.mode === 'custom' ? 'custom' : 'standard'
  );
  const [minutes, setMinutes] = useState<number | null>(currentMinutes);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    setError(null);
    setLoading(true);
    try {
      const chosenSettings =
        mode === 'standard'
          ? STANDARD_GAME_SETTINGS
          : currentSettings.mode === 'custom'
          ? currentSettings
          : DEFAULT_GAME_SETTINGS;
      const res = await createOnlineRoom(playerName, chosenSettings, minutes);
      onRoomCreated(res.session, res.initialState, res.clocks);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tạo phòng.');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await joinOnlineRoom(roomCodeInput, playerName);
      onRoomJoined(res.session, res.gameState, res.clocks);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể vào phòng.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card" style={{ width: 450, maxWidth: '94vw' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0, fontSize: 18 }}>🌐 Chơi Online cùng bạn bè</h3>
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

        {!isFirebaseConfigured && (
          <div
            style={{
              background: '#332b1e',
              border: '1px solid #a67c2e',
              borderRadius: 6,
              padding: '10px 12px',
              marginBottom: 12,
              fontSize: 12,
              color: '#f5d487',
              lineHeight: 1.5,
            }}
          >
            <strong>⚠️ Chưa cấu hình Firebase:</strong> Hãy tạo file <code>.env.local</code> từ{' '}
            <code>.env.example</code> và điền thông tin Firebase Realtime Database của bạn để bật
            chơi Online.
          </div>
        )}

        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', fontSize: 12.5, color: '#bababa', marginBottom: 5 }}>
            Tên của bạn (không cần đăng nhập):
          </label>
          <input
            type="text"
            value={playerName}
            maxLength={20}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder="Nhập tên hiển thị..."
            style={{
              width: '100%',
              boxSizing: 'border-box',
              padding: '8px 10px',
              borderRadius: 6,
              border: '1px solid #46423d',
              background: '#1e1c1a',
              color: '#fff',
              fontSize: 14,
            }}
          />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginBottom: 14,
          }}
        >
          <button
            onClick={() => {
              setTab('create');
              setError(null);
            }}
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: tab === 'create' ? '1.5px solid #81b64c' : '1px solid #3c3935',
              background: tab === 'create' ? '#2b3324' : '#1e1c1a',
              color: tab === 'create' ? '#b8eb84' : '#bababa',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            ➕ Tạo phòng
          </button>
          <button
            onClick={() => {
              setTab('join');
              setError(null);
            }}
            style={{
              padding: '8px 10px',
              borderRadius: 6,
              border: tab === 'join' ? '1.5px solid #81b64c' : '1px solid #3c3935',
              background: tab === 'join' ? '#2b3324' : '#1e1c1a',
              color: tab === 'join' ? '#b8eb84' : '#bababa',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            🔑 Vào phòng
          </button>
        </div>

        {tab === 'create' ? (
          <div>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12.5, color: '#bababa', marginBottom: 6 }}>Chế độ chơi:</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  onClick={() => setMode('standard')}
                  style={{
                    padding: '8px',
                    borderRadius: 6,
                    border: mode === 'standard' ? '1.5px solid #81b64c' : '1px solid #3c3935',
                    background: mode === 'standard' ? '#2b3324' : '#1e1c1a',
                    color: mode === 'standard' ? '#b8eb84' : '#bababa',
                    fontWeight: 600,
                    fontSize: 12.5,
                    cursor: 'pointer',
                  }}
                >
                  ⚖️ Tiêu chuẩn 🔒
                </button>
                <button
                  onClick={() => setMode('custom')}
                  style={{
                    padding: '8px',
                    borderRadius: 6,
                    border: mode === 'custom' ? '1.5px solid #81b64c' : '1px solid #3c3935',
                    background: mode === 'custom' ? '#2b3324' : '#1e1c1a',
                    color: mode === 'custom' ? '#b8eb84' : '#bababa',
                    fontWeight: 600,
                    fontSize: 12.5,
                    cursor: 'pointer',
                  }}
                >
                  ⚙️ Tùy chỉnh
                </button>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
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

            {error && (
              <div style={{ color: '#ff7b72', fontSize: 12.5, marginBottom: 10 }}>{error}</div>
            )}

            <button
              className="chess-btn-primary"
              style={{ width: '100%' }}
              disabled={loading || !isFirebaseConfigured}
              onClick={handleCreate}
            >
              {loading ? 'Đang tạo phòng...' : 'Tạo phòng & Lấy mã'}
            </button>
          </div>
        ) : (
          <div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 12.5, color: '#bababa', marginBottom: 5 }}>
                Nhập mã phòng bạn bè gửi:
              </label>
              <input
                type="text"
                value={roomCodeInput}
                maxLength={8}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                placeholder="VD: AB39KZ"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  borderRadius: 6,
                  border: '1px solid #46423d',
                  background: '#1e1c1a',
                  color: '#a3d96c',
                  fontSize: 18,
                  fontWeight: 800,
                  letterSpacing: 3,
                  textAlign: 'center',
                  textTransform: 'uppercase',
                }}
              />
            </div>

            {error && (
              <div style={{ color: '#ff7b72', fontSize: 12.5, marginBottom: 10 }}>{error}</div>
            )}

            <button
              className="chess-btn-primary"
              style={{ width: '100%' }}
              disabled={loading || !isFirebaseConfigured || roomCodeInput.trim().length < 4}
              onClick={handleJoin}
            >
              {loading ? 'Đang vào phòng...' : 'Vào phòng ngay'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
