import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Board, BuffId, BurningZoneSquare, Color, GiftBox, Move, Piece, PieceType, Pos, UltimateAnimEvent } from '../engine/types';
import { hasQueenFrenzySupport } from '../engine/chessEngine';
import { computeVirtualPremoveState, getPremoveTargets, type PremoveEntry } from '../engine/premove';
import { ChessPieceSvg } from './ChessPieces';
import { UltimateVFXOverlay } from './UltimateVFXOverlay';

interface Arrow {
  from: Pos;
  to: Pos;
}

interface ChessBoardProps {
  board: Board;
  flipped: boolean;
  turn: Color;
  inCheck: { w: boolean; b: boolean };
  lastMove: { from: Pos; to: Pos } | null;
  legalMoves: Move[];
  selectedSquare: Pos | null;
  onSquareClick: (pos: Pos) => void;
  onPieceDrop: (from: Pos, to: Pos) => void;
  pendingPromotion: { from: Pos; to: Pos; color: Color } | null;
  onSelectPromotion: (type: PieceType) => void;
  // Active buff targeting
  buffTargetSquares: Pos[];
  buffSelectedSquares: Pos[];
  activeBuffId?: BuffId;
  activeBuffStep?: number;
  activeUltimateAnim?: UltimateAnimEvent | null;
  queenFrenzyColors?: { w: boolean; b: boolean };
  ownedBuffIds?: { w: BuffId[]; b: BuffId[] };
  sanctifiedSquares?: { r: number; c: number; owner: Color }[];
  burningZones?: BurningZoneSquare[];
  giftBoxes?: GiftBox[];
  boardExpandTrigger?: number | null;
  meteorRain?: { id: string; targets: Pos[] } | null;
  isReviewMode: boolean;
  premoves?: PremoveEntry[];
  onCancelPremove?: () => void;
  allowPremoveSelection?: boolean;
  premoveColor?: Color | null;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
const PIECE_NAMES_VI: Record<PieceType, string> = {
  p: 'Tốt',
  n: 'Mã',
  b: 'Tượng',
  r: 'Xe',
  q: 'Hậu',
  k: 'Vua',
};

function posEq(a: Pos | null | undefined, b: Pos | null | undefined): boolean {
  return !!a && !!b && a.r === b.r && a.c === b.c;
}

export const ChessBoard: React.FC<ChessBoardProps> = React.memo(({
  board,
  flipped,
  turn,
  inCheck,
  lastMove,
  legalMoves,
  selectedSquare,
  onSquareClick,
  onPieceDrop,
  pendingPromotion,
  onSelectPromotion,
  buffTargetSquares,
  buffSelectedSquares,
  activeBuffId,
  activeBuffStep,
  activeUltimateAnim,
  queenFrenzyColors,
  ownedBuffIds,
  sanctifiedSquares,
  burningZones = [],
  giftBoxes = [],
  boardExpandTrigger = null,
  isReviewMode,
  premoves = [],
  onCancelPremove,
  allowPremoveSelection = false,
  premoveColor = null,
}) => {
  const virtualPremove = useMemo(
    () =>
      allowPremoveSelection && premoveColor && premoves.length > 0
        ? computeVirtualPremoveState(board, premoves, premoveColor)
        : null,
    [allowPremoveSelection, premoveColor, premoves, board]
  );
  const displayBoard = virtualPremove ? virtualPremove.virtualBoard : board;
  const [rightMarked, setRightMarked] = useState<string[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const rightDragStart = useRef<Pos | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<{
    from: Pos;
    piece: Piece;
    x: number;
    y: number;
    squareSize: number;
  } | null>(null);

  const boardRows = displayBoard.length || 8;
  const boardCols = displayBoard[0]?.length || 8;
  const boardSize = boardRows;
  const [expandingAnim, setExpandingAnim] = useState(false);
  const lastExpandRef = useRef<number | null>(null);

  useEffect(() => {
    if (boardExpandTrigger && boardExpandTrigger !== lastExpandRef.current) {
      lastExpandRef.current = boardExpandTrigger;
      setExpandingAnim(true);
      const t = setTimeout(() => setExpandingAnim(false), 1200);
      return () => clearTimeout(t);
    }
  }, [boardExpandTrigger]);

  useEffect(() => {
    if (!dragState) return;
    const handleMove = (e: PointerEvent) => {
      setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
    };
    const handleUp = (e: PointerEvent) => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        const colIdx = Math.min(boardCols - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * boardCols)));
        const rowIdx = Math.min(boardRows - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * boardRows)));
        const to: Pos = {
          r: flipped ? boardRows - 1 - rowIdx : rowIdx,
          c: flipped ? boardCols - 1 - colIdx : colIdx,
        };
        if (!posEq(dragState.from, to)) {
          onPieceDrop(dragState.from, to);
        }
      }
      setDragState(null);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragState, flipped, onPieceDrop, boardRows, boardCols]);

  const displayRows = useMemo(() => {
    const arr = Array.from({ length: boardRows }, (_, i) => i);
    return flipped ? [...arr].reverse() : arr;
  }, [boardRows, flipped]);
  const displayCols = useMemo(() => {
    const arr = Array.from({ length: boardCols }, (_, i) => i);
    return flipped ? [...arr].reverse() : arr;
  }, [boardCols, flipped]);

  const isPremoveTurn = allowPremoveSelection && !!premoveColor && turn !== premoveColor;
  const movesFromSelected = selectedSquare && !isPremoveTurn
    ? legalMoves.filter((m) => posEq(m.from, selectedSquare))
    : [];
  const premoveTargets = useMemo(
    () =>
      isPremoveTurn && selectedSquare && premoveColor
        ? getPremoveTargets(displayBoard, selectedSquare, premoveColor)
        : [],
    [isPremoveTurn, selectedSquare, premoveColor, displayBoard]
  );

  const handleLeftClick = (pos: Pos) => {
    setRightMarked([]);
    setArrows([]);
    onSquareClick(pos);
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const handleMouseDown = (e: React.MouseEvent, pos: Pos) => {
    if (e.button === 2) {
      rightDragStart.current = pos;
    }
  };

  const handleMouseUp = (e: React.MouseEvent, pos: Pos) => {
    if (e.button === 2 && rightDragStart.current) {
      const start = rightDragStart.current;
      rightDragStart.current = null;
      if (premoves.length > 0 && onCancelPremove) {
        onCancelPremove();
      }
      if (posEq(start, pos)) {
        const key = `${pos.r},${pos.c}`;
        setRightMarked((prev) =>
          prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
        );
      } else {
        setArrows((prev) => {
          const exists = prev.some((a) => posEq(a.from, start) && posEq(a.to, pos));
          return exists
            ? prev.filter((a) => !(posEq(a.from, start) && posEq(a.to, pos)))
            : [...prev, { from: start, to: pos }];
        });
      }
    }
  };

  const toScreenCoords = (pos: Pos) => {
    const colIdx = flipped ? boardCols - 1 - pos.c : pos.c;
    const rowIdx = flipped ? boardRows - 1 - pos.r : pos.r;
    return {
      x: (colIdx + 0.5) * 12.5,
      y: (rowIdx + 0.5) * 12.5,
    };
  };

  const promoChoices: PieceType[] = ['q', 'r', 'b', 'n'];

  return (
    <div
      className={`board-wrapper${
        expandingAnim ? ' board-expanding' : ''
      }${
        activeUltimateAnim?.type === 'meteor_strike' || activeUltimateAnim?.type === 'meteor_rain'
          ? ' vfx-shake-heavy'
          : activeUltimateAnim?.type === 'celestial_judgment'
            ? ' vfx-shake'
            : ''
      }`}
      style={{
        aspectRatio: `${boardCols} / ${boardRows}`,
        height: boardRows > boardCols ? 'calc(100vh - 32px)' : 'var(--board-size)',
        width: boardRows > boardCols ? 'auto' : 'var(--board-size)',
        maxWidth: 'calc(100vw - 540px)',
      }}
      onContextMenu={handleContextMenu}
    >
      <div
        ref={boardRef}
        className="board-grid"
        style={{
          gridTemplateColumns: `repeat(${boardCols}, 1fr)`,
          gridTemplateRows: `repeat(${boardRows}, 1fr)`,
        }}
      >
        {displayRows.map((r, rScreenIdx) =>
          displayCols.map((c, cScreenIdx) => {
            const pos = { r, c };
            const isLight = (r + c) % 2 === 0;
            const piece = displayBoard[r][c];
            const isLastMove =
              lastMove && (posEq(lastMove.from, pos) || posEq(lastMove.to, pos));
            const pmHighlight = virtualPremove?.highlights.get(`${r},${c}`);
            const isPremove = !!pmHighlight;
            const isSelected = posEq(selectedSquare, pos);
            const isRightMarked = rightMarked.includes(`${r},${c}`);
            const isBuffTarget = buffTargetSquares.some((p) => posEq(p, pos));
            const isBuffSelected = buffSelectedSquares.some((p) => posEq(p, pos));

            const legalMoveHere = movesFromSelected.find((m) => posEq(m.to, pos));
            const isPremoveTarget = isPremoveTurn && premoveTargets.some((p) => posEq(p, pos));
            const isTargetSquare = !!legalMoveHere || isPremoveTarget;
            const isKingInCheckHere =
              piece?.type === 'k' && inCheck[piece.color];

            const showRankCoord = cScreenIdx === 0;
            const showFileCoord = rScreenIdx === boardRows - 1;
            const giftHere = giftBoxes.find((g) => g.r === r && g.c === c);
            const burnZoneHere = burningZones.find((z) => z.r === r && z.c === c);

            return (
              <div
                key={`${r}-${c}`}
                className={[
                  'square',
                  isLight ? 'light' : 'dark',
                  isLastMove ? 'last-move' : '',
                  isPremove ? 'premove-sq' : '',
                  pmHighlight?.isTo ? 'premove-to' : '',
                  isSelected ? 'selected' : '',
                  isRightMarked ? 'right-marked' : '',
                  isBuffTarget ? 'buff-target' : '',
                  isBuffSelected ? 'buff-selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => handleLeftClick(pos)}
                onMouseDown={(e) => handleMouseDown(e, pos)}
                onMouseUp={(e) => handleMouseUp(e, pos)}
              >
                {showRankCoord && <span className="coord-rank">{boardRows - r}</span>}
                {showFileCoord && <span className="coord-file">{FILES[c]}</span>}

                {isKingInCheckHere && <div className="check-glow" />}

                {/* Hero Burning 2x2 Zone */}
                {burnZoneHere && (
                  <div
                    className="burning-zone-overlay"
                    title={`Vùng lửa 2×2: mất 5 máu mỗi nước của cả 2 bên (còn ${burnZoneHere.pliesLeft} nước)`}
                  >
                    <span className="burning-zone-icon">🔥</span>
                  </div>
                )}

                {/* Event Gift Box Marker */}
                {giftHere && (
                  <div
                    className={`gift-box-marker ${giftHere.tier}`}
                    title={
                      giftHere.tier === 'hero'
                        ? 'Hộp quà Anh Hùng! Giữ 4 hộp còn sống để hi sinh và triệu hồi Anh Hùng (giữ hộp: -2 máu khi đi, -1 khi đứng yên)'
                        : giftHere.tier === 'ultimate'
                        ? 'Hộp quà Tối thượng (ăn vào nhận ngẫu nhiên 1 Buff Tối thượng!)'
                        : 'Hộp quà Trung cấp (ăn vào được chọn 1 Buff Trung cấp!)'
                    }
                  >
                    <span className="gift-box-emoji">🎁</span>
                    <span className="gift-box-label">
                      {giftHere.tier === 'hero'
                        ? 'Anh Hùng'
                        : giftHere.tier === 'ultimate'
                        ? 'Tối thượng'
                        : 'Trung cấp'}
                    </span>
                  </div>
                )}

                {/* Meteor Rain uses full UltimateVFXOverlay meteor animation */}

                {/* Permanent Celestial Judgment cracked-earth mark */}
                {sanctifiedSquares?.some((sq) => sq.r === r && sq.c === c) && (
                  <svg
                    viewBox="0 0 100 100"
                    className="vfx-target-svg"
                    style={{ zIndex: 8, padding: 0 }}
                  >
                    <rect x="2" y="2" width="96" height="96" fill="rgba(28, 25, 23, 0.34)" />
                    <path
                      d="M50 50 L18 14 M50 50 L84 18 M50 50 L14 78 M50 50 L86 82 M50 50 L50 6 M50 50 L92 52"
                      stroke="#1c1917"
                      strokeWidth="5"
                      strokeLinecap="round"
                      fill="none"
                    />
                    <path
                      d="M50 50 L18 14 M50 50 L84 18 M50 50 L14 78 M50 50 L86 82 M50 50 L50 6 M50 50 L92 52"
                      stroke="#f59e0b"
                      strokeWidth="2"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.9"
                    />
                    <circle cx="50" cy="50" r="10" fill="#1c1917" stroke="#fbbf24" strokeWidth="2" />
                  </svg>
                )}

                {/* Custom Ultimate Buff Targeting Visuals */}
                {activeBuffId === 'instant_promote' &&
                  ((activeBuffStep === 1 && isBuffTarget) ||
                    (activeBuffStep !== undefined && activeBuffStep > 1 && posEq(buffSelectedSquares[0], pos))) && (
                    <svg
                      viewBox="0 0 100 100"
                      className="vfx-target-svg vfx-target-magic-circle"
                    >
                      <circle cx="50" cy="50" r="44" fill="rgba(251,191,36,0.14)" stroke="#fbbf24" strokeWidth="3" strokeDasharray="8 5" />
                      <circle cx="50" cy="50" r="34" fill="none" stroke="#fde68a" strokeWidth="1.5" />
                      <polygon points="50,10 84,70 16,70" fill="none" stroke="#fbbf24" strokeWidth="1.5" opacity="0.8" />
                    </svg>
                  )}

                {activeBuffId === 'instant_promote' &&
                  activeBuffStep !== undefined &&
                  activeBuffStep > 1 &&
                  isBuffTarget && (
                    <svg
                      viewBox="0 0 100 100"
                      className="vfx-target-svg"
                    >
                      <circle cx="50" cy="50" r="42" fill="rgba(239,68,68,0.2)" stroke="#ef4444" strokeWidth="2.5" strokeDasharray="6 4" />
                      <path d="M26 26 L74 74 M74 26 L26 74" stroke="#f87171" strokeWidth="5" strokeLinecap="round" opacity="0.85" />
                    </svg>
                  )}

                {activeBuffId === 'instant_promote' &&
                  activeBuffStep !== undefined &&
                  activeBuffStep > 1 &&
                  isBuffSelected &&
                  !posEq(buffSelectedSquares[0], pos) && (
                    <svg
                      viewBox="0 0 100 100"
                      className="vfx-stamped-svg"
                    >
                      <circle cx="50" cy="50" r="42" fill="rgba(185,28,28,0.28)" stroke="#ef4444" strokeWidth="3" />
                      <path d="M22 22 L78 78 M78 22 L22 78" stroke="#ef4444" strokeWidth="8" strokeLinecap="round" />
                      <path d="M22 22 L78 78 M78 22 L22 78" stroke="#fecaca" strokeWidth="2.5" strokeLinecap="round" />
                    </svg>
                  )}

                {activeBuffId === 'meteor_strike' && isBuffTarget && (
                  <svg
                    viewBox="0 0 100 100"
                    className="vfx-target-svg vfx-target-magic-circle"
                  >
                    <circle cx="50" cy="50" r="42" fill="rgba(249,115,22,0.2)" stroke="#f97316" strokeWidth="3" strokeDasharray="7 5" />
                    <path d="M50 8 L50 24 M50 76 L50 92 M8 50 L24 50 M76 50 L92 50" stroke="#fdba74" strokeWidth="3" strokeLinecap="round" />
                  </svg>
                )}

                {isTargetSquare && !piece && (
                  <div className={`legal-dot ${legalMoveHere?.buffTag ? 'buff-move' : ''}`} />
                )}
                {isTargetSquare && piece && (
                  <div className={`legal-ring ${legalMoveHere?.buffTag ? 'buff-move' : ''}`} />
                )}

                {piece && (
                  <div
                    className="piece-container"
                    style={{
                      opacity: dragState && posEq(dragState.from, pos) ? 0.15 : 1,
                      touchAction: 'none',
                      cursor:
                        !isReviewMode &&
                        (piece.color === turn || (allowPremoveSelection && premoveColor === piece.color))
                          ? 'grab'
                          : 'pointer',
                    }}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || isReviewMode || activeBuffId) return;
                      const canPick =
                        piece.color === turn ||
                        (allowPremoveSelection && premoveColor === piece.color);
                      if (!canPick) return;
                      const rect = boardRef.current?.getBoundingClientRect();
                      const sqSize = rect ? rect.width / boardCols : 68;
                      setRightMarked([]);
                      setArrows([]);
                      onSquareClick(pos);
                      setDragState({
                        from: pos,
                        piece,
                        x: e.clientX,
                        y: e.clientY,
                        squareSize: sqSize,
                      });
                    }}
                  >
                    <ChessPieceSvg
                      type={piece.type}
                      color={piece.color}
                      fusionTypes={piece.fusionTypes}
                      fusionBishopColors={piece.fusionBishopColors}
                      isHero={piece.isHero}
                      heroElement={piece.heroElement}
                    />
                    {piece.hp !== undefined && piece.maxHp !== undefined && (
                      <div
                        className={`piece-hp-bar${piece.isHero ? ' hero-hp' : ''}`}
                        title={`Máu: ${piece.hp}/${piece.maxHp}${piece.isHero ? ` • Năng lượng: ${piece.heroEnergy ?? 0}/${piece.heroMaxEnergy ?? 100}` : ''}`}
                      >
                        <div
                          className="piece-hp-fill"
                          style={{
                            width: `${Math.max(0, Math.min(100, (piece.hp / piece.maxHp) * 100))}%`,
                          }}
                        />
                        <span className="piece-hp-text">{piece.hp}</span>
                      </div>
                    )}
                    {piece.isHero && (
                      <div
                        className="hero-energy-pill"
                        title={`Năng lượng Anh Hùng: ${piece.heroEnergy ?? 0}/${piece.heroMaxEnergy ?? 100} (+5 mỗi lượt)`}
                      >
                        ⚡{piece.heroEnergy ?? 0}
                      </div>
                    )}
                    {(piece.heroGiftsHeld ?? 0) > 0 && (
                      <span
                        className="hero-gift-held-badge"
                        title={`Đang giữ ${piece.heroGiftsHeld} Hộp Quà Anh Hùng (-2 máu khi đi, -1 khi đứng yên)`}
                      >
                        🎁{(piece.heroGiftsHeld ?? 0) > 1 ? piece.heroGiftsHeld : ''}
                      </span>
                    )}
                    {(piece.burnPliesLeft ?? 0) > 0 && (
                      <span
                        className="hero-burn-badge"
                        title={`Bị Hỏa Ám: mất 5 máu mỗi nước của cả 2 bên (còn ${piece.burnPliesLeft} nước)`}
                      >
                        🔥{piece.burnPliesLeft}
                      </span>
                    )}
                    {piece.fusionTypes && piece.fusionTypes.length > 1 && (() => {
                      const label = piece.fusionTypes.map((t) => PIECE_NAMES_VI[t]).join(' + ');
                      const bishopNote = piece.fusionBishopColors?.length
                        ? ` (đi chéo trên ô ${piece.fusionBishopColors.map((c) => (c === 'light' ? 'trắng' : 'đen')).join('/')})`
                        : '';
                      const knownKeys = ['q+n', 'r+b', 'r+n', 'r+p', 'b+n', 'b+p', 'n+p'];
                      const sortedKey = Array.from(new Set(piece.fusionTypes))
                        .sort((a, b) => ['q', 'r', 'b', 'n', 'p', 'k'].indexOf(a) - ['q', 'r', 'b', 'n', 'p', 'k'].indexOf(b))
                        .join('+');
                      if (knownKeys.includes(sortedKey)) {
                        return (
                          <span
                            className="fused-piece-badge"
                            style={{ width: 15, height: 15, fontSize: 8 }}
                            title={`Dung hợp: ${label}${bishopNote} • Không nhập thành / phong cấp`}
                          >
                            🧬
                          </span>
                        );
                      }
                      const secondary = piece.fusionTypes.find((t) => t !== piece.type);
                      return (
                        <span
                          className="fused-piece-badge"
                          title={`Dung hợp: ${label}${bishopNote} • Không nhập thành / phong cấp`}
                        >
                          {secondary ? (
                            <span className="fused-mini-svg">
                              <ChessPieceSvg type={secondary} color={piece.color} />
                            </span>
                          ) : '🧬'}
                        </span>
                      );
                    })()}
                    {pmHighlight?.isTo &&
                      premoves.length > 1 &&
                      pmHighlight.steps.length > 0 && (
                        <span
                          className="premove-order-badge"
                          title={`Thứ tự premove #${pmHighlight.steps[pmHighlight.steps.length - 1]}`}
                        >
                          {pmHighlight.steps[pmHighlight.steps.length - 1]}
                        </span>
                      )}
                    {piece.canRetreat ? (
                      <span
                        title="Tốt Lùi Bước (vĩnh viễn)"
                        style={{
                          position: 'absolute',
                          bottom: 2,
                          left: 2,
                          fontSize: 11,
                          lineHeight: 1,
                          background: 'rgba(20, 20, 20, 0.78)',
                          borderRadius: 4,
                          padding: '1px 2px',
                          pointerEvents: 'none',
                        }}
                      >
                        ↩️
                      </span>
                    ) : null}
                    {piece.frozenForTurns && piece.frozenForTurns > 0 ? (
                      <span className="frozen-badge" title="Đang bị đóng băng">
                        ❄️
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Right-click Arrows Overlay */}
      {arrows.length > 0 && (
        <svg
          viewBox={`0 0 ${boardCols * 12.5} ${boardRows * 12.5}`}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: 15,
          }}
        >
          <defs>
            <marker
              id="chess-arrow-head"
              markerWidth="4"
              markerHeight="4"
              refX="2.3"
              refY="2"
              orient="auto"
            >
              <polygon points="0 0, 4 2, 0 4" fill="rgba(255, 170, 0, 0.85)" />
            </marker>
          </defs>
          {arrows.map((a, idx) => {
            const p1 = toScreenCoords(a.from);
            const p2 = toScreenCoords(a.to);
            return (
              <line
                key={idx}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="rgba(255, 170, 0, 0.85)"
                strokeWidth="1.9"
                strokeLinecap="round"
                markerEnd="url(#chess-arrow-head)"
              />
            );
          })}
        </svg>
      )}

      {/* Queen Frenzy 3x3 Square Lightning Aura following each Queen */}
      {queenFrenzyColors &&
        board.flatMap((row, r) =>
          row.map((p, c) => {
            if (!p || p.type !== 'q' || !queenFrenzyColors[p.color]) return null;
            const col = flipped ? boardCols - 1 - c : c;
            const rowIdx = flipped ? boardRows - 1 - r : r;
            const isReady = hasQueenFrenzySupport(board, { r, c }, p.color);
            return (
              <div
                key={`frenzy-${p.color}-${r}-${c}`}
                className={`vfx-frenzy-3x3-follow ${isReady ? 'ready' : 'dim'}`}
                style={{
                  left: `${(col + 0.5) * (100 / boardCols)}%`,
                  top: `${(rowIdx + 0.5) * (100 / boardRows)}%`,
                  width: `${300 / boardCols}%`,
                  height: `${300 / boardRows}%`,
                }}
              >
                <svg viewBox="0 0 120 120" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                  <rect
                    x="3"
                    y="3"
                    width="114"
                    height="114"
                    rx="6"
                    fill="rgba(244, 63, 94, 0.06)"
                    stroke="#f43f5e"
                    strokeWidth="2.5"
                    strokeDasharray="12 6 4 6"
                    className="vfx-lightning-rect"
                    style={{ filter: 'drop-shadow(0 0 6px #f43f5e)' }}
                  />
                  <rect
                    x="7"
                    y="7"
                    width="106"
                    height="106"
                    rx="4"
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="1.2"
                    strokeDasharray="8 10"
                    className="vfx-lightning-rect"
                  />
                </svg>
              </div>
            );
          })
        )}

      {/* Knight Aura (3x3 Purple), Pawn Guard (3x3 Emerald), Rook Snipe (Cyan link), Pawn Rally (Amber link) */}
      {ownedBuffIds && (() => {
        const hasKnightAura = (col: Color) => ownedBuffIds[col].includes('knight_aura');
        const hasPawnGuard = (col: Color) => ownedBuffIds[col].includes('pawn_guard');
        const hasRookSnipe = (col: Color) => ownedBuffIds[col].includes('rook_snipe');
        const hasPawnRally = (col: Color) => ownedBuffIds[col].includes('pawn_rally');

        const auras: React.ReactNode[] = [];
        const links: React.ReactNode[] = [];

        const rooksByColor: Record<Color, Pos[]> = { w: [], b: [] };

        for (let r = 0; r < boardRows; r++) {
          for (let c = 0; c < boardCols; c++) {
            const p = board[r][c];
            if (!p) continue;
            const col = flipped ? boardCols - 1 - c : c;
            const rowIdx = flipped ? boardRows - 1 - r : r;

            // Knight Aura 3x3 (Purple)
            if (p.type === 'n' && hasKnightAura(p.color)) {
              let hasEnemyInside = false;
              for (let dr = -1; dr <= 1 && !hasEnemyInside; dr++) {
                for (let dc = -1; dc <= 1 && !hasEnemyInside; dc++) {
                  if (dr === 0 && dc === 0) continue;
                  const nr = r + dr;
                  const nc = c + dc;
                  if (nr >= 0 && nr < boardRows && nc >= 0 && nc < boardCols) {
                    const adj = board[nr][nc];
                    if (adj && adj.color !== p.color) hasEnemyInside = true;
                  }
                }
              }
              auras.push(
                <div
                  key={`kaura-${p.color}-${r}-${c}`}
                  className={`vfx-frenzy-3x3-follow ${hasEnemyInside ? 'ready' : 'dim'}`}
                  style={{
                    left: `${(col + 0.5) * (100 / boardCols)}%`,
                    top: `${(rowIdx + 0.5) * (100 / boardRows)}%`,
                    width: `${300 / boardCols}%`,
                    height: `${300 / boardRows}%`,
                  }}
                >
                  <svg viewBox="0 0 120 120" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                    <rect
                      x="4"
                      y="4"
                      width="112"
                      height="112"
                      rx="8"
                      fill="rgba(168, 85, 247, 0.06)"
                      stroke="#a855f7"
                      strokeWidth="2.5"
                      strokeDasharray="10 6"
                      className="vfx-lightning-rect"
                      style={{ filter: 'drop-shadow(0 0 6px #a855f7)' }}
                    />
                  </svg>
                </div>
              );
            }

            // Pawn Guard 3x3 around King (Emerald)
            if (p.type === 'k' && hasPawnGuard(p.color)) {
              let hasPawnInside = false;
              for (let dr = -1; dr <= 1 && !hasPawnInside; dr++) {
                for (let dc = -1; dc <= 1 && !hasPawnInside; dc++) {
                  if (dr === 0 && dc === 0) continue;
                  const nr = r + dr;
                  const nc = c + dc;
                  if (nr >= 0 && nr < boardRows && nc >= 0 && nc < boardCols) {
                    const adj = board[nr][nc];
                    if (adj && adj.color === p.color && adj.type === 'p') hasPawnInside = true;
                  }
                }
              }
              auras.push(
                <div
                  key={`pguard-${p.color}-${r}-${c}`}
                  className={`vfx-frenzy-3x3-follow ${hasPawnInside ? 'ready' : 'dim'}`}
                  style={{
                    left: `${(col + 0.5) * (100 / boardCols)}%`,
                    top: `${(rowIdx + 0.5) * (100 / boardRows)}%`,
                    width: `${300 / boardCols}%`,
                    height: `${300 / boardRows}%`,
                  }}
                >
                  <svg viewBox="0 0 120 120" style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                    <rect
                      x="5"
                      y="5"
                      width="110"
                      height="110"
                      rx="10"
                      fill="rgba(16, 185, 129, 0.06)"
                      stroke="#10b981"
                      strokeWidth="2.5"
                      strokeDasharray="8 6"
                      className="vfx-lightning-rect"
                      style={{ filter: 'drop-shadow(0 0 6px #10b981)' }}
                    />
                  </svg>
                </div>
              );
            }

            // Collect Rooks for Rook Snipe link
            if (p.type === 'r' && hasRookSnipe(p.color)) {
              rooksByColor[p.color].push({ r, c });
            }

            // Pawn Rally link between horizontally adjacent allied Pawns (Amber)
            if (p.type === 'p' && hasPawnRally(p.color) && c + 1 < boardCols) {
              const rightP = board[r][c + 1];
              if (rightP && rightP.color === p.color && rightP.type === 'p') {
                const c2 = flipped ? boardCols - 1 - (c + 1) : c + 1;
                links.push(
                  <g key={`prally-${p.color}-${r}-${c}`}>
                    <line
                      x1={(col + 0.5) * 12.5}
                      y1={(rowIdx + 0.5) * 12.5}
                      x2={(c2 + 0.5) * 12.5}
                      y2={(rowIdx + 0.5) * 12.5}
                      stroke="rgba(245, 158, 11, 0.35)"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                    <line
                      x1={(col + 0.5) * 12.5}
                      y1={(rowIdx + 0.5) * 12.5}
                      x2={(c2 + 0.5) * 12.5}
                      y2={(rowIdx + 0.5) * 12.5}
                      stroke="#fbbf24"
                      strokeWidth="1.2"
                      strokeDasharray="4 2"
                      className="vfx-tether-line"
                    />
                    <circle cx={(col + 0.5) * 12.5} cy={(rowIdx + 0.5) * 12.5} r="4.2" fill="none" stroke="#f59e0b" strokeWidth="0.9" opacity="0.85" />
                    <circle cx={(c2 + 0.5) * 12.5} cy={(rowIdx + 0.5) * 12.5} r="4.2" fill="none" stroke="#f59e0b" strokeWidth="0.9" opacity="0.85" />
                  </g>
                );
              }
            }
          }
        }

        // Rook Snipe connected Rooks (Cyan)
        (['w', 'b'] as Color[]).forEach((side) => {
          const rks = rooksByColor[side];
          for (let i = 0; i < rks.length; i++) {
            for (let j = i + 1; j < rks.length; j++) {
              const a = rks[i];
              const b = rks[j];
              if (a.r !== b.r && a.c !== b.c) continue;
              const dr = Math.sign(b.r - a.r);
              const dc = Math.sign(b.c - a.c);
              let nr = a.r + dr;
              let nc = a.c + dc;
              let clear = true;
              while (nr !== b.r || nc !== b.c) {
                if (board[nr][nc]) {
                  clear = false;
                  break;
                }
                nr += dr;
                nc += dc;
              }
              if (clear) {
                const ax = ((flipped ? boardCols - 1 - a.c : a.c) + 0.5) * 12.5;
                const ay = ((flipped ? boardRows - 1 - a.r : a.r) + 0.5) * 12.5;
                const bx = ((flipped ? boardCols - 1 - b.c : b.c) + 0.5) * 12.5;
                const by = ((flipped ? boardRows - 1 - b.r : b.r) + 0.5) * 12.5;
                links.push(
                  <g key={`rsnipe-${side}-${i}-${j}`}>
                    <line
                      x1={ax}
                      y1={ay}
                      x2={bx}
                      y2={by}
                      stroke="rgba(6, 182, 212, 0.35)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                    <line
                      x1={ax}
                      y1={ay}
                      x2={bx}
                      y2={by}
                      stroke="#22d3ee"
                      strokeWidth="1.35"
                      strokeDasharray="5 3"
                      className="vfx-tether-line"
                    />
                    <circle cx={ax} cy={ay} r="4.8" fill="none" stroke="#06b6d4" strokeWidth="1" opacity="0.9" />
                    <circle cx={bx} cy={by} r="4.8" fill="none" stroke="#06b6d4" strokeWidth="1" opacity="0.9" />
                  </g>
                );
              }
            }
          }
        });

        return (
          <>
            {auras}
            {links.length > 0 && (
              <svg
                viewBox={`0 0 ${boardCols * 12.5} ${boardRows * 12.5}`}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 13 }}
              >
                {links}
              </svg>
            )}
          </>
        );
      })()}

      {/* Ultimate Skill Time-Freeze VFX Overlay */}
      {activeUltimateAnim && (
        <UltimateVFXOverlay
          event={activeUltimateAnim}
          flipped={flipped}
          boardSize={boardSize}
          boardRows={boardRows}
          boardCols={boardCols}
        />
      )}

      {/* Floating enlarged dragged piece */}
      {dragState && (
        <div
          style={{
            position: 'fixed',
            left: dragState.x,
            top: dragState.y,
            width: dragState.squareSize,
            height: dragState.squareSize,
            transform: 'translate(-50%, -50%) scale(1.26)',
            pointerEvents: 'none',
            zIndex: 100,
            filter: 'drop-shadow(0 12px 20px rgba(0, 0, 0, 0.48))',
            transition: 'transform 0.08s ease-out',
          }}
        >
          <ChessPieceSvg
            type={dragState.piece.type}
            color={dragState.piece.color}
            fusionTypes={dragState.piece.fusionTypes}
            fusionBishopColors={dragState.piece.fusionBishopColors}
            isHero={dragState.piece.isHero}
            heroElement={dragState.piece.heroElement}
          />
        </div>
      )}

      {/* Promotion Picker */}
      {pendingPromotion && (
        <div className="promo-overlay">
          <div
            className="promo-picker"
            style={{
              left: `${(flipped ? boardCols - 1 - pendingPromotion.to.c : pendingPromotion.to.c) * (100 / boardCols)}%`,
              top:
                (flipped ? boardRows - 1 - pendingPromotion.to.r : pendingPromotion.to.r) === 0
                  ? '0%'
                  : '50%',
            }}
          >
            {promoChoices.map((pt) => (
              <button
                key={pt}
                className="promo-option"
                onClick={() => onSelectPromotion(pt)}
              >
                <ChessPieceSvg type={pt} color={pendingPromotion.color} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
