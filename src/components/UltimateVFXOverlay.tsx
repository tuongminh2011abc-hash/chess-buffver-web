import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Color, Pos, UltimateAnimEvent } from '../engine/types';
import { ChessPieceSvg } from './ChessPieces';

interface UltimateVFXOverlayProps {
  event: UltimateAnimEvent;
  flipped: boolean;
  boardSize?: number;
  boardRows?: number;
  boardCols?: number;
}

function toBoardPercent(
  pos: Pos,
  flipped: boolean,
  boardRows = 8,
  boardCols = boardRows
): { x: number; y: number } {
  const col = flipped ? boardCols - 1 - pos.c : pos.c;
  const row = flipped ? boardRows - 1 - pos.r : pos.r;
  return {
    x: (col + 0.5) * (100 / boardCols),
    y: (row + 0.5) * (100 / boardRows),
  };
}

const BANNER_META: Record<
  UltimateAnimEvent['type'],
  { title: string; subtitle: string; variant: string }
> = {
  instant_promote: {
    title: '👑 PHONG HẬU TỨC THÌ',
    subtitle: 'Hiến tế hoàn tất — Thăng cấp tối thượng',
    variant: '',
  },
  meteor_strike: {
    title: '☄️ THIÊN THẠCH',
    subtitle: 'Giáng lâm hủy diệt',
    variant: 'meteor',
  },
  meteor_rain: {
    title: '☄️ MƯA THIÊN THẠCH',
    subtitle: '4 thiên thạch rơi ngẫu nhiên!',
    variant: 'meteor',
  },
  queen_immortal: {
    title: '🛡️ HẬU BẤT TỬ',
    subtitle: 'Kết giới thánh quang — Dịch chuyển thoát thân',
    variant: 'immortal',
  },
  queen_frenzy: {
    title: '🔥 HẬU TRUY KÍCH',
    subtitle: 'Cộng hưởng 3x3 — Nhận thêm 1 nước đi!',
    variant: 'frenzy',
  },
  void_banish: {
    title: '🌀 PHONG ẤN HƯ KHÔNG',
    subtitle: 'Hố đen nuốt chửng — Phong ấn 6 lượt!',
    variant: 'immortal',
  },
  celestial_judgment: {
    title: '🌩️ THIÊN PHẠT',
    subtitle: 'Lôi đình giáng thế — Tiêu diệt mục tiêu!',
    variant: 'meteor',
  },
  piece_fusion: {
    title: '🧬 DUNG HỢP',
    subtitle: 'Hợp thể năng lượng — Quân cờ tiến hóa!',
    variant: 'fusion',
  },
  cannon_strike: {
    title: '💣 PHÁO ĐÀI KHAI HỎA',
    subtitle: 'Đạn pháo giáng xuống chiến trường!',
    variant: 'meteor',
  },
  hero_ascend: {
    title: '🦸 ANH HÙNG GIÁNG THẾ',
    subtitle: 'Chiến binh Hệ Thiên Thạch xuất trận!',
    variant: 'promote',
  },
  hero_burn_mark: {
    title: '🔥 HỎA ÁM',
    subtitle: 'Thiêu đốt 5 máu mỗi nước đi!',
    variant: 'meteor',
  },
  hero_fire_zone: {
    title: '🌋 LỬA TRỜI 2×2',
    subtitle: 'Vùng hỏa ngục thiêu rụi chiến trường!',
    variant: 'meteor',
  },
  hero_meteor_10: {
    title: '☄️ MƯA 10 THIÊN THẠCH',
    subtitle: 'Thập tinh giáng thế — 30% máu / Tốt 70%!',
    variant: 'meteor',
  },
  hero_great_sword: {
    title: '⚔️ ĐẠI KIẾM THIÊN THẠCH',
    subtitle: 'Trảm 3 Tốt & gây 60% máu toàn quân địch!',
    variant: 'meteor',
  },
};

const IMPACT_PARTICLES = Array.from({ length: 20 }, (_, i) => {
  const angle = (i / 20) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.1);
  const dist = 65 + ((i * 31) % 85);
  return {
    px: `${Math.round(Math.cos(angle) * dist)}px`,
    py: `${Math.round(Math.sin(angle) * dist)}px`,
    prot: `${((i * 67) % 360) - 180}deg`,
    psize: `${5 + (i % 4) * 3}px`,
    pdelay: `${(i % 5) * 0.022}s`,
    isHot: i % 3 !== 0,
  };
});

const FLIGHT_SPARKS = Array.from({ length: 14 }, (_, i) => ({
  offsetX: `${(i % 5) * 11 - 22}px`,
  offsetY: `${((i * 3) % 5) * 11 - 22}px`,
  size: `${4.5 + (i % 3) * 2.5}px`,
  delay: `${0.015 + i * 0.025}s`,
}));

const RISING_EMBERS = Array.from({ length: 10 }, (_, i) => ({
  left: `${22 + ((i * 17) % 56)}%`,
  top: `${34 + ((i * 13) % 30)}%`,
  dx: `${((i % 2 === 0 ? 1 : -1) * (12 + (i * 7) % 26))}px`,
  delay: `${0.74 + i * 0.055}s`,
  size: `${3.5 + (i % 3) * 1.8}px`,
}));

const RADIAL_SPARKS_12 = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = 46 + ((i * 19) % 48);
  return {
    px: `${Math.round(Math.cos(angle) * dist)}px`,
    py: `${Math.round(Math.sin(angle) * dist)}px`,
    delay: `${(i % 4) * 0.035}s`,
    size: `${4.5 + (i % 3) * 2}px`,
  };
});

/**
 * Ultra-detailed illustrated meteoroid with craters, glowing molten magma fissures,
 * layered flame sheath, billowing smoke plumes, and detached fire droplets.
 */
