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

const Cannon2DShadedModel: React.FC<{ color: Color; broken: boolean; ready: boolean }> = ({
  color,
  broken,
  ready,
}) => {
  const isWhite = color === 'w';
  // Strictly monochrome chess piece shading (matches Neo chess pieces)
  const fill = isWhite ? '#f6f5f2' : '#4e4c49';
  const fillLight = isWhite ? '#ffffff' : '#6c6965';
  const shade = isWhite ? '#d5d2cb' : '#353330';
  const shadeDeep = isWhite ? '#b5b1a8' : '#23211f';
  const stroke = isWhite ? '#312e2b' : '#181715';
  const bore = isWhite ? '#2c2926' : '#0f0e0d';
  const bodyGradId = `cannon2d-body-${color}`;
  const barrelGradId = `cannon2d-barrel-${color}`;

  return (
    <div className={`cannon-2d-stage${broken ? ' broken' : ''}${ready ? ' ready' : ''}`}>
      {/* Soft ground shadow */}
      <div className="cannon-2d-shadow" />

      <div className="cannon-2d-body">
        <svg viewBox="0 0 120 120" className="cannon-2d-svg" aria-hidden="true">
          <defs>
            <linearGradient id={bodyGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={fillLight} />
              <stop offset="52%" stopColor={fill} />
              <stop offset="78%" stopColor={shade} />
              <stop offset="100%" stopColor={shadeDeep} />
            </linearGradient>
            <linearGradient id={barrelGradId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={fillLight} />
              <stop offset="32%" stopColor={fill} />
              <stop offset="70%" stopColor={shade} />
              <stop offset="100%" stopColor={shadeDeep} />
            </linearGradient>
            <radialGradient id={`cannon2d-muzzle-${color}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor={ready ? '#fef08a' : bore} />
              <stop offset="58%" stopColor={ready ? '#f97316' : bore} />
              <stop offset="100%" stopColor="#090808" />
            </radialGradient>
          </defs>

          {/* Rook stone base plinth */}
          <path
            d="M18 96 L102 96 L108 106 L12 106 Z"
            fill={shadeDeep}
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <rect
            x="19"
            y="84"
            width="82"
            height="13"
            rx="3"
            fill={`url(#${bodyGradId})`}
            stroke={stroke}
            strokeWidth="2.4"
          />

          {/* Rook tower waist */}
          <path
            d="M28 84 L33 52 L87 52 L92 84 Z"
            fill={`url(#${bodyGradId})`}
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Tower arrow slits */}
          <rect x="44" y="63" width="7" height="12" rx="2" fill={bore} opacity="0.72" />
          <rect x="69" y="63" width="7" height="12" rx="2" fill={bore} opacity="0.72" />

          {/* Rook battlements crown */}
          <path
            d="M20 54 L20 36 L34 36 L34 45 L46 45 L46 36 L60 36 L60 45 L74 45 L74 36 L86 36 L86 45 L100 45 L100 54 Z"
            fill={`url(#${bodyGradId})`}
            stroke={stroke}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <rect x="21" y="49" width="78" height="5" fill={shadeDeep} opacity="0.32" />

          {/* Monochrome carriage mount */}
          <rect
            x="41"
            y="34"
            width="38"
            height="17"
            rx="4"
            fill={`url(#${bodyGradId})`}
            stroke={stroke}
            strokeWidth="2.2"
          />

          {/* Shaded 2D monochrome Cannon Barrel */}
          <g className="cannon-2d-barrel">
            {/* Rear breech knob */}
            <circle cx="24" cy="36" r="6" fill={shade} stroke={stroke} strokeWidth="2.2" />
            {/* Fuse cord */}
            <path d="M20 32 Q12 23 18 17" fill="none" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            {/* Glowing fuse spark */}
            {!broken && (
              <circle
                cx="18"
                cy="17"
                r={ready ? '5.2' : '3.2'}
                fill={ready ? '#fef08a' : '#fb923c'}
                className="cannon-fuse-spark"
              />
            )}

            {/* Main barrel body (monochrome shaded) */}
            <path
              d="M27 23 L99 18 L103 43 L27 48 Z"
              fill={`url(#${barrelGradId})`}
              stroke={stroke}
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            {/* Top specular highlight */}
            <path
              d="M32 27.5 L94 23"
              fill="none"
              stroke={isWhite ? '#ffffff' : '#8a8680'}
              strokeWidth="2.6"
              strokeLinecap="round"
              opacity={isWhite ? 0.9 : 0.45}
            />
            {/* Monochrome reinforcement bands */}
            <rect
              x="42"
              y="20"
              width="7"
              height="27"
              rx="2"
              fill={`url(#${bodyGradId})`}
              stroke={stroke}
              strokeWidth="1.8"
              transform="rotate(-3 45 33)"
            />
            <rect
              x="74"
              y="18"
              width="7"
              height="26"
              rx="2"
              fill={`url(#${bodyGradId})`}
              stroke={stroke}
              strokeWidth="1.8"
              transform="rotate(-3 77 31)"
            />
            {/* Muzzle ellipse */}
            <ellipse
              cx="101"
              cy="30.5"
              rx="6.8"
              ry="13.5"
              fill={shade}
              stroke={stroke}
              strokeWidth="2.2"
            />
            <ellipse
              cx="101"
              cy="30.5"
              rx="4.2"
              ry="9.5"
              fill={`url(#cannon2d-muzzle-${color})`}
            />
          </g>

          {/* Cracks when cannon is shattered */}
          {broken && (
            <path
              d="M22 28 L52 54 L44 82 M78 24 L62 56 L88 94 M34 94 L68 72"
              fill="none"
              stroke="#ef4444"
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.92"
            />
          )}
        </svg>

        {/* Invisible anchor centered on the cannon muzzle for exact projectile origin */}
        <span
          className="cannon-muzzle-anchor"
          data-cannon-muzzle={color}
          aria-hidden="true"
        />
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

        {/* 2x2 mini chessboard + shaded 2D monochrome Cannon */}
        <button
          type="button"
          className="cannon-miniboard-wrap"
          disabled={!clickable}
          onClick={() => clickable && onActivateCannon(color)}
          title={
            team.broken
              ? 'Pháo đã vỡ (hết 5 đạn)'
              : isReady && isMyTurn
              ? 'Bấm để chọn mục tiêu khai hỏa (trừ Vua, Hậu, Xe và quân dung hợp)!'
              : `Nạp đạn: ${Math.min(5, team.cooldownMoves)}/5 nước`
          }
        >
          <div className="cannon-miniboard">
            <div className="sq light" />
            <div className="sq dark" />
            <div className="sq dark" />
            <div className="sq light" />
            <Cannon2DShadedModel color={color} broken={team.broken} ready={isReady && isMyTurn} />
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
