import React from 'react';
import { cpToWinPercent, formatEvalScore } from '../engine/analysisEngine';
import type { Color } from '../engine/types';

interface EvalBarProps {
  cp: number | null;
  mate: number | null;
  flipped?: boolean;
  label?: string;
  sideToMoveIfMateZero?: Color;
}

export const EvalBar: React.FC<EvalBarProps> = ({
  cp,
  mate,
  flipped = false,
  label,
  sideToMoveIfMateZero,
}) => {
  const whitePct = cpToWinPercent(cp, mate, sideToMoveIfMateZero);
  const clampedWhitePct = Math.max(4, Math.min(96, whitePct));
  const text = label ?? formatEvalScore(cp, mate, sideToMoveIfMateZero);
  const whiteBetter =
    mate !== null
      ? mate === 0
        ? sideToMoveIfMateZero === 'b'
        : mate > 0
      : (cp ?? 0) >= 0;

  return (
    <div className="eval-bar" title={`Đánh giá: ${text} (từ góc nhìn Trắng)`}>
      <div
        className="eval-bar-fill-black"
        style={{
          height: `${flipped ? clampedWhitePct : 100 - clampedWhitePct}%`,
          background: flipped ? '#f0f0f0' : '#262421',
        }}
      />
      <div
        className="eval-bar-fill-white"
        style={{
          height: `${flipped ? 100 - clampedWhitePct : clampedWhitePct}%`,
          background: flipped ? '#262421' : '#f0f0f0',
        }}
      />
      <span
        className={`eval-bar-label ${whiteBetter ? 'white-lead' : 'black-lead'}`}
        style={{
          top: whiteBetter ? (flipped ? 4 : undefined) : flipped ? undefined : 4,
          bottom: whiteBetter ? (flipped ? undefined : 4) : flipped ? 4 : undefined,
        }}
      >
        {text}
      </span>
    </div>
  );
};
