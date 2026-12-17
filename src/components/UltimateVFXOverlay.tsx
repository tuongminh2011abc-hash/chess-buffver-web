import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Color, Pos, UltimateAnimEvent } from '../engine/types';
import { ChessPieceSvg } from './ChessPieces';

interface UltimateVFXOverlayProps {
  event: UltimateAnimEvent;
  flipped: boolean;
}

function toBoardPercent(pos: Pos, flipped: boolean): { x: number; y: number } {
  const col = flipped ? 7 - pos.c : pos.c;
  const row = flipped ? 7 - pos.r : pos.r;
  return {
    x: (col + 0.5) * 12.5,
    y: (row + 0.5) * 12.5,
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
};

const IMPACT_PARTICLES = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2 + (i % 2 === 0 ? 0.14 : -0.1);
  const dist = 62 + ((i * 31) % 88);
  return {
    px: `${Math.round(Math.cos(angle) * dist)}px`,
    py: `${Math.round(Math.sin(angle) * dist)}px`,
    prot: `${((i * 67) % 360) - 180}deg`,
    psize: `${4 + (i % 4) * 2.8}px`,
    pdelay: `${(i % 5) * 0.02}s`,
    isHot: i % 3 !== 0,
  };
});

const FLIGHT_SPARKS = Array.from({ length: 14 }, (_, i) => ({
  offsetX: `${(i % 5) * 11 - 22}px`,
  offsetY: `${((i * 3) % 5) * 11 - 22}px`,
  size: `${4 + (i % 3) * 2.2}px`,
  delay: `${0.015 + i * 0.024}s`,
}));

const RISING_EMBERS = Array.from({ length: 10 }, (_, i) => ({
  left: `${22 + ((i * 17) % 56)}%`,
  top: `${34 + ((i * 13) % 30)}%`,
  dx: `${((i % 2 === 0 ? 1 : -1) * (12 + (i * 7) % 26))}px`,
  delay: `${0.74 + i * 0.055}s`,
  size: `${3 + (i % 3) * 1.6}px`,
}));

const RADIAL_SPARKS_12 = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = 46 + ((i * 19) % 48);
  return {
    px: `${Math.round(Math.cos(angle) * dist)}px`,
    py: `${Math.round(Math.sin(angle) * dist)}px`,
    delay: `${(i % 4) * 0.035}s`,
    size: `${4 + (i % 3) * 2}px`,
  };
});

/**
 * Realistic 3D Shattered Ground Fracture (~1.5x1.5 squares) with sharp asymmetric
 * tapering crack spikes, multi-faceted 3D abyss walls, and subtle deep heat/scorch glow.
 */
