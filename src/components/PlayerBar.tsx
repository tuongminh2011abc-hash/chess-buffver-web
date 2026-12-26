import React from 'react';
import type { Color, PieceType } from '../engine/types';
import { ChessPieceSvg } from './ChessPieces';

interface PlayerBarProps {
  color: Color;
  name: string;
  rating: number;
  isActiveTurn: boolean;
  timeSeconds: number | null; // null = unlimited
  capturedPieces: PieceType[];
  materialAdvantage: number;
  kingCaptured: boolean;
  kingLostMoves?: number;
  isCheckmateIgnoreKing: boolean;
  statusBadge?: string | null;
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function computeMaterialDiff(capturedByW: PieceType[], capturedByB: PieceType[]): number {
  const sum = (arr: PieceType[]) => arr.reduce((acc, t) => acc + PIECE_VALUES[t], 0);
  return sum(capturedByW) - sum(capturedByB);
}

function formatClock(sec: number | null): string {
  if (sec === null) return '∞';
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export const PlayerBar: React.FC<PlayerBarProps> = React.memo(({
  color,
  name,
  rating,
  isActiveTurn,
  timeSeconds,
  capturedPieces,
  materialAdvantage,
  kingCaptured,
  kingLostMoves = 0,
  isCheckmateIgnoreKing,
  statusBadge,
}) => {
  const isLow = timeSeconds !== null && timeSeconds <= 20 && isActiveTurn;
  const enemyColor: Color = color === 'w' ? 'b' : 'w';
  const sortedCaptured = [...capturedPieces].sort(
    (a, b) => PIECE_VALUES[b] - PIECE_VALUES[a]
  );

  return (
    <div className="player-bar">
      <div className="player-info">
        <div className={`player-avatar ${color === 'w' ? 'white' : 'black'}`}>
          {color === 'w' ? '♔' : '♚'}
        </div>
        <div className="player-meta">
          <div className="player-name-row">
            <span>{name}</span>
            <span className="player-rating">({rating})</span>
            <span title="Việt Nam" style={{ fontSize: 13 }}>🇻🇳</span>
            {statusBadge && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#f5d487',
                  background: '#332b1e',
                  border: '1px solid #a67c2e',
                  borderRadius: 4,
                  padding: '1px 6px',
                  marginLeft: 4,
                }}
              >
                {statusBadge}
              </span>
            )}
          </div>
          <div className="player-sub-row">
            <div className="captured-row">
              {sortedCaptured.map((type, idx) => (
                <div key={`${type}-${idx}`} style={{ width: 15, height: 15 }}>
                  <ChessPieceSvg type={type} color={enemyColor} />
                </div>
              ))}
              {materialAdvantage > 0 && (
                <span className="material-adv">+{materialAdvantage}</span>
              )}
            </div>
            {kingCaptured && (
              <span className="king-status-badge king-lost">
                💀 Mất Vua (Còn {Math.max(0, 15 - kingLostMoves)}/15 nước)
              </span>
            )}
            {!kingCaptured && isCheckmateIgnoreKing && isActiveTurn && (
              <span className="king-status-badge checkmate-ignore">
                ⚠️ Chiếu hết: Có thể bỏ qua Vua!
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        className={`player-clock ${isActiveTurn ? 'active' : ''} ${isLow ? 'low' : ''}`}
      >
        {formatClock(timeSeconds)}
      </div>
    </div>
  );
});
