import React, { useRef, useState } from 'react';
import type { Board, Color, Move, PieceType, Pos } from '../engine/types';
import { ChessPieceSvg } from './ChessPieces';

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
  isReviewMode: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function posEq(a: Pos | null | undefined, b: Pos | null | undefined): boolean {
  return !!a && !!b && a.r === b.r && a.c === b.c;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  board,
  flipped,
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
  isReviewMode,
}) => {
  const [rightMarked, setRightMarked] = useState<string[]>([]);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const rightDragStart = useRef<Pos | null>(null);
  const dragFrom = useRef<Pos | null>(null);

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
    <div className="board-wrapper" onContextMenu={handleContextMenu}>
      <div className="board-grid">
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
                onDragOver={(e) => {
                  if (!isReviewMode) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (isReviewMode) return;
                  if (dragFrom.current) {
                    onPieceDrop(dragFrom.current, pos);
                    dragFrom.current = null;
                  }
                }}
              >
                {showRankCoord && <span className="coord-rank">{8 - r}</span>}
                {showFileCoord && <span className="coord-file">{FILES[c]}</span>}

                {isKingInCheckHere && <div className="check-glow" />}

                {legalMoveHere && !piece && (
                  <div className={`legal-dot ${legalMoveHere.buffTag ? 'buff-move' : ''}`} />
                )}
                {legalMoveHere && piece && (
                  <div className={`legal-ring ${legalMoveHere.buffTag ? 'buff-move' : ''}`} />
                )}

                {piece && (
                  <div
                    className="piece-container"
                    draggable={!isReviewMode}
                    onDragStart={(e) => {
                      if (isReviewMode) return;
                      dragFrom.current = pos;
                      e.dataTransfer.effectAllowed = 'move';
                      onSquareClick(pos);
                    }}
                    onDragEnd={() => {
                      dragFrom.current = null;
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
