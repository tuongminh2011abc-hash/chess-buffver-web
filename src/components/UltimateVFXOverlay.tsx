import React, { useEffect, useState } from 'react';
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
    subtitle: 'Hố đen nuốt chửng — Phong ấn 3 lượt!',
    variant: 'immortal',
  },
  celestial_judgment: {
    title: '🌩️ THIÊN PHẠT',
    subtitle: 'Lôi đình giáng thế — Tiêu diệt mục tiêu!',
    variant: 'meteor',
  },
};

// Precomputed radial impact particles for deterministic, smooth CSS animations
const IMPACT_PARTICLES = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2 + (i % 2 === 0 ? 0.12 : -0.1);
  const dist = 58 + ((i * 29) % 75);
  return {
    px: `${Math.round(Math.cos(angle) * dist)}px`,
    py: `${Math.round(Math.sin(angle) * dist)}px`,
    prot: `${((i * 67) % 360) - 180}deg`,
    psize: `${5 + (i % 4) * 2.5}px`,
    pdelay: `${(i % 5) * 0.025}s`,
    isHot: i % 3 !== 0,
  };
});

// Flight sparks trailing along the diagonal meteor path
const FLIGHT_SPARKS = Array.from({ length: 12 }, (_, i) => ({
  offsetX: `${(i % 5) * 9 - 18}px`,
  offsetY: `${((i * 3) % 5) * 9 - 18}px`,
  size: `${4 + (i % 3) * 2.5}px`,
  delay: `${0.02 + i * 0.028}s`,
}));

// Rising embers from crater after impact
const RISING_EMBERS = Array.from({ length: 8 }, (_, i) => ({
  left: `${24 + ((i * 19) % 52)}%`,
  top: `${36 + ((i * 13) % 28)}%`,
  dx: `${((i % 2 === 0 ? 1 : -1) * (10 + (i * 7) % 22))}px`,
  delay: `${0.72 + i * 0.06}s`,
  size: `${3.5 + (i % 3) * 1.5}px`,
}));

// Radial sparks for Celestial Judgment, Frenzy, Immortal, Promote, Void
const RADIAL_SPARKS_12 = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = 42 + ((i * 17) % 44);
  return {
    px: `${Math.round(Math.cos(angle) * dist)}px`,
    py: `${Math.round(Math.sin(angle) * dist)}px`,
    delay: `${(i % 4) * 0.04}s`,
    size: `${4 + (i % 3) * 2}px`,
  };
});

function MeteorRockSvg({ isGhost = false }: { isGhost?: boolean }) {
  return (
    <svg viewBox="0 0 120 120" className="vfx-meteor-rock-svg">
      <defs>
        <radialGradient id={isGhost ? 'meteorGhostGrad' : 'meteorCoreGrad'} cx="42%" cy="58%" r="58%">
          <stop offset="0%" stopColor={isGhost ? '#fb923c' : '#fef08a'} />
          <stop offset="45%" stopColor={isGhost ? '#ea580c' : '#f97316'} />
          <stop offset="100%" stopColor={isGhost ? '#7c2d12' : '#451a03'} />
        </radialGradient>
      </defs>
      {/* Blazing comet tail pointing top-right (+X, -Y) behind the meteor */}
      {!isGhost && (
        <g transform="rotate(-45 60 60)">
          <path
            d="M 60 44 L 310 10 L 250 60 L 310 110 L 60 76 Z"
            fill="url(#meteorCoreGrad)"
            opacity="0.55"
            className="vfx-meteor-flame-outer"
          />
          <path
            d="M 60 50 L 220 34 L 190 60 L 220 86 L 60 70 Z"
            fill="#fbbf24"
            opacity="0.82"
            className="vfx-meteor-flame-inner"
          />
          <path
            d="M 55 55 L 150 50 L 140 60 L 150 70 L 55 65 Z"
            fill="#ffffff"
            opacity="0.92"
          />
        </g>
      )}
      {/* Jagged rocky meteoroid */}
      <polygon
        points="60,12 91,25 106,58 92,92 58,106 25,90 14,56 29,24"
        fill={isGhost ? 'rgba(249, 115, 22, 0.5)' : 'url(#meteorCoreGrad)'}
        stroke={isGhost ? '#fdba74' : '#f97316'}
        strokeWidth={isGhost ? '2' : '3.5'}
      />
      {!isGhost && (
        <>
          <path
            d="M35 32 L58 55 L84 40 M58 55 L46 88 M58 55 L82 76"
            stroke="#fde047"
            strokeWidth="3.2"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="52" cy="64" r="11" fill="#fef08a" opacity="0.9" />
        </>
      )}
    </svg>
  );
}

