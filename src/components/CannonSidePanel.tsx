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

const BARREL_STAVES = Array.from({ length: 12 }, (_, i) => i * 30);

const Cannon3DModel: React.FC<{ color: Color; broken: boolean; ready: boolean }> = ({
  color,
  broken,
  ready,
}) => {
  const theme = color === 'w' ? 'white' : 'black';

  return (
    <div className={`c3d-scene c3d-${theme}${broken ? ' broken' : ''}${ready ? ' ready' : ''}`}>
      {/* Soft cast shadow grounded onto the 2x2 mini-board */}
      <div className="c3d-shadow" />

      {/* Volumetric 3D Turret + Cannon Assembly */}
      <div className="c3d-rig">
        {/* === 1. ROOK LOWER PLINTH (3D BOX) === */}
        <div className="c3d-box c3d-plinth">
          <div className="c3d-face front" />
          <div className="c3d-face back" />
          <div className="c3d-face left" />
          <div className="c3d-face right" />
          <div className="c3d-face top" />
          <div className="c3d-face bottom" />
        </div>

        {/* === 2. ROOK TOWER BODY (3D BOX) === */}
        <div className="c3d-box c3d-tower">
          <div className="c3d-face front">
            <span className="c3d-slit" />
            <span className="c3d-slit" />
          </div>
          <div className="c3d-face back">
            <span className="c3d-slit" />
            <span className="c3d-slit" />
          </div>
          <div className="c3d-face left">
            <span className="c3d-slit" />
          </div>
          <div className="c3d-face right">
            <span className="c3d-slit" />
          </div>
          <div className="c3d-face top" />
        </div>

        {/* === 3. ROOK CROWN / BATTLEMENTS (3D BOX + 4 CORNER MERLONS) === */}
        <div className="c3d-box c3d-crown">
          <div className="c3d-face front" />
          <div className="c3d-face back" />
          <div className="c3d-face left" />
          <div className="c3d-face right" />
          <div className="c3d-face top" />
          <div className="c3d-merlon m1" />
          <div className="c3d-merlon m2" />
          <div className="c3d-merlon m3" />
          <div className="c3d-merlon m4" />
        </div>

        {/* === 4. CANNON CARRIAGE MOUNT === */}
        <div className="c3d-box c3d-mount">
          <div className="c3d-face front" />
          <div className="c3d-face back" />
          <div className="c3d-face left" />
          <div className="c3d-face right" />
          <div className="c3d-face top" />
        </div>

        {/* === 5. TRUE 3D CYLINDRICAL CANNON BARREL (12 staves + muzzle + breech) === */}
        <div className="c3d-barrel-pivot">
          <div className="c3d-barrel">
            {BARREL_STAVES.map((deg) => (
              <div
                key={deg}
                className={`c3d-stave${deg % 90 === 0 ? ' ridge' : ''}`}
                style={{
                  transform: `rotateX(${deg}deg) translateZ(10px)`,
                }}
              />
            ))}
            {/* Volumetric raised band rings */}
            <div className="c3d-ring r-back" />
            <div className="c3d-ring r-mid" />
            <div className="c3d-ring r-front" />
            {/* Muzzle cap (hollow bore pointing toward the chessboard) */}
            <div className="c3d-muzzle">
              <div className="c3d-bore" />
            </div>
            {/* Rear breech dome + knob + glowing fuse */}
            <div className="c3d-breech">
              <div className="c3d-breech-knob" />
              {!broken && <div className="c3d-fuse-spark" />}
            </div>
          </div>
        </div>

        {/* Shattered crack overlay when broken */}
        {broken && <div className="c3d-broken-x">✕</div>}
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

        {/* 3D 2x2 mini chessboard + true 3D monochrome Cannon */}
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
          <div className="cannon-miniboard-3d">
            <div className="cannon-miniboard">
              <div className="sq light" />
              <div className="sq dark" />
              <div className="sq dark" />
              <div className="sq light" />
            </div>
            <div className="cannon-board-edge front" />
            <div className="cannon-board-edge side" />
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
