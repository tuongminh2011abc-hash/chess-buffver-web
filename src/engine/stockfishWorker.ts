import { findKing, opposite } from './chessEngine';
import type { GameState } from './types';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export interface StockfishEvalLine {
  multiPv: number;
  uci: string;
  /** Centipawn score normalized to White's perspective (+ = White better, - = Black better) */
  cp: number | null;
  /** Mate in N normalized to White's perspective (+ = White mates in N, - = Black mates in N, 0 = terminal checkmate on board) */
  mate: number | null;
  pv: string[];
  depth: number;
}

export interface StockfishAnalysisResult {
  bestMove: string;
  depth: number;
  lines: StockfishEvalLine[];
  /** True when Stockfish reported `bestmove (none)` (checkmate or stalemate) */
  isTerminal?: boolean;
}

const FILES = 'abcdefgh';

export function stateToFen(state: GameState): string | null {
  // Standard Stockfish only supports 8x8 standard boards without Kings missing, fused pieces, or gift boxes
  if (state.board.length !== 8) {
    return null;
  }
  if ((state.giftBoxes?.length ?? 0) > 0) {
    return null;
  }
  if (state.board.some((row) => row.some((p) => p?.fusionTypes && p.fusionTypes.length > 1))) {
    return null;
  }
  // Standard Stockfish crashes or refuses FENs missing either King
  if (!findKing(state.board, 'w') || !findKing(state.board, 'b')) {
    return null;
  }
  // If the opponent's King is already in check on our turn (e.g. opponent ignored checkmate),
  // standard Stockfish treats the FEN as illegal and may return invalid/empty moves.
  if (state.inCheck[opposite(state.turn)]) {
    return null;
  }

  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let rowStr = '';
    for (let c = 0; c < 8; c++) {
      const p = state.board[r][c];
      if (!p) {
        empty += 1;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }

  const placement = rows.join('/');
  const activeColor = state.turn;

  let castling = '';
  if (state.castling.wK) castling += 'K';
  if (state.castling.wQ) castling += 'Q';
  if (state.castling.bK) castling += 'k';
  if (state.castling.bQ) castling += 'q';
  if (!castling) castling = '-';

  const ep = state.enPassant
    ? `${FILES[state.enPassant.c]}${8 - state.enPassant.r}`
    : '-';

  return `${placement} ${activeColor} ${castling} ${ep} ${state.halfMoveClock} ${state.fullMoveNumber}`;
}

export function uciToMoveCoords(uci: string): {
  from: { r: number; c: number };
  to: { r: number; c: number };
  promo?: 'q' | 'r' | 'b' | 'n';
} | null {
  if (!uci || uci.length < 4) return null;
  const fc = FILES.indexOf(uci[0]);
  const fr = 8 - Number(uci[1]);
  const tc = FILES.indexOf(uci[2]);
  const tr = 8 - Number(uci[3]);
  if (
    fc < 0 || fc > 7 ||
    fr < 0 || fr > 7 ||
    tc < 0 || tc > 7 ||
    tr < 0 || tr > 7
  ) {
    return null;
  }
  const promoChar = uci[4];
  const promo =
    promoChar === 'q' || promoChar === 'r' || promoChar === 'b' || promoChar === 'n'
      ? promoChar
      : undefined;
  return { from: { r: fr, c: fc }, to: { r: tr, c: tc }, promo };
}

interface ActiveSearch {
  cancel: () => void;
  done: Promise<void>;
}

class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<boolean> | null = null;
  private activeSearch: ActiveSearch | null = null;
  private queue: Promise<void> = Promise.resolve();
  private latestAnalyzeId = 0;
  private nextAnalyzeId = 1;
  private currentSkillLevel: number | null = null;
  private currentMultiPv: number | null = null;

  private ensureWorker(): Promise<boolean> {
    if (this.ready && this.worker) return Promise.resolve(true);
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<boolean>((resolve) => {
      try {
        const useWasm = typeof WebAssembly === 'object';
        const workerPath = useWasm
          ? '/stockfish/stockfish.wasm.js'
          : '/stockfish/stockfish.js';
        const worker = new Worker(workerPath);
        this.worker = worker;

        let settled = false;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.ready = ok;
          if (!ok) {
            this.terminate();
          }
          resolve(ok);
        };

        const timer = setTimeout(() => done(false), 8000);

        const onMsg = (ev: MessageEvent) => {
          const line = typeof ev.data === 'string' ? ev.data : '';
          if (line.includes('uciok')) {
            worker.postMessage('isready');
          } else if (line.includes('readyok')) {
            worker.removeEventListener('message', onMsg);
            done(true);
          }
        };

        worker.addEventListener('message', onMsg);
        worker.addEventListener('error', () => done(false), { once: true });
        worker.postMessage('uci');
      } catch {
        this.initPromise = null;
        resolve(false);
      }
    });

    return this.initPromise;
  }

  private waitForReady(worker: Worker, timeoutMs = 2500): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        resolve(ok);
      };
      const onMsg = (ev: MessageEvent) => {
        const line = typeof ev.data === 'string' ? ev.data : '';
        if (line.includes('readyok')) {
          done(true);
        }
      };
      const timer = setTimeout(() => done(false), timeoutMs);
      worker.addEventListener('message', onMsg);
      try {
        worker.postMessage('isready');
      } catch {
        done(false);
      }
    });
  }

  private async drainActiveSearch(): Promise<void> {
    const active = this.activeSearch;
    if (!active) return;
    active.cancel();
    await active.done;
  }

  private async configureOptions(
    worker: Worker,
    skillLevel: number,
    multiPv: number
  ): Promise<void> {
    let changed = false;
    if (this.currentSkillLevel !== skillLevel) {
      worker.postMessage(`setoption name Skill Level value ${skillLevel}`);
      this.currentSkillLevel = skillLevel;
      changed = true;
    }
    if (this.currentMultiPv !== multiPv) {
      worker.postMessage(`setoption name MultiPV value ${multiPv}`);
      this.currentMultiPv = multiPv;
      changed = true;
    }
    // Always sync with readyok so no stale output from a prior search leaks into this one
    await this.waitForReady(worker, changed ? 3000 : 1500);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  /**
   * Stops any active search and clears Stockfish's hash table (e.g. before a new game review).
   */
  public async newGame(): Promise<void> {
    await this.drainActiveSearch();
    await this.enqueue(async () => {
      const ok = await this.ensureWorker();
      if (!ok || !this.worker) return;
      try {
        this.worker.postMessage('ucinewgame');
      } catch {
        // ignore
      }
      await this.waitForReady(this.worker, 3000);
    });
  }

  public async getBestMoves(
    fen: string,
    opts: {
      skillLevel: number;
      depth: number;
      moveTimeMs: number;
      multiPv?: number;
      timeoutMs?: number;
    }
  ): Promise<string[]> {
    return this.enqueue(async () => {
      const ok = await this.ensureWorker();
      if (!ok || !this.worker) return [];

      const worker = this.worker;
      const multiPv = Math.max(1, opts.multiPv ?? 4);
      const timeoutMs = opts.timeoutMs ?? opts.moveTimeMs + 3500;

      await this.configureOptions(worker, opts.skillLevel, multiPv);

      return new Promise<string[]>((resolve) => {
        const pvMap = new Map<number, string>();
        let bestMove = '';
        let settled = false;
        let stopSent = false;

        let resolveDone!: () => void;
        const done = new Promise<void>((r) => {
          resolveDone = r;
        });

        const sendStop = () => {
          if (stopSent) return;
          stopSent = true;
          try {
            worker.postMessage('stop');
          } catch {
            // ignore
          }
        };

        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          clearTimeout(forceTimer);
          worker.removeEventListener('message', onMsg);
          if (this.activeSearch?.done === done) {
            this.activeSearch = null;
          }
          resolveDone();

          const ordered: string[] = [];
          if (bestMove && bestMove !== '(none)') ordered.push(bestMove);
          const keys = Array.from(pvMap.keys()).sort((a, b) => a - b);
          for (const k of keys) {
            const mv = pvMap.get(k);
            if (mv && mv !== '(none)' && !ordered.includes(mv)) {
              ordered.push(mv);
            }
          }
          resolve(ordered);
        };

        let forceTimer: ReturnType<typeof setTimeout> | undefined;
        const timer = setTimeout(() => {
          sendStop();
          // Give Stockfish a brief window to emit bestmove before forcibly finishing
          forceTimer = setTimeout(finish, 600);
        }, timeoutMs);

        const onMsg = (ev: MessageEvent) => {
          const line = typeof ev.data === 'string' ? ev.data : '';
          if (line.startsWith('info ')) {
            if (line.includes('lowerbound') || line.includes('upperbound')) return;
            const mpvMatch = line.match(/\bmultipv (\d+)/);
            const pvMatch = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
            if (pvMatch) {
              const idx = mpvMatch ? Number(mpvMatch[1]) : 1;
              pvMap.set(idx, pvMatch[1]);
            }
          } else if (line.startsWith('bestmove ')) {
            const parts = line.split(/\s+/);
            bestMove = parts[1] ?? '';
            finish();
          }
        };

        this.activeSearch = { cancel: sendStop, done };
        worker.addEventListener('message', onMsg);
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go depth ${opts.depth} movetime ${opts.moveTimeMs}`);
      });
    });
  }

  public async analyzePosition(
    fen: string,
    opts: {
      depth?: number;
      moveTimeMs?: number;
      multiPv?: number;
      timeoutMs?: number;
    } = {}
  ): Promise<StockfishAnalysisResult | null> {
    const analyzeId = this.nextAnalyzeId++;
    this.latestAnalyzeId = analyzeId;

    // Cancel any in-flight search so this newer request doesn't wait unnecessarily
    this.stop();

    return this.enqueue(async () => {
      // Skip stale requests that were superseded while queued
      if (this.latestAnalyzeId !== analyzeId) return null;

      const ok = await this.ensureWorker();
      if (!ok || !this.worker) return null;
      if (this.latestAnalyzeId !== analyzeId) return null;

      const worker = this.worker;
      const depth = opts.depth ?? 12;
      const moveTimeMs = opts.moveTimeMs ?? 500;
      const multiPv = Math.max(1, opts.multiPv ?? 3);
      const timeoutMs = opts.timeoutMs ?? moveTimeMs + 4500;

      // UCI scores are ALWAYS from the side-to-move's perspective.
      // Normalize to White's perspective (+ = White better, - = Black better).
      const sideToMove = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
      const sign = sideToMove === 'w' ? 1 : -1;

      await this.configureOptions(worker, 20, multiPv);
      if (this.latestAnalyzeId !== analyzeId) return null;

      return new Promise<StockfishAnalysisResult | null>((resolve) => {
        const lineMap = new Map<number, StockfishEvalLine>();
        let terminalScore: { cp: number | null; mate: number | null } | null = null;
        let bestMove = '';
        let isTerminal = false;
        let maxDepth = 0;
        let settled = false;
        let stopSent = false;

        let resolveDone!: () => void;
        const done = new Promise<void>((r) => {
          resolveDone = r;
        });

        const sendStop = () => {
          if (stopSent) return;
          stopSent = true;
          try {
            worker.postMessage('stop');
          } catch {
            // ignore
          }
        };

        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          clearTimeout(forceTimer);
          worker.removeEventListener('message', onMsg);
          if (this.activeSearch?.done === done) {
            this.activeSearch = null;
          }
          resolveDone();

          const lines = Array.from(lineMap.values()).sort((a, b) => a.multiPv - b.multiPv);

          // Handle terminal checkmate / stalemate where Stockfish emits no `pv`
          if (lines.length === 0 && terminalScore) {
            lines.push({
              multiPv: 1,
              uci: '',
              cp: terminalScore.cp,
              mate: terminalScore.mate,
              pv: [],
              depth: maxDepth,
            });
          }

          if (!bestMove && !isTerminal && lines[0]?.uci) {
            bestMove = lines[0].uci;
          }

          resolve({ bestMove, depth: maxDepth, lines, isTerminal });
        };

        let forceTimer: ReturnType<typeof setTimeout> | undefined;
        const timer = setTimeout(() => {
          sendStop();
          forceTimer = setTimeout(finish, 800);
        }, timeoutMs);

        const onMsg = (ev: MessageEvent) => {
          const line = typeof ev.data === 'string' ? ev.data : '';
          if (line.startsWith('info ')) {
            if (line.includes('lowerbound') || line.includes('upperbound')) return;
            const depthMatch = line.match(/\bdepth (\d+)/);
            const mpvMatch = line.match(/\bmultipv (\d+)/);
            const cpMatch = line.match(/\bscore cp (-?\d+)/);
            const mateMatch = line.match(/\bscore mate (-?\d+)/);
            const pvMatch = line.match(/\bpv (.+)$/);

            const d = depthMatch ? Number(depthMatch[1]) : 0;
            const mpv = mpvMatch ? Number(mpvMatch[1]) : 1;

            if (cpMatch || mateMatch) {
              const rawCp = cpMatch ? Number(cpMatch[1]) : null;
              const rawMate = mateMatch ? Number(mateMatch[1]) : null;
              const normCp = rawCp === null ? null : rawCp === 0 ? 0 : rawCp * sign;
              const normMate = rawMate === null ? null : rawMate === 0 ? 0 : rawMate * sign;

              if (pvMatch) {
                const pvTokens = pvMatch[1].trim().split(/\s+/);
                const uci = pvTokens[0] ?? '';
                if (!uci) return;
                if (d > maxDepth) maxDepth = d;

                const existing = lineMap.get(mpv);
                if (!existing || d >= existing.depth) {
                  lineMap.set(mpv, {
                    multiPv: mpv,
                    uci,
                    cp: normCp,
                    mate: normMate,
                    pv: pvTokens.slice(0, 8),
                    depth: d,
                  });
                }
              } else if (rawMate === 0 || (d === 0 && rawCp === 0)) {
                // Checkmate (mate 0) or stalemate (depth 0, cp 0) has no PV line
                terminalScore = { cp: normCp, mate: normMate };
              }
            }
          } else if (line.startsWith('bestmove ')) {
            const parts = line.split(/\s+/);
            const rawBest = parts[1] ?? '';
            if (!rawBest || rawBest === '(none)') {
              bestMove = '';
              isTerminal = true;
            } else {
              bestMove = rawBest;
            }
            finish();
          }
        };

        this.activeSearch = { cancel: sendStop, done };
        worker.addEventListener('message', onMsg);
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go depth ${depth} movetime ${moveTimeMs}`);
      });
    });
  }

  public stop() {
    // Invalidate any pending queued analyzePosition requests
    if (this.activeSearch) {
      this.activeSearch.cancel();
    }
  }

  public terminate() {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    this.ready = false;
    this.initPromise = null;
    this.activeSearch = null;
    this.currentSkillLevel = null;
    this.currentMultiPv = null;
  }
}

export const stockfishClient = new StockfishClient();