export const UltimateVFXOverlay: React.FC<UltimateVFXOverlayProps> = ({ event, flipped }) => {
  const banner = BANNER_META[event.type];
  const [morphedToQueen, setMorphedToQueen] = useState(false);

  useEffect(() => {
    setMorphedToQueen(false);
    if (event.type === 'instant_promote') {
      const t = setTimeout(() => setMorphedToQueen(true), 1200);
      return () => clearTimeout(t);
    }
  }, [event.id, event.type]);

  const isOffscreenEntry = event.type === 'meteor_strike' || event.type === 'celestial_judgment';

  return (
    <div className={`vfx-overlay-root${isOffscreenEntry ? ' meteor' : ''}`}>
      {/* Time-freeze vignette */}
      <div className="vfx-timefreeze-backdrop" />

      {/* Top skill banner */}
      <div className="vfx-banner-wrap">
        <div className={`vfx-banner vfx-banner-pop ${banner.variant}`}>
          <div className="vfx-banner-title">{banner.title}</div>
          <div className="vfx-banner-sub">{banner.subtitle}</div>
        </div>
      </div>

      {/* 1. INSTANT PROMOTE */}
      {event.type === 'instant_promote' && event.instantPromote && (() => {
        const center = toBoardPercent(event.instantPromote.pawnPos, flipped);
        const sacrifices = event.instantPromote.sacrifices.map((s) => toBoardPercent(s, flipped));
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
                    strokeWidth="0.9"
                    strokeDasharray="24"
                    className="vfx-blood-line"
                  />
                  <line
                    x1={sac.x}
                    y1={sac.y}
                    x2={center.x}
                    y2={center.y}
                    stroke="#fca5a5"
                    strokeWidth="0.35"
                    strokeDasharray="24"
                    className="vfx-blood-line"
                  />
                </g>
              ))}
            </svg>

            <div
              style={{
                left: `${center.x}%`,
                top: `${center.y + 2.5}%`,
                width: '37.5%',
                height: '37.5%',
                transform: 'translate(-50%, -50%) perspective(420px) rotateX(60deg)',
              }}
              className="vfx-abs-center"
            >
              <svg
                viewBox="0 0 200 200"
                className="vfx-magic-circle-3x3"
                style={{ width: '100%', height: '100%', filter: 'drop-shadow(0 0 14px rgba(251,191,36,0.9))' }}
              >
                <circle cx="100" cy="100" r="92" fill="none" stroke="#fbbf24" strokeWidth="3" strokeDasharray="12 6" opacity="0.95" />
                <circle cx="100" cy="100" r="78" fill="none" stroke="#f59e0b" strokeWidth="2" opacity="0.85" />
                <polygon points="100,14 174,142 26,142" fill="none" stroke="#fde68a" strokeWidth="2" opacity="0.8" />
                <polygon points="100,186 174,58 26,58" fill="none" stroke="#fde68a" strokeWidth="2" opacity="0.8" />
                <circle cx="100" cy="100" r="38" fill="rgba(251,191,36,0.22)" stroke="#fef08a" strokeWidth="2.5" />
              </svg>
            </div>

            {sacrifices.map((sac, idx) => (
              <div
                key={idx}
                style={{
                  left: `${sac.x}%`,
                  top: `${sac.y}%`,
                  width: '12.5%',
                  height: '12.5%',
                  transform: 'translate(-50%, -50%)',
                }}
                className="vfx-abs-center"
              >
                <svg viewBox="0 0 100 100" className="vfx-svg-full vfx-crack-pulse">
                  <path
                    d="M50 50 L20 20 M50 50 L82 26 M50 50 L25 80 M50 50 L78 78 M50 50 L50 12"
                    stroke="#ef4444"
                    strokeWidth="4"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
                <div
                  className="vfx-piece-box vfx-sacrifice-collapse"
                  style={{ filter: 'drop-shadow(0 0 12px rgba(239,68,68,0.95))' }}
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
                      animationDelay: `1.15s`,
                    } as React.CSSProperties
                  }
                />
              ))}
              <div
                className="vfx-piece-box vfx-pawn-ascend"
                style={{ filter: 'drop-shadow(0 0 18px rgba(251,191,36,1))' }}
              >
                <ChessPieceSvg type={morphedToQueen ? 'q' : 'p'} color={event.color} />
              </div>
            </div>
          </>
        );
      })()}

      {/* 2. METEOR STRIKE — Off-screen diagonal dive, fire trail, motion shadows & rich particles */}
      {event.type === 'meteor_strike' && event.meteorStrike && (() => {
        const target = toBoardPercent(event.meteorStrike.targetPos, flipped);
        return (
          <div
            style={{
              left: `${target.x}%`,
              top: `${target.y}%`,
              width: '38%',
              height: '38%',
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            {/* Pre-impact target lock reticle */}
            <svg viewBox="0 0 120 120" className="vfx-meteor-lock-reticle">
              <circle cx="60" cy="60" r="32" fill="rgba(239,68,68,0.16)" stroke="#f97316" strokeWidth="2.5" strokeDasharray="8 5" />
              <circle cx="60" cy="60" r="16" fill="none" stroke="#fde047" strokeWidth="1.8" />
              <path d="M60 18 L60 34 M60 86 L60 102 M18 60 L34 60 M86 60 L102 60" stroke="#fb923c" strokeWidth="2.5" strokeLinecap="round" />
            </svg>

            {/* Speed afterimage shadows trailing behind the meteor */}
            <div className="vfx-meteor-ghost vfx-meteor-ghost-3">
              <MeteorRockSvg isGhost />
            </div>
            <div className="vfx-meteor-ghost vfx-meteor-ghost-2">
              <MeteorRockSvg isGhost />
            </div>
            <div className="vfx-meteor-ghost vfx-meteor-ghost-1">
              <MeteorRockSvg isGhost />
            </div>

            {/* Flight sparks shedding along the diagonal trajectory */}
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

            {/* Main blazing meteoroid with attached fire & plasma comet tail */}
            <div className="vfx-meteor-fall">
              <MeteorRockSvg />
            </div>

            {/* Bright impact fireball flash */}
            <div className="vfx-meteor-impact-flash" />

            {/* Double expanding shockwave rings */}
            <div className="vfx-meteor-ring vfx-meteor-shockwave" />
            <div className="vfx-meteor-ring-2 vfx-meteor-shockwave-2" />

            {/* 18 radial magma shards & spark particles bursting on impact */}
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

            {/* Rising embers & ash from crater */}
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

            {/* Scorched crater + glowing magma cracks */}
            <svg viewBox="0 0 120 120" className="vfx-svg-full vfx-meteor-crater">
              <circle cx="60" cy="60" r="24" fill="#1c0a00" stroke="#ea580c" strokeWidth="3.2" />
              <circle cx="60" cy="60" r="14" fill="#090300" />
              <path
                d="M60 36 L55 8 M60 84 L67 112 M36 60 L6 52 M84 60 L114 68 M44 44 L16 18 M76 44 L106 16 M44 76 L18 104 M76 76 L104 106"
                stroke="#f97316"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M60 40 L57 18 M44 44 L26 26 M76 76 L96 96"
                stroke="#fde047"
                strokeWidth="1.5"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </div>
        );
      })()}

      {/* 3. QUEEN IMMORTAL */}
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
                stroke="#22d3ee"
                strokeWidth="1.1"
                strokeDasharray="3 2"
                className="vfx-blood-line"
              />
            </svg>
            <div
              style={{ left: `${from.x}%`, top: `${from.y}%`, width: '16%', height: '16%', transform: 'translate(-50%, -50%)' }}
              className="vfx-abs-center"
            >
              <div className="vfx-immortal-ring vfx-promote-burst" />
            </div>
            <div
              style={{ left: `${to.x}%`, top: `${to.y}%`, width: '18%', height: '18%', transform: 'translate(-50%, -50%)' }}
              className="vfx-abs-center"
            >
              <div className="vfx-immortal-ring vfx-promote-burst" />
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

      {/* 4. QUEEN FRENZY */}
      {event.type === 'queen_frenzy' && event.queenFrenzy && (() => {
        const q = toBoardPercent(event.queenFrenzy.queenPos, flipped);
        return (
          <div
            style={{
              left: `${q.x}%`,
              top: `${q.y}%`,
              width: '37.5%',
              height: '37.5%',
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            <div className="vfx-frenzy-ring-outer vfx-frenzy-ring" />
            <div className="vfx-frenzy-ring-inner vfx-frenzy-ring" />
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

      {/* 5. VOID BANISH */}
      {event.type === 'void_banish' && event.voidBanish && (() => {
        const t = toBoardPercent(event.voidBanish.targetPos, flipped);
        return (
          <div
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              width: '28%',
              height: '28%',
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            <svg viewBox="0 0 120 120" className="vfx-magic-circle-3x3" style={{ width: '100%', height: '100%' }}>
              <circle cx="60" cy="60" r="50" fill="rgba(88,28,135,0.45)" stroke="#a855f7" strokeWidth="3.5" strokeDasharray="10 6" />
              <circle cx="60" cy="60" r="32" fill="rgba(15,23,42,0.85)" stroke="#e879f9" strokeWidth="2.5" />
              <circle cx="60" cy="60" r="16" fill="#020617" />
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

      {/* 6. CELESTIAL JUDGMENT — Sky lightning bolt, afterimage, electric sparks & shockwave */}
      {event.type === 'celestial_judgment' && event.celestialJudgment && (() => {
        const t = toBoardPercent(event.celestialJudgment.targetPos, flipped);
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
            {/* Jagged lightning bolt descending from sky */}
            <svg
              viewBox="0 0 120 420"
              className="vfx-lightning-bolt"
              style={{
                position: 'absolute',
                bottom: '42%',
                width: '90px',
                height: '440px',
                filter: 'drop-shadow(0 0 14px #fde047) drop-shadow(0 0 28px #f59e0b)',
              }}
            >
              <path
                d="M72 0 L46 115 L78 135 L38 255 L70 275 L54 415"
                fill="none"
                stroke="#fde047"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M72 0 L46 115 L78 135 L38 255 L70 275 L54 415"
                fill="none"
                stroke="#ffffff"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M46 115 L18 175 M78 135 L104 198 M38 255 L14 315"
                fill="none"
                stroke="#fef08a"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
            </svg>
            <div className="vfx-meteor-impact-flash" style={{ background: 'radial-gradient(circle, #ffffff, #fde047 50%, transparent 75%)' }} />
            <div className="vfx-meteor-ring vfx-meteor-shockwave" style={{ borderColor: '#fde047' }} />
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
                    animationDelay: `${0.12 + parseFloat(sp.delay)}s`,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        );
      })()}
    </div>
  );
};