function DetailedMeteorSvg({ isGhost = false, ghostIdx = 0 }: { isGhost?: boolean; ghostIdx?: number }) {
  const uid = isGhost ? `g${ghostIdx}` : 'main';
  return (
    <svg viewBox="-190 -70 330 230" className="vfx-meteor-rock-svg">
      <defs>
        <radialGradient id={`rockBody-${uid}`} cx="40%" cy="62%" r="60%">
          <stop offset="0%" stopColor={isGhost ? '#fb923c' : '#a8a29e'} />
          <stop offset="48%" stopColor={isGhost ? '#ea580c' : '#6b5e58'} />
          <stop offset="82%" stopColor={isGhost ? '#9a3412' : '#443835'} />
          <stop offset="100%" stopColor={isGhost ? '#7c2d12' : '#261d1b'} />
        </radialGradient>
        <radialGradient id={`lavaGlow-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="35%" stopColor="#fef08a" />
          <stop offset="72%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`flameOuter-${uid}`} x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stopColor="#dc2626" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#ea580c" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#991b1b" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`flameInner-${uid}`} x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.98" />
          <stop offset="45%" stopColor="#fbbf24" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Rotated +135deg so head points down-left (direction of travel) and tail streams up-right behind it */}
      <g transform="rotate(135 60 60)">
        {!isGhost && (
          <>
            {/* Billowing dark smoke plumes behind the flame */}
            <g opacity="0.58" className="vfx-meteor-smoke">
              <path
                d="M -25 22 Q -70 0 -115 18 Q -150 5 -180 28 Q -160 52 -125 48 Q -85 68 -40 50 Z"
                fill="#57534e"
              />
              <circle cx="-110" cy="18" r="18" fill="#78716c" opacity="0.65" />
              <circle cx="-145" cy="34" r="15" fill="#44403c" opacity="0.7" />
              <circle cx="-85" cy="98" r="14" fill="#78716c" opacity="0.55" />
              <circle cx="-122" cy="86" r="11" fill="#57534e" opacity="0.6" />
            </g>

            {/* Outer crimson-orange fire sheath */}
            <path
              d="M 82 6
                 C 118 16, 128 58, 114 88
                 C 100 116, 56 126, 22 114
                 C -25 106, -90 108, -148 86
                 C -105 74, -125 60, -172 52
                 C -122 40, -135 24, -158 8
                 C -100 12, -45 -4, 15 4
                 C 42 -2, 65 0, 82 6 Z"
              fill={`url(#flameOuter-${uid})`}
              className="vfx-meteor-flame-outer"
            />

            {/* Mid bright orange-amber flame tongues */}
            <path
              d="M 78 16
                 C 106 24, 115 58, 102 82
                 C 88 106, 52 114, 24 104
                 C -18 96, -72 94, -118 76
                 C -84 65, -96 54, -132 48
                 C -88 38, -98 26, -116 14
                 C -70 18, -28 8, 20 12 Z"
              fill="#f97316"
              opacity="0.88"
              className="vfx-meteor-flame-outer"
            />

            {/* Inner white-gold plasma core wrapping leading edge */}
            <path
              d="M 74 24
                 C 98 32, 104 58, 92 78
                 C 80 96, 52 104, 28 96
                 C -10 88, -50 82, -88 68
                 C -58 58, -68 50, -96 46
                 C -60 38, -66 28, -82 20
                 C -45 24, -12 18, 26 20 Z"
              fill={`url(#flameInner-${uid})`}
              className="vfx-meteor-flame-inner"
            />

            {/* Detached floating fire droplets */}
            <path d="M -128 -2 Q -146 -8 -156 2 Q -142 8 -128 -2 Z" fill="#fb923c" />
            <path d="M -150 66 Q -170 64 -180 74 Q -162 78 -150 66 Z" fill="#f97316" />
            <path d="M -98 106 Q -114 110 -122 118 Q -106 118 -98 106 Z" fill="#fbbf24" />
          </>
        )}

        {/* Craggy 3D Asteroid Body */}
        <path
          d="M 58 18
             L 78 21 L 94 34 L 101 52 L 99 71 L 89 88 L 71 99 L 50 101
             L 31 94 L 19 79 L 15 59 L 20 40 L 34 25 Z"
          fill={`url(#rockBody-${uid})`}
          stroke={isGhost ? '#fb923c' : '#26140d'}
          strokeWidth={isGhost ? '2.2' : '3'}
          strokeLinejoin="round"
        />

        {!isGhost && (
          <>
            {/* Sculpted 3D craters with dark interiors and lit rims */}
            <ellipse cx="44" cy="48" rx="9.5" ry="7.5" transform="rotate(-18 44 48)" fill="#29201d" stroke="#8c7a70" strokeWidth="1.5" />
            <ellipse cx="43" cy="49" rx="6" ry="4.5" transform="rotate(-18 43 49)" fill="#171110" />

            <ellipse cx="32" cy="70" rx="6.5" ry="5" transform="rotate(15 32 70)" fill="#29201d" stroke="#786860" strokeWidth="1.2" />
            <ellipse cx="62" cy="31" rx="5.5" ry="4" transform="rotate(10 62 31)" fill="#29201d" stroke="#8c7a70" strokeWidth="1.2" />
            <circle cx="52" cy="84" r="5" fill="#29201d" stroke="#786860" strokeWidth="1.1" />
            <circle cx="29" cy="42" r="3.4" fill="#261d1b" />
            <circle cx="48" cy="67" r="2.8" fill="#261d1b" />

            {/* Glowing Molten Magma Cracks & Lava Pools */}
            <circle cx="77" cy="46" r="12" fill={`url(#lavaGlow-${uid})`} />
            <circle cx="79" cy="73" r="13" fill={`url(#lavaGlow-${uid})`} />

            <path
              d="M 60 36 L 72 45 L 88 39 M 72 45 L 79 58 M 62 66 L 78 73 L 94 69 M 78 73 L 71 91 M 52 56 L 68 62"
              stroke="#ea580c"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d="M 60 36 L 72 45 L 88 39 M 72 45 L 79 58 M 62 66 L 78 73 L 94 69 M 78 73 L 71 91"
              stroke="#fde047"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <circle cx="74" cy="46" r="4.2" fill="#fef9c3" />
            <circle cx="79" cy="73" r="4.8" fill="#fef9c3" />
          </>
        )}
      </g>
    </svg>
  );
}

