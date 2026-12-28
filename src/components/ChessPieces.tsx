import React, { useId } from 'react';
import type { Color, PieceType } from '../engine/types';

interface PieceIconProps {
  type: PieceType;
  color: Color;
  className?: string;
  fusionTypes?: PieceType[];
  fusionBishopColors?: ('light' | 'dark')[];
  isHero?: boolean;
  heroElement?: 'meteor';
}

function getFusionKey(fusionTypes?: PieceType[]): string | null {
  if (!fusionTypes || fusionTypes.length < 2) return null;
  const order: PieceType[] = ['q', 'r', 'b', 'n', 'p', 'k'];
  const uniq = Array.from(new Set(fusionTypes)).sort(
    (a, b) => order.indexOf(a) - order.indexOf(b)
  );
  return uniq.join('+');
}

/**
 * Chess.com "Neo" style SVG chess pieces with clipPath-aligned right-side shading,
 * plus bespoke illustrated hybrid models for every fused piece combination.
 */
export const ChessPieceSvg: React.FC<PieceIconProps> = ({
  type,
  color,
  className = 'w-full h-full',
  fusionTypes,
  fusionBishopColors,
  isHero,
  heroElement,
}) => {
  const uid = useId().replace(/:/g, '');
  const clipId = `neo-clip-${type}-${color}-${uid}`;
  const isWhite = color === 'w';
  const fill = isWhite ? '#f8f8f7' : '#53514e';
  const shade = isWhite ? '#d7d5d1' : '#3b3936';
  const stroke = isWhite ? '#312e2b' : '#23211f';
  const detail = isWhite ? '#312e2b' : '#85827d';
  const gold = '#f59e0b';
  const goldLight = '#fde047';
  const accent = isWhite ? '#7c3aed' : '#a855f7';

  // === BESPOKE METEOR HERO MODEL (ARMORED CELESTIAL WARLORD) ===
  if (isHero) {
    const auraId = `hero-aura-${uid}`;
    const coreId = `hero-core-${uid}`;
    const bladeId = `hero-blade-${uid}`;
    const armorLight = isWhite ? '#f4f1ea' : '#2c2530';
    const armorDark = isWhite ? '#cfc6b8' : '#161119';
    const armorEdge = isWhite ? '#3a2c1a' : '#f59e0b';
    const capeMain = isWhite ? '#dc2626' : '#991b1b';
    const capeDark = isWhite ? '#991b1b' : '#450a0a';
    const flameColor = heroElement === 'meteor' ? '#fb923c' : '#38bdf8';
    return (
      <svg viewBox="0 0 48 48" className={`${className} hero-piece-svg`} aria-label="Anh Hùng">
        <defs>
          <radialGradient id={auraId} cx="50%" cy="54%" r="48%">
            <stop offset="0%" stopColor="rgba(251,146,60,0.65)" />
            <stop offset="55%" stopColor="rgba(234,88,12,0.28)" />
            <stop offset="100%" stopColor="rgba(234,88,12,0)" />
          </radialGradient>
          <radialGradient id={coreId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="55%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#b91c1c" />
          </radialGradient>
          <linearGradient id={bladeId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#9a3412" />
          </linearGradient>
        </defs>

        {/* Ground glow & floating magma aura */}
        <ellipse cx="24" cy="42" rx="19" ry="4.5" fill="rgba(249,115,22,0.45)" className="hero-aura-pulse" />
        <circle cx="24" cy="24" r="22" fill={`url(#${auraId})`} className="hero-aura-pulse" />
        <circle cx="24" cy="24" r="19.5" fill="none" stroke="rgba(253,224,71,0.55)" strokeWidth="1" strokeDasharray="4 4" className="hero-ring-spin" />

        {/* Giant Flaming Greatsword behind right shoulder */}
        <g transform="rotate(24 31 20)">
          <path d="M31 1 L34.2 8 L33.4 29 L28.6 29 L27.8 8 Z" fill={`url(#${bladeId})`} stroke="#451a03" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M31 3 L31 27" stroke="#fef9c3" strokeWidth="1" strokeLinecap="round" opacity="0.85" />
          <rect x="25.5" y="28.2" width="11" height="2.8" rx="1" fill={gold} stroke="#451a03" strokeWidth="1.1" />
          <rect x="29.8" y="31" width="2.4" height="6" rx="0.8" fill="#451a03" />
          <circle cx="31" cy="38" r="1.8" fill={goldLight} stroke="#451a03" strokeWidth="1" />
        </g>

        {/* Flowing warlord cape */}
        <path
          d="M14 21 L8 40 L16 37 L24 41 L32 37 L40 40 L34 21 Z"
          fill={capeMain}
          stroke={capeDark}
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <path d="M18 22 L15 36 M30 22 L33 36" stroke={capeDark} strokeWidth="1.1" opacity="0.6" />

        {/* Armored Legs & Pedestal */}
        <path d="M14 39 L34 39 L36 43 L12 43 Z" fill={gold} stroke="#292524" strokeWidth="1.4" strokeLinejoin="round" />
        <rect x="17" y="31" width="5.5" height="8.5" rx="1.2" fill={armorDark} stroke={armorEdge} strokeWidth="1.1" />
        <rect x="25.5" y="31" width="5.5" height="8.5" rx="1.2" fill={armorDark} stroke={armorEdge} strokeWidth="1.1" />

        {/* Torso cuirass + glowing meteor core */}
        <path
          d="M14.5 21 L24 18.5 L33.5 21 L31 32.5 L24 35 L17 32.5 Z"
          fill={armorLight}
          stroke={armorEdge}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M24 18.5 L33.5 21 L31 32.5 L24 35 Z" fill={armorDark} opacity="0.45" />
        <polygon points="24,22 28,26 24,31 20,26" fill={`url(#${coreId})`} stroke="#fef08a" strokeWidth="1.1" />
        <circle cx="24" cy="26" r="1.4" fill="#fffbeb" />

        {/* Spiked Shoulder Pauldrons */}
        <path d="M15 20 L8.5 16.5 L9.5 24 L15.5 25 Z" fill={gold} stroke="#292524" strokeWidth="1.3" strokeLinejoin="round" />
        <path d="M33 20 L39.5 16.5 L38.5 24 L32.5 25 Z" fill={gold} stroke="#292524" strokeWidth="1.3" strokeLinejoin="round" />
        <circle cx="11.5" cy="21" r="1.5" fill={flameColor} />
        <circle cx="36.5" cy="21" r="1.5" fill={flameColor} />

        {/* Winged Horned Celestial Helm */}
        <path
          d="M17 17 C17 11 20 8.5 24 8.5 C28 8.5 31 11 31 17 L29 20 L24 22 L19 20 Z"
          fill={armorLight}
          stroke={armorEdge}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Helm Horns / Crown Wings */}
        <path d="M17.5 13 L11.5 6.5 L15.5 15.5 Z" fill={goldLight} stroke="#451a03" strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M30.5 13 L36.5 6.5 L32.5 15.5 Z" fill={goldLight} stroke="#451a03" strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M22.5 9.5 L24 4.2 L25.5 9.5 Z" fill={flameColor} stroke="#451a03" strokeWidth="1" />
        {/* Blazing Visor Slit */}
        <path d="M19.2 15.2 L24 16.8 L28.8 15.2 L28 17.6 L24 19 L20 17.6 Z" fill="#1c1917" />
        <path d="M20.2 16 L24 17.2 L27.8 16" fill="none" stroke="#fef08a" strokeWidth="1.6" strokeLinecap="round" />

        {/* Floating Ember Sparks */}
        <circle cx="9" cy="12" r="1.4" fill="#fde047" className="hero-ember-float" />
        <circle cx="40" cy="11" r="1.2" fill="#fb923c" className="hero-ember-float" style={{ animationDelay: '0.6s' }} />
        <circle cx="13" cy="31" r="1.1" fill="#fb923c" className="hero-ember-float" style={{ animationDelay: '1.1s' }} />
        <circle cx="38" cy="29" r="1.3" fill="#fde047" className="hero-ember-float" style={{ animationDelay: '1.6s' }} />
      </svg>
    );
  }

  // === BESPOKE FUSED PIECE MODELS ===
  const fusionKey = getFusionKey(fusionTypes);
  const isDarkBishop =
    !!fusionBishopColors &&
    fusionBishopColors.includes('dark') &&
    !fusionBishopColors.includes('light');
  if (fusionKey) {
    // 1. Queen + Knight: Royal Crowned Knight (Mã đội vương miện Hậu)
    if (fusionKey === 'q+n') {
      const knightBody =
        'M13.5 37c0-6.2 4.8-8.2 6.5-12.4-2 .7-4.7 1.9-6.2 1.9-2 0-3.4-1.4-3.4-3 0-1.2.7-2.2 1.5-3.2l4-4.6c.9-1 1.6-2.1 2-3.7l1.1-2.1c.8 0 1.9.6 2.8 1.6 1.5-.5 2.7-.5 3.6-.1 6.2 2.2 8.7 8.4 8.7 17.6V37H13.5z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={knightBody} />
            </clipPath>
          </defs>
          {/* Subtle royal aura */}
          <ellipse cx="22.5" cy="39" rx="14.5" ry="3.4" fill="rgba(250,204,21,0.32)" />
          <path d={knightBody} fill={fill} />
          <rect x="25" y="0" width="20" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={knightBody} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          {/* Golden Queen's 5-point crown perched on Knight's head */}
          <path
            d="M14.5 14.5 L12.5 7.8 L17.6 11.4 L21 5.6 L24.6 11.4 L28.8 7.5 L28 14.6 Z"
            fill={gold}
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="12.5" cy="7.2" r="1.5" fill={goldLight} stroke={stroke} strokeWidth="1.1" />
          <circle cx="21" cy="5.0" r="1.7" fill={goldLight} stroke={stroke} strokeWidth="1.1" />
          <circle cx="28.8" cy="6.9" r="1.5" fill={goldLight} stroke={stroke} strokeWidth="1.1" />
          <circle cx="17.2" cy="18.2" r="1.25" fill={detail} />
          <circle cx="12.6" cy="23.8" r="0.9" fill={detail} />
          <rect x="10" y="36.5" width="25" height="4" rx="1.6" fill={gold} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }

    // 2. Rook + Bishop: Cathedral Fortress (Xe đội mũ Tượng thánh)
    if (fusionKey === 'r+b') {
      const rookBase =
        'M11 20.5h23v3l-2.4 2.2v6.8l2.2 2.4v3.2H11.2v-3.2l2.2-2.4v-6.8L11 23.5v-3z';
      const mitreTop =
        'M22.5 7.5c-4.6 3-7 7.4-7 11.5v1.5h14V19c0-4.1-2.4-8.5-7-11.5z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={rookBase} />
            </clipPath>
          </defs>
          {/* Side battlements */}
          <rect x="9.5" y="18.5" width="4.5" height="5" rx="0.8" fill={fill} stroke={stroke} strokeWidth="1.6" />
          <rect x="31" y="18.5" width="4.5" height="5" rx="0.8" fill={shade} stroke={stroke} strokeWidth="1.6" />
          {/* Bishop mitre crown */}
          <circle cx="22.5" cy="5.8" r="2.1" fill={goldLight} stroke={stroke} strokeWidth="1.4" />
          <path d={mitreTop} fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          {/* + for light-square Bishop, - for dark-square Bishop */}
          <path
            d={isDarkBishop ? 'M19.4 14.5h6.2' : 'M19.8 14.2h5.4M22.5 11.5v5.4'}
            stroke={accent}
            strokeWidth={isDarkBishop ? '2.2' : '1.8'}
            strokeLinecap="round"
          />
          {/* Rook fortress body */}
          <path d={rookBase} fill={fill} />
          <rect x="23" y="0" width="22" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={rookBase} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <path d="M13.5 32.5h18" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <rect x="9.5" y="36.5" width="26" height="4" rx="1.6" fill={accent} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }

    // 3. Rook + Knight: War Citadel (Pháo đài Chiến Mã)
    if (fusionKey === 'r+n') {
      const knightCrest =
        'M15.5 22c0-3.2 2.2-5 3.6-7.6-1.2.4-2.8 1-3.8 1-1.3 0-2.2-.9-2.2-2 0-.8.5-1.5 1-2.2l2.8-3.3c.7-.8 1.2-1.7 1.6-2.9l.8-1.4c.6 0 1.6.5 2.3 1.4 1.2-.4 2.3-.4 3.2-.1 4.6 1.7 6.3 6.2 6.3 12.1V22H15.5z';
      const towerBase =
        'M10.5 21h24v4l-2.8 2.4v5.6l2.4 2.5v2H10.9v-2l2.4-2.5v-5.6L10.5 25v-4z';
      const knightClipId = `${clipId}-kn`;
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={towerBase} />
            </clipPath>
            <clipPath id={knightClipId}>
              <path d={knightCrest} />
            </clipPath>
          </defs>
          <path d={knightCrest} fill={fill} />
          <rect x="24" y="0" width="21" height="25" fill={shade} clipPath={`url(#${knightClipId})`} />
          <path d={knightCrest} fill="none" stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="19.5" cy="9.2" r="1.2" fill={detail} />
          {/* Rook battlements collar */}
          <rect x="10.2" y="19" width="4.2" height="4.2" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <rect x="20.4" y="19" width="4.2" height="4.2" fill={fill} stroke={stroke} strokeWidth="1.5" />
          <rect x="30.6" y="19" width="4.2" height="4.2" fill={shade} stroke={stroke} strokeWidth="1.5" />
          <path d={towerBase} fill={fill} />
          <rect x="23" y="19" width="22" height="22" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={towerBase} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          <path d="M13.5 32.8h18" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <rect x="9.5" y="36.5" width="26" height="4" rx="1.6" fill={accent} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }

    // 4. Rook + Pawn: Shielded Bastion (Tháp Canh Tiên Phong)
    if (fusionKey === 'r+p') {
      const rookBody =
        'M10.5 14h4.5v3.2h15V14H34.5v6.2l-2.5 2.4v9.4l2.2 2.4v3.1H10.8v-3.1l2.2-2.4v-9.4L10.5 20.2V14z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={rookBody} />
            </clipPath>
          </defs>
          {/* Pawn head resting inside rook turret */}
          <circle cx="22.5" cy="11" r="4.9" fill={fill} stroke={stroke} strokeWidth="1.8" />
          <path d={rookBody} fill={fill} />
          <rect x="23" y="0" width="22" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={rookBody} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          {/* Diagonal pawn-attack arrows etched on tower */}
          <path
            d="M17.5 27.5l5-5 5 5"
            fill="none"
            stroke={gold}
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="9.5" y="36.5" width="26" height="4" rx="1.6" fill={gold} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }

    // 5. Bishop + Knight: Templar Lancer (Hiệp sĩ Thánh Tượng)
    if (fusionKey === 'b+n') {
      const knightBody =
        'M13.5 36.5c0-6.5 5-8.5 6.8-13-2.1.8-4.9 2.1-6.6 2.1-2.1 0-3.5-1.5-3.5-3.2 0-1.3.7-2.3 1.5-3.4l4.2-4.9c1-1.1 1.7-2.3 2.2-4l1.1-2.3c.8 0 2 .7 2.9 1.8 1.5-.6 2.8-.6 3.8-.2 6.5 2.3 9.1 8.8 9.1 18.4v8.7H13.5z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={knightBody} />
            </clipPath>
          </defs>
          {/* Bishop mitre finial above knight */}
          <path d="M22.5 3.5l4.2 6.5h-8.4z" fill={fill} stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="22.5" cy="3.2" r="1.4" fill={goldLight} stroke={stroke} strokeWidth="1.1" />
          <path d={knightBody} fill={fill} />
          <rect x="25" y="0" width="20" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={knightBody} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          {/* + for light-square Bishop, - for dark-square Bishop */}
          <path
            d={isDarkBishop ? 'M23 26.5h7' : 'M23.5 26.5h6M26.5 23.5v6'}
            stroke={accent}
            strokeWidth={isDarkBishop ? '2.4' : '2.1'}
            strokeLinecap="round"
          />
          <circle cx="17.2" cy="14.6" r="1.2" fill={detail} />
          <rect x="10" y="36.5" width="25" height="4" rx="1.6" fill={accent} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }

    // 6. Bishop + Pawn: Acolyte (Mục Sư Tiên Phong)
    if (fusionKey === 'b+p') {
      const body =
        'M22.5 14c-5.4 3.4-8.2 8.2-8.2 13.4 0 3.4 1.6 6 3.8 7.5H13v2.6h19v-2.6h-5.1c2.2-1.5 3.8-4.1 3.8-7.5 0-5.2-2.8-10-8.2-13.4z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <defs>
            <clipPath id={clipId}>
              <path d={body} />
            </clipPath>
          </defs>
          <circle cx="22.5" cy="9.2" r="4.6" fill={fill} stroke={stroke} strokeWidth="1.8" />
          <path d={body} fill={fill} />
          <rect x="23" y="0" width="22" height="45" fill={shade} clipPath={`url(#${clipId})`} />
          <path d={body} fill="none" stroke={stroke} strokeWidth="1.9" strokeLinejoin="round" />
          {/* + for light-square Bishop, - for dark-square Bishop */}
          <path
            d={isDarkBishop ? 'M19.4 24.5h6.2' : 'M19.8 24.5h5.4M22.5 21.8v5.4'}
            stroke={accent}
            strokeWidth={isDarkBishop ? '2.3' : '1.9'}
            strokeLinecap="round"
          />
          <rect x="10.5" y="36.5" width="24" height="4" rx="1.6" fill={accent} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }

    // 7. Knight + Pawn: Squire (Kỵ Binh Tiên Phong)
    if (fusionKey === 'n+p') {
      const pawnBase =
        'M16.5 20.5c0 2 .9 3.6 2.2 4.8-3.9 1.6-7.3 5.2-7.5 11.2h22.6c-.2-6-3.6-9.6-7.5-11.2 1.3-1.2 2.2-2.8 2.2-4.8h-12z';
      const helmHead =
        'M16.2 21c-.8-1.4-2.1-2-3.4-2.2 0-3.2 1.8-5.4 3.4-7.4l2.2-3c.6-1.1 1.4-2 2.4-2.8 1.2.4 2.2 1.1 2.9 2.2 1.2-.3 2.4-.2 3.3.3 2.8 2 3.6 5.8 3.2 12.9H16.2z';
      return (
        <svg viewBox="0 0 45 45" className={className}>
          <path d={pawnBase} fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <path d={helmHead} fill={fill} stroke={stroke} strokeWidth="1.8" strokeLinejoin="round" />
          <circle cx="19.8" cy="13.2" r="1.1" fill={detail} />
          <path d="M18.5 28.5l4-4 4 4" fill="none" stroke={gold} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="11" y="36.5" width="23" height="4" rx="1.6" fill={gold} stroke={stroke} strokeWidth="1.8" />
        </svg>
      );
    }
  }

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
