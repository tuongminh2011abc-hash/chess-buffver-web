import React, { useId } from 'react';
import type { Color, PieceType } from '../engine/types';

interface PieceIconProps {
  type: PieceType;
  color: Color;
  className?: string;
}

/**
 * Chess.com "Neo" style SVG chess pieces with subtle 3D shading,
 * crisp Staunton silhouettes, and high-contrast inner accents.
 */
export const ChessPieceSvg: React.FC<PieceIconProps> = ({
  type,
  color,
  className = 'w-full h-full',
}) => {
  const uid = useId().replace(/:/g, '');
  const isWhite = color === 'w';
  const gradId = `neo-${type}-${color}-${uid}`;

  const stroke = isWhite ? '#2c2a27' : '#191816';
  const innerAccent = isWhite ? '#cfccc6' : '#8e8b85';
  const baseShadow = isWhite ? '#d9d6cf' : '#23211e';

  const renderGradient = () => (
    <defs>
      <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
        {isWhite ? (
          <>
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="65%" stopColor="#f5f4f0" />
            <stop offset="100%" stopColor="#e3e0d8" />
          </>
        ) : (
          <>
            <stop offset="0%" stopColor="#56534e" />
            <stop offset="55%" stopColor="#3c3935" />
            <stop offset="100%" stopColor="#262421" />
          </>
        )}
      </linearGradient>
    </defs>
  );

  const fill = `url(#${gradId})`;

  switch (type) {
    case 'p':
      return (
        <svg viewBox="0 0 45 45" className={className}>
          {renderGradient()}
          <path
            d="M22.5 9.2c-2.3 0-4.15 1.85-4.15 4.15 0 .92.3 1.77.81 2.46-2.01 1.15-3.36 3.31-3.36 5.79 0 2.08.96 3.94 2.47 5.15-3.08 1.09-7.52 5.64-7.52 13.75h23.5c0-8.11-4.44-12.66-7.52-13.75 1.51-1.21 2.47-3.07 2.47-5.15 0-2.48-1.35-4.64-3.36-5.79.51-.69.81-1.54.81-2.46 0-2.3-1.85-4.15-4.15-4.15z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 38h20"
            stroke={innerAccent}
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'r':
      return (
        <svg viewBox="0 0 45 45" className={className}>
          {renderGradient()}
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 39.5h27v-3.2H9v3.2z" />
            <path d="M12 36.3v-4.1h21v4.1H12z" />
            <path d="M11 14V9h4.2v2.2h4.8V9h5v2.2h4.8V9H34v5" />
            <path d="M34 14l-3 3.2H14L11 14" />
            <path d="M31 17.2v12.5H14V17.2" />
            <path d="M31 29.7l1.6 2.5H12.4l1.6-2.5" />
          </g>
          <path
            d="M14.5 17.2h16M14.5 29.7h16"
            stroke={innerAccent}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'n':
      return (
        <svg viewBox="0 0 45 45" className={className}>
          {renderGradient()}
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22 10c10.5 1 16.5 8 16 29.5H14.5c0-9 10-6.5 8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
          </g>
          <circle cx="15.2" cy="15.5" r="1.1" fill={isWhite ? stroke : '#d8d5cf'} />
          <circle cx="9.2" cy="25.5" r="0.85" fill={isWhite ? stroke : '#d8d5cf'} />
          <path
            d="M15.5 37.5h21"
            stroke={baseShadow}
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'b':
      return (
        <svg viewBox="0 0 45 45" className={className}>
          {renderGradient()}
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M9 36.5c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32.5c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
          </g>
          <path
            d="M17.5 26.2h10M15.2 30.2h14.6M22.5 15.5v5M20 18h5"
            stroke={innerAccent}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'q':
      return (
        <svg viewBox="0 0 45 45" className={className}>
          {renderGradient()}
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="6" cy="12" r="2.5" />
            <circle cx="14" cy="9" r="2.5" />
            <circle cx="22.5" cy="8" r="2.5" />
            <circle cx="31" cy="9" r="2.5" />
            <circle cx="39" cy="12" r="2.5" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
          </g>
          <path
            d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"
            stroke={innerAccent}
            strokeWidth="1.25"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'k':
      return (
        <svg viewBox="0 0 45 45" className={className}>
          {renderGradient()}
          <g
            fill={fill}
            stroke={stroke}
            strokeWidth="1.65"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M22.5 11.63V6M20 8h5" />
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
          </g>
          <path
            d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0"
            stroke={innerAccent}
            strokeWidth="1.25"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
      );
  }
};
