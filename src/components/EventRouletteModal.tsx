import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_EVENTS,
  EVENT_RARITY_META,
  getEventDef,
} from '../engine/events';
import type { EventDef, PendingEventState } from '../engine/types';
import { sound } from '../utils/sound';

interface EventRouletteModalProps {
  pendingEvent: PendingEventState;
  canConfirm?: boolean;
  onConfirm: () => void;
}

const CARD_WIDTH = 136;
const CARD_GAP = 10;
const CARD_STRIDE = CARD_WIDTH + CARD_GAP;
const REEL_LENGTH = 54;
const WINNER_INDEX = 40;
const SPIN_DURATION_MS = 4600;

function createSeededRandom(seedStr: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickSeededEvent(rng: () => number): EventDef {
  const totalWeight = ALL_EVENTS.reduce(
    (sum, ev) => sum + EVENT_RARITY_META[ev.rarity].weight,
    0
  );
  let r = rng() * totalWeight;
  for (const ev of ALL_EVENTS) {
    r -= EVENT_RARITY_META[ev.rarity].weight;
    if (r <= 0) return ev;
  }
  return ALL_EVENTS[ALL_EVENTS.length - 1];
}

export const EventRouletteModal: React.FC<EventRouletteModalProps> = ({
  pendingEvent,
  canConfirm = true,
  onConfirm,
}) => {
  const winner = useMemo(
    () => getEventDef(pendingEvent.winnerId),
    [pendingEvent.winnerId]
  );

  // Build deterministic reel ending cleanly on WINNER_INDEX (synced across online clients)
  const { reel, jitterPx } = useMemo(() => {
    const rng = createSeededRandom(pendingEvent.id);
    const items: EventDef[] = [];
    for (let i = 0; i < REEL_LENGTH; i++) {
      if (i === WINNER_INDEX) {
        items.push(winner);
      } else {
        items.push(pickSeededEvent(rng) ?? ALL_EVENTS[i % ALL_EVENTS.length]);
      }
    }
    // Slight CS2-authentic off-center landing inside the winning card (±34px)
    const jitter = Math.floor((rng() - 0.5) * 68);
    return { reel: items, jitterPx: jitter };
  }, [pendingEvent.id, winner]);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [translateX, setTranslateX] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const lastTickIndexRef = useRef(-1);

  useEffect(() => {
    setRevealed(false);
    setIsSpinning(false);
    setTranslateX(0);
    lastTickIndexRef.current = -1;

    const viewportW = viewportRef.current?.clientWidth ?? 680;
    const centerOffset = viewportW / 2 - CARD_WIDTH / 2;
    const targetX = -(WINNER_INDEX * CARD_STRIDE - centerOffset + jitterPx);

    let rafId = 0;
    let startTime = 0;
    let finished = false;

    const kickTimer = setTimeout(() => {
      setIsSpinning(true);
      setTranslateX(targetX);
      startTime = performance.now();

      // Drive authentic decelerating CS2 tick audio synchronized with cubic-bezier ease-out
      const tickLoop = (now: number) => {
        if (finished) return;
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / SPIN_DURATION_MS);
        // Smooth approximation of cubic-bezier(0.08, 0.85, 0.14, 1)
        const eased = 1 - Math.pow(1 - t, 3.6);
        const currentX = targetX * eased;
        const idx = Math.floor((centerOffset - currentX + CARD_WIDTH / 2) / CARD_STRIDE);
        if (idx !== lastTickIndexRef.current && idx >= 0 && idx <= WINNER_INDEX + 1) {
          lastTickIndexRef.current = idx;
          sound.eventTick(0.92 + (1 - t) * 0.25);
        }
        if (t < 1) {
          rafId = requestAnimationFrame(tickLoop);
        }
      };
      rafId = requestAnimationFrame(tickLoop);
    }, 90);

    const doneTimer = setTimeout(() => {
      finished = true;
      setIsSpinning(false);
      setRevealed(true);
      sound.eventReveal(winner.rarity);
    }, SPIN_DURATION_MS + 220);

    return () => {
      finished = true;
      clearTimeout(kickTimer);
      clearTimeout(doneTimer);
      cancelAnimationFrame(rafId);
    };
  }, [pendingEvent.id, jitterPx, winner.rarity]);

  const rarityMeta = EVENT_RARITY_META[winner.rarity];

  return (
    <div className="event-roulette-backdrop" role="dialog" aria-modal="true">
      <div
        className="event-roulette-shell"
        style={{
          borderColor: revealed ? rarityMeta.color : 'rgba(255,255,255,0.14)',
          boxShadow: revealed
            ? `0 0 48px ${rarityMeta.glow}, 0 24px 60px rgba(0,0,0,0.85)`
            : '0 24px 60px rgba(0,0,0,0.85)',
        }}
      >
        <div className="event-roulette-header">
          <div className="event-roulette-badge">
            🎁 MỐC NƯỚC {pendingEvent.moveNumber}
          </div>
          <h2 className="event-roulette-title">
            {revealed ? 'EVENT ĐÃ XUẤT HIỆN!' : 'ĐANG QUAY HÒM EVENT...'}
          </h2>
          <p className="event-roulette-sub">
            Cân bằng cho cả hai bên • Làm ván đấu kịch tính hơn
          </p>
        </div>

        {/* CS2 Case Opening Viewport */}
        <div className="event-reel-viewport" ref={viewportRef}>
          <div className="event-reel-fade left" />
          <div className="event-reel-fade right" />

          {/* Center Golden Needle */}
          <div className="event-reel-needle">
            <span className="needle-tri top" />
            <span className="needle-line" />
            <span className="needle-tri bottom" />
          </div>

          <div
            className="event-reel-track"
            style={{
              gap: `${CARD_GAP}px`,
              transform: `translate3d(${translateX}px, 0, 0)`,
              transition: isSpinning
                ? `transform ${SPIN_DURATION_MS}ms cubic-bezier(0.08, 0.85, 0.14, 1)`
                : 'none',
            }}
          >
            {reel.map((ev, idx) => {
              const meta = EVENT_RARITY_META[ev.rarity];
              const isWinCard = revealed && idx === WINNER_INDEX;
              return (
                <div
                  key={`${ev.id}_${idx}`}
                  className={`event-reel-card${isWinCard ? ' winner' : ''}`}
                  style={{
                    width: `${CARD_WIDTH}px`,
                    minWidth: `${CARD_WIDTH}px`,
                    background: `linear-gradient(180deg, rgba(30,29,27,0.96) 0%, ${meta.bg} 100%)`,
                    borderBottomColor: meta.color,
                    boxShadow: isWinCard ? `0 0 26px ${meta.glow}` : undefined,
                  }}
                >
                  <div className="event-card-rarity-strip" style={{ background: meta.color }} />
                  <div className="event-card-icon">{ev.icon}</div>
                  <div className="event-card-name">{ev.name}</div>
                  <div className="event-card-rarity" style={{ color: meta.color }}>
                    {meta.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Winner Reveal Details */}
        <div className={`event-reveal-panel${revealed ? ' show' : ''}`}>
          {revealed && (
            <>
              <div
                className="event-reveal-pill"
                style={{
                  color: rarityMeta.color,
                  borderColor: rarityMeta.color,
                  background: rarityMeta.bg,
                }}
              >
                {winner.icon} {rarityMeta.label.toUpperCase()}
              </div>
              <h3 className="event-reveal-name" style={{ color: rarityMeta.color }}>
                {winner.name}
              </h3>
              <p className="event-reveal-desc">{winner.description}</p>
              {canConfirm ? (
                <button
                  type="button"
                  className="event-confirm-btn"
                  style={{
                    background: `linear-gradient(135deg, ${rarityMeta.color}, #81b64c)`,
                  }}
                  onClick={onConfirm}
                >
                  Áp dụng Event & Tiếp tục
                </button>
              ) : (
                <div style={{ fontSize: 13, fontWeight: 700, color: '#d6d3d1', marginTop: 6 }}>
                  ⏳ Đang chờ chủ phòng áp dụng Event...
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
