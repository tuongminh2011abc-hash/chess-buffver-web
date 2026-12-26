import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  createInitialState,
  executeMove,
  getLegalMovesForGame,
  refreshCheckAndStatus,
} from '../engine/chessEngine';
import {
  ensureOpeningsLoaded,
  lookupOpeningByFen,
  lookupOpeningByMoves,
  type OpeningInfo,
} from '../engine/openings';
import { stateToFen, stockfishClient, type StockfishEvalLine } from '../engine/stockfishWorker';
import type { Color, GameState, Piece, Pos } from '../engine/types';
import {
  INITIAL_STANDARD_FEN,
  saveMatchToHistory,
  type SavedMatch,
} from '../utils/matchHistory';
import { sound } from '../utils/sound';
import { ChessPieceSvg } from './ChessPieces';
import { EvalBar } from './EvalBar';
import '../App.css';

interface AnalysisViewProps {
  reviewMatch: SavedMatch | null;
  showEvalBar: boolean;
  showBestMoveArrow: boolean;
  onBackToPlay: () => void;
  onOpenHistory: () => void;
  onStartSelfAnalysis: () => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const BRANCH_STORAGE_KEY = 'chessbuff_analysis_branches_v1';
const SELF_ANALYSIS_STORAGE_KEY = 'chessbuff_self_analysis_v1';

const SUMMARY_ORDER: MoveClassification[] = [
  'book',
  'great',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

interface AnalysisStep {
  fen: string;
  san: string;
  from: Pos;
  to: Pos;
  mover: Color;
  moveNumber: number;
  classification: MoveClassification | null;
  winLoss: number;
  bestMoveUci: string | null;
  secondBestWinWhite: number | null;
  evalCp: number | null;
  evalMate: number | null;
  reason?: string;
  opening?: OpeningInfo | null;
  inBook?: boolean;
}

interface StoredBranch {
  baseFen: string;
  steps: AnalysisStep[];
}

type StoredBranchesByMatch = Record<string, Record<number, StoredBranch>>;

function posEq(a: Pos | null | undefined, b: Pos | null | undefined): boolean {
  return !!a && !!b && a.r === b.r && a.c === b.c;
}

function squareCenter(pos: Pos, flipped: boolean): { x: number; y: number } {
  const col = flipped ? 7 - pos.c : pos.c;
  const row = flipped ? 7 - pos.r : pos.r;
  return { x: col * 12.5 + 6.25, y: row * 12.5 + 6.25 };
}

function standardInitialState(): GameState {
  return createInitialState({ ...STANDARD_GAME_SETTINGS, mode: 'standard' });
}

/**
 * Converts a standard FEN string into a playable GameState so the user can move
 * pieces freely (including castling and en passant) from any position.
 */
function fenToGameState(fen: string): GameState {
  const base = standardInitialState();
  const parts = fen.trim().split(/\s+/);
  const { board, turn } = fenToBoard(fen);
  const castlingStr = parts[2] ?? '-';
  const epStr = parts[3] ?? '-';
  const halfMoveClock = Number(parts[4] ?? 0) || 0;
  const fullMoveNumber = Math.max(1, Number(parts[5] ?? 1) || 1);

  let enPassant: Pos | null = null;
  if (epStr !== '-' && epStr.length === 2) {
    const ec = FILES.indexOf(epStr[0]);
    const er = 8 - Number(epStr[1]);
    if (ec >= 0 && ec < 8 && er >= 0 && er < 8) {
      enPassant = { r: er, c: ec };
    }
  }

  const next: GameState = {
    ...base,
    board,
    turn,
    castling: {
      wK: castlingStr.includes('K'),
      wQ: castlingStr.includes('Q'),
      bK: castlingStr.includes('k'),
      bQ: castlingStr.includes('q'),
    },
    enPassant,
    halfMoveClock,
    fullMoveNumber,
    status: 'playing',
    result: null,
    pendingPromotion: null,
    pendingBuffDraft: null,
    history: [],
  };

  return refreshCheckAndStatus(next);
}

/** Converts a UCI PV line into short readable SAN strings using a cloned GameState. */
function formatPvLineSan(baseFen: string, pv: string[], maxPlies = 6): string {
  const result: string[] = [];
  let state = fenToGameState(baseFen);
  for (let i = 0; i < Math.min(pv.length, maxPlies); i++) {
    const uci = pv[i];
    const coords = uciToMovePos(uci);
    if (!coords) break;
    const legal = getLegalMovesForGame(state);
    const match = legal.find((m) => posEq(m.from, coords.from) && posEq(m.to, coords.to));
    if (!match) {
      result.push(uciToSimpleSan(state.board, uci));
      break;
    }
    const promo = uci.length >= 5 && 'qrbn'.includes(uci[4]) ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
    const next = executeMove(state, match, promo);
    const san = next.history[next.history.length - 1]?.san ?? uci;
    const prefix = state.turn === 'w' ? `${state.fullMoveNumber}.` : i === 0 ? `${state.fullMoveNumber}...` : '';
    result.push(prefix ? `${prefix}${san}` : san);
    state = next;
  }
  return result.join(' ');
}

function loadStoredBranches(): StoredBranchesByMatch {
  try {
    const raw = localStorage.getItem(BRANCH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredBranchesByMatch) : {};
  } catch {
    return {};
  }
}

function persistStoredBranches(data: StoredBranchesByMatch): void {
  try {
    localStorage.setItem(BRANCH_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedSelfAnalysis(): { steps: AnalysisStep[]; cursor: number } | null {
  try {
    const raw = localStorage.getItem(SELF_ANALYSIS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.steps)) {
      const steps = parsed.steps as AnalysisStep[];
      const cursor =
        typeof parsed.cursor === 'number'
          ? Math.max(-1, Math.min(steps.length - 1, parsed.cursor))
          : steps.length - 1;
      return { steps, cursor };
    }
    return null;
  } catch {
    return null;
  }
}

function persistSelfAnalysis(steps: AnalysisStep[], cursor: number): void {
  try {
    localStorage.setItem(SELF_ANALYSIS_STORAGE_KEY, JSON.stringify({ steps, cursor }));
  } catch {
    // Ignore
  }
}

function evalToGraphY(cp: number | null, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 4 : 96;
  const clamped = Math.max(-800, Math.min(800, cp ?? 0));
  return 50 - (clamped / 800) * 44;
}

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
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState<Pos | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [dragState, setDragState] = useState<{
    from: Pos;
    piece: Piece;
    x: number;
    y: number;
    squareSize: number;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  // ===== GAME REVIEW STATE =====
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [reviewSummary, setReviewSummary] = useState<GameReviewSummary | null>(null);
  const [reviewPly, setReviewPly] = useState<number>(-1); // -1 = initial position
  const [openingsReady, setOpeningsReady] = useState(false);
  const reviewCancelRef = useRef(false);

  // Lazy-load ECO opening book once for live Self-Analysis & Variation Branches
  useEffect(() => {
    let mounted = true;
    void ensureOpeningsLoaded().then(() => {
      if (mounted) setOpeningsReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Branching / Variations inside Game Review (persisted per match id)
  const [allBranches, setAllBranches] = useState<StoredBranchesByMatch>(() => loadStoredBranches());
  const [activeBranchPly, setActiveBranchPly] = useState<number | null>(null);
  const [branchCursor, setBranchCursor] = useState<number>(-1);

  const matchBranches = useMemo(() => {
    if (!reviewMatch) return {};
    return allBranches[reviewMatch.id] ?? {};
  }, [allBranches, reviewMatch]);

  const activeBranch = useMemo(() => {
    if (!isReview || activeBranchPly === null) return null;
    return matchBranches[activeBranchPly] ?? null;
  }, [isReview, activeBranchPly, matchBranches]);

  const isInBranch = isReview && activeBranch !== null && branchCursor >= 0;

  // Run Game Review when reviewMatch changes
  useEffect(() => {
    setActiveBranchPly(null);
    setBranchCursor(-1);
    setSelectedSquare(null);
    setIsAutoPlaying(false);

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
      depth: 12,
      moveTimeMs: 450,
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
    setActiveBranchPly(null);
    setBranchCursor(-1);
    setSelectedSquare(null);
    setIsAutoPlaying(false);
    reviewCancelRef.current = false;
    setReviewLoading(true);
    setReviewSummary(null);
    setReviewProgress({ done: 0, total: reviewMatch.moves.length });
    void analyzeSavedMatch(reviewMatch, {
      depth: 14,
      moveTimeMs: 700,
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
  const [selfSteps, setSelfSteps] = useState<AnalysisStep[]>(
    () => loadSavedSelfAnalysis()?.steps ?? []
  );
  const [selfCursor, setSelfCursor] = useState<number>(
    () => loadSavedSelfAnalysis()?.cursor ?? -1
  );

  // Auto-save Self-Analysis session
  useEffect(() => {
    persistSelfAnalysis(selfSteps, selfCursor);
  }, [selfSteps, selfCursor]);

  // ===== LIVE STOCKFISH STATE (Self-Analysis & Review Variation Branch) =====
  const [liveEval, setLiveEval] = useState<{
    cp: number | null;
    mate: number | null;
    depth: number;
    lines: StockfishEvalLine[];
    bestMove: string | null;
    loading: boolean;
  }>({ cp: 20, mate: null, depth: 0, lines: [], bestMove: null, loading: false });

  const lastLiveEvalRef = useRef<{
    fen: string;
    cp: number | null;
    mate: number | null;
    lines: StockfishEvalLine[];
    bestMove: string | null;
  } | null>(null);
  const skipNextNavSoundRef = useRef(false);
  const prevNavKeyRef = useRef<string | null>(null);

  // Compute the current FEN & playable GameState
  const reviewMainFen = useMemo(() => {
    if (!reviewMatch) return INITIAL_STANDARD_FEN;
    if (reviewPly >= 0) return reviewMatch.moves[reviewPly]?.fenAfter ?? reviewMatch.initialFen;
    return reviewMatch.initialFen;
  }, [reviewMatch, reviewPly]);

  const currentFen = useMemo(() => {
    if (!isReview) {
      if (selfCursor >= 0 && selfSteps[selfCursor]) return selfSteps[selfCursor].fen;
      return INITIAL_STANDARD_FEN;
    }
    if (isInBranch && activeBranch && activeBranch.steps[branchCursor]) {
      return activeBranch.steps[branchCursor].fen;
    }
    return reviewMainFen;
  }, [isReview, selfCursor, selfSteps, isInBranch, activeBranch, branchCursor, reviewMainFen]);

  const currentGameState = useMemo(() => fenToGameState(currentFen), [currentFen]);
  const currentLegalMoves = useMemo(() => getLegalMovesForGame(currentGameState), [currentGameState]);

  const shouldRunLiveEngine = !isReview || isInBranch;

  // Run live Stockfish evaluation whenever the user is in Self-Analysis or inside a Variation Branch
  useEffect(() => {
    if (!shouldRunLiveEngine) return;
    if (!hasBothKingsInFen(currentFen)) {
      setLiveEval({ cp: null, mate: null, depth: 0, lines: [], bestMove: null, loading: false });
      return;
    }

    let cancelled = false;
    setLiveEval((prev) => ({ ...prev, loading: true }));

    const timer = setTimeout(async () => {
      const res = await stockfishClient.analyzePosition(currentFen, {
        depth: 13,
        moveTimeMs: 420,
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
        fen: currentFen,
        cp: nextData.cp,
        mate: nextData.mate,
        lines: nextData.lines,
        bestMove: nextBest,
      };
      setLiveEval(nextData);

      const updateLastClassification = (prev: AnalysisStep[], idx: number): AnalysisStep[] => {
        if (idx < 0 || idx >= prev.length) return prev;
        const last = prev[idx];
        if (last.fen !== currentFen || last.classification !== null) return prev;
        if (last.evalCp === null && last.evalMate === null) return prev;

        const bestWinWhite = cpToWinPercent(last.evalCp, last.evalMate);
        const sideToMoveAfter = currentFen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
        const afterWinWhite = cpToWinPercent(nextData.cp, nextData.mate, sideToMoveAfter);
        const prevMove = idx >= 1 ? prev[idx - 1] : null;
        const prevWasBlunder =
          prevMove?.classification === 'blunder' || prevMove?.classification === 'mistake';
        const exactFenOpening = lookupOpeningByFen(currentFen);
        const exactMoveOpening =
          !exactFenOpening && !isReview
            ? lookupOpeningByMoves(prev.slice(0, idx + 1).map((s) => s.san))
            : null;
        const matchedOpening = exactFenOpening ?? exactMoveOpening;
        const isBookMove = !!exactFenOpening;
        const { classification, winLoss, reason } = classifyMove({
          mover: last.mover,
          playedUci: posToUci(last.from, last.to),
          bestUci: last.bestMoveUci,
          bestWinWhite,
          secondBestWinWhite: last.secondBestWinWhite,
          afterWinWhite,
          prevMoveWasBlunder: prevWasBlunder,
          isVariantPosition: false,
          isBookMove,
          bestCp: last.evalCp,
          bestMate: last.evalMate,
          afterCp: nextData.cp,
          afterMate: nextData.mate,
        });
        const updated = [...prev];
        updated[idx] = {
          ...last,
          classification,
          winLoss,
          evalCp: nextData.cp,
          evalMate: nextData.mate,
          reason,
          opening: matchedOpening ?? last.opening ?? prevMove?.opening ?? null,
          inBook: isBookMove,
        };
        return updated;
      };

      if (!isReview) {
        setSelfSteps((prev) => updateLastClassification(prev, selfCursor));
      } else if (reviewMatch && activeBranchPly !== null && branchCursor >= 0) {
        setAllBranches((prev) => {
          const matchMap = prev[reviewMatch.id];
          const br = matchMap?.[activeBranchPly];
          if (!br) return prev;
          const nextSteps = updateLastClassification(br.steps, branchCursor);
          if (nextSteps === br.steps) return prev;
          const nextAll: StoredBranchesByMatch = {
            ...prev,
            [reviewMatch.id]: {
              ...matchMap,
              [activeBranchPly]: { ...br, steps: nextSteps },
            },
          };
          persistStoredBranches(nextAll);
          return nextAll;
        });
      }
    }, 140);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shouldRunLiveEngine, currentFen, isReview, reviewMatch, activeBranchPly, branchCursor, selfCursor]);

  // Execute a move on the analysis board (both Self-Analysis & Review branching!)
  const makeMoveOnBoard = useCallback(
    (from: Pos, to: Pos) => {
      const move = currentLegalMoves.find((m) => posEq(m.from, from) && posEq(m.to, to));
      if (!move) return;

      setIsAutoPlaying(false);
      const promoRow = currentGameState.turn === 'w' ? 0 : 7;
      const isPromo = move.piece.type === 'p' && move.to.r === promoRow;
      const nextState = executeMove(currentGameState, move, isPromo ? 'q' : undefined);
      const nextFen = stateToFen(nextState) ?? INITIAL_STANDARD_FEN;
      const san = nextState.history[nextState.history.length - 1]?.san ?? posToUci(from, to);

      skipNextNavSoundRef.current = true;
      if (move.isCastle) sound.castle?.();
      else if (move.captured) sound.capture?.();
      else sound.move?.();

      // Capture pre-move eval if cached (either liveEval or Game Review ply eval)
      const cachedLive =
        lastLiveEvalRef.current?.fen === currentFen ? lastLiveEvalRef.current : null;
      const reviewEvalPly =
        isReview && !isInBranch && reviewSummary && reviewPly >= 0
          ? reviewSummary.plies[reviewPly] ?? null
          : null;

      const preEvalCp = cachedLive?.cp ?? reviewEvalPly?.evalCp ?? null;
      const preEvalMate = cachedLive?.mate ?? reviewEvalPly?.evalMate ?? null;
      const preBestMove = cachedLive?.bestMove ?? reviewEvalPly?.bestMoveUci ?? null;
      const secondWin = cachedLive?.lines[1]
        ? cpToWinPercent(cachedLive.lines[1].cp, cachedLive.lines[1].mate)
        : null;

      const newStep: AnalysisStep = {
        fen: nextFen,
        san,
        from,
        to,
        mover: currentGameState.turn,
        moveNumber: currentGameState.fullMoveNumber,
        classification: null,
        winLoss: 0,
        bestMoveUci: preBestMove,
        secondBestWinWhite: secondWin,
        evalCp: preEvalCp,
        evalMate: preEvalMate,
      };

      if (!isReview) {
        setSelfSteps((prev) => {
          const base = selfCursor >= 0 ? prev.slice(0, selfCursor + 1) : [];
          return [...base, newStep];
        });
        setSelfCursor((c) => c + 1);
      } else if (reviewMatch) {
        const basePlyKey = isInBranch && activeBranchPly !== null ? activeBranchPly : reviewPly;
        setAllBranches((prev) => {
          const matchMap = prev[reviewMatch.id] ?? {};
          const existing = matchMap[basePlyKey];
          const baseSteps =
            isInBranch && existing && branchCursor >= 0
              ? existing.steps.slice(0, branchCursor + 1)
              : [];
          const nextBranch: StoredBranch = {
            baseFen: isInBranch && existing ? existing.baseFen : reviewMainFen,
            steps: [...baseSteps, newStep],
          };
          const nextAll: StoredBranchesByMatch = {
            ...prev,
            [reviewMatch.id]: {
              ...matchMap,
              [basePlyKey]: nextBranch,
            },
          };
          persistStoredBranches(nextAll);
          return nextAll;
        });
        setActiveBranchPly(basePlyKey);
        setBranchCursor((c) => (isInBranch ? c + 1 : 0));
      }

      setSelectedSquare(null);
    },
    [
      currentLegalMoves,
      currentGameState,
      currentFen,
      isReview,
      isInBranch,
      reviewSummary,
      reviewPly,
      reviewMatch,
      activeBranchPly,
      branchCursor,
      reviewMainFen,
      selfCursor,
    ]
  );

  // Pointer drag-and-drop effect
  useEffect(() => {
    if (!dragState) return;
    const handleMove = (e: PointerEvent) => {
      setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
    };
    const handleUp = (e: PointerEvent) => {
      const rect = boardRef.current?.getBoundingClientRect();
      if (
        rect &&
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        const colIdx = Math.min(7, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * 8)));
        const rowIdx = Math.min(7, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * 8)));
        const to: Pos = {
          r: flipped ? 7 - rowIdx : rowIdx,
          c: flipped ? 7 - colIdx : colIdx,
        };
        if (!posEq(dragState.from, to)) {
          makeMoveOnBoard(dragState.from, to);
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
  }, [dragState, flipped, makeMoveOnBoard]);

  const handleSquareClick = (pos: Pos) => {
    if (selectedSquare) {
      if (posEq(selectedSquare, pos)) {
        setSelectedSquare(null);
        return;
      }
      const match = currentLegalMoves.find(
        (m) => posEq(m.from, selectedSquare) && posEq(m.to, pos)
      );
      if (match) {
        makeMoveOnBoard(selectedSquare, pos);
        return;
      }
    }
    const piece = currentGameState.board[pos.r][pos.c];
    if (piece && piece.color === currentGameState.turn) {
      setSelectedSquare(pos);
    } else {
      setSelectedSquare(null);
    }
  };

  // Return to main line from variation branch
  const handleExitBranch = useCallback(() => {
    if (activeBranchPly !== null) {
      setReviewPly(activeBranchPly);
    }
    setActiveBranchPly(null);
    setBranchCursor(-1);
    setSelectedSquare(null);
  }, [activeBranchPly]);

  const handleDeleteBranch = (plyKey: number) => {
    if (!reviewMatch) return;
    setAllBranches((prev) => {
      const matchMap = { ...(prev[reviewMatch.id] ?? {}) };
      delete matchMap[plyKey];
      const nextAll: StoredBranchesByMatch = { ...prev, [reviewMatch.id]: matchMap };
      persistStoredBranches(nextAll);
      return nextAll;
    });
    if (activeBranchPly === plyKey) {
      setActiveBranchPly(null);
      setBranchCursor(-1);
    }
  };

  // Navigation helpers
  const stepBack = useCallback(() => {
    setIsAutoPlaying(false);
    setSelectedSquare(null);
    if (!isReview) {
      setSelfCursor((c) => Math.max(-1, c - 1));
    } else if (isInBranch) {
      if (branchCursor <= 0) {
        handleExitBranch();
      } else {
        setBranchCursor((c) => c - 1);
      }
    } else {
      setReviewPly((p) => Math.max(-1, p - 1));
    }
  }, [isReview, isInBranch, branchCursor, handleExitBranch]);

  const stepForward = useCallback(() => {
    setSelectedSquare(null);
    if (!isReview) {
      setSelfCursor((c) => Math.min(selfSteps.length - 1, c + 1));
    } else if (isInBranch && activeBranch) {
      setBranchCursor((c) => Math.min(activeBranch.steps.length - 1, c + 1));
    } else if (reviewMatch) {
      setReviewPly((p) => Math.min(reviewMatch.moves.length - 1, p + 1));
    }
  }, [isReview, selfSteps.length, isInBranch, activeBranch, reviewMatch]);

  const jumpStart = useCallback(() => {
    setIsAutoPlaying(false);
    setSelectedSquare(null);
    if (!isReview) {
      setSelfCursor(-1);
    } else if (isInBranch) {
      handleExitBranch();
    } else {
      setReviewPly(-1);
    }
  }, [isReview, isInBranch, handleExitBranch]);

  const jumpEnd = useCallback(() => {
    setIsAutoPlaying(false);
    setSelectedSquare(null);
    if (!isReview) {
      setSelfCursor(selfSteps.length - 1);
    } else if (isInBranch && activeBranch) {
      setBranchCursor(activeBranch.steps.length - 1);
    } else if (reviewMatch) {
      setReviewPly(reviewMatch.moves.length - 1);
    }
  }, [isReview, selfSteps.length, isInBranch, activeBranch, reviewMatch]);

  // Play move sound when stepping through moves (buttons, keyboard, move list, auto-play)
  useEffect(() => {
    const activeSan = !isReview
      ? selfCursor >= 0
        ? selfSteps[selfCursor]?.san ?? null
        : null
      : isInBranch && activeBranch
      ? activeBranch.steps[branchCursor]?.san ?? null
      : reviewMatch && reviewPly >= 0
      ? reviewMatch.moves[reviewPly]?.san ?? null
      : null;

    const navKey = !isReview
      ? `self:${selfCursor}`
      : isInBranch
      ? `branch:${activeBranchPly}:${branchCursor}`
      : `review:${reviewMatch?.id ?? ''}:${reviewPly}`;

    if (prevNavKeyRef.current === null) {
      prevNavKeyRef.current = navKey;
      return;
    }
    if (prevNavKeyRef.current === navKey) return;
    prevNavKeyRef.current = navKey;

    if (skipNextNavSoundRef.current) {
      skipNextNavSoundRef.current = false;
      return;
    }
    if (!activeSan) return;
    if (activeSan.includes('#') || activeSan.includes('+')) {
      sound.check();
    } else if (activeSan.startsWith('O-O')) {
      sound.castle();
    } else if (activeSan.includes('x')) {
      sound.capture();
    } else {
      sound.move();
    }
  }, [isReview, selfCursor, selfSteps, isInBranch, activeBranch, activeBranchPly, branchCursor, reviewMatch, reviewPly]);

  // Auto-play timer
  useEffect(() => {
    if (!isAutoPlaying) return;
    const atEnd = !isReview
      ? selfCursor >= selfSteps.length - 1
      : isInBranch && activeBranch
      ? branchCursor >= activeBranch.steps.length - 1
      : reviewMatch
      ? reviewPly >= reviewMatch.moves.length - 1
      : true;
    if (atEnd) {
      setIsAutoPlaying(false);
      return;
    }
    const timer = setTimeout(() => {
      stepForward();
    }, 1050);
    return () => clearTimeout(timer);
  }, [isAutoPlaying, isReview, selfCursor, selfSteps.length, isInBranch, activeBranch, branchCursor, reviewMatch, reviewPly, stepForward]);

  // Keyboard navigation shortcuts (ArrowLeft, ArrowRight, Home, End)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBack();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepForward();
      } else if (e.key === 'Home') {
        e.preventDefault();
        jumpStart();
      } else if (e.key === 'End') {
        e.preventDefault();
        jumpEnd();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepBack, stepForward, jumpStart, jumpEnd]);

  const handleSelfReset = () => {
    stockfishClient.stop();
    setIsAutoPlaying(false);
    setSelfSteps([]);
    setSelfCursor(-1);
    setSelectedSquare(null);
    lastLiveEvalRef.current = null;
    persistSelfAnalysis([], -1);
  };

  const handleSaveSelfToHistory = () => {
    if (selfSteps.length === 0) {
      showToast('Chưa có nước đi nào để lưu!');
      return;
    }
    const saved: SavedMatch = {
      id: `sa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playedAt: Date.now(),
      mode: 'standard',
      whiteName: 'Tự phân tích (Trắng)',
      blackName: 'Tự phân tích (Đen)',
      isBotGame: false,
      result: { winner: 'draw', reason: 'Bàn tự phân tích' },
      totalMoves: selfSteps.length,
      initialFen: INITIAL_STANDARD_FEN,
      hasBuffActivity: false,
      moves: selfSteps.map((s) => ({
        moveNumber: s.moveNumber,
        color: s.mover,
        san: s.san,
        fenAfter: s.fen,
        from: s.from,
        to: s.to,
      })),
    };
    saveMatchToHistory(saved);
    showToast('✅ Đã lưu ván tự phân tích vào Lịch sử!');
  };

  const handlePlayEngineLine = (uci: string) => {
    const coords = uciToMovePos(uci);
    if (coords) makeMoveOnBoard(coords.from, coords.to);
  };

  const jumpToNextMistake = () => {
    if (!reviewSummary) return;
    if (isInBranch) handleExitBranch();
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

  // ===== SHARED DISPLAY DATA =====
  const activeReviewPly =
    isReview && !isInBranch && reviewSummary && reviewPly >= 0
      ? reviewSummary.plies[reviewPly] ?? null
      : null;

  const activeLiveStep = !isReview
    ? selfCursor >= 0
      ? selfSteps[selfCursor] ?? null
      : null
    : isInBranch && activeBranch && branchCursor >= 0
    ? activeBranch.steps[branchCursor] ?? null
    : null;

  const evalCp = shouldRunLiveEngine
    ? liveEval.cp
    : activeReviewPly?.evalCp ??
      (reviewPly === -1 ? (reviewSummary?.plies[0]?.evalBeforeCp ?? 20) : null);
  const evalMate = shouldRunLiveEngine
    ? liveEval.mate
    : activeReviewPly?.evalMate ??
      (reviewPly === -1 ? (reviewSummary?.plies[0]?.evalBeforeMate ?? null) : null);

  // Dynamically resolve active opening (ECO + Name) on every move
  const currentOpeningInfo = useMemo<{
    opening: OpeningInfo | null;
    inBook: boolean;
    isGameSummary?: boolean;
  }>(() => {
    if (!shouldRunLiveEngine) {
      if (activeReviewPly?.opening) {
        return { opening: activeReviewPly.opening, inBook: !!activeReviewPly.inBook };
      }
      if (openingsReady && reviewMatch && reviewPly >= 0) {
        const direct =
          lookupOpeningByFen(currentFen) ??
          lookupOpeningByMoves(reviewMatch.moves.slice(0, reviewPly + 1).map((m) => m.san));
        if (direct) return { opening: direct, inBook: !!lookupOpeningByFen(currentFen) };
      }
      if (reviewPly === -1 && reviewSummary?.opening) {
        return { opening: reviewSummary.opening, inBook: false, isGameSummary: true };
      }
      return { opening: null, inBook: false };
    }

    if (!openingsReady) {
      return { opening: activeLiveStep?.opening ?? null, inBook: !!activeLiveStep?.inBook };
    }

    const directFen = lookupOpeningByFen(currentFen);
    if (directFen) return { opening: directFen, inBook: true };

    if (!isReview) {
      if (selfCursor >= 0) {
        const directMoves = lookupOpeningByMoves(
          selfSteps.slice(0, selfCursor + 1).map((s) => s.san)
        );
        if (directMoves) return { opening: directMoves, inBook: false };
        for (let i = selfCursor; i >= 0; i--) {
          const hit = selfSteps[i].opening ?? lookupOpeningByFen(selfSteps[i].fen);
          if (hit) return { opening: hit, inBook: false };
        }
      }
      return { opening: null, inBook: false };
    }

    if (isInBranch && activeBranch) {
      for (let i = branchCursor; i >= 0; i--) {
        const hit =
          activeBranch.steps[i].opening ?? lookupOpeningByFen(activeBranch.steps[i].fen);
        if (hit) return { opening: hit, inBook: false };
      }
      if (activeBranchPly !== null && activeBranchPly >= 0 && reviewSummary?.plies[activeBranchPly]?.opening) {
        return { opening: reviewSummary.plies[activeBranchPly].opening ?? null, inBook: false };
      }
    }
    return { opening: null, inBook: false };
  }, [
    shouldRunLiveEngine,
    activeReviewPly,
    openingsReady,
    reviewMatch,
    reviewPly,
    reviewSummary,
    currentFen,
    activeLiveStep,
    isReview,
    selfCursor,
    selfSteps,
    isInBranch,
    activeBranch,
    branchCursor,
    activeBranchPly,
  ]);

  const lastMoveHighlight = shouldRunLiveEngine
    ? activeLiveStep
      ? { from: activeLiveStep.from, to: activeLiveStep.to }
      : null
    : reviewMatch && reviewPly >= 0 && reviewMatch.moves[reviewPly]?.from && reviewMatch.moves[reviewPly]?.to
    ? {
        from: reviewMatch.moves[reviewPly].from!,
        to: reviewMatch.moves[reviewPly].to!,
      }
    : null;

  const badgeInfo = shouldRunLiveEngine
    ? activeLiveStep?.classification
      ? { pos: activeLiveStep.to, cls: activeLiveStep.classification }
      : null
    : activeReviewPly && activeReviewPly.to
    ? { pos: activeReviewPly.to, cls: activeReviewPly.classification }
    : null;

  const bestArrowUci = showBestMoveArrow
    ? shouldRunLiveEngine
      ? liveEval.bestMove
      : activeReviewPly?.bestMoveUci ?? null
    : null;

  const bestArrowCoords = useMemo(
    () => (bestArrowUci ? uciToMovePos(bestArrowUci) : null),
    [bestArrowUci]
  );

  const legalMovesFromSelected = useMemo(
    () => (selectedSquare ? currentLegalMoves.filter((m) => posEq(m.from, selectedSquare)) : []),
    [selectedSquare, currentLegalMoves]
  );

  const displayRows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const displayCols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const canGoBack = !isReview ? selfCursor >= 0 : isInBranch ? true : reviewPly >= 0;
  const canGoForward = !isReview
    ? selfCursor < selfSteps.length - 1
    : isInBranch && activeBranch
    ? branchCursor < activeBranch.steps.length - 1
    : reviewMatch
    ? reviewPly < reviewMatch.moves.length - 1
    : false;

  // Group main review plies into move-number rows (Chess.com 2-column format)
  const groupedReviewRows = useMemo(() => {
    if (!reviewMatch) return [];
    const list = reviewSummary ? reviewSummary.plies : reviewMatch.moves.map((m, idx) => ({
      plyIndex: idx,
      moveNumber: m.moveNumber,
      color: m.color,
      san: m.san,
      fenAfter: m.fenAfter,
      classification: null as MoveClassification | null,
    }));
    const rows: {
      moveNumber: number;
      w?: (typeof list)[number];
      b?: (typeof list)[number];
    }[] = [];
    for (const item of list) {
      const last = rows[rows.length - 1];
      if (!last || last.moveNumber !== item.moveNumber) {
        rows.push({
          moveNumber: item.moveNumber,
          ...(item.color === 'w' ? { w: item } : { b: item }),
        });
      } else {
        if (item.color === 'w') last.w = item;
        else last.b = item;
      }
    }
    return rows;
  }, [reviewMatch, reviewSummary]);

  const groupedSelfRows = useMemo(() => {
    const rows: {
      moveNumber: number;
      w?: { step: AnalysisStep; idx: number };
      b?: { step: AnalysisStep; idx: number };
    }[] = [];
    selfSteps.forEach((step, idx) => {
      const last = rows[rows.length - 1];
      if (!last || last.moveNumber !== step.moveNumber) {
        rows.push({
          moveNumber: step.moveNumber,
          ...(step.mover === 'w' ? { w: { step, idx } } : { b: { step, idx } }),
        });
      } else {
        if (step.mover === 'w') last.w = { step, idx };
        else last.b = { step, idx };
      }
    });
    return rows;
  }, [selfSteps]);

  // Helper to render inline branch under a move row
  const renderBranchInline = (plyKey: number) => {
    const br = matchBranches[plyKey];
    if (!br || br.steps.length === 0) return null;
    const isCurrentBranch = activeBranchPly === plyKey;
    return (
      <div key={`br-${plyKey}`} className="analysis-branch-line">
        <span className="branch-arrow" title="Biến thể thử nghiệm">↳</span>
        <div className="branch-moves">
          {br.steps.map((s, idx) => {
            const meta = s.classification ? CLASSIFICATION_META[s.classification] : null;
            const showNum = s.mover === 'w' || idx === 0;
            const active = isCurrentBranch && branchCursor === idx;
            return (
              <button
                key={idx}
                className={`branch-move-chip${active ? ' active' : ''}`}
                onClick={() => {
                  setActiveBranchPly(plyKey);
                  setBranchCursor(idx);
                  setSelectedSquare(null);
                  setIsAutoPlaying(false);
                }}
              >
                {showNum && (
                  <span className="bm-num">
                    {s.moveNumber}.{s.mover === 'b' ? '..' : ''}
                  </span>
                )}
                {meta && (
                  <span className="bm-dot" style={{ color: meta.color }}>
                    {meta.symbol}
                  </span>
                )}
                <span className="bm-san">{s.san}</span>
              </button>
            );
          })}
        </div>
        <button
          className="branch-del-btn"
          onClick={() => handleDeleteBranch(plyKey)}
          title="Xóa biến thể này"
        >
          ×
        </button>
      </div>
    );
  };

  // Coach commentary card content
  const coachCard = useMemo(() => {
    if (shouldRunLiveEngine) {
      if (activeLiveStep) {
        const meta = activeLiveStep.classification
          ? CLASSIFICATION_META[activeLiveStep.classification]
          : null;
        return {
          title: `${activeLiveStep.moveNumber}.${activeLiveStep.mover === 'b' ? '..' : ''} ${activeLiveStep.san}${meta ? ` — ${meta.label}` : ''}`,
          desc:
            activeLiveStep.reason ??
            (meta
              ? meta.description
              : liveEval.loading
              ? 'Stockfish đang tính toán biến thế mới...'
              : 'Bạn có thể tiếp tục tự đi cả hai bên để thử các nước đối phó.'),
          symbol: meta?.symbol ?? '…',
          color: meta?.color ?? '#81b64c',
          isBook: activeLiveStep.classification === 'book',
        };
      }
      return {
        title: isInBranch ? 'Đang thử biến thể' : 'Bàn cờ tự phân tích',
        desc: 'Kéo hoặc bấm quân để tự đi cả Trắng lẫn Đen. Stockfish tự cập nhật sau mỗi nước đi.',
        symbol: '★',
        color: '#81b64c',
        isBook: false,
      };
    }
    if (activeReviewPly) {
      const meta = CLASSIFICATION_META[activeReviewPly.classification];
      return {
        title: `${activeReviewPly.moveNumber}.${activeReviewPly.color === 'b' ? '..' : ''} ${activeReviewPly.san} — ${meta.label}`,
        desc: activeReviewPly.reason ?? meta.description,
        symbol: meta.symbol,
        color: meta.color,
        isBook: activeReviewPly.classification === 'book',
      };
    }
    return {
      title: 'Xem lại ván đấu',
      desc: 'Di chuyển bất kỳ quân nào trên bàn cờ để thử biến thể mới với Stockfish!',
      symbol: '♟',
      color: '#81b64c',
      isBook: false,
    };
  }, [shouldRunLiveEngine, activeLiveStep, activeReviewPly, isInBranch, liveEval.loading]);

  const evalSwingInfo = useMemo(() => {
    if (shouldRunLiveEngine || !activeReviewPly) return null;
    const beforeCp = activeReviewPly.evalBeforeCp ?? null;
    const beforeMate = activeReviewPly.evalBeforeMate ?? null;
    if (beforeCp === null && beforeMate === null) return null;
    const cls = activeReviewPly.classification;
    const showSwing =
      cls === 'inaccuracy' ||
      cls === 'mistake' ||
      cls === 'miss' ||
      cls === 'blunder' ||
      cls === 'great';
    if (!showSwing) return null;
    const beforeSide = activeReviewPly.color;
    const afterSide: Color = activeReviewPly.color === 'w' ? 'b' : 'w';
    const beforeStr = formatEvalScore(beforeCp, beforeMate, beforeSide);
    const afterStr = formatEvalScore(activeReviewPly.evalCp, activeReviewPly.evalMate, afterSide);
    const tone =
      cls === 'blunder' || cls === 'miss'
        ? 'bad'
        : cls === 'mistake' || cls === 'inaccuracy'
        ? 'warn'
        : 'good';
    return { beforeStr, afterStr, tone };
  }, [shouldRunLiveEngine, activeReviewPly]);

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';
  const renderMiniPlayerBar = (color: Color) => {
    const label = isReview && reviewMatch
      ? color === 'w'
        ? reviewMatch.whiteName
        : reviewMatch.blackName
      : color === 'w'
      ? 'Trắng (Tự chơi)'
      : 'Đen (Tự chơi)';
    const activeTurn = currentGameState.turn === color;
    return (
      <div className={`analysis-player-bar${activeTurn ? ' active-turn' : ''}`}>
        <span className={`analysis-player-dot ${color}`} />
        <span className="analysis-player-name">{label}</span>
        {activeTurn && <span className="analysis-turn-pill">Lượt đi</span>}
      </div>
    );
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
              {isReview ? '📊 Xem lại & Phân tích' : '🔍 Bàn cờ tự phân tích'}
            </div>
            {isInBranch && (
              <span className="analysis-pill branch-badge">
                🌿 Đang ở biến thể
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

        <div className="analysis-board-stack">
          {renderMiniPlayerBar(topColor)}

          <div className="analysis-board-row">
            {showEvalBar && (
              <EvalBar
                cp={evalCp}
                mate={evalMate}
                flipped={flipped}
                sideToMoveIfMateZero={currentGameState.turn}
              />
            )}

            <div className="board-wrapper">
              <div ref={boardRef} className="board-grid">
                {displayRows.map((r, rIdx) =>
                  displayCols.map((c, cIdx) => {
                    const pos = { r, c };
                    const isLight = (r + c) % 2 === 0;
                    const piece = currentGameState.board[r][c];
                    const isLast =
                      lastMoveHighlight &&
                      (posEq(lastMoveHighlight.from, pos) || posEq(lastMoveHighlight.to, pos));
                    const isSel = posEq(selectedSquare, pos);
                    const legalHere = legalMovesFromSelected.find((m) => posEq(m.to, pos));
                    const isKingCheck =
                      piece?.type === 'k' && currentGameState.inCheck[piece.color];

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
                        onClick={() => handleSquareClick(pos)}
                      >
                        {cIdx === 0 && <span className="coord-rank">{8 - r}</span>}
                        {rIdx === 7 && <span className="coord-file">{FILES[c]}</span>}
                        {isKingCheck && <div className="check-glow" />}
                        {legalHere && !piece && <div className="legal-dot" />}
                        {legalHere && piece && <div className="legal-ring" />}
                        {piece && (
                          <div
                            className="piece-container"
                            style={{
                              opacity: dragState && posEq(dragState.from, pos) ? 0.15 : 1,
                              cursor: piece.color === currentGameState.turn ? 'grab' : 'pointer',
                              touchAction: 'none',
                            }}
                            onPointerDown={(e) => {
                              if (e.button !== 0 || piece.color !== currentGameState.turn) return;
                              const rect = boardRef.current?.getBoundingClientRect();
                              const sqSize = rect ? rect.width / 8 : 68;
                              handleSquareClick(pos);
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
                          </div>
                        )}
                        {badgeInfo && posEq(badgeInfo.pos, pos) && (
                          <span
                            className={`analysis-move-badge${badgeInfo.cls === 'book' ? ' is-book' : ''}`}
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

              {dragState && (
                <div
                  style={{
                    position: 'fixed',
                    left: dragState.x,
                    top: dragState.y,
                    width: dragState.squareSize,
                    height: dragState.squareSize,
                    transform: 'translate(-50%, -50%) scale(1.2)',
                    pointerEvents: 'none',
                    zIndex: 100,
                    filter: 'drop-shadow(0 12px 20px rgba(0, 0, 0, 0.48))',
                  }}
                >
                  <ChessPieceSvg type={dragState.piece.type} color={dragState.piece.color} />
                </div>
              )}
            </div>
          </div>

          {renderMiniPlayerBar(bottomColor)}
        </div>

        {/* Bottom quick actions */}
        <div className="analysis-controls">
          {isReview && !isInBranch ? (
            <>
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
          ) : !isReview ? (
            <>
              <button className="chess-btn-primary" onClick={handleSaveSelfToHistory} disabled={selfSteps.length === 0}>
                💾 Lưu lịch sử
              </button>
              <button className="chess-btn-secondary" onClick={handleSelfReset}>
                🗑️ Đặt lại bàn cờ
              </button>
            </>
          ) : null}
          <button
            className="chess-btn-secondary"
            onClick={() => {
              void navigator.clipboard?.writeText(currentFen);
              showToast('📋 Đã copy FEN thế cờ hiện tại!');
            }}
          >
            📋 Copy FEN
          </button>
        </div>

        {toastMsg && <div className="analysis-toast">{toastMsg}</div>}
      </div>

      {/* Right Sidebar Panel (Chess.com style) */}
      <aside className="analysis-side-panel">
        <div className="analysis-side-header">
          <div style={{ fontWeight: 700, fontSize: 15 }}>
            {isReview ? 'Xem lại ván đấu' : 'Tự phân tích'}
          </div>
          <span className="analysis-eval-pill">
            {formatEvalScore(evalCp, evalMate, currentGameState.turn)}
          </span>
        </div>

        <div className="analysis-side-body">
          {/* Dynamic Opening Banner (ECO + Name, updates on every move like Chess.com) */}
          {currentOpeningInfo.opening && (
            <div className={`analysis-opening-bar${currentOpeningInfo.inBook ? ' is-book' : ''}`}>
              <span className="analysis-opening-eco">{currentOpeningInfo.opening.eco}</span>
              <div className="analysis-opening-info">
                <div
                  className="analysis-opening-name"
                  title={`${currentOpeningInfo.opening.eco} — ${currentOpeningInfo.opening.name}`}
                >
                  {currentOpeningInfo.opening.name}
                </div>
                {currentOpeningInfo.isGameSummary && (
                  <div className="analysis-opening-sub">Khai cuộc chính của ván đấu</div>
                )}
              </div>
              {currentOpeningInfo.inBook && (
                <span className="analysis-book-pill" title="Nước đi nằm trong sách khai cuộc">
                  📖 Sách
                </span>
              )}
            </div>
          )}

          {/* Coach / Move Evaluation Card */}
          <div className="analysis-current-card" style={{ borderColor: coachCard.color }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span
                className={`cls-dot-lg${coachCard.isBook ? ' is-book' : ''}`}
                style={{ background: coachCard.color }}
              >
                {coachCard.symbol}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5, display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {coachCard.title}
                  </span>
                  <span style={{ color: '#81b64c', flexShrink: 0 }}>
                    {formatEvalScore(evalCp, evalMate, currentGameState.turn)}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: '#bababa', marginTop: 2 }}>
                  {coachCard.desc}
                </div>
              </div>
            </div>
            {(evalSwingInfo ||
              (!shouldRunLiveEngine &&
                activeReviewPly?.bestMoveUci &&
                activeReviewPly.classification !== 'best' &&
                activeReviewPly.classification !== 'great' &&
                activeReviewPly.classification !== 'book' &&
                activeReviewPly.classification !== 'variant') ||
              (!shouldRunLiveEngine && typeof activeReviewPly?.moveAccuracy === 'number')) && (
              <div className="analysis-coach-meta">
                {evalSwingInfo && (
                  <span className={`analysis-eval-swing ${evalSwingInfo.tone}`}>
                    {evalSwingInfo.beforeStr} → {evalSwingInfo.afterStr}
                  </span>
                )}
                {!shouldRunLiveEngine &&
                  activeReviewPly?.bestMoveUci &&
                  activeReviewPly.classification !== 'best' &&
                  activeReviewPly.classification !== 'great' &&
                  activeReviewPly.classification !== 'book' &&
                  activeReviewPly.classification !== 'variant' && (
                    <span className="analysis-best-move-row">
                      Gợi ý:{' '}
                      <b>
                        {uciToSimpleSan(
                          fenToBoard(activeReviewPly.fenBefore).board,
                          activeReviewPly.bestMoveUci
                        )}
                      </b>
                    </span>
                  )}
                {!shouldRunLiveEngine && typeof activeReviewPly?.moveAccuracy === 'number' && (
                  <span className="analysis-move-acc-pill">
                    {activeReviewPly.moveAccuracy.toFixed(1)}%
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Chess.com green "Quay lại" button when exploring a variation branch */}
          {isInBranch && (
            <button className="chess-btn-primary analysis-return-btn" onClick={handleExitBranch}>
              ▶ Quay lại ván đấu
            </button>
          )}

          {/* Review Progress */}
          {isReview && reviewLoading && (
            <div className="analysis-progress-card">
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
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
              <div style={{ fontSize: 11.5, color: '#bababa', marginTop: 5 }}>
                {reviewProgress.done} / {reviewProgress.total} nước
              </div>
            </div>
          )}

          {/* Live Stockfish Lines (Self-Analysis or Variation Branch) */}
          {shouldRunLiveEngine && (
            <div className="engine-lines-box">
              <div className="engine-lines-header">
                <span>Gợi ý Stockfish</span>
                <span>{liveEval.loading ? '⏳ đang tính...' : `Depth ${liveEval.depth}`}</span>
              </div>
              {liveEval.lines.length === 0 ? (
                <div style={{ fontSize: 12, color: '#8b8987', padding: '6px 8px' }}>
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
                      {formatPvLineSan(currentFen, line.pv, 5)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          {/* Game Review Accuracy & Counts (compact when not in branch) */}
          {isReview && reviewSummary && !isInBranch && (
            <details className="analysis-summary-collapse" open={reviewPly === -1}>
              <summary>Tổng quan độ chính xác</summary>
              {reviewSummary.opening && (
                <div className="analysis-summary-opening">
                  <span className="analysis-opening-eco">{reviewSummary.opening.eco}</span>
                  <span
                    className="analysis-summary-opening-name"
                    title={`${reviewSummary.opening.eco} — ${reviewSummary.opening.name}`}
                  >
                    {reviewSummary.opening.name}
                  </span>
                </div>
              )}
              <div className="accuracy-row" style={{ marginTop: 8 }}>
                <div className="accuracy-card white">
                  <div className="accuracy-label">Trắng</div>
                  <div className="accuracy-val">{reviewSummary.whiteAccuracy.toFixed(1)}%</div>
                </div>
                <div className="accuracy-card black">
                  <div className="accuracy-label">Đen</div>
                  <div className="accuracy-val">{reviewSummary.blackAccuracy.toFixed(1)}%</div>
                </div>
              </div>
              <div className="classification-table" style={{ marginTop: 6 }}>
                {SUMMARY_ORDER.map((cid) => {
                  const meta = CLASSIFICATION_META[cid];
                  return (
                    <div key={cid} className="classification-row">
                      <span className="cls-count">{reviewSummary.counts.w[cid]}</span>
                      <span className="cls-label" style={{ color: meta.color }}>
                        <span
                          className={`cls-dot${cid === 'book' ? ' is-book' : ''}`}
                          style={{ background: meta.color }}
                        >
                          {meta.symbol}
                        </span>
                        {meta.label}
                      </span>
                      <span className="cls-count">{reviewSummary.counts.b[cid]}</span>
                    </div>
                  );
                })}
              </div>
            </details>
          )}

          {/* Chess.com 2-Column Move List with Inline Branches */}
          <div className="analysis-move-table">
            {isReview ? (
              groupedReviewRows.map((row) => (
                <React.Fragment key={row.moveNumber}>
                  <div className="analysis-move-row">
                    <span className="mr-num">{row.moveNumber}.</span>
                    <button
                      className={`mr-cell${!isInBranch && reviewPly === row.w?.plyIndex ? ' active' : ''}`}
                      disabled={!row.w}
                      onClick={() => {
                        if (!row.w) return;
                        setActiveBranchPly(null);
                        setBranchCursor(-1);
                        setReviewPly(row.w.plyIndex);
                        setSelectedSquare(null);
                        setIsAutoPlaying(false);
                      }}
                    >
                      {row.w ? (
                        <>
                          {row.w.classification && (
                            <span
                              className={`mr-badge${row.w.classification === 'book' ? ' is-book' : ''}`}
                              style={{ color: CLASSIFICATION_META[row.w.classification].color }}
                              title={CLASSIFICATION_META[row.w.classification].label}
                            >
                              {CLASSIFICATION_META[row.w.classification].symbol}
                            </span>
                          )}
                          <span className="mr-san">{row.w.san}</span>
                        </>
                      ) : (
                        <span className="mr-empty">...</span>
                      )}
                    </button>
                    <button
                      className={`mr-cell${!isInBranch && reviewPly === row.b?.plyIndex ? ' active' : ''}`}
                      disabled={!row.b}
                      onClick={() => {
                        if (!row.b) return;
                        setActiveBranchPly(null);
                        setBranchCursor(-1);
                        setReviewPly(row.b.plyIndex);
                        setSelectedSquare(null);
                        setIsAutoPlaying(false);
                      }}
                    >
                      {row.b ? (
                        <>
                          {row.b.classification && (
                            <span
                              className={`mr-badge${row.b.classification === 'book' ? ' is-book' : ''}`}
                              style={{ color: CLASSIFICATION_META[row.b.classification].color }}
                              title={CLASSIFICATION_META[row.b.classification].label}
                            >
                              {CLASSIFICATION_META[row.b.classification].symbol}
                            </span>
                          )}
                          <span className="mr-san">{row.b.san}</span>
                        </>
                      ) : (
                        <span className="mr-empty">...</span>
                      )}
                    </button>
                  </div>
                  {row.w && renderBranchInline(row.w.plyIndex)}
                  {row.b && renderBranchInline(row.b.plyIndex)}
                </React.Fragment>
              ))
            ) : groupedSelfRows.length === 0 ? (
              <div className="analysis-empty-hint">
                Hãy đi nước đầu tiên trên bàn cờ để bắt đầu phân tích!
              </div>
            ) : (
              groupedSelfRows.map((row) => (
                <div key={row.moveNumber} className="analysis-move-row">
                  <span className="mr-num">{row.moveNumber}.</span>
                  <button
                    className={`mr-cell${selfCursor === row.w?.idx ? ' active' : ''}`}
                    disabled={!row.w}
                    onClick={() => {
                      if (!row.w) return;
                      setSelfCursor(row.w.idx);
                      setSelectedSquare(null);
                      setIsAutoPlaying(false);
                    }}
                  >
                    {row.w ? (
                      <>
                        {row.w.step.classification && (
                          <span
                            className={`mr-badge${row.w.step.classification === 'book' ? ' is-book' : ''}`}
                            style={{ color: CLASSIFICATION_META[row.w.step.classification].color }}
                            title={CLASSIFICATION_META[row.w.step.classification].label}
                          >
                            {CLASSIFICATION_META[row.w.step.classification].symbol}
                          </span>
                        )}
                        <span className="mr-san">{row.w.step.san}</span>
                      </>
                    ) : (
                      <span className="mr-empty">...</span>
                    )}
                  </button>
                  <button
                    className={`mr-cell${selfCursor === row.b?.idx ? ' active' : ''}`}
                    disabled={!row.b}
                    onClick={() => {
                      if (!row.b) return;
                      setSelfCursor(row.b.idx);
                      setSelectedSquare(null);
                      setIsAutoPlaying(false);
                    }}
                  >
                    {row.b ? (
                      <>
                        {row.b.step.classification && (
                          <span
                            className={`mr-badge${row.b.step.classification === 'book' ? ' is-book' : ''}`}
                            style={{ color: CLASSIFICATION_META[row.b.step.classification].color }}
                            title={CLASSIFICATION_META[row.b.step.classification].label}
                          >
                            {CLASSIFICATION_META[row.b.step.classification].symbol}
                          </span>
                        )}
                        <span className="mr-san">{row.b.step.san}</span>
                      </>
                    ) : (
                      <span className="mr-empty">...</span>
                    )}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Eval Graph Chart (Game Review) */}
        {isReview && reviewSummary && reviewSummary.plies.length > 0 && (
          <div className="analysis-eval-graph">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <rect x="0" y="0" width="100" height="100" fill="#2b2926" />
              <line x1="0" y1="50" x2="100" y2="50" stroke="#57534e" strokeWidth="0.6" strokeDasharray="2 2" />
              <polygon
                points={[
                  '0,100',
                  ...reviewSummary.plies.map((p, i) => {
                    const x = reviewSummary.plies.length > 1 ? (i / (reviewSummary.plies.length - 1)) * 100 : 50;
                    const y = evalToGraphY(p.evalCp, p.evalMate);
                    return `${x},${y}`;
                  }),
                  '100,100',
                ].join(' ')}
                fill="rgba(245, 245, 244, 0.9)"
              />
              {reviewSummary.plies.map((p, i) => {
                const isSpecial =
                  p.classification === 'blunder' ||
                  p.classification === 'mistake' ||
                  p.classification === 'great' ||
                  p.classification === 'miss';
                if (!isSpecial) return null;
                const x = reviewSummary.plies.length > 1 ? (i / (reviewSummary.plies.length - 1)) * 100 : 50;
                const y = evalToGraphY(p.evalCp, p.evalMate);
                return (
                  <circle
                    key={p.plyIndex}
                    cx={x}
                    cy={y}
                    r="2.4"
                    fill={CLASSIFICATION_META[p.classification].color}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      setActiveBranchPly(null);
                      setBranchCursor(-1);
                      setReviewPly(p.plyIndex);
                    }}
                  />
                );
              })}
              {reviewPly >= 0 && (
                <line
                  x1={
                    reviewSummary.plies.length > 1
                      ? (reviewPly / (reviewSummary.plies.length - 1)) * 100
                      : 50
                  }
                  y1="0"
                  x2={
                    reviewSummary.plies.length > 1
                      ? (reviewPly / (reviewSummary.plies.length - 1)) * 100
                      : 50
                  }
                  y2="100"
                  stroke="#f59e0b"
                  strokeWidth="1"
                />
              )}
            </svg>
          </div>
        )}

        {/* Fixed Bottom Playback Navigation Bar */}
        <div className="analysis-nav-bar">
          <button
            className="analysis-nav-btn"
            onClick={jumpStart}
            disabled={!canGoBack}
            title="Về đầu (Home)"
          >
            {'|<'}
          </button>
          <button
            className="analysis-nav-btn"
            onClick={stepBack}
            disabled={!canGoBack}
            title="Lùi 1 nước (←)"
          >
            ‹
          </button>
          <button
            className="analysis-nav-btn"
            onClick={() => setIsAutoPlaying((v) => !v)}
            disabled={!canGoForward && !isAutoPlaying}
            title={isAutoPlaying ? 'Tạm dừng' : 'Tự động phát'}
          >
            {isAutoPlaying ? '⏸' : '▶'}
          </button>
          <button
            className="analysis-nav-btn"
            onClick={stepForward}
            disabled={!canGoForward}
            title="Tiến 1 nước (→)"
          >
            ›
          </button>
          <button
            className="analysis-nav-btn"
            onClick={jumpEnd}
            disabled={!canGoForward}
            title="Đến cuối (End)"
          >
            {'>|'}
          </button>
        </div>
      </aside>
    </div>
  );
};