function DetailedImpactCrackSvg({ variant }: { variant: 'meteor' | 'lightning' }) {
  const isLightning = variant === 'lightning';
  const outerStroke = isLightning ? '#f59e0b' : '#ea580c';
  const innerStroke = isLightning ? '#fef08a' : '#fde047';
  const pitFill = isLightning ? '#1e1b4b' : '#1c0a00';
  const coreFill = isLightning ? '#ffffff' : '#f97316';

  return (
    <svg viewBox="0 0 120 120" className="vfx-svg-full vfx-meteor-crater">
      <defs>
        <radialGradient id={`crackPit-${variant}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={coreFill} stopOpacity="0.9" />
          <stop offset="45%" stopColor={pitFill} stopOpacity="0.95" />
          <stop offset="100%" stopColor={pitFill} stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Shaded scorched impact pit */}
      <circle cx="60" cy="60" r="34" fill={`url(#crackPit-${variant})`} />
      <ellipse cx="60" cy="60" r="18" rx="18" ry="15" fill={pitFill} stroke="#1c1917" strokeWidth="2.5" />

      {/* Dark ink-outline jagged cracks */}
      <path
        d="M60 44 L54 22 L44 10 M54 22 L66 14
           M60 76 L67 96 L78 110 M67 96 L53 106
           M44 58 L22 50 L8 58 M22 50 L14 36
           M76 62 L98 70 L112 62 M98 70 L106 84
           M48 48 L28 28 L18 18
           M72 48 L92 28 L104 20
           M48 72 L28 92 L16 102
           M72 72 L92 92 L102 104"
        stroke="#1c1917"
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Glowing outer magma / electric fissures */}
      <path
        d="M60 44 L54 22 L44 10 M54 22 L66 14
           M60 76 L67 96 L78 110 M67 96 L53 106
           M44 58 L22 50 L8 58 M22 50 L14 36
           M76 62 L98 70 L112 62 M98 70 L106 84
           M48 48 L28 28 L18 18
           M72 48 L92 28 L104 20
           M48 72 L28 92 L16 102
           M72 72 L92 92 L102 104"
        stroke={outerStroke}
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      {/* Bright inner core veins */}
      <path
        d="M60 46 L55 26 M60 74 L66 92 M46 58 L26 52 M74 62 L94 68 M49 49 L32 32 M71 49 L88 32 M49 71 L32 88 M71 71 L88 88"
        stroke={innerStroke}
        strokeWidth="1.4"
        strokeLinecap="round"
        fill="none"
      />
      {/* Scattered rock shards around rim */}
      <polygon points="34,39 39,35 41,41" fill="#44403c" stroke="#1c1917" strokeWidth="1" />
      <polygon points="82,36 88,39 84,44" fill="#44403c" stroke="#1c1917" strokeWidth="1" />
      <polygon points="36,80 42,84 35,87" fill="#44403c" stroke="#1c1917" strokeWidth="1" />
      <polygon points="80,81 86,78 85,86" fill="#44403c" stroke="#1c1917" strokeWidth="1" />
      <circle cx="60" cy="60" r="6" fill={innerStroke} opacity="0.85" />
    </svg>
  );
}

const CannonMeteorProjectile: React.FC<{
  color: Color;
  targetPx: { x: number; y: number };
  onImpact: () => void;
}> = ({ color, targetPx, onImpact }) => {
  const projRef = useRef<HTMLDivElement>(null);
  const g1Ref = useRef<HTMLDivElement>(null);
  const g2Ref = useRef<HTMLDivElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = projRef.current;
    if (!el) return;
    const muzzleEl = document.querySelector(`[data-cannon-muzzle="${color}"]`);
    const muzzleRect = muzzleEl?.getBoundingClientRect();
    const x0 = muzzleRect
      ? muzzleRect.left + muzzleRect.width / 2
      : Math.max(60, targetPx.x - 280);
    const y0 = muzzleRect
      ? muzzleRect.top + muzzleRect.height / 2
      : targetPx.y;
    const x2 = targetPx.x;
    const y2 = targetPx.y;

    // Quadratic Bezier control point placed high in the sky for a smooth real-world ballistic parabola
    const peakLift = Math.max(240, Math.abs(x2 - x0) * 0.72);
    const cx = x0 + (x2 - x0) * 0.48;
    const cy = Math.min(y0, y2) - peakLift;

    const evalPoint = (u: number) => {
      const inv = 1 - u;
      const x = inv * inv * x0 + 2 * inv * u * cx + u * u * x2;
      const y = inv * inv * y0 + 2 * inv * u * cy + u * u * y2;
      // Exact derivative for tangent angle (meteor rock points forward along velocity vector)
      const dx = 2 * inv * (cx - x0) + 2 * u * (x2 - cx);
      const dy = 2 * inv * (cy - y0) + 2 * u * (y2 - cy);
      // DetailedMeteorSvg naturally flies toward bottom-left (~135deg), so offset by -135deg
      const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI - 135;
      return { x, y, angleDeg };
    };

    // Gravity-inspired time curve: fast launch -> hang near apex -> steady controlled descent to target
    const warpTime = (t: number) => {
      if (t < 0.48) {
        const p = t / 0.48;
        return 0.5 * (1 - Math.pow(1 - p, 2.2));
      }
      const p = (t - 0.48) / 0.52;
      return 0.5 + 0.5 * (1 - Math.pow(1 - p, 1.35));
    };

    if (flashRef.current) {
      flashRef.current.style.left = `${x0}px`;
      flashRef.current.style.top = `${y0}px`;
      flashRef.current.animate(
        [
          { transform: 'translate(-50%, -50%) scale(0.35)', opacity: 1 },
          { transform: 'translate(-50%, -50%) scale(2.0)', opacity: 0.78, offset: 0.35 },
          { transform: 'translate(-50%, -50%) scale(2.8)', opacity: 0 },
        ],
        { duration: 420, easing: 'ease-out', fill: 'forwards' }
      );
    }

    const duration = 1480;
    const startTime = performance.now();
    let rafId = 0;
    let didImpact = false;

    const place = (node: HTMLDivElement | null, u: number, scaleBase: number, alpha: number) => {
      if (!node) return;
      const pt = evalPoint(Math.max(0, Math.min(1, u)));
      const arcScale = scaleBase * (0.72 + Math.sin(u * Math.PI) * 0.42);
      node.style.left = `${pt.x}px`;
      node.style.top = `${pt.y}px`;
      node.style.opacity = `${alpha}`;
      node.style.transform = `translate(-50%, -50%) rotate(${pt.angleDeg.toFixed(1)}deg) scale(${arcScale.toFixed(3)})`;
    };

    const tick = (now: number) => {
      const rawT = Math.min(1, (now - startTime) / duration);
      const u = warpTime(rawT);
      place(el, u, 0.92, rawT >= 0.98 ? 0 : 1);
      place(g1Ref.current, Math.max(0, u - 0.045), 0.76, rawT < 0.06 || rawT >= 0.96 ? 0 : 0.48);
      place(g2Ref.current, Math.max(0, u - 0.095), 0.62, rawT < 0.1 || rawT >= 0.94 ? 0 : 0.25);

      if (rawT < 1) {
        rafId = requestAnimationFrame(tick);
      } else if (!didImpact) {
        didImpact = true;
        onImpact();
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [color, targetPx.x, targetPx.y, onImpact]);

  return createPortal(
    <div className="vfx-portal-root">
      <div ref={flashRef} className="vfx-cannon-muzzle-flash" />
      <div ref={g2Ref} className="vfx-cannon-meteor-model" style={{ opacity: 0 }}>
        <DetailedMeteorSvg isGhost ghostIdx={92} />
      </div>
      <div ref={g1Ref} className="vfx-cannon-meteor-model" style={{ opacity: 0 }}>
        <DetailedMeteorSvg isGhost ghostIdx={91} />
      </div>
      <div ref={projRef} className="vfx-cannon-meteor-model">
        <DetailedMeteorSvg ghostIdx={90} />
      </div>
    </div>,
    document.body
  );
};

const CannonStrikeVFX: React.FC<{
  color: Color;
  targetPos: Pos;
  flipped: boolean;
  boardRows: number;
  boardCols: number;
  boardRect: DOMRect | null;
}> = ({ color, targetPos, flipped, boardRows, boardCols, boardRect }) => {
  const [impacted, setImpacted] = useState(false);
  const handleImpact = React.useCallback(() => setImpacted(true), []);
  const target = toBoardPercent(targetPos, flipped, boardRows, boardCols);
  const cellPctX = 100 / boardCols;
  const cellPctY = 100 / boardRows;
  const targetPx = boardRect
    ? {
        x: boardRect.left + (boardRect.width * target.x) / 100,
        y: boardRect.top + (boardRect.height * target.y) / 100,
      }
    : null;

  return (
    <>
      {/* Lock reticle matching meteor_strike while projectile is airborne */}
      <div
        style={{
          left: `${target.x}%`,
          top: `${target.y}%`,
          width: `${cellPctX * 3.1}%`,
          height: `${cellPctY * 3.1}%`,
          transform: 'translate(-50%, -50%)',
        }}
        className="vfx-abs-center"
      >
        {!impacted && (
          <svg viewBox="0 0 120 120" className="vfx-meteor-lock-reticle">
            <circle cx="60" cy="60" r="34" fill="rgba(239,68,68,0.18)" stroke="#f97316" strokeWidth="2.5" strokeDasharray="8 5" />
            <circle cx="60" cy="60" r="18" fill="none" stroke="#fde047" strokeWidth="1.8" />
            <path d="M60 16 L60 32 M60 88 L60 104 M16 60 L32 60 M88 60 L104 60" stroke="#fb923c" strokeWidth="2.8" strokeLinecap="round" />
          </svg>
        )}

        {/* Full meteor_strike explosion started at exact landing frame (skip built-in 40% delay) */}
        {impacted && (
          <>
            <div className="vfx-meteor-impact-flash" style={{ animationDelay: '-0.72s' }} />
            <div className="vfx-meteor-ring vfx-meteor-shockwave" style={{ animationDelay: '-0.72s' }} />
            <div className="vfx-meteor-ring-2 vfx-meteor-shockwave-2" style={{ animationDelay: '-0.77s' }} />
            {IMPACT_PARTICLES.map((pt, i) => (
              <span
                key={i}
                className={`vfx-impact-particle ${pt.isHot ? 'hot' : 'rock'}`}
                style={
                  {
                    '--px': pt.px,
                    '--py': pt.py,
                    '--prot': pt.prot,
                    width: pt.psize,
                    height: pt.psize,
                    animationDelay: `${(-0.72 + parseFloat(pt.pdelay)).toFixed(3)}s`,
                  } as React.CSSProperties
                }
              />
            ))}
            {RISING_EMBERS.map((em, i) => (
              <span
                key={i}
                className="vfx-rising-ember"
                style={
                  {
                    left: em.left,
                    top: em.top,
                    width: em.size,
                    height: em.size,
                    '--dx': em.dx,
                    animationDelay: `${Math.max(0, parseFloat(em.delay) - 0.72).toFixed(3)}s`,
                  } as React.CSSProperties
                }
              />
            ))}
            <div style={{ position: 'relative', width: '52%', height: '52%' }}>
              <DetailedImpactCrackSvg variant="meteor" />
            </div>
          </>
        )}
      </div>

      {targetPx && (
        <CannonMeteorProjectile color={color} targetPx={targetPx} onImpact={handleImpact} />
      )}
    </>
  );
};

export const UltimateVFXOverlay: React.FC<UltimateVFXOverlayProps> = React.memo(({
  event,
  flipped,
  boardSize = 8,
  boardRows = boardSize,
  boardCols = boardSize,
}) => {
  const banner =
    event.type === 'piece_fusion' && event.pieceFusion?.isRoyalFusion
      ? {
          title: '👑⚡ DUNG HỢP HOÀNG GIA',
          subtitle: 'Hiến tế hoàn tất — Hậu Mã Đế Vương giáng lâm!',
          variant: 'royal-fusion',
        }
      : BANNER_META[event.type];
  const [morphedToQueen, setMorphedToQueen] = useState(false);
  const [morphedFusion, setMorphedFusion] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [boardRect, setBoardRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    setMorphedToQueen(false);
    setMorphedFusion(false);
    if (event.type === 'instant_promote') {
      const t = setTimeout(() => setMorphedToQueen(true), 1200);
      return () => clearTimeout(t);
    }
    if (event.type === 'piece_fusion') {
      const t = setTimeout(() => setMorphedFusion(true), 1040);
      return () => clearTimeout(t);
    }
  }, [event.id, event.type]);

  useLayoutEffect(() => {
    const updateRect = () => {
      if (overlayRef.current) {
        setBoardRect(overlayRef.current.getBoundingClientRect());
      }
    };
    updateRect();
    window.addEventListener('resize', updateRect);
    return () => window.removeEventListener('resize', updateRect);
  }, [event.id]);

  // Compute target pixel position on screen for Portal-based off-screen flight
  const getPortalTargetStyle = (pos: Pos): React.CSSProperties | null => {
    if (!boardRect) return null;
    const pct = toBoardPercent(pos, flipped, boardRows, boardCols);
    return {
      left: `${boardRect.left + (boardRect.width * pct.x) / 100}px`,
      top: `${boardRect.top + (boardRect.height * pct.y) / 100}px`,
    };
  };

  return (
    <div ref={overlayRef} className="vfx-overlay-root">
      {/* Time-freeze vignette */}
      <div className="vfx-timefreeze-backdrop" />

      {/* Top skill banner */}
      <div className="vfx-banner-wrap">
        <div className={`vfx-banner vfx-banner-pop ${banner.variant}`}>
          <div className="vfx-banner-title">{banner.title}</div>
          <div className="vfx-banner-sub">{banner.subtitle}</div>
        </div>
      </div>

      {/* 1. INSTANT PROMOTE — Ornate Alchemical 3x3 Seal & Ascension */}
      {event.type === 'instant_promote' && event.instantPromote && (() => {
        const center = toBoardPercent(event.instantPromote.pawnPos, flipped, boardRows, boardCols);
        const sacrifices = event.instantPromote.sacrifices.map((s) => toBoardPercent(s, flipped, boardRows, boardCols));
        return (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="vfx-svg-full">
              <defs>
                <filter id="crimson-glow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="0.6" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {sacrifices.map((sac, idx) => (
                <g key={idx} filter="url(#crimson-glow)">
                  <line
                    x1={sac.x}
                    y1={sac.y}
                    x2={center.x}
                    y2={center.y}
                    stroke="#ef4444"
                    strokeWidth="1.1"
                    strokeDasharray="24"
                    className="vfx-blood-line"
                  />
                  <line
                    x1={sac.x}
                    y1={sac.y}
                    x2={center.x}
                    y2={center.y}
                    stroke="#fef08a"
                    strokeWidth="0.4"
                    strokeDasharray="24"
                    className="vfx-blood-line"
                  />
                </g>
              ))}
            </svg>

            {/* Ornate 3x3 Sacred Alchemical Seal */}
            <div
              style={{
                left: `${center.x}%`,
                top: `${center.y + (20 / boardRows)}%`,
                width: `${(3.12 * 100) / boardCols}%`,
                height: `${(3.12 * 100) / boardRows}%`,
                transform: 'translate(-50%, -50%) perspective(420px) rotateX(60deg)',
              }}
              className="vfx-abs-center"
            >
              <svg
                viewBox="0 0 240 240"
                className="vfx-magic-circle-3x3"
                style={{ width: '100%', height: '100%', filter: 'drop-shadow(0 0 16px rgba(251,191,36,0.95))' }}
              >
                <circle cx="120" cy="120" r="110" fill="rgba(251,191,36,0.08)" stroke="#fbbf24" strokeWidth="3.5" strokeDasharray="14 6 4 6" />
                <circle cx="120" cy="120" r="96" fill="none" stroke="#f59e0b" strokeWidth="2.2" />
                <circle cx="120" cy="120" r="84" fill="none" stroke="#fde68a" strokeWidth="1.5" strokeDasharray="4 4" />
                <polygon points="120,16 210,172 30,172" fill="none" stroke="#fde047" strokeWidth="2.2" opacity="0.9" />
                <polygon points="120,224 210,68 30,68" fill="none" stroke="#fde047" strokeWidth="2.2" opacity="0.9" />
                <polygon points="120,34 195,120 120,206 45,120" fill="none" stroke="#f59e0b" strokeWidth="1.8" opacity="0.85" />
                {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  return (
                    <circle
                      key={deg}
                      cx={120 + Math.cos(rad) * 96}
                      cy={120 + Math.sin(rad) * 96}
                      r="5"
                      fill="#fef08a"
                      stroke="#d97706"
                      strokeWidth="1.5"
                    />
                  );
                })}
                <circle cx="120" cy="120" r="42" fill="rgba(251,191,36,0.28)" stroke="#fef08a" strokeWidth="3" />
                <circle cx="120" cy="120" r="22" fill="rgba(254,240,138,0.4)" />
              </svg>
            </div>

            {sacrifices.map((sac, idx) => (
              <div
                key={idx}
                style={{
                  left: `${sac.x}%`,
                  top: `${sac.y}%`,
                  width: `${(1.04 * 100) / boardCols}%`,
                  height: `${(1.04 * 100) / boardRows}%`,
                  transform: 'translate(-50%, -50%)',
                }}
                className="vfx-abs-center"
              >
                <svg viewBox="0 0 100 100" className="vfx-svg-full vfx-crack-pulse">
                  <circle cx="50" cy="50" r="44" fill="rgba(220,38,38,0.18)" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="6 4" />
                  <path
                    d="M50 50 L18 18 M50 50 L84 24 M50 50 L22 82 M50 50 L80 80 M50 50 L50 10"
                    stroke="#ef4444"
                    strokeWidth="4.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
                <div
                  className="vfx-piece-box vfx-sacrifice-collapse"
                  style={{ filter: 'drop-shadow(0 0 14px rgba(239,68,68,0.95))' }}
                >
                  <ChessPieceSvg type={idx === 0 ? 'n' : 'p'} color={event.color} />
                </div>
              </div>
            ))}

            <div
              style={{
                left: `${center.x}%`,
                top: `${center.y}%`,
                width: `${(1.28 * 100) / boardCols}%`,
                height: `${(1.28 * 100) / boardRows}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-promote-flash vfx-promote-burst" />
              {RADIAL_SPARKS_12.map((sp, i) => (
                <span
                  key={i}
                  className="vfx-radial-spark gold"
                  style={
                    {
                      '--px': sp.px,
                      '--py': sp.py,
                      width: sp.size,
                      height: sp.size,
                      animationDelay: '1.15s',
                    } as React.CSSProperties
                  }
                />
              ))}
              <div
                className="vfx-piece-box vfx-pawn-ascend"
                style={{ filter: 'drop-shadow(0 0 20px rgba(251,191,36,1))' }}
              >
                <ChessPieceSvg type={morphedToQueen ? 'q' : 'p'} color={event.color} />
              </div>
            </div>
          </>
        );
      })()}

      {/* 2. METEOR STRIKE / METEOR RAIN / HERO METEOR 10 — Full-viewport Portal flight + Crater on board */}
      {((event.type === 'meteor_strike' && event.meteorStrike) ||
        (event.type === 'meteor_rain' && event.meteorRain && event.meteorRain.targets.length > 0) ||
        (event.type === 'hero_meteor_10' && event.heroMeteor10 && event.heroMeteor10.targets.length > 0)) && (() => {
        const targets =
          event.type === 'meteor_rain'
            ? event.meteorRain!.targets
            : event.type === 'hero_meteor_10'
            ? event.heroMeteor10!.targets
            : [event.meteorStrike!.targetPos];
        return (
          <>
            {targets.map((targetPos, tIdx) => {
              const target = toBoardPercent(targetPos, flipped, boardRows, boardCols);
              const portalStyle = getPortalTargetStyle(targetPos);
              return (
                <React.Fragment key={`meteor_${tIdx}_${targetPos.r}_${targetPos.c}`}>
                  {/* Board-anchored lock reticle & crater */}
                  <div
                    style={{
                      left: `${target.x}%`,
                      top: `${target.y}%`,
                      width: `${(3.2 * 100) / boardCols}%`,
                      height: `${(3.2 * 100) / boardRows}%`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="vfx-abs-center"
                  >
                    <svg viewBox="0 0 120 120" className="vfx-meteor-lock-reticle">
                      <circle cx="60" cy="60" r="34" fill="rgba(239,68,68,0.18)" stroke="#f97316" strokeWidth="2.5" strokeDasharray="8 5" />
                      <circle cx="60" cy="60" r="18" fill="none" stroke="#fde047" strokeWidth="1.8" />
                      <path d="M60 16 L60 32 M60 88 L60 104 M16 60 L32 60 M88 60 L104 60" stroke="#fb923c" strokeWidth="2.8" strokeLinecap="round" />
                    </svg>

                    <div className="vfx-meteor-impact-flash" />
                    <div className="vfx-meteor-ring vfx-meteor-shockwave" />
                    <div className="vfx-meteor-ring-2 vfx-meteor-shockwave-2" />

                    {IMPACT_PARTICLES.map((pt, i) => (
                      <span
                        key={i}
                        className={`vfx-impact-particle ${pt.isHot ? 'hot' : 'rock'}`}
                        style={
                          {
                            '--px': pt.px,
                            '--py': pt.py,
                            '--prot': pt.prot,
                            width: pt.psize,
                            height: pt.psize,
                            animationDelay: pt.pdelay,
                          } as React.CSSProperties
                        }
                      />
                    ))}

                    {RISING_EMBERS.map((em, i) => (
                      <span
                        key={i}
                        className="vfx-rising-ember"
                        style={
                          {
                            left: em.left,
                            top: em.top,
                            width: em.size,
                            height: em.size,
                            '--dx': em.dx,
                            animationDelay: em.delay,
                          } as React.CSSProperties
                        }
                      />
                    ))}

                    <div style={{ position: 'relative', width: '52%', height: '52%' }}>
                      <DetailedImpactCrackSvg variant="meteor" />
                    </div>
                  </div>

                  {/* Viewport-level Portal so each meteor flies freely from outside the board */}
                  {portalStyle &&
                    createPortal(
                      <div className="vfx-portal-root">
                        <div className="vfx-portal-target" style={portalStyle}>
                          <div className="vfx-meteor-ghost vfx-meteor-ghost-3">
                            <DetailedMeteorSvg isGhost ghostIdx={tIdx * 10 + 3} />
                          </div>
                          <div className="vfx-meteor-ghost vfx-meteor-ghost-2">
                            <DetailedMeteorSvg isGhost ghostIdx={tIdx * 10 + 2} />
                          </div>
                          <div className="vfx-meteor-ghost vfx-meteor-ghost-1">
                            <DetailedMeteorSvg isGhost ghostIdx={tIdx * 10 + 1} />
                          </div>

                          {FLIGHT_SPARKS.map((sp, i) => (
                            <span
                              key={i}
                              className="vfx-meteor-flight-spark"
                              style={
                                {
                                  '--sx': sp.offsetX,
                                  '--sy': sp.offsetY,
                                  width: sp.size,
                                  height: sp.size,
                                  animationDelay: sp.delay,
                                } as React.CSSProperties
                              }
                            />
                          ))}

                          <div className="vfx-meteor-fall">
                            <DetailedMeteorSvg ghostIdx={tIdx + 100} />
                          </div>
                        </div>
                      </div>,
                      document.body
                    )}
                </React.Fragment>
              );
            })}
          </>
        );
      })()}

      {/* 3. QUEEN IMMORTAL — Sacred Angelic Winged Aegis & Teleportation */}
      {event.type === 'queen_immortal' && event.queenImmortal && (() => {
        const from = toBoardPercent(event.queenImmortal.fromPos, flipped, boardRows, boardCols);
        const to = toBoardPercent(event.queenImmortal.toPos, flipped, boardRows, boardCols);
        return (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="vfx-svg-full">
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="#22d3ee"
                strokeWidth="1.2"
                strokeDasharray="3 2"
                className="vfx-blood-line"
              />
            </svg>
            <div
              style={{
                left: `${from.x}%`,
                top: `${from.y}%`,
                width: `${(1.44 * 100) / boardCols}%`,
                height: `${(1.44 * 100) / boardRows}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-immortal-ring vfx-promote-burst" />
            </div>
            <div
              style={{
                left: `${to.x}%`,
                top: `${to.y}%`,
                width: `${(1.92 * 100) / boardCols}%`,
                height: `${(1.92 * 100) / boardRows}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <svg viewBox="0 0 140 140" className="vfx-svg-full vfx-magic-circle-3x3" style={{ filter: 'drop-shadow(0 0 12px #22d3ee)' }}>
                <circle cx="70" cy="70" r="62" fill="rgba(34,211,238,0.14)" stroke="#67e8f9" strokeWidth="2.5" strokeDasharray="10 5" />
                <polygon points="70,12 120,70 70,128 20,70" fill="none" stroke="#a5f3fc" strokeWidth="1.8" />
                <path d="M22 65 Q10 42 30 34 Q42 52 50 62 M118 65 Q130 42 110 34 Q98 52 90 62" fill="none" stroke="#cffafe" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
              {RADIAL_SPARKS_12.map((sp, i) => (
                <span
                  key={i}
                  className="vfx-radial-spark cyan"
                  style={
                    {
                      '--px': sp.px,
                      '--py': sp.py,
                      width: sp.size,
                      height: sp.size,
                      animationDelay: sp.delay,
                    } as React.CSSProperties
                  }
                />
              ))}
              <div className="vfx-piece-box vfx-pawn-ascend">
                <ChessPieceSvg type="q" color={event.color as Color} />
              </div>
            </div>
          </>
        );
      })()}

      {/* 4. QUEEN FRENZY — Crimson-Gold Serrated War Mandala */}
      {event.type === 'queen_frenzy' && event.queenFrenzy && (() => {
        const q = toBoardPercent(event.queenFrenzy.queenPos, flipped, boardRows, boardCols);
        return (
          <div
            style={{
              left: `${q.x}%`,
              top: `${q.y}%`,
              width: `${(3.04 * 100) / boardCols}%`,
              height: `${(3.04 * 100) / boardRows}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            <svg viewBox="0 0 200 200" className="vfx-svg-full vfx-frenzy-ring" style={{ filter: 'drop-shadow(0 0 16px rgba(244,63,94,0.9))' }}>
              <circle cx="100" cy="100" r="88" fill="rgba(244,63,94,0.14)" stroke="#f43f5e" strokeWidth="3" strokeDasharray="16 8" />
              <circle cx="100" cy="100" r="70" fill="none" stroke="#fbbf24" strokeWidth="2" />
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                <path
                  key={deg}
                  d="M100 6 L108 26 L92 26 Z"
                  fill="#fb7185"
                  transform={`rotate(${deg} 100 100)`}
                />
              ))}
              <circle cx="100" cy="100" r="36" fill="rgba(244,63,94,0.22)" stroke="#fda4af" strokeWidth="2" />
            </svg>
            {RADIAL_SPARKS_12.map((sp, i) => (
              <span
                key={i}
                className="vfx-radial-spark rose"
                style={
                  {
                    '--px': sp.px,
                    '--py': sp.py,
                    width: sp.size,
                    height: sp.size,
                    animationDelay: sp.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        );
      })()}

      {/* 5. VOID BANISH — Cosmic Black Hole Singularity & Accretion Disk */}
      {event.type === 'void_banish' && event.voidBanish && (() => {
        const t = toBoardPercent(event.voidBanish.targetPos, flipped, boardRows, boardCols);
        return (
          <div
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              width: `${(2.56 * 100) / boardCols}%`,
              height: `${(2.56 * 100) / boardRows}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            <svg viewBox="0 0 160 160" className="vfx-magic-circle-3x3" style={{ width: '100%', height: '100%', filter: 'drop-shadow(0 0 18px #a855f7)' }}>
              <defs>
                <radialGradient id="voidCore" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#020617" />
                  <stop offset="55%" stopColor="#1e1b4b" />
                  <stop offset="80%" stopColor="#7e22ce" stopOpacity="0.8" />
                  <stop offset="100%" stopColor="#e879f9" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="80" cy="80" r="72" fill="url(#voidCore)" />
              <circle cx="80" cy="80" r="64" fill="none" stroke="#c084fc" strokeWidth="2.5" strokeDasharray="14 6 4 6" />
              <path d="M80 18 A62 62 0 0 1 138 62 M80 142 A62 62 0 0 1 22 98" fill="none" stroke="#e879f9" strokeWidth="3" strokeLinecap="round" />
              <path d="M36 36 Q80 62 124 36 M36 124 Q80 98 124 124" fill="none" stroke="#a855f7" strokeWidth="2" opacity="0.7" />
              <circle cx="80" cy="80" r="32" fill="#090314" stroke="#e879f9" strokeWidth="2.5" />
              <circle cx="80" cy="80" r="20" fill="#020617" />
            </svg>
            {RADIAL_SPARKS_12.map((sp, i) => (
              <span
                key={i}
                className="vfx-void-particle"
                style={
                  {
                    '--px': sp.px,
                    '--py': sp.py,
                    width: sp.size,
                    height: sp.size,
                    animationDelay: sp.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        );
      })()}

      {/* 6. CELESTIAL JUDGMENT — Full-viewport Sky Lightning Bolt, Splash Particles & 1.5x1.5 Crack */}
      {event.type === 'celestial_judgment' && event.celestialJudgment && (() => {
        const t = toBoardPercent(event.celestialJudgment.targetPos, flipped, boardRows, boardCols);
        const portalStyle = getPortalTargetStyle(event.celestialJudgment.targetPos);
        return (
          <>
            <div
              style={{
                left: `${t.x}%`,
                top: `${t.y}%`,
                width: `${(3.04 * 100) / boardCols}%`,
                height: `${(3.04 * 100) / boardRows}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-meteor-impact-flash" style={{ background: 'radial-gradient(circle, #ffffff, #fde047 50%, transparent 75%)' }} />
              <div className="vfx-meteor-ring vfx-meteor-shockwave" style={{ borderColor: '#fde047' }} />
              <div className="vfx-meteor-ring-2 vfx-meteor-shockwave-2" style={{ borderColor: '#a5f3fc' }} />

              {/* Splashing electric & debris particles */}
              {IMPACT_PARTICLES.map((pt, i) => (
                <span
                  key={i}
                  className={`vfx-impact-particle ${pt.isHot ? 'lightning' : 'rock'}`}
                  style={
                    {
                      '--px': pt.px,
                      '--py': pt.py,
                      '--prot': pt.prot,
                      width: pt.psize,
                      height: pt.psize,
                      animationDelay: `${0.08 + parseFloat(pt.pdelay)}s`,
                    } as React.CSSProperties
                  }
                />
              ))}

              {/* Rising electric sparks */}
              {RISING_EMBERS.map((em, i) => (
                <span
                  key={i}
                  className="vfx-rising-ember lightning"
                  style={
                    {
                      left: em.left,
                      top: em.top,
                      width: em.size,
                      height: em.size,
                      '--dx': em.dx,
                      animationDelay: `${0.18 + i * 0.045}s`,
                    } as React.CSSProperties
                  }
                />
              ))}

              {/* ~1.5x1.5 square detailed lightning-scorched crack */}
              <div style={{ position: 'relative', width: '54%', height: '54%' }}>
                <DetailedImpactCrackSvg variant="lightning" />
              </div>
            </div>

            {portalStyle &&
              createPortal(
                <div className="vfx-portal-root">
                  <div className="vfx-portal-target" style={portalStyle}>
                    <svg
                      viewBox="0 0 160 700"
                      className="vfx-lightning-bolt"
                      style={{
                        position: 'absolute',
                        bottom: '0',
                        width: '140px',
                        height: '75vh',
                        filter: 'drop-shadow(0 0 18px #fde047) drop-shadow(0 0 36px #f59e0b)',
                      }}
                    >
                      <path
                        d="M95 0 L62 175 L108 210 L48 390 L98 430 L74 695"
                        fill="none"
                        stroke="#fde047"
                        strokeWidth="16"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M95 0 L62 175 L108 210 L48 390 L98 430 L74 695"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M62 175 L22 255 M108 210 L144 298 M48 390 L16 475 M98 430 L138 515"
                        fill="none"
                        stroke="#fef08a"
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                </div>,
                document.body
              )}
          </>
        );
      })()}

      {/* 8. PIECE FUSION — Quantum-Alchemy DNA (standard) OR Imperial Gold-Crimson Sovereign (Q+N) */}
      {event.type === 'piece_fusion' && event.pieceFusion && (() => {
        const pf = event.pieceFusion;
        const isRoyal = !!pf.isRoyalFusion;
        const base = toBoardPercent(pf.basePos, flipped, boardRows, boardCols);
        const mat = toBoardPercent(pf.materialPos, flipped, boardRows, boardCols);
        const sacPts = (pf.sacrifices ?? []).map((s) => toBoardPercent(s, flipped, boardRows, boardCols));
        const dx = base.x - mat.x;
        const dy = base.y - mat.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const curveAmp = Math.min(14, Math.max(5.5, len * 0.28));
        const mx = (mat.x + base.x) / 2;
        const my = (mat.y + base.y) / 2;
        const helixPath1 = `M ${mat.x} ${mat.y} Q ${mx + nx * curveAmp} ${my + ny * curveAmp} ${base.x} ${base.y}`;
        const helixPath2 = `M ${mat.x} ${mat.y} Q ${mx - nx * curveAmp} ${my - ny * curveAmp} ${base.x} ${base.y}`;
        const cellPctX = 100 / boardCols;
        const cellPctY = 100 / boardRows;
        const flyDx = `${(dx / cellPctX) * 100}%`;
        const flyDy = `${(dy / cellPctY) * 100}%`;

        return (
          <>
            {/* Twin DNA energy ribbons + core laser tether (+ sacrifice arcs for Q+N) */}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="vfx-svg-full">
              <defs>
                <linearGradient id="fusion-grad-1" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={isRoyal ? '#ef4444' : '#a855f7'} />
                  <stop offset="50%" stopColor={isRoyal ? '#f59e0b' : '#22d3ee'} />
                  <stop offset="100%" stopColor="#fde047" />
                </linearGradient>
                <linearGradient id="fusion-grad-2" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor={isRoyal ? '#fde047' : '#22d3ee'} />
                  <stop offset="50%" stopColor={isRoyal ? '#dc2626' : '#e879f9'} />
                  <stop offset="100%" stopColor={isRoyal ? '#fef08a' : '#67e8f9'} />
                </linearGradient>
                <filter id="fusion-glow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="0.9" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <g filter="url(#fusion-glow)">
                {sacPts.map((sp, i) => (
                  <line
                    key={`sac-${i}`}
                    x1={sp.x}
                    y1={sp.y}
                    x2={base.x}
                    y2={base.y}
                    stroke="#ef4444"
                    strokeWidth="1.4"
                    strokeDasharray="140"
                    className="vfx-fusion-beam"
                  />
                ))}
                <path
                  d={helixPath1}
                  fill="none"
                  stroke="url(#fusion-grad-1)"
                  strokeWidth={isRoyal ? '2.1' : '1.5'}
                  strokeLinecap="round"
                  strokeDasharray="140"
                  className="vfx-fusion-beam"
                />
                <path
                  d={helixPath2}
                  fill="none"
                  stroke="url(#fusion-grad-2)"
                  strokeWidth={isRoyal ? '2.1' : '1.5'}
                  strokeLinecap="round"
                  strokeDasharray="140"
                  className="vfx-fusion-beam delay"
                />
                <line
                  x1={mat.x}
                  y1={mat.y}
                  x2={base.x}
                  y2={base.y}
                  stroke="#f8fafc"
                  strokeWidth="0.55"
                  strokeDasharray="140"
                  className="vfx-fusion-beam core"
                />
              </g>
            </svg>

            {/* Sacrifice bursts for Queen + Knight */}
            {isRoyal &&
              sacPts.map((sp, i) => (
                <div
                  key={`sac-ring-${i}`}
                  style={{
                    left: `${sp.x}%`,
                    top: `${sp.y}%`,
                    width: `${cellPctX * 1.1}%`,
                    height: `${cellPctY * 1.1}%`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="vfx-abs-center"
                >
                  <div className="vfx-royal-sac-ring" />
                </div>
              ))}

            {/* Counter-rotating Quantum-Alchemy Nexus around base square */}
            <div
              style={{
                left: `${base.x}%`,
                top: `${base.y}%`,
                width: `${cellPctX * 2.8}%`,
                height: `${cellPctY * 2.8}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <svg
                viewBox="0 0 240 240"
                className="vfx-fusion-ring-cw"
                style={{ width: '100%', height: '100%', filter: 'drop-shadow(0 0 18px rgba(34,211,238,0.9))' }}
              >
                <circle cx="120" cy="120" r="108" fill="rgba(168,85,247,0.08)" stroke="#22d3ee" strokeWidth="3.2" strokeDasharray="18 8 4 8" />
                <circle cx="120" cy="120" r="92" fill="none" stroke="#a855f7" strokeWidth="2.2" strokeDasharray="10 6" />
                <polygon points="120,24 203,72 203,168 120,216 37,168 37,72" fill="none" stroke="#67e8f9" strokeWidth="2.2" opacity="0.92" />
                {[0, 60, 120, 180, 240, 300].map((deg) => {
                  const rad = (deg * Math.PI) / 180;
                  return (
                    <circle
                      key={deg}
                      cx={120 + Math.cos(rad) * 96}
                      cy={120 + Math.sin(rad) * 96}
                      r="5.5"
                      fill="#e879f9"
                      stroke="#22d3ee"
                      strokeWidth="1.8"
                    />
                  );
                })}
              </svg>
              <svg
                viewBox="0 0 240 240"
                className="vfx-fusion-ring-ccw"
                style={{ position: 'absolute', width: '74%', height: '74%', filter: 'drop-shadow(0 0 14px rgba(168,85,247,0.95))' }}
              >
                <circle cx="120" cy="120" r="94" fill="rgba(34,211,238,0.09)" stroke="#e879f9" strokeWidth="2.6" strokeDasharray="8 6" />
                <polygon points="120,26 201,167 39,167" fill="none" stroke="#fde047" strokeWidth="2.2" opacity="0.85" />
                <polygon points="120,214 201,73 39,73" fill="none" stroke="#22d3ee" strokeWidth="2.2" opacity="0.85" />
                <circle cx="120" cy="120" r="38" fill="rgba(250,204,21,0.18)" stroke="#ffffff" strokeWidth="2.2" />
              </svg>
            </div>

            {/* Material square departure pulse */}
            <div
              style={{
                left: `${mat.x}%`,
                top: `${mat.y}%`,
                width: `${cellPctX}%`,
                height: `${cellPctY}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-fusion-origin-ring" />
            </div>

            {/* Material piece flying & dissolving into the base square */}
            <div
              style={
                {
                  left: `${mat.x}%`,
                  top: `${mat.y}%`,
                  width: `${cellPctX}%`,
                  height: `${cellPctY}%`,
                  transform: 'translate(-50%, -50%)',
                  '--fly-dx': flyDx,
                  '--fly-dy': flyDy,
                } as React.CSSProperties
              }
              className="vfx-abs-center"
            >
              <div className="vfx-piece-box vfx-fusion-fly">
                <ChessPieceSvg type={pf.materialType} color={event.color} />
              </div>
            </div>

            {/* Base square shockwave burst, radial sparks & evolving fused piece */}
            <div
              style={{
                left: `${base.x}%`,
                top: `${base.y}%`,
                width: `${cellPctX * 1.35}%`,
                height: `${cellPctY * 1.35}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-fusion-flash" />
              <div className="vfx-fusion-shockwave" />
              {RADIAL_SPARKS_12.map((sp, i) => (
                <span
                  key={i}
                  className={`vfx-radial-spark ${i % 2 === 0 ? 'fusion-cyan' : 'fusion-violet'}`}
                  style={
                    {
                      '--px': sp.px,
                      '--py': sp.py,
                      width: sp.size,
                      height: sp.size,
                      animationDelay: '1.0s',
                    } as React.CSSProperties
                  }
                />
              ))}
              <div
                className={`vfx-piece-box ${morphedFusion ? 'vfx-fusion-morphed' : 'vfx-fusion-base-charge'}`}
                style={{
                  filter: morphedFusion
                    ? 'drop-shadow(0 0 22px rgba(34,211,238,1)) drop-shadow(0 0 12px rgba(168,85,247,0.95))'
                    : 'drop-shadow(0 0 16px rgba(168,85,247,0.9))',
                }}
              >
                <ChessPieceSvg
                  type={morphedFusion ? pf.resultType : pf.baseType}
                  color={event.color}
                  fusionTypes={morphedFusion ? pf.resultTypes : undefined}
                  fusionBishopColors={morphedFusion ? pf.resultBishopColors : undefined}
                />
              </div>
            </div>
          </>
        );
      })()}
      {/* 9. CANNON STRIKE — Real ballistic parabola meteor using meteor_strike model & explosion */}
      {event.type === 'cannon_strike' && event.cannonStrike && (
        <CannonStrikeVFX
          key={event.id}
          color={event.color}
          targetPos={event.cannonStrike.targetPos}
          flipped={flipped}
          boardRows={boardRows}
          boardCols={boardCols}
          boardRect={boardRect}
        />
      )}

      {/* 10. HERO ASCEND — 4 golden sacrifice beams converging into Meteor Hero */}
      {event.type === 'hero_ascend' && event.heroAscend && (() => {
        const center = toBoardPercent(event.heroAscend.heroPos, flipped, boardRows, boardCols);
        const sacrifices = event.heroAscend.sacrifices.map((s) =>
          toBoardPercent(s, flipped, boardRows, boardCols)
        );
        return (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="vfx-svg-overlay">
              <defs>
                <linearGradient id="heroAscendBeam" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#fde047" stopOpacity="0.95" />
                  <stop offset="50%" stopColor="#fb923c" stopOpacity="1" />
                  <stop offset="100%" stopColor="#ef4444" stopOpacity="0.95" />
                </linearGradient>
              </defs>
              {sacrifices.map((s, i) => (
                <line
                  key={`hbeam_${i}`}
                  x1={s.x}
                  y1={s.y}
                  x2={center.x}
                  y2={center.y}
                  stroke="url(#heroAscendBeam)"
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  className="vfx-hero-beam"
                />
              ))}
            </svg>
            {sacrifices.map((s, i) => (
              <div
                key={`hsac_${i}`}
                className="vfx-abs-center vfx-hero-sac-orb"
                style={{ left: `${s.x}%`, top: `${s.y}%`, transform: 'translate(-50%, -50%)' }}
              />
            ))}
            <div
              className="vfx-abs-center"
              style={{
                left: `${center.x}%`,
                top: `${center.y}%`,
                width: `${(100 / boardCols) * 2.4}%`,
                height: `${(100 / boardRows) * 2.4}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <div className="vfx-hero-ascend-ring" />
              <div className="vfx-hero-ascend-ring delay" />
              <div className="vfx-hero-ascend-core" />
              {RADIAL_SPARKS_12.map((sp, i) => (
                <span
                  key={i}
                  className="vfx-radial-spark"
                  style={
                    {
                      '--px': sp.px,
                      '--py': sp.py,
                      width: sp.size,
                      height: sp.size,
                      background: i % 2 === 0 ? '#fde047' : '#f97316',
                      animationDelay: '0.55s',
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          </>
        );
      })()}

      {/* 11. HERO SKILL 1 — Hỏa Ám (Rotating fire rune + erupting flame pillar) */}
      {event.type === 'hero_burn_mark' && event.heroBurnMark && (() => {
        const t = toBoardPercent(event.heroBurnMark.targetPos, flipped, boardRows, boardCols);
        return (
          <div
            className="vfx-abs-center"
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              width: `${(100 / boardCols) * 2.1}%`,
              height: `${(100 / boardRows) * 2.1}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <svg viewBox="0 0 120 120" className="vfx-hero-burn-rune">
              <circle cx="60" cy="60" r="46" fill="rgba(239,68,68,0.18)" stroke="#f97316" strokeWidth="3.2" strokeDasharray="10 6" />
              <circle cx="60" cy="60" r="30" fill="rgba(251,146,60,0.2)" stroke="#fde047" strokeWidth="2.2" />
              <path d="M60 14 L72 48 L106 60 L72 72 L60 106 L48 72 L14 60 L48 48 Z" fill="rgba(249,115,22,0.35)" stroke="#fef08a" strokeWidth="1.8" />
            </svg>
            <div className="vfx-hero-burn-pillar" />
            {RISING_EMBERS.map((em, i) => (
              <span
                key={i}
                className="vfx-rising-ember"
                style={
                  {
                    left: em.left,
                    top: em.top,
                    width: em.size,
                    height: em.size,
                    '--dx': em.dx,
                    animationDelay: em.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        );
      })()}

      {/* 12. HERO SKILL 2 — Lửa Trời 2×2 (Magma eruption covering exact 2×2 grid) */}
      {event.type === 'hero_fire_zone' && event.heroFireZone && (() => {
        const startR = Math.min(Math.max(0, event.heroFireZone.topLeft.r), Math.max(0, boardRows - 2));
        const startC = Math.min(Math.max(0, event.heroFireZone.topLeft.c), Math.max(0, boardCols - 2));
        const leftPct = (flipped ? boardCols - 2 - startC : startC) * (100 / boardCols);
        const topPct = (flipped ? boardRows - 2 - startR : startR) * (100 / boardRows);
        const widthPct = (200 / boardCols);
        const heightPct = (200 / boardRows);
        return (
          <div
            className="vfx-hero-fire-zone"
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`,
            }}
          >
            <div className="vfx-hero-fire-zone-flash" />
            <div className="vfx-hero-fire-zone-border" />
            <div className="vfx-hero-fire-zone-crack">
              <DetailedImpactCrackSvg variant="meteor" />
            </div>
            {RISING_EMBERS.map((em, i) => (
              <span
                key={i}
                className="vfx-rising-ember"
                style={
                  {
                    left: em.left,
                    top: em.top,
                    width: em.size,
                    height: em.size,
                    '--dx': em.dx,
                    animationDelay: em.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        );
      })()}

      {/* 13. HERO ULT — Đại Kiếm Thiên Thạch (Giant plunging greatsword + pawn shatter + AoE rings) */}
      {event.type === 'hero_great_sword' && event.heroGreatSword && (() => {
        const center = toBoardPercent(event.heroGreatSword.centerPos, flipped, boardRows, boardCols);
        const killed = event.heroGreatSword.killedPawns.map((p) =>
          toBoardPercent(p, flipped, boardRows, boardCols)
        );
        const damaged = event.heroGreatSword.damagedTargets.map((p) =>
          toBoardPercent(p, flipped, boardRows, boardCols)
        );
        return (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="vfx-svg-overlay">
              {killed.map((k, i) => (
                <line
                  key={`gsk_${i}`}
                  x1={center.x}
                  y1={center.y}
                  x2={k.x}
                  y2={k.y}
                  stroke="#ef4444"
                  strokeWidth="1.4"
                  strokeDasharray="3 2"
                  className="vfx-hero-sword-arc"
                />
              ))}
            </svg>
            {killed.map((k, i) => (
              <div
                key={`gkx_${i}`}
                className="vfx-abs-center vfx-hero-kill-x"
                style={{ left: `${k.x}%`, top: `${k.y}%`, transform: 'translate(-50%, -50%)' }}
              >
                ✕
              </div>
            ))}
            {damaged.map((d, i) => (
              <div
                key={`gdm_${i}`}
                className="vfx-abs-center vfx-hero-dmg-pulse"
                style={{ left: `${d.x}%`, top: `${d.y}%`, transform: 'translate(-50%, -50%)' }}
              />
            ))}
            <div
              className="vfx-abs-center vfx-hero-sword-impact"
              style={{
                left: `${center.x}%`,
                top: `${center.y}%`,
                width: `${(100 / boardCols) * 3.8}%`,
                height: `${(100 / boardRows) * 3.8}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <div className="vfx-meteor-impact-flash" />
              <div className="vfx-meteor-ring vfx-meteor-shockwave" />
              <div className="vfx-meteor-ring-2 vfx-meteor-shockwave-2" />
              <div style={{ position: 'relative', width: '58%', height: '58%' }}>
                <DetailedImpactCrackSvg variant="meteor" />
              </div>
              <svg viewBox="0 0 120 260" className="vfx-hero-great-sword-svg">
                <defs>
                  <linearGradient id="gsBlade" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fef08a" />
                    <stop offset="45%" stopColor="#f97316" />
                    <stop offset="100%" stopColor="#b91c1c" />
                  </linearGradient>
                  <linearGradient id="gsEdge" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="100%" stopColor="#fbbf24" />
                  </linearGradient>
                </defs>
                {/* Hilt & pommel */}
                <circle cx="60" cy="18" r="9" fill="#f59e0b" stroke="#fef08a" strokeWidth="2.5" />
                <rect x="54" y="25" width="12" height="34" rx="4" fill="#450a0a" stroke="#f59e0b" strokeWidth="2" />
                {/* Crossguard */}
                <path d="M22 58 L60 72 L98 58 L92 72 L60 84 L28 72 Z" fill="#f59e0b" stroke="#fef08a" strokeWidth="2" />
                {/* Blade */}
                <path d="M44 74 L76 74 L80 205 L60 250 L40 205 Z" fill="url(#gsBlade)" stroke="#fef08a" strokeWidth="2.5" />
                <path d="M60 78 L60 244" stroke="url(#gsEdge)" strokeWidth="4" strokeLinecap="round" />
              </svg>
            </div>
          </>
        );
      })()}
    </div>
  );
});