function RealisticFractureSvg({ variant }: { variant: 'meteor' | 'lightning' | 'crimson' }) {
  const glowColor =
    variant === 'lightning' ? '#38bdf8' : variant === 'crimson' ? '#ef4444' : '#f97316';
  const coreColor =
    variant === 'lightning' ? '#e0f2fe' : variant === 'crimson' ? '#fca5a5' : '#fde047';

  return (
    <svg viewBox="0 0 200 200" className="vfx-svg-full vfx-meteor-crater">
      <defs>
        <radialGradient id={`scorch-${variant}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#09090b" stopOpacity="0.82" />
          <stop offset="55%" stopColor="#18181b" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`wallA-${variant}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#3f3f46" />
          <stop offset="50%" stopColor="#18181b" />
          <stop offset="100%" stopColor="#050507" />
        </linearGradient>
        <linearGradient id={`wallB-${variant}`} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#52525b" />
          <stop offset="45%" stopColor="#27272a" />
          <stop offset="100%" stopColor="#09090b" />
        </linearGradient>
        <radialGradient id={`abyssGlow-${variant}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={coreColor} stopOpacity="0.85" />
          <stop offset="38%" stopColor={glowColor} stopOpacity="0.55" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Realistic ground dust & scorched halo */}
      <circle cx="100" cy="100" r="88" fill={`url(#scorch-${variant})`} />

      {/* Outer sharp asymmetric jagged crack spikes */}
      <path
        d="M 96 68 L 58 26 L 84 74
           L 28 38 L 76 82
           L 12 72 L 72 94
           L 18 112 L 74 106
           L 26 148 L 82 122
           L 64 176 L 96 132
           L 106 184 L 114 138
           L 166 186 L 130 128
           L 184 142 L 140 112
           L 192 92 L 144 96
           L 188 54 L 136 80
           L 158 14 L 114 66
           L 106 20 Z"
        fill="#09090b"
      />

      {/* Secondary fine branching hairline fractures */}
      <path
        d="M 58 26 L 38 14 M 28 38 L 10 26 M 12 72 L 4 86 L 22 92
           M 26 148 L 12 162 M 166 186 L 178 194 M 188 54 L 196 42
           M 158 14 L 172 6 L 144 38"
        stroke="#18181b"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />

      {/* 3D Faceted Inner Chasm Walls (creates real depth) */}
      <polygon points="84,74 106,64 128,76 114,96 86,92" fill={`url(#wallA-${variant})`} />
      <polygon points="128,76 144,96 132,126 114,96" fill={`url(#wallB-${variant})`} />
      <polygon points="86,92 114,96 110,132 82,122" fill={`url(#wallB-${variant})`} />
      <polygon points="114,96 132,126 110,132" fill="#050507" />

      {/* Subtle rock rim highlight */}
      <path
        d="M 84 74 L 106 64 L 128 76 L 144 96"
        stroke="#71717a"
        strokeWidth="1.2"
        fill="none"
        opacity="0.7"
      />

      {/* Deep pit heat / plasma / electric glow inside the abyss */}
      <ellipse cx="106" cy="100" rx="22" ry="18" fill={`url(#abyssGlow-${variant})`} />
      <path
        d="M 96 96 L 106 102 L 118 94 M 106 102 L 102 116"
        stroke={coreColor}
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
        opacity="0.9"
      />
    </svg>
  );
}

/**
 * Realistic Atmospheric-Entry Meteoroid with glowing plasma bow-shock cone,
 * charred basalt rock texture, molten fissures, and volumetric fire/smoke trail.
 */
function RealisticMeteorSvg({ isGhost = false, ghostIdx = 0 }: { isGhost?: boolean; ghostIdx?: number }) {
  const uid = isGhost ? `rg${ghostIdx}` : 'rmain';
  return (
    <svg viewBox="-210 -80 350 250" className="vfx-meteor-rock-svg">
      <defs>
        <radialGradient id={`rRock-${uid}`} cx="38%" cy="58%" r="62%">
          <stop offset="0%" stopColor={isGhost ? '#fb923c' : '#78716c'} />
          <stop offset="42%" stopColor={isGhost ? '#ea580c' : '#44403c'} />
          <stop offset="78%" stopColor={isGhost ? '#9a3412' : '#292524'} />
          <stop offset="100%" stopColor={isGhost ? '#451a03' : '#0c0a09'} />
        </radialGradient>
        <radialGradient id={`bowShock-${uid}`} cx="78%" cy="50%" r="55%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.96" />
          <stop offset="35%" stopColor="#fef08a" stopOpacity="0.88" />
          <stop offset="70%" stopColor="#f97316" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`rFlame-${uid}`} x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stopColor="#fef08a" stopOpacity="0.95" />
          <stop offset="32%" stopColor="#f97316" stopOpacity="0.86" />
          <stop offset="68%" stopColor="#b91c1c" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#292524" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`rSmoke-${uid}`} x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stopColor="#57534e" stopOpacity="0.55" />
          <stop offset="60%" stopColor="#292524" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#0c0a09" stopOpacity="0" />
        </linearGradient>
        <filter id={`rBlur-${uid}`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
      </defs>

      {/* Rotated +135deg: head faces down-left, fire/smoke trail streams up-right behind it */}
      <g transform="rotate(135 60 60)">
        {!isGhost && (
          <>
            {/* Volumetric dark ash & smoke wake */}
            <path
              d="M 40 24 C -20 10, -100 18, -195 42 C -155 60, -165 72, -205 84 C -115 98, -30 102, 40 94 Z"
              fill={`url(#rSmoke-${uid})`}
              filter={`url(#rBlur-${uid})`}
              className="vfx-meteor-smoke"
            />

            {/* Volumetric fire & plasma wake */}
            <path
              d="M 76 12 C 115 24, 122 60, 108 88 C 92 114, 48 118, 12 104 C -45 94, -105 90, -162 72 C -120 62, -135 54, -176 46 C -125 36, -135 28, -155 18 C -95 20, -35 10, 25 10 Z"
              fill={`url(#rFlame-${uid})`}
              filter={`url(#rBlur-${uid})`}
              className="vfx-meteor-flame-outer"
            />

            {/* White-hot atmospheric compression bow shock at the front */}
            <ellipse
              cx="76"
              cy="60"
              rx="42"
              ry="48"
              fill={`url(#bowShock-${uid})`}
              className="vfx-meteor-flame-inner"
            />
          </>
        )}

        {/* Realistic craggy basalt/iron asteroid body */}
        <path
          d="M 56 19 L 76 22 L 92 34 L 99 52 L 97 71 L 87 87 L 69 98 L 49 100 L 31 93 L 19 78 L 15 58 L 21 39 L 35 25 Z"
          fill={`url(#rRock-${uid})`}
          stroke={isGhost ? '#fb923c' : '#1c1917'}
          strokeWidth={isGhost ? '1.8' : '2'}
          strokeLinejoin="round"
        />

        {!isGhost && (
          <>
            {/* Realistic shaded craters */}
            <ellipse cx="44" cy="48" rx="9" ry="7" transform="rotate(-18 44 48)" fill="#1c1917" stroke="#57534e" strokeWidth="1" />
            <ellipse cx="32" cy="70" rx="6" ry="4.5" transform="rotate(15 32 70)" fill="#1c1917" stroke="#57534e" strokeWidth="0.9" />
            <ellipse cx="62" cy="32" rx="5" ry="3.8" transform="rotate(10 62 32)" fill="#1c1917" stroke="#57534e" strokeWidth="0.9" />

            {/* Incandescent molten cracks on the heated front face */}
            <path
              d="M 60 36 L 73 46 L 88 40 M 73 46 L 80 58 M 62 67 L 78 73 L 94 69 M 78 73 L 71 90"
              stroke="#ea580c"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M 60 36 L 73 46 L 88 40 M 73 46 L 80 58 M 62 67 L 78 73 L 94 69"
              stroke="#fef08a"
              strokeWidth="1.6"
              strokeLinecap="round"
              fill="none"
            />
          </>
        )}
      </g>
    </svg>
  );
}

export const UltimateVFXOverlay: React.FC<UltimateVFXOverlayProps> = ({ event, flipped }) => {
  const banner = BANNER_META[event.type];
  const [morphedToQueen, setMorphedToQueen] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [boardRect, setBoardRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    setMorphedToQueen(false);
    if (event.type === 'instant_promote') {
      const t = setTimeout(() => setMorphedToQueen(true), 1200);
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

  const getPortalTargetStyle = (pos: Pos): React.CSSProperties | null => {
    if (!boardRect) return null;
    const pct = toBoardPercent(pos, flipped);
    return {
      left: `${boardRect.left + (boardRect.width * pct.x) / 100}px`,
      top: `${boardRect.top + (boardRect.height * pct.y) / 100}px`,
    };
  };

  return (
    <div ref={overlayRef} className="vfx-overlay-root">
      <div className="vfx-timefreeze-backdrop" />

      <div className="vfx-banner-wrap">
        <div className={`vfx-banner vfx-banner-pop ${banner.variant}`}>
          <div className="vfx-banner-title">{banner.title}</div>
          <div className="vfx-banner-sub">{banner.subtitle}</div>
        </div>
      </div>

      {/* 1. INSTANT PROMOTE — Volumetric Golden Light Shaft + 3D Fractured Sacrifice Pits */}
      {event.type === 'instant_promote' && event.instantPromote && (() => {
        const center = toBoardPercent(event.instantPromote.pawnPos, flipped);
        const sacrifices = event.instantPromote.sacrifices.map((s) => toBoardPercent(s, flipped));
        return (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="vfx-svg-full">
              <defs>
                <filter id="crimson-glow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="0.8" result="blur" />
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
                    stroke="#dc2626"
                    strokeWidth="1.2"
                    strokeDasharray="24"
                    className="vfx-blood-line"
                  />
                  <line
                    x1={sac.x}
                    y1={sac.y}
                    x2={center.x}
                    y2={center.y}
                    stroke="#fef08a"
                    strokeWidth="0.35"
                    strokeDasharray="24"
                    className="vfx-blood-line"
                  />
                </g>
              ))}
            </svg>

            {/* Volumetric golden light pillar & ground glow */}
            <div
              style={{
                left: `${center.x}%`,
                top: `${center.y}%`,
                width: '32%',
                height: '32%',
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-realistic-light-pillar" />
              <div className="vfx-realistic-ground-bloom gold" />
            </div>

            {/* Sacrificed pieces with realistic 3D ground fracture */}
            {sacrifices.map((sac, idx) => (
              <div
                key={idx}
                style={{
                  left: `${sac.x}%`,
                  top: `${sac.y}%`,
                  width: '17%',
                  height: '17%',
                  transform: 'translate(-50%, -50%)',
                }}
                className="vfx-abs-center"
              >
                <RealisticFractureSvg variant="crimson" />
                <div
                  className="vfx-piece-box vfx-sacrifice-collapse"
                  style={{ filter: 'drop-shadow(0 0 12px rgba(220,38,38,0.85))' }}
                >
                  <ChessPieceSvg type={idx === 0 ? 'n' : 'p'} color={event.color} />
                </div>
              </div>
            ))}

            <div
              style={{
                left: `${center.x}%`,
                top: `${center.y}%`,
                width: '16%',
                height: '16%',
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
                style={{ filter: 'drop-shadow(0 0 22px rgba(251,191,36,0.95))' }}
              >
                <ChessPieceSvg type={morphedToQueen ? 'q' : 'p'} color={event.color} />
              </div>
            </div>
          </>
        );
      })()}

      {/* 2. METEOR STRIKE — Full-viewport Realistic Atmospheric Entry + 1.5x1.5 3D Fracture */}
      {event.type === 'meteor_strike' && event.meteorStrike && (() => {
        const target = toBoardPercent(event.meteorStrike.targetPos, flipped);
        const portalStyle = getPortalTargetStyle(event.meteorStrike.targetPos);
        return (
          <>
            <div
              style={{
                left: `${target.x}%`,
                top: `${target.y}%`,
                width: '40%',
                height: '40%',
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-realistic-target-heat" />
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

              {/* ~1.5x1.5 square realistic 3D shattered ground fracture */}
              <div style={{ position: 'relative', width: '50%', height: '50%' }}>
                <RealisticFractureSvg variant="meteor" />
              </div>
            </div>

            {portalStyle &&
              createPortal(
                <div className="vfx-portal-root">
                  <div className="vfx-portal-target" style={portalStyle}>
                    <div className="vfx-meteor-ghost vfx-meteor-ghost-3">
                      <RealisticMeteorSvg isGhost ghostIdx={3} />
                    </div>
                    <div className="vfx-meteor-ghost vfx-meteor-ghost-2">
                      <RealisticMeteorSvg isGhost ghostIdx={2} />
                    </div>
                    <div className="vfx-meteor-ghost vfx-meteor-ghost-1">
                      <RealisticMeteorSvg isGhost ghostIdx={1} />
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
                      <RealisticMeteorSvg />
                    </div>
                  </div>
                </div>,
                document.body
              )}
          </>
        );
      })()}

      {/* 3. QUEEN IMMORTAL — Realistic Refractive Light-Wave Barrier & Lens Flare */}
      {event.type === 'queen_immortal' && event.queenImmortal && (() => {
        const from = toBoardPercent(event.queenImmortal.fromPos, flipped);
        const to = toBoardPercent(event.queenImmortal.toPos, flipped);
        return (
          <>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="vfx-svg-full">
              <line
                x1={from.x}
                y1={from.y}
                x2={to.x}
                y2={to.y}
                stroke="#67e8f9"
                strokeWidth="1.2"
                strokeDasharray="3 2"
                className="vfx-blood-line"
              />
            </svg>
            <div
              style={{ left: `${from.x}%`, top: `${from.y}%`, width: '18%', height: '18%', transform: 'translate(-50%, -50%)' }}
              className="vfx-abs-center"
            >
              <div className="vfx-immortal-ring vfx-promote-burst" />
            </div>
            <div
              style={{ left: `${to.x}%`, top: `${to.y}%`, width: '24%', height: '24%', transform: 'translate(-50%, -50%)' }}
              className="vfx-abs-center"
            >
              <div className="vfx-realistic-ground-bloom cyan" />
              <div className="vfx-realistic-lens-flare" />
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

      {/* 4. QUEEN FRENZY — Realistic Crimson Heat Shockwave & Kinetic Sparks */}
      {event.type === 'queen_frenzy' && event.queenFrenzy && (() => {
        const q = toBoardPercent(event.queenFrenzy.queenPos, flipped);
        return (
          <div
            style={{
              left: `${q.x}%`,
              top: `${q.y}%`,
              width: '38%',
              height: '38%',
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            <div className="vfx-realistic-ground-bloom rose" />
            <div className="vfx-meteor-ring vfx-meteor-shockwave" style={{ borderColor: 'rgba(244, 63, 94, 0.85)' }} />
            <div className="vfx-meteor-ring-2 vfx-meteor-shockwave-2" style={{ borderColor: 'rgba(251, 191, 36, 0.7)' }} />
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

      {/* 5. VOID BANISH — Realistic Gravitational-Lensing Black Hole */}
      {event.type === 'void_banish' && event.voidBanish && (() => {
        const t = toBoardPercent(event.voidBanish.targetPos, flipped);
        return (
          <div
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              width: '32%',
              height: '32%',
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            <div className="vfx-realistic-blackhole" />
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

      {/* 6. CELESTIAL JUDGMENT — Realistic High-Voltage Sky Lightning + 1.5x1.5 3D Fracture */}
      {event.type === 'celestial_judgment' && event.celestialJudgment && (() => {
        const t = toBoardPercent(event.celestialJudgment.targetPos, flipped);
        const portalStyle = getPortalTargetStyle(event.celestialJudgment.targetPos);
        return (
          <>
            <div
              style={{
                left: `${t.x}%`,
                top: `${t.y}%`,
                width: '38%',
                height: '38%',
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-meteor-impact-flash" style={{ background: 'radial-gradient(circle, #ffffff, #e0f2fe 45%, rgba(56,189,248,0.4) 70%, transparent 85%)' }} />
              <div className="vfx-meteor-ring vfx-meteor-shockwave" style={{ borderColor: '#bae6fd' }} />
              <div className="vfx-meteor-ring-2 vfx-meteor-shockwave-2" style={{ borderColor: '#fde047' }} />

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

              {/* ~1.5x1.5 square realistic 3D shattered ground fracture */}
              <div style={{ position: 'relative', width: '52%', height: '52%' }}>
                <RealisticFractureSvg variant="lightning" />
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
                        width: '150px',
                        height: '78vh',
                        filter: 'drop-shadow(0 0 16px #38bdf8) drop-shadow(0 0 38px #e0f2fe)',
                      }}
                    >
                      <path
                        d="M95 0 L66 150 L98 180 L54 340 L92 378 L64 540 L84 565 L75 698"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="14"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity="0.7"
                      />
                      <path
                        d="M95 0 L66 150 L98 180 L54 340 L92 378 L64 540 L84 565 L75 698"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="5.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M66 150 L24 235 L16 268 M98 180 L138 272 M54 340 L18 425 M92 378 L134 468 M64 540 L34 615"
                        fill="none"
                        stroke="#bae6fd"
                        strokeWidth="2.5"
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
    </div>
  );
};
