import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeSavedMatch,
  CLASSIFICATION_META,
  classifyMove,
  cpToWinPercent,
  fenToBoard,
  formatEvalScore,
  hasBothKingsInFen,
  posToUci,
  uciToMovePos,
  uciToSimpleSan,
  type GameReviewSummary,
  type MoveClassification,
} from '../engine/analysisEngine';
import { STANDARD_GAME_SETTINGS } from '../engine/buffs';
import { createInitialState, executeMove, getLegalMovesForGame } from '../engine/chessEngine';
import { stateToFen, stockfishClient, type StockfishEvalLine } from '../engine/stockfishWorker';
import type { Color, GameState, Pos } from '../engine/types';
import { INITIAL_STANDARD_FEN, type SavedMatch } from '../utils/matchHistory';
import { ChessPieceSvg } from './ChessPieces';
import { EvalBar } from './EvalBar';

interface AnalysisViewProps {
  reviewMatch: SavedMatch | null;
  showEvalBar: boolean;
  showBestMoveArrow: boolean;
  onBackToPlay: () => void;
  onOpenHistory: () => void;
  onStartSelfAnalysis: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const SUMMARY_ORDER: MoveClassification[] = [
  'great',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

function posEq(a: Pos | null | undefined, b: Pos | null | undefined): boolean {
  return !!a && !!b && a.r === b.r && a.c === b.c;
}

function squareCenter(pos: Pos, flipped: boolean): { x: number; y: number } {
  const col = flipped ? 7 - pos.c : pos.c;
  const row = flipped ? 7 - pos.r : pos.r;
  return { x: col * 12.5 + 6.25, y: row * 12.5 + 6.25 };
}

interface SelfStep {
  state: GameState;
  fen: string;
  san: string;
  from: Pos;
  to: Pos;
  mover: Color;
  classification: MoveClassification | null;
  winLoss: number;
  bestMoveUci: string | null;
  secondBestWinWhite: number | null;
  evalCp: number | null;
  evalMate: number | null;
}

const standardInitialState = () =>
  createInitialState({ ...STANDARD_GAME_SETTINGS, mode: 'standard' });

export const AnalysisView: React.FC<AnalysisViewProps> = ({
  reviewMatch,
  showEvalBar,
  showBestMoveArrow,
  onBackToPlay,
  onOpenHistory,
  onStartSelfAnalysis,
}) => {
  const isReview = !!reviewMatch;
  const [flipped, setFlipped] = useState(false);

  // ===== GAME REVIEW STATE =====
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [reviewSummary, setReviewSummary] = useState<GameReviewSummary | null>(null);
  const [reviewPly, setReviewPly] = useState<number>(-1); // -1 = initial position
  const reviewCancelRef = useRef(false);

  // Run Game Review when reviewMatch changes
  useEffect(() => {
    if (!reviewMatch) {
      setReviewSummary(null);
      setReviewLoading(false);
      setReviewPly(-1);
      return;
    }

    reviewCancelRef.current = false;
    setReviewLoading(true);
    setReviewSummary(null);
    setReviewPly(-1);
    setReviewProgress({ done: 0, total: reviewMatch.moves.length });

    void analyzeSavedMatch(reviewMatch, {
      depth: 10,
      moveTimeMs: 220,
      onProgress: (done, total) => {
        if (!reviewCancelRef.current) setReviewProgress({ done, total });
      },
      shouldCancel: () => reviewCancelRef.current,
    }).then((summary) => {
      if (reviewCancelRef.current) return;
      setReviewSummary(summary);
      setReviewLoading(false);
      if (summary && summary.plies.length > 0) {
        setReviewPly(0);
      }
    });

    return () => {
      reviewCancelRef.current = true;
      stockfishClient.stop();
    };
  }, [reviewMatch]);

  const rerunReview = () => {
    if (!reviewMatch) return;
    reviewCancelRef.current = false;
    setReviewLoading(true);
    setReviewSummary(null);
    setReviewProgress({ done: 0, total: reviewMatch.moves.length });
    void analyzeSavedMatch(reviewMatch, {
      depth: 12,
      moveTimeMs: 380,
      onProgress: (done, total) => {
        if (!reviewCancelRef.current) setReviewProgress({ done, total });
      },
      shouldCancel: () => reviewCancelRef.current,
    }).then((summary) => {
      if (reviewCancelRef.current) return;
      setReviewSummary(summary);
      setReviewLoading(false);
    });
  };

  // ===== SELF-ANALYSIS STATE =====
  const [selfBaseState, setSelfBaseState] = useState<GameState>(() => standardInitialState());
  const [selfSteps, setSelfSteps] = useState<SelfStep[]>([]);
  const [selfSelected, setSelfSelected] = useState<Pos | null>(null);
  const [liveEval, setLiveEval] = useState<{
    cp: number | null;
    mate: number | null;
    depth: number;
    lines: StockfishEvalLine[];
    bestMove: string | null;
    loading: boolean;
  }>({ cp: 0, mate: null, depth: 0, lines: [], bestMove: null, loading: false });
  const lastLiveEvalRef = useRef<{
    fen: string;
    cp: number | null;
    mate: number | null;
    lines: StockfishEvalLine[];
    bestMove: string | null;
  } | null>(null);

  const currentSelfState = useMemo(() => {
    if (selfSteps.length === 0) return selfBaseState;
    return selfSteps[selfSteps.length - 1].state;
  }, [selfBaseState, selfSteps]);

  const currentSelfFen = useMemo(() => {
    return stateToFen(currentSelfState) ?? INITIAL_STANDARD_FEN;
  }, [currentSelfState]);

  const currentSelfLegalMoves = useMemo(
    () => (isReview ? [] : getLegalMovesForGame(currentSelfState)),
    [isReview, currentSelfState]
  );

  // Run live Stockfish evaluation in Self-Analysis mode
  useEffect(() => {
    if (isReview) return;
    if (!hasBothKingsInFen(currentSelfFen)) {
      setLiveEval({ cp: null, mate: null, depth: 0, lines: [], bestMove: null, loading: false });
      return;
    }

    let cancelled = false;
    setLiveEval((prev) => ({ ...prev, loading: true }));

    const timer = setTimeout(async () => {
      const res = await stockfishClient.analyzePosition(currentSelfFen, {
        depth: 13,
        moveTimeMs: 450,
        multiPv: 3,
      });
      if (cancelled) return;
      const top = res?.lines[0];
      const nextBest = res?.bestMove || top?.uci || null;
      const nextData = {
        cp: top?.cp ?? null,
        mate: top?.mate ?? null,
        depth: res?.depth ?? 0,
        lines: res?.lines ?? [],
        bestMove: nextBest,
        loading: false,
      };
      lastLiveEvalRef.current = {
        fen: currentSelfFen,
        cp: nextData.cp,
        mate: nextData.mate,
        lines: nextData.lines,
        bestMove: nextBest,
      };
      setLiveEval(nextData);

      // Update classification of the last move made if we have its pre-move eval cached
      setSelfSteps((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1];
        if (last.fen !== currentSelfFen || last.classification !== null) return prev;
        const prevEval = last.evalCp;
        if (prevEval === null && last.evalMate === null) return prev;

        const bestWinWhite = cpToWinPercent(last.evalCp, last.evalMate);
        const afterWinWhite = cpToWinPercent(nextData.cp, nextData.mate);
        const prevMove = prev.length >= 2 ? prev[prev.length - 2] : null;
        const prevWasBlunder =
          prevMove?.classification === 'blunder' || prevMove?.classification === 'mistake';
        const { classification, winLoss } = classifyMove({
          mover: last.mover,
          playedUci: posToUci(last.from, last.to),
          bestUci: last.bestMoveUci,
          bestWinWhite,
          secondBestWinWhite: last.secondBestWinWhite,
          afterWinWhite,
          prevMoveWasBlunder: prevWasBlunder,
          isVariantPosition: false,
        });
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          classification,
          winLoss,
          evalCp: nextData.cp,
          evalMate: nextData.mate,
        };
        return updated;
      });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isReview, currentSelfFen]);

  const handleSelfMove = (from: Pos, to: Pos) => {
    const move = currentSelfLegalMoves.find(
      (m) => posEq(m.from, from) && posEq(m.to, to)
    );
    if (!move) return;
    const promoRow = currentSelfState.turn === 'w' ? 0 : 7;
    const isPromo = move.piece.type === 'p' && move.to.r === promoRow;
    const nextState = executeMove(currentSelfState, move, isPromo ? 'q' : undefined);
    const nextFen = stateToFen(nextState) ?? INITIAL_STANDARD_FEN;
    const lastEval =
      lastLiveEvalRef.current?.fen === currentSelfFen ? lastLiveEvalRef.current : null;
    const prevSan = nextState.history[nextState.history.length - 1]?.san ?? posToUci(from, to);

    // Quick instant classification once post-move eval completes
    const secondWin = lastEval?.lines[1]
      ? cpToWinPercent(lastEval.lines[1].cp, lastEval.lines[1].mate)
      : null;

    const newStep: SelfStep = {
      state: nextState,
      fen: nextFen,
      san: prevSan,
      from,
      to,
      mover: currentSelfState.turn,
      classification: null,
      winLoss: 0,
      bestMoveUci: lastEval?.bestMove ?? null,
      secondBestWinWhite: secondWin,
      evalCp: lastEval?.cp ?? null,
      evalMate: lastEval?.mate ?? null,
    };

    setSelfSteps((prev) => [...prev, newStep]);
    setSelfSelected(null);
  };

  const handleSelfSquareClick = (pos: Pos) => {
    if (isReview) return;
    if (selfSelected) {
      if (posEq(selfSelected, pos)) {
        setSelfSelected(null);
        return;
      }
      const match = currentSelfLegalMoves.find(
        (m) => posEq(m.from, selfSelected) && posEq(m.to, pos)
      );
      if (match) {
        handleSelfMove(selfSelected, pos);
        return;
      }
    }
    const piece = currentSelfState.board[pos.r][pos.c];
    if (piece && piece.color === currentSelfState.turn) {
      setSelfSelected(pos);
    } else {
      setSelfSelected(null);
    }
  };

  const handleSelfUndo = () => {
    setSelfSteps((prev) => prev.slice(0, -1));
    setSelfSelected(null);
  };

  const handleSelfReset = () => {
    stockfishClient.stop();
    setSelfBaseState(standardInitialState());
    setSelfSteps([]);
    setSelfSelected(null);
    lastLiveEvalRef.current = null;
  };

  const handlePlayEngineLine = (uci: string) => {
    if (isReview) return;
    const coords = uciToMovePos(uci);
    if (coords) handleSelfMove(coords.from, coords.to);
  };

  // ===== SHARED DISPLAY DATA =====
  const activeReviewPly =
    isReview && reviewSummary && reviewPly >= 0
      ? reviewSummary.plies[reviewPly] ?? null
      : null;

  const displayFen = isReview
    ? reviewMatch
      ? reviewPly >= 0
        ? reviewMatch.moves[reviewPly]?.fenAfter ?? reviewMatch.initialFen
        : reviewMatch.initialFen
      : INITIAL_STANDARD_FEN
    : currentSelfFen;

  const { board: displayBoard, turn: displayTurn } = useMemo(() => {
    if (!isReview) return { board: currentSelfState.board, turn: currentSelfState.turn };
    return fenToBoard(displayFen);
  }, [isReview, displayFen, currentSelfState]);

  const evalCp = isReview
    ? activeReviewPly?.evalCp ?? (reviewPly === -1 ? 20 : null)
    : liveEval.cp;
  const evalMate = isReview ? activeReviewPly?.evalMate ?? null : liveEval.mate;

  const lastMoveHighlight = isReview
    ? reviewMatch && reviewPly >= 0 && reviewMatch.moves[reviewPly]?.from && reviewMatch.moves[reviewPly]?.to
      ? {
          from: reviewMatch.moves[reviewPly].from!,
          to: reviewMatch.moves[reviewPly].to!,
        }
      : null
    : selfSteps.length > 0
    ? { from: selfSteps[selfSteps.length - 1].from, to: selfSteps[selfSteps.length - 1].to }
    : null;

  const badgeInfo = isReview
    ? activeReviewPly && activeReviewPly.to
      ? { pos: activeReviewPly.to, cls: activeReviewPly.classification }
      : null
    : selfSteps.length > 0 && selfSteps[selfSteps.length - 1].classification
    ? {
        pos: selfSteps[selfSteps.length - 1].to,
        cls: selfSteps[selfSteps.length - 1].classification!,
      }
    : null;

  const bestArrowUci = showBestMoveArrow
    ? isReview
      ? activeReviewPly?.bestMoveUci ?? null
      : liveEval.bestMove
    : null;

  const bestArrowCoords = useMemo(() => {
    if (!bestArrowUci) return null;
    return uciToMovePos(bestArrowUci);
  }, [bestArrowUci]);

  const legalMovesFromSelected = useMemo(() => {
    if (isReview || !selfSelected) return [];
    return currentSelfLegalMoves.filter((m) => posEq(m.from, selfSelected));
  }, [isReview, selfSelected, currentSelfLegalMoves]);

  const displayRows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const displayCols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const jumpToNextMistake = () => {
    if (!reviewSummary) return;
    const isBad = (c: MoveClassification) =>
      c === 'inaccuracy' || c === 'mistake' || c === 'miss' || c === 'blunder';
    for (let i = reviewPly + 1; i < reviewSummary.plies.length; i++) {
      if (isBad(reviewSummary.plies[i].classification)) {
        setReviewPly(i);
        return;
      }
    }
    for (let i = 0; i <= reviewPly; i++) {
      if (isBad(reviewSummary.plies[i].classification)) {
        setReviewPly(i);
        return;
      }
    }
  };

  return (
    <div className="analysis-shell">
      <div className="analysis-board-area">
        <div className="analysis-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button className="chess-btn-secondary" onClick={onBackToPlay}>
              ← Về bàn chơi
            </button>
            <div style={{ fontWeight: 700, fontSize: 15 }}>
              {isReview ? '📊 Phân tích ván đấu' : '🔍 Bàn cờ tự phân tích'}
            </div>
            {isReview && reviewMatch && (
              <span className="analysis-pill">
                {reviewMatch.whiteName} vs {reviewMatch.blackName}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="chess-btn-secondary" onClick={onOpenHistory}>
              🕘 Lịch sử
            </button>
            {isReview && (
              <button className="chess-btn-secondary" onClick={onStartSelfAnalysis}>
                🔍 Tự phân tích
              </button>
            )}
            <button
              className="chess-btn-secondary"
              onClick={() => setFlipped((f) => !f)}
              title="Đảo chiều bàn cờ"
            >
              ⇅ Đảo bàn
            </button>
          </div>
        </div>

        <div className="analysis-board-row">
          {showEvalBar && (
            <EvalBar cp={evalCp} mate={evalMate} flipped={flipped} />
          )}

          <div className="board-wrapper" style={{ maxWidth: 'min(76vh, 620px)' }}>
            <div className="board-grid">
              {displayRows.map((r, rIdx) =>
                displayCols.map((c, cIdx) => {
                  const pos = { r, c };
                  const isLight = (r + c) % 2 === 0;
                  const piece = displayBoard[r][c];
                  const isLast =
                    lastMoveHighlight &&
                    (posEq(lastMoveHighlight.from, pos) || posEq(lastMoveHighlight.to, pos));
                  const isSel = !isReview && posEq(selfSelected, pos);
                  const legalHere = legalMovesFromSelected.find((m) => posEq(m.to, pos));

                  return (
                    <div
                      key={`${r}-${c}`}
                      className={[
                        'square',
                        isLight ? 'light' : 'dark',
                        isLast ? 'last-move' : '',
                        isSel ? 'selected' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => handleSelfSquareClick(pos)}
                    >
                      {cIdx === 0 && <span className="coord-rank">{8 - r}</span>}
                      {rIdx === 7 && <span className="coord-file">{FILES[c]}</span>}
                      {legalHere && !piece && <div className="legal-dot" />}
                      {legalHere && piece && <div className="legal-ring" />}
                      {piece && (
                        <div className="piece-container" style={{ cursor: isReview ? 'default' : 'pointer' }}>
                          <ChessPieceSvg type={piece.type} color={piece.color} />
                        </div>
                      )}
                      {badgeInfo && posEq(badgeInfo.pos, pos) && (
                        <span
                          className="analysis-move-badge"
                          style={{ background: CLASSIFICATION_META[badgeInfo.cls].color }}
                          title={CLASSIFICATION_META[badgeInfo.cls].label}
                        >
                          {CLASSIFICATION_META[badgeInfo.cls].symbol}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {bestArrowCoords && (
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
                    id="analysis-best-arrow"
                    markerWidth="4"
                    markerHeight="4"
                    refX="2.3"
                    refY="2"
                    orient="auto"
                  >
                    <polygon points="0 0, 4 2, 0 4" fill="rgba(129, 182, 76, 0.92)" />
                  </marker>
                </defs>
                {(() => {
                  const p1 = squareCenter(bestArrowCoords.from, flipped);
                  const p2 = squareCenter(bestArrowCoords.to, flipped);
                  return (
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="rgba(129, 182, 76, 0.88)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      markerEnd="url(#analysis-best-arrow)"
                    />
                  );
                })()}
              </svg>
            )}
          </div>
        </div>

        {/* Navigation Controls */}
        <div className="analysis-controls">
          {isReview && reviewMatch ? (
            <>
              <button className="chess-btn-secondary" onClick={() => setReviewPly(-1)} disabled={reviewPly <= -1}>
                ⏮
              </button>
              <button
                className="chess-btn-secondary"
                onClick={() => setReviewPly((p) => Math.max(-1, p - 1))}
                disabled={reviewPly <= -1}
              >
                ◀
              </button>
              <button
                className="chess-btn-secondary"
                onClick={() =>
                  setReviewPly((p) => Math.min(reviewMatch.moves.length - 1, p + 1))
                }
                disabled={reviewPly >= reviewMatch.moves.length - 1}
              >
                ▶
              </button>
              <button
                className="chess-btn-secondary"
                onClick={() => setReviewPly(reviewMatch.moves.length - 1)}
                disabled={reviewPly >= reviewMatch.moves.length - 1}
              >
                ⏭
              </button>
              <button
                className="chess-btn-primary"
                onClick={jumpToNextMistake}
                disabled={!reviewSummary}
              >
                ⚠️ Sai lầm tiếp
              </button>
              <button
                className="chess-btn-secondary"
                onClick={rerunReview}
                disabled={reviewLoading}
              >
                🔄 Phân tích sâu
              </button>
            </>
          ) : (
            <>
              <button
                className="chess-btn-secondary"
                onClick={handleSelfUndo}
                disabled={selfSteps.length === 0}
              >
                ↶ Lùi 1 nước
              </button>
              <button className="chess-btn-secondary" onClick={handleSelfReset}>
                🗑️ Đặt lại bàn cờ
              </button>
              <button
                className="chess-btn-secondary"
                onClick={() => {
                  void navigator.clipboard?.writeText(currentSelfFen);
                }}
              >
                📋 Copy FEN
              </button>
            </>
          )}
        </div>
      </div>

      {/* Right Sidebar Panel */}
      <aside className="analysis-side-panel">
        <div className="analysis-side-header">
          <div style={{ fontWeight: 700, fontSize: 15 }}>
            {isReview ? 'Tổng quan ván đấu' : 'Gợi ý Stockfish'}
          </div>
          <span style={{ fontSize: 13, fontWeight: 700, color: '#81b64c' }}>
            {formatEvalScore(evalCp, evalMate)}
          </span>
        </div>

        <div className="analysis-side-body">
          {isReview && reviewMatch?.hasBuffActivity && (
            <div className="analysis-note-box">
              ✦ Ván đấu có <b>Buff / mất Vua</b>. Các nước biến thể sẽ được gắn nhãn <b>✦ Biến thể</b> vì Stockfish chỉ hiểu cờ vua chuẩn.
            </div>
          )}

          {isReview && reviewLoading && (
            <div className="analysis-progress-card">
              <div style={{ fontWeight: 600, marginBottom: 6 }}>
                ⏳ Đang phân tích bằng Stockfish WASM...
              </div>
              <div className="analysis-progress-bar">
                <div
                  className="analysis-progress-fill"
                  style={{
                    width: `${
                      reviewProgress.total > 0
                        ? Math.round((reviewProgress.done / reviewProgress.total) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
              <div style={{ fontSize: 12, color: '#bababa', marginTop: 6 }}>
                {reviewProgress.done} / {reviewProgress.total} nước
              </div>
            </div>
          )}

          {isReview && reviewSummary && (
            <>
              <div className="accuracy-row">
                <div className="accuracy-card white">
                  <div className="accuracy-label">Trắng</div>
                  <div className="accuracy-val">{reviewSummary.whiteAccuracy}%</div>
                </div>
                <div className="accuracy-card black">
                  <div className="accuracy-label">Đen</div>
                  <div className="accuracy-val">{reviewSummary.blackAccuracy}%</div>
                </div>
              </div>

              <div className="classification-table">
                {SUMMARY_ORDER.map((cid) => {
                  const meta = CLASSIFICATION_META[cid];
                  return (
                    <div key={cid} className="classification-row">
                      <span className="cls-count">{reviewSummary.counts.w[cid]}</span>
                      <span className="cls-label" style={{ color: meta.color }}>
                        <span className="cls-dot" style={{ background: meta.color }}>
                          {meta.symbol}
                        </span>
                        {meta.label}
                      </span>
                      <span className="cls-count">{reviewSummary.counts.b[cid]}</span>
                    </div>
                  );
                })}
              </div>

              {activeReviewPly && (
                <div
                  className="analysis-current-card"
                  style={{ borderColor: CLASSIFICATION_META[activeReviewPly.classification].color }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      className="cls-dot"
                      style={{
                        background: CLASSIFICATION_META[activeReviewPly.classification].color,
                      }}
                    >
                      {CLASSIFICATION_META[activeReviewPly.classification].symbol}
                    </span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>
                        {activeReviewPly.moveNumber}.
                        {activeReviewPly.color === 'b' ? '..' : ''} {activeReviewPly.san} —{' '}
                        {CLASSIFICATION_META[activeReviewPly.classification].label}
                      </div>
                      <div style={{ fontSize: 12, color: '#bababa' }}>
                        {CLASSIFICATION_META[activeReviewPly.classification].description}
                      </div>
                    </div>
                  </div>
                  {activeReviewPly.bestMoveUci &&
                    activeReviewPly.classification !== 'best' &&
                    activeReviewPly.classification !== 'great' &&
                    activeReviewPly.classification !== 'variant' && (
                      <div style={{ fontSize: 12, marginTop: 6, color: '#81b64c' }}>
                        Gợi ý tốt nhất:{' '}
                        <b>
                          {uciToSimpleSan(
                            fenToBoard(activeReviewPly.fenBefore).board,
                            activeReviewPly.bestMoveUci
                          )}
                        </b>
                      </div>
                    )}
                </div>
              )}

              <div className="analysis-move-list">
                {reviewSummary.plies.map((p) => {
                  const meta = CLASSIFICATION_META[p.classification];
                  return (
                    <button
                      key={p.plyIndex}
                      className={`analysis-move-item${reviewPly === p.plyIndex ? ' active' : ''}`}
                      onClick={() => setReviewPly(p.plyIndex)}
                    >
                      <span className="m-num">
                        {p.moveNumber}.{p.color === 'b' ? '..' : ''}
                      </span>
                      <span className="m-san">{p.san}</span>
                      <span
                        className="m-badge"
                        style={{ background: meta.bgColor, color: meta.color }}
                      >
                        {meta.symbol}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {!isReview && (
            <>
              <div style={{ fontSize: 12.5, color: '#bababa', marginBottom: 8 }}>
                Tự đi cả Trắng lẫn Đen. Stockfish tự động đánh giá thế cờ và gợi ý nước đi tốt nhất.{' '}
                {liveEval.loading ? '⏳ Đang tính...' : `(Depth ${liveEval.depth})`}
              </div>

              <div className="engine-lines-box">
                {liveEval.lines.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: '#8b8987', padding: 8 }}>
                    Chưa có gợi ý cho thế cờ này.
                  </div>
                ) : (
                  liveEval.lines.map((line) => (
                    <button
                      key={line.multiPv}
                      className="engine-line-item"
                      onClick={() => handlePlayEngineLine(line.uci)}
                      title="Bấm để đi nước gợi ý này"
                    >
                      <span className="engine-line-score">
                        {formatEvalScore(line.cp, line.mate)}
                      </span>
                      <span className="engine-line-pv">
                        {line.pv.slice(0, 4).join(' ')}
                      </span>
                    </button>
                  ))
                )}
              </div>

              {selfSteps.length > 0 && (
                <div className="analysis-move-list" style={{ marginTop: 10 }}>
                  {selfSteps.map((s, idx) => {
                    const meta = s.classification ? CLASSIFICATION_META[s.classification] : null;
                    return (
                      <div key={idx} className="analysis-move-item">
                        <span className="m-num">
                          {Math.floor(idx / 2) + 1}.{s.mover === 'b' ? '..' : ''}
                        </span>
                        <span className="m-san">{s.san}</span>
                        {meta ? (
                          <span
                            className="m-badge"
                            style={{ background: meta.bgColor, color: meta.color }}
                            title={meta.label}
                          >
                            {meta.symbol}
                          </span>
                        ) : (
                          <span className="m-badge" style={{ color: '#8b8987' }}>
                            ...
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="analysis-turn-hint">
                Lượt đi: <b>{displayTurn === 'w' ? 'Trắng' : 'Đen'}</b>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
