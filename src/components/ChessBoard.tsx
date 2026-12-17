import React, { useEffect, useRef, useState } from 'react';
import type { Board, BuffId, Color, Move, Piece, PieceType, Pos, UltimateAnimEvent } from '../engine/types';
import { hasQueenFrenzySupport } from '../engine/chessEngine';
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
  isReviewMode: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function posEq(a: Pos | null | undefined, b: Pos | null | undefined): boolean {
  return !!a && !!b && a.r === b.r && a.c === b.c;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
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
  isReviewMode,
}) => {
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

  useEffect(() => {
    if (!dragState) return;
    const handleMove = (e: PointerEvent) => {
      setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
    };
    const handleUp = (e: PointerEvent) => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (rect && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
        const colIdx = Math.min(7, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * 8)));
        const rowIdx = Math.min(7, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * 8)));
        const to: Pos = {
          r: flipped ? 7 - rowIdx : rowIdx,
          c: flipped ? 7 - colIdx : colIdx,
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
  }, [dragState, flipped, onPieceDrop]);

  const displayRows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const displayCols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const movesFromSelected = selectedSquare
    ? legalMoves.filter((m) => posEq(m.from, selectedSquare))
    : [];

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
    const colIdx = flipped ? 7 - pos.c : pos.c;
    const rowIdx = flipped ? 7 - pos.r : pos.r;
    return {
      x: colIdx * 12.5 + 6.25,
      y: rowIdx * 12.5 + 6.25,
    };
  };

  const promoChoices: PieceType[] = ['q', 'r', 'b', 'n'];

  return (
    <div
      className={`board-wrapper${
        activeUltimateAnim?.type === 'meteor_strike'
          ? ' vfx-shake-heavy'
          : activeUltimateAnim?.type === 'celestial_judgment'
            ? ' vfx-shake'
            : ''
      }`}
      onContextMenu={handleContextMenu}
    >
      <div ref={boardRef} className="board-grid">
        {displayRows.map((r, rScreenIdx) =>
          displayCols.map((c, cScreenIdx) => {
            const pos = { r, c };
            const isLight = (r + c) % 2 === 0;
            const piece = board[r][c];
            const isLastMove =
              lastMove && (posEq(lastMove.from, pos) || posEq(lastMove.to, pos));
            const isSelected = posEq(selectedSquare, pos);
            const isRightMarked = rightMarked.includes(`${r},${c}`);
            const isBuffTarget = buffTargetSquares.some((p) => posEq(p, pos));
            const isBuffSelected = buffSelectedSquares.some((p) => posEq(p, pos));

            const legalMoveHere = movesFromSelected.find((m) => posEq(m.to, pos));
            const isKingInCheckHere =
              piece?.type === 'k' && inCheck[piece.color];

            const showRankCoord = cScreenIdx === 0;
            const showFileCoord = rScreenIdx === 7;

            return (
              <div
                key={`${r}-${c}`}
                className={[
                  'square',
                  isLight ? 'light' : 'dark',
                  isLastMove ? 'last-move' : '',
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
                {showRankCoord && <span className="coord-rank">{8 - r}</span>}
                {showFileCoord && <span className="coord-file">{FILES[c]}</span>}

                {isKingInCheckHere && <div className="check-glow" />}

                {/* Permanent Celestial Judgment 3D shattered-earth mark */}
                {sanctifiedSquares?.some((sq) => sq.r === r && sq.c === c) && (
                  <svg
                    viewBox="0 0 200 200"
                    className="vfx-target-svg"
                    style={{ zIndex: 8, padding: 0, overflow: 'visible' }}
                  >
                    <defs>
                      <radialGradient id={`sanctScorch-${r}-${c}`} cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#09090b" stopOpacity="0.72" />
                        <stop offset="60%" stopColor="#18181b" stopOpacity="0.32" />
                        <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                      </radialGradient>
                      <linearGradient id={`sanctWallA-${r}-${c}`} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#52525b" />
                        <stop offset="55%" stopColor="#27272a" />
                        <stop offset="100%" stopColor="#09090b" />
                      </linearGradient>
                      <linearGradient id={`sanctWallB-${r}-${c}`} x1="100%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#3f3f46" />
                        <stop offset="50%" stopColor="#18181b" />
                        <stop offset="100%" stopColor="#050507" />
                      </linearGradient>
                      <radialGradient id={`sanctGlow-${r}-${c}`} cx="50%" cy="50%" r="50%">
                        <stop offset="0%" stopColor="#fde047" stopOpacity="0.75" />
                        <stop offset="45%" stopColor="#f59e0b" stopOpacity="0.45" />
                        <stop offset="100%" stopColor="#000000" stopOpacity="0" />
                      </radialGradient>
                    </defs>
                    <circle cx="100" cy="100" r="88" fill={`url(#sanctScorch-${r}-${c})`} />
                    {/* Sharp asymmetric jagged crack spikes */}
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
                    <path
                      d="M 58 26 L 38 14 M 28 38 L 10 26 M 12 72 L 4 86 L 22 92
                         M 26 148 L 12 162 M 166 186 L 178 194 M 188 54 L 196 42
                         M 158 14 L 172 6 L 144 38"
                      stroke="#18181b"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      fill="none"
                    />
                    {/* 3D faceted chasm walls */}
                    <polygon points="84,74 106,64 128,76 114,96 86,92" fill={`url(#sanctWallA-${r}-${c})`} />
                    <polygon points="128,76 144,96 132,126 114,96" fill={`url(#sanctWallB-${r}-${c})`} />
                    <polygon points="86,92 114,96 110,132 82,122" fill={`url(#sanctWallB-${r}-${c})`} />
                    <polygon points="114,96 132,126 110,132" fill="#050507" />
                    <path
                      d="M 84 74 L 106 64 L 128 76 L 144 96"
                      stroke="#a1a1aa"
                      strokeWidth="1.4"
                      fill="none"
                      opacity="0.75"
                    />
                    {/* Subtle sacred amber-gold energy deep inside the crack */}
                    <ellipse cx="106" cy="100" rx="22" ry="18" fill={`url(#sanctGlow-${r}-${c})`} />
                    <path
                      d="M 96 96 L 106 102 L 118 94 M 106 102 L 102 116"
                      stroke="#fef08a"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      fill="none"
                      opacity="0.9"
                    />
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

                {legalMoveHere && !piece && (
                  <div className={`legal-dot ${legalMoveHere.buffTag ? 'buff-move' : ''}`} />
                )}
                {legalMoveHere && piece && (
                  <div className={`legal-ring ${legalMoveHere.buffTag ? 'buff-move' : ''}`} />
                )}

                {piece && (
                  <div
                    className="piece-container"
                    style={{
                      opacity: dragState && posEq(dragState.from, pos) ? 0.15 : 1,
                      touchAction: 'none',
                      cursor: !isReviewMode && piece.color === turn ? 'grab' : 'pointer',
                    }}
                    onPointerDown={(e) => {
                      if (e.button !== 0 || isReviewMode || activeBuffId) return;
                      if (piece.color !== turn) return;
                      const rect = boardRef.current?.getBoundingClientRect();
                      const sqSize = rect ? rect.width / 8 : 68;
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
                    <ChessPieceSvg type={piece.type} color={piece.color} />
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
          viewBox="0 0 100 100"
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
            const col = flipped ? 7 - c : c;
            const rowIdx = flipped ? 7 - r : r;
            const isReady = hasQueenFrenzySupport(board, { r, c }, p.color);
            return (
              <div
                key={`frenzy-${p.color}-${r}-${c}`}
                className={`vfx-frenzy-3x3-follow ${isReady ? 'ready' : 'dim'}`}
                style={{
                  left: `${(col + 0.5) * 12.5}%`,
                  top: `${(rowIdx + 0.5) * 12.5}%`,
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

        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = board[r][c];
            if (!p) continue;
            const col = flipped ? 7 - c : c;
            const rowIdx = flipped ? 7 - r : r;

            // Knight Aura 3x3 (Purple)
            if (p.type === 'n' && hasKnightAura(p.color)) {
              let hasEnemyInside = false;
              for (let dr = -1; dr <= 1 && !hasEnemyInside; dr++) {
                for (let dc = -1; dc <= 1 && !hasEnemyInside; dc++) {
                  if (dr === 0 && dc === 0) continue;
                  const nr = r + dr;
                  const nc = c + dc;
                  if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                    const adj = board[nr][nc];
                    if (adj && adj.color !== p.color) hasEnemyInside = true;
                  }
                }
              }
              auras.push(
                <div
                  key={`kaura-${p.color}-${r}-${c}`}
                  className={`vfx-frenzy-3x3-follow ${hasEnemyInside ? 'ready' : 'dim'}`}
                  style={{ left: `${(col + 0.5) * 12.5}%`, top: `${(rowIdx + 0.5) * 12.5}%` }}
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
                  if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
                    const adj = board[nr][nc];
                    if (adj && adj.color === p.color && adj.type === 'p') hasPawnInside = true;
                  }
                }
              }
              auras.push(
                <div
                  key={`pguard-${p.color}-${r}-${c}`}
                  className={`vfx-frenzy-3x3-follow ${hasPawnInside ? 'ready' : 'dim'}`}
                  style={{ left: `${(col + 0.5) * 12.5}%`, top: `${(rowIdx + 0.5) * 12.5}%` }}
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
            if (p.type === 'p' && hasPawnRally(p.color) && c + 1 < 8) {
              const rightP = board[r][c + 1];
              if (rightP && rightP.color === p.color && rightP.type === 'p') {
                const c2 = flipped ? 7 - (c + 1) : c + 1;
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
                const ax = (flipped ? 7 - a.c : a.c) + 0.5;
                const ay = (flipped ? 7 - a.r : a.r) + 0.5;
                const bx = (flipped ? 7 - b.c : b.c) + 0.5;
                const by = (flipped ? 7 - b.r : b.r) + 0.5;
                links.push(
                  <g key={`rsnipe-${side}-${i}-${j}`}>
                    <line
                      x1={ax * 12.5}
                      y1={ay * 12.5}
                      x2={bx * 12.5}
                      y2={by * 12.5}
                      stroke="rgba(6, 182, 212, 0.35)"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                    <line
                      x1={ax * 12.5}
                      y1={ay * 12.5}
                      x2={bx * 12.5}
                      y2={by * 12.5}
                      stroke="#22d3ee"
                      strokeWidth="1.35"
                      strokeDasharray="5 3"
                      className="vfx-tether-line"
                    />
                    <circle cx={ax * 12.5} cy={ay * 12.5} r="4.8" fill="none" stroke="#06b6d4" strokeWidth="1" opacity="0.9" />
                    <circle cx={bx * 12.5} cy={by * 12.5} r="4.8" fill="none" stroke="#06b6d4" strokeWidth="1" opacity="0.9" />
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
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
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
        <UltimateVFXOverlay event={activeUltimateAnim} flipped={flipped} />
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
          <ChessPieceSvg type={dragState.piece.type} color={dragState.piece.color} />
        </div>
      )}

      {/* Promotion Picker */}
      {pendingPromotion && (
        <div className="promo-overlay">
          <div
            className="promo-picker"
            style={{
              left: `${(flipped ? 7 - pendingPromotion.to.c : pendingPromotion.to.c) * 12.5}%`,
              top:
                (flipped ? 7 - pendingPromotion.to.r : pendingPromotion.to.r) === 0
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
};
