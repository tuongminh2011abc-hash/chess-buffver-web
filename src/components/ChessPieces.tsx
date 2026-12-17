import React, { useId } from 'react';
import type { Color, PieceType } from '../engine/types';

interface PieceIconProps {
  type: PieceType;
  color: Color;
  className?: string;
}

/**
 * Chess.com "Neo" style SVG chess pieces with clipPath-aligned right-side shading.
 */
export const ChessPieceSvg: React.FC<PieceIconProps> = ({
  type,
  color,
  className = 'w-full h-full',
}) => {
  const uid = useId().replace(/:/g, '');
  const clipId = `neo-clip-${type}-${color}-${uid}`;
  const isWhite = color === 'w';
  const fill = isWhite ? '#f8f8f7' : '#53514e';
  const shade = isWhite ? '#d7d5d1' : '#3b3936';
  const stroke = isWhite ? '#312e2b' : '#23211f';
  const detail = isWhite ? '#312e2b' : '#85827d';

  switch (type) {
    case 'p': {
      const bodyPath =
        'M22.5 8.5a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2zm-4.3 9.2c-1.4 1.2-2.2 2.9-2.2 4.8 0 1.9.8 3.6 2.1 4.8-3.6 1.6-6.9 5.5-7.1 11.4-.1 1 .7 1.8 1.7 1.8h19.6c1 0 1.8-.8 1.7-1.8-.2-5.9-3.5-9.8-7.1-11.4 1.3-1.2 2.1-2.9 2.1-4.8 0-1.9-.8-3.6-2.2-4.8h-8.6z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={bodyPath} />
            </clipPath>
          </defs>
          <path d={bodyPath} fill={fill} />
          <rect x="23" y="0" width="22" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={bodyPath} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <rect x="11" y="36.5" width="23" height="4" rx="1.8" fill={fill} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }

    case 'r': {
      const bodyPath =
        'M11 9.5h4.2v3h4.8v-3h5v3h4.8v-3H34v6.2l-2.6 2.6v12.4l2.4 2.8v5.5H11.2v-5.5l2.4-2.8V18.3L11 15.7V9.5z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={bodyPath} />
            </clipPath>
          </defs>
          <path d={bodyPath} fill={fill} />
          <rect x="24" y="0" width="21" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={bodyPath} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <path d="M13.6 18.3h17.8M13.6 30.7h17.8" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <rect x="9.5" y="36.5" width="26" height="4" rx="1.6" fill={fill} stroke={stroke} strokeWidth="1.9" />
        </svg>
      );
    }

    case 'n': {
      const bodyPath =
        'M13.5 36.5c0-6.8 5.2-8.8 7-13.5-2.2.8-5.1 2.2-6.8 2.2-2.2 0-3.7-1.6-3.7-3.4 0-1.3.7-2.4 1.6-3.5l4.4-5.1c1-1.2 1.8-2.4 2.3-4.2l1.2-2.5c.8 0 2.1.7 3 1.9 1.6-.6 3-.6 4-.2 6.8 2.4 9.5 9.2 9.5 19.3v9H13.5z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={bodyPath} />
            </clipPath>
          </defs>
          <path d={bodyPath} fill={fill} />
          <rect x="25" y="0" width="20" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={bodyPath} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <circle cx="17.2" cy="14.5" r="1.25" fill={detail} />
          <circle cx="12.2" cy="21.4" r="0.9" fill={detail} />
          <rect x="10" y="36.5" width="25" height="4" rx="1.6" fill={fill} stroke={stroke} strokeWidth="1.9" />
        </svg>
      );
    }

    case 'b': {
      const bodyPath =
        'M22.5 10.5c-5.6 3.7-8.5 9.4-8.5 15 0 3.7 1.8 6.5 4.2 8.2H14v3.3h17v-3.3h-4.2c2.4-1.7 4.2-4.5 4.2-8.2 0-5.6-2.9-11.3-8.5-15z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={bodyPath} />
            </clipPath>
          </defs>
          <circle cx="22.5" cy="7.5" r="2.6" fill={fill} stroke={stroke} strokeWidth="1.8" />
          <path d={bodyPath} fill={fill} />
          <rect x="23" y="0" width="22" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={bodyPath} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <path d="M19.5 22.5h6M22.5 19.5v6" stroke={detail} strokeWidth="1.9" strokeLinecap="round" />
          <rect x="10.5" y="36.5" width="24" height="4" rx="1.6" fill={fill} stroke={stroke} strokeWidth="1.9" />
        </svg>
      );
    }

    case 'q': {
      const bodyPath =
        'M9 16.2l4.5 17.5h18L36 16.2l-6.2 9-4-11.8-3.3 11.4-3.3-11.4-4 11.8-6.2-9z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={bodyPath} />
            </clipPath>
          </defs>
          <circle cx="8" cy="14" r="2.2" fill={fill} stroke={stroke} strokeWidth="1.7" />
          <circle cx="15" cy="10.5" r="2.2" fill={fill} stroke={stroke} strokeWidth="1.7" />
          <circle cx="22.5" cy="9" r="2.3" fill={fill} stroke={stroke} strokeWidth="1.7" />
          <circle cx="30" cy="10.5" r="2.2" fill={fill} stroke={stroke} strokeWidth="1.7" />
          <circle cx="37" cy="14" r="2.2" fill={fill} stroke={stroke} strokeWidth="1.7" />
          <path d={bodyPath} fill={fill} />
          <rect x="24" y="0" width="21" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={bodyPath} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <rect x="10.5" y="35.5" width="24" height="4.5" rx="1.6" fill={fill} stroke={stroke} strokeWidth="1.9" />
        </svg>
      );
    }

    case 'k': {
      const bodyPath =
        'M22.5 13.5c-2.6 0-4.6 1.7-5 4-5.2-1-8.5 2.4-8.5 6.8 0 3.7 2.4 6.9 5.5 9.2v2.5h16v-2.5c3.1-2.3 5.5-5.5 5.5-9.2 0-4.4-3.3-7.8-8.5-6.8-.4-2.3-2.4-4-5-4z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={bodyPath} />
            </clipPath>
          </defs>
          <path d="M22.5 6v6.5M19.5 9h6" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <path d={bodyPath} fill={fill} />
          <rect x="23" y="0" width="22" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={bodyPath} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <path d="M22.5 17.5v13" stroke={detail} strokeWidth="1.6" strokeLinecap="round" />
          <rect x="10.5" y="35.5" width="24" height="4.5" rx="1.6" fill={fill} stroke={stroke} strokeWidth="1.9" />
        </svg>
      );
    }
  }
};
