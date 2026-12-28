import React from 'react';
import type { CannonTeamState, Color } from '../engine/types';

interface CannonSidePanelProps {
  cannonState: { w: CannonTeamState; b: CannonTeamState };
  topColor: Color;
  bottomColor: Color;
  currentTurn: Color;
  isTargetingCannon: boolean;
  canClickCannon: (color: Color) => boolean;
  onActivateCannon: (color: Color) => void;
}

const Cannon3DModel: React.FC<{ color: Color; broken: boolean; ready: boolean }> = ({
  color,
  broken,
  ready,
}) => {
  const isWhite = color === 'w';
  const stoneMain = isWhite ? '#f1efe9' : '#4a4743';
  const stoneShade = isWhite ? '#cbc7be' : '#2d2b28';
  const stoneDark = isWhite ? '#9c968b' : '#1b1917';
  const metalGradId = `cannon-barrel-${color}`;
  const brassGradId = `cannon-brass-${color}`;

  return (
    <div className={`cannon-3d-stage${broken ? ' broken' : ''}${ready ? ' ready' : ''}`}>
      {/* Shadow on the 2x2 board */}
      <div className="cannon-3d-shadow" />

      {/* Layered 3D Rook-Cannon Assembly */}
      <div className="cannon-3d-body">
        <svg viewBox="0 0 120 120" className="cannon-3d-svg" aria-hidden="true">
          <defs>
            <linearGradient id={metalGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#94a3b8" />
              <stop offset="30%" stopColor="#334155" />
              <stop offset="72%" stopColor="#1e293b" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
            <linearGradient id={brassGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fde68a" />
              <stop offset="45%" stopColor="#f59e0b" />
              <stop offset="100%" stopColor="#92400e" />
            </linearGradient>
            <radialGradient id={`cannon-muzzle-${color}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={ready ? '#fef08a' : '#111827'} />
              <stop offset="55%" stopColor={ready ? '#f97316' : '#1f2937'} />
              <stop offset="100%" stopColor="#09090b" />
            </radialGradient>
          </defs>

          {/* Rook stone plinth / pedestal (extruded 3D feel) */}
          <path d="M20 96 L100 96 L106 106 L14 106 Z" fill={stoneDark} stroke="#1c1917" strokeWidth="2" />
          <rect x="20" y="84" width="80" height="14" rx="3" fill={stoneMain} stroke="#1c1917" strokeWidth="2.2" />
          <rect x="64" y="84" width="36" height="14" rx="2" fill={stoneShade} opacity="0.6" />

          {/* Rook tower waist */}
          <path d="M28 84 L32 52 L88 52 L92 84 Z" fill={stoneMain} stroke="#1c1917" strokeWidth="2.2" />
          <path d="M64 52 L88 52 L92 84 L64 84 Z" fill={stoneShade} opacity="0.58" />
          {/* Masonry slots */}
          <rect x="44" y="64" width="7" height="11" rx="2" fill="#1c1917" opacity="0.72" />
          <rect x="69" y="64" width="7" height="11" rx="2" fill="#1c1917" opacity="0.72" />

          {/* Rook battlements / turret crown */}
          <path
            d="M20 54 L20 36 L34 36 L34 45 L46 45 L46 36 L60 36 L60 45 L74 45 L74 36 L86 36 L86 45 L100 45 L100 54 Z"
            fill={stoneMain}
            stroke="#1c1917"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <rect x="20" y="49" width="80" height="6" fill={stoneDark} opacity="0.35" />

          {/* Cannon barrel carriage mount */}
          <rect x="42" y="34" width="36" height="18" rx="4" fill={`url(#${brassGradId})`} stroke="#451a03" strokeWidth="1.8" />

          {/* 3D Cannon Barrel angled slightly upward/forward */}
          <g className="cannon-3d-barrel">
            {/* Rear fuse knob */}
            <circle cx="24" cy="37" r="6" fill={`url(#${brassGradId})`} stroke="#451a03" strokeWidth="1.8" />
            {/* Fuse cord */}
            <path d="M20 33 Q12 24 18 18" fill="none" stroke="#92400e" strokeWidth="2.4" strokeLinecap="round" />
            {/* Glowing fuse spark */}
            {!broken && (
              <circle
                cx="18"
                cy="18"
                r={ready ? '5.2' : '3.4'}
                fill={ready ? '#fef08a' : '#fb923c'}
                className="cannon-fuse-spark"
              />
            )}

            {/* Main forged iron barrel */}
            <path
              d="M28 24 L98 20 L102 44 L28 48 Z"
              fill={`url(#${metalGradId})`}
              stroke="#020617"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            {/* Highlight ridge */}
            <path d="M32 28 L94 24" fill="none" stroke="#cbd5e1" strokeWidth="2.6" strokeLinecap="round" opacity="0.55" />
            {/* Brass reinforcement rings */}
            <rect x="42" y="21" width="7" height="27" rx="2" fill={`url(#${brassGradId})`} stroke="#451a03" strokeWidth="1.2" transform="rotate(-2.5 45 34)" />
            <rect x="74" y="19" width="7" height="26" rx="2" fill={`url(#${brassGradId})`} stroke="#451a03" strokeWidth="1.2" transform="rotate(-2.5 77 32)" />
            {/* Muzzle ellipse (3D depth opening) */}
            <ellipse cx="100" cy="32" rx="6.5" ry="13.5" fill={`url(#${brassGradId})`} stroke="#451a03" strokeWidth="1.8" />
            <ellipse cx="100" cy="32" rx="4.2" ry="9.5" fill={`url(#cannon-muzzle-${color})`} />
          </g>

          {/* Cracks if cannon is shattered */}
          {broken && (
            <path
              d="M22 28 L52 54 L44 82 M78 24 L62 56 L88 94 M34 94 L68 72"
              fill="none"
              stroke="#ef4444"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.9"
            />
          )}
        </svg>
      </div>
    </div>
  );
};

export const CannonSidePanel: React.FC<CannonSidePanelProps> = ({
  cannonState,
  topColor,
  bottomColor,
  currentTurn,
  isTargetingCannon,
  canClickCannon,
  onActivateCannon,
}) => {
  const renderSlot = (color: Color) => {
    const team = cannonState[color];
    const isReady = !team.broken && team.readyThisTurn;
    const isMyTurn = currentTurn === color;
    const clickable = isReady && isMyTurn && canClickCannon(color);
    const ammoDots = Array.from({ length: 5 }, (_, i) => i < team.ammoLeft);

    return (
      <div
        key={color}
        className={`cannon-panel-slot${isReady && isMyTurn ? ' ready-turn' : ''}${
          team.broken ? ' broken' : ''
        }${isTargetingCannon && isMyTurn ? ' targeting' : ''}`}
      >
        <div className="cannon-panel-label">
          <span>{color === 'w' ? '♔ Pháo Trắng' : '♚ Pháo Đen'}</span>
        </div>

        {/* 5 circular ammo pips above the cannon */}
        <div className="cannon-ammo-row" title={`Còn ${team.ammoLeft}/5 viên đạn`}>
          {ammoDots.map((filled, idx) => (
            <span
              key={idx}
              className={`cannon-ammo-dot${filled ? ' filled' : ' empty'}${
                filled && isReady && isMyTurn ? ' pulse' : ''
              }`}
            />
          ))}
        </div>

        {/* 2x2 mini chessboard + 3D Cannon */}
        <button
          type="button"
          className="cannon-miniboard-wrap"
          disabled={!clickable}
          onClick={() => clickable && onActivateCannon(color)}
          title={
            team.broken
              ? 'Pháo đã vỡ (hết 5 đạn)'
              : isReady && isMyTurn
              ? 'Bấm để chọn mục tiêu khai hỏa (trừ Vua, Hậu, Xe)!'
              : `Nạp đạn: ${Math.min(5, team.cooldownMoves)}/5 nước`
          }
        >
          <div className="cannon-miniboard">
            <div className="sq light" />
            <div className="sq dark" />
            <div className="sq dark" />
            <div className="sq light" />
            <Cannon3DModel color={color} broken={team.broken} ready={isReady && isMyTurn} />
          </div>
        </button>

        <div className="cannon-status-pill">
          {team.broken ? (
            <span className="broken-txt">💥 Đã vỡ</span>
          ) : isReady && isMyTurn ? (
            <span className="ready-txt">
              {isTargetingCannon ? '🎯 Đang ngắm...' : '🔥 Sẵn sàng! Bắn'}
            </span>
          ) : (
            <span className="cool-txt">
              Nạp: {Math.min(5, team.cooldownMoves)}/5
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="cannon-side-panel">
      {renderSlot(topColor)}
      {renderSlot(bottomColor)}
    </div>
  );
};
