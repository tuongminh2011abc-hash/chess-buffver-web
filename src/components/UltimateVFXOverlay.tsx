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

  return (
    <div className={`vfx-overlay-root${event.type === 'meteor_strike' ? ' meteor' : ''}`}>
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
            {/* Red crack lines connecting sacrifices straight to central pawn */}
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

            {/* Large 3x3 Magic Circle lying flat on the floor under the levitating pawn */}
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

            {/* Sacrificed pieces: red glow, tilt, cracks underneath, collapse */}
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

            {/* Central Pawn levitating above the 3x3 magic circle & morphing into Queen */}
            <div
              style={{
                left: `${center.x}%`,
                top: `${center.y}%`,
                width: '12.5%',
                height: '12.5%',
                transform: 'translate(-50%, -50%)',
              }}
              className="vfx-abs-center"
            >
              <div className="vfx-promote-flash vfx-promote-burst" />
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

      {/* 2. METEOR STRIKE */}
      {event.type === 'meteor_strike' && event.meteorStrike && (() => {
        const target = toBoardPercent(event.meteorStrike.targetPos, flipped);
        return (
          <div
            style={{
              left: `${target.x}%`,
              top: `${target.y}%`,
              width: '34%',
              height: '34%',
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            {/* Circular motion-blur afterimages trailing behind the meteor */}
            <div className="vfx-meteor-trail-2" />
            <div className="vfx-meteor-trail-1" />

            {/* Jagged rocky meteoroid hurtling from outside the board */}
            <svg
              viewBox="0 0 120 120"
              className="vfx-meteor-fall"
              style={{
                position: 'absolute',
                width: '74px',
                height: '74px',
                filter: 'drop-shadow(0 0 18px #f97316) drop-shadow(0 0 32px #ef4444)',
              }}
            >
              <polygon
                points="60,10 92,24 108,58 94,94 58,108 24,92 12,56 28,22"
                fill="#451a03"
                stroke="#f97316"
                strokeWidth="3.5"
              />
              <path
                d="M35 32 L58 55 L84 40 M58 55 L46 88 M58 55 L82 76"
                stroke="#fb923c"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
              <circle cx="58" cy="56" r="10" fill="#fde047" opacity="0.85" />
            </svg>

            {/* Impact shockwave */}
            <div className="vfx-meteor-ring vfx-meteor-shockwave" />

            {/* Crater hole + magma cracks spreading into adjacent squares */}
            <svg viewBox="0 0 120 120" className="vfx-svg-full vfx-meteor-crater">
              <circle cx="60" cy="60" r="22" fill="#1c0a00" stroke="#ea580c" strokeWidth="3" />
              <circle cx="60" cy="60" r="13" fill="#090300" />
              <path
                d="M60 38 L56 8 M60 82 L66 112 M38 60 L6 52 M82 60 L114 68 M44 44 L16 18 M76 44 L106 16 M44 76 L18 104 M76 76 L104 106"
                stroke="#f97316"
                strokeWidth="2.8"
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
                strokeWidth="0.9"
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
          </div>
        );
      })()}

      {/* 6. CELESTIAL JUDGMENT */}
      {event.type === 'celestial_judgment' && event.celestialJudgment && (() => {
        const t = toBoardPercent(event.celestialJudgment.targetPos, flipped);
        return (
          <div
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              width: '30%',
              height: '30%',
              transform: 'translate(-50%, -50%)',
            }}
            className="vfx-abs-center"
          >
            <div
              style={{
                position: 'absolute',
                bottom: '45%',
                width: '22px',
                height: '360px',
                background: 'linear-gradient(to bottom, rgba(254,240,138,0.1), #fde047, #ffffff)',
                boxShadow: '0 0 28px #fde047, 0 0 48px #facc15',
              }}
              className="vfx-promote-burst"
            />
            <div className="vfx-meteor-ring vfx-meteor-shockwave" style={{ borderColor: '#fde047' }} />
          </div>
        );
      })()}
    </div>
  );
};
