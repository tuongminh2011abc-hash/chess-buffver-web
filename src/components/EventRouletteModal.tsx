import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ALL_EVENTS, getEventDef } from '../engine/events';
import type { EventDef, PendingEventState } from '../engine/types';
import { sound } from '../utils/sound';

interface EventRouletteModalProps {
  pendingEvent: PendingEventState;
  canConfirm?: boolean;
  /** When set (e.g. online mode), automatically apply & close after N seconds once revealed. */
  autoCloseSeconds?: number;
  onConfirm: () => void;
}

const CARD_WIDTH = 136;
const CARD_GAP = 10;
const CARD_STRIDE = CARD_WIDTH + CARD_GAP;
const REEL_LENGTH = 54;
const WINNER_INDEX = 40;
const SPIN_DURATION_MS = 4600;
const ANNOUNCE_SECONDS = 3;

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

export const EventRouletteModal: React.FC<EventRouletteModalProps> = ({
  pendingEvent,
  canConfirm = true,
  autoCloseSeconds,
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
        items.push(ALL_EVENTS[Math.floor(rng() * ALL_EVENTS.length)]);
      }
    }
    const jitter = Math.floor((rng() - 0.5) * 68);
    return { reel: items, jitterPx: jitter };
  }, [pendingEvent.id, winner]);

  const [phase, setPhase] = useState<'announce' | 'spin'>('announce');
  const [countdown, setCountdown] = useState(ANNOUNCE_SECONDS);
  const [autoCloseLeft, setAutoCloseLeft] = useState<number | null>(null);
  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [translateX, setTranslateX] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const lastTickIndexRef = useRef(-1);

  // Phase 1: 3-second announcement banner before roulette starts
  useEffect(() => {
    setPhase('announce');
    setCountdown(ANNOUNCE_SECONDS);
    sound.eventTick(1.25);

    const t1 = setTimeout(() => {
      setCountdown(2);
      sound.eventTick(1.1);
    }, 1000);
    const t2 = setTimeout(() => {
      setCountdown(1);
      sound.eventTick(1.0);
    }, 2000);
    const t3 = setTimeout(() => {
      setPhase('spin');
    }, ANNOUNCE_SECONDS * 1000);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [pendingEvent.id]);

  // Phase 2: CS2 Case Roulette spin once announce finishes
  useEffect(() => {
    if (phase !== 'spin') return;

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

      const tickLoop = (now: number) => {
        if (finished) return;
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / SPIN_DURATION_MS);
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
      sound.eventReveal();
    }, SPIN_DURATION_MS + 220);

    return () => {
      finished = true;
      clearTimeout(kickTimer);
      clearTimeout(doneTimer);
      cancelAnimationFrame(rafId);
    };
  }, [phase, pendingEvent.id, jitterPx]);

  // Auto-apply & return to match in Online mode once revealed (prevents stuck game)
  useEffect(() => {
    if (!revealed || !autoCloseSeconds || autoCloseSeconds <= 0) {
      setAutoCloseLeft(null);
      return;
    }
    setAutoCloseLeft(autoCloseSeconds);
    const timers: number[] = [];
    for (let s = 1; s < autoCloseSeconds; s++) {
      timers.push(
        window.setTimeout(() => {
          setAutoCloseLeft(autoCloseSeconds - s);
        }, s * 1000)
      );
    }
    // Host applies right at `autoCloseSeconds`; guest has a small buffer in case host is slow/offline
    const delayMs = canConfirm ? autoCloseSeconds * 1000 : (autoCloseSeconds + 2) * 1000;
    timers.push(
      window.setTimeout(() => {
        onConfirmRef.current();
      }, delayMs)
    );
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [revealed, autoCloseSeconds, canConfirm, pendingEvent.id]);

  if (phase === 'announce') {
    return (
      <div className="event-roulette-backdrop" role="dialog" aria-modal="true">
        <div className="event-announce-shell">
          <div className="event-roulette-badge">🎁 MỐC NƯỚC {pendingEvent.moveNumber}</div>
          <div className="event-announce-icon">⚡</div>
          <h2 className="event-announce-title">CÓ SỰ KIỆN EVENT!</h2>
          <p className="event-announce-sub">
            Chuẩn bị quay ngẫu nhiên Event cân bằng cho cả hai bên...
          </p>
          <div className="event-announce-countdown">{countdown}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="event-roulette-backdrop" role="dialog" aria-modal="true">
      <div
        className={`event-roulette-shell${revealed ? ' revealed' : ''}`}
      >
        <div className="event-roulette-header">
          <div className="event-roulette-badge">
            🎁 MỐC NƯỚC {pendingEvent.moveNumber}
          </div>
          <h2 className="event-roulette-title">
            {revealed ? 'EVENT ĐÃ XUẤT HIỆN!' : 'ĐANG QUAY EVENT...'}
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
              const isWinCard = revealed && idx === WINNER_INDEX;
              return (
                <div
                  key={`${ev.id}_${idx}`}
                  className={`event-reel-card${isWinCard ? ' winner' : ''}`}
                  style={{
                    width: `${CARD_WIDTH}px`,
                    minWidth: `${CARD_WIDTH}px`,
                  }}
                >
                  <div className="event-card-rarity-strip" />
                  <div className="event-card-icon">{ev.icon}</div>
                  <div className="event-card-name">{ev.name}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Winner Reveal Details */}
        <div className={`event-reveal-panel${revealed ? ' show' : ''}`}>
          {revealed && (
            <>
              <div className="event-reveal-pill">{winner.icon} EVENT TOÀN CỤC</div>
              <h3 className="event-reveal-name">{winner.name}</h3>
              <p className="event-reveal-desc">{winner.description}</p>
              {autoCloseSeconds ? (
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fde047', marginTop: 6 }}>
                  ⏱️ Tự động quay lại ván đấu sau {autoCloseLeft ?? autoCloseSeconds}s...
                </div>
              ) : canConfirm ? (
                <button
                  type="button"
                  className="event-confirm-btn"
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
