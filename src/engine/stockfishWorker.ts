import { findKing, opposite } from './chessEngine';
import type { GameState } from './types';

export type BotDifficulty = 'easy' | 'medium' | 'hard';

export interface StockfishEvalLine {
  multiPv: number;
  uci: string;
  /** Centipawn score normalized to White's perspective (+ = White better, - = Black better) */
  cp: number | null;
  /** Mate in N normalized to White's perspective (+ = White mates in N, - = Black mates in N) */
  mate: number | null;
  pv: string[];
  depth: number;
}

export interface StockfishAnalysisResult {
  bestMove: string;
  depth: number;
  lines: StockfishEvalLine[];
}

const FILES = 'abcdefgh';

export function stateToFen(state: GameState): string | null {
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

class StockfishClient {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<boolean> | null = null;
  private busy = false;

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

        const timer = setTimeout(() => done(false), 6000);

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
    const ok = await this.ensureWorker();
    if (!ok || !this.worker || this.busy) return [];

    this.busy = true;
    const worker = this.worker;
    const multiPv = opts.multiPv ?? 4;
    const timeoutMs = opts.timeoutMs ?? opts.moveTimeMs + 3500;

    return new Promise<string[]>((resolve) => {
      const pvMap = new Map<number, string>();
      let bestMove = '';
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        this.busy = false;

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

      const timer = setTimeout(() => {
        try {
          worker.postMessage('stop');
        } catch {
          // ignore
        }
        finish();
      }, timeoutMs);

      const onMsg = (ev: MessageEvent) => {
        const line = typeof ev.data === 'string' ? ev.data : '';
        if (line.startsWith('info ')) {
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

      worker.addEventListener('message', onMsg);
      worker.postMessage(`setoption name Skill Level value ${opts.skillLevel}`);
      worker.postMessage(`setoption name MultiPV value ${multiPv}`);
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${opts.depth} movetime ${opts.moveTimeMs}`);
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
    const ok = await this.ensureWorker();
    if (!ok || !this.worker) return null;

    // Wait briefly if another search is finishing
    if (this.busy) {
      this.stop();
      await new Promise((r) => setTimeout(r, 60));
      if (this.busy) return null;
    }

    this.busy = true;
    const worker = this.worker;
    const depth = opts.depth ?? 12;
    const moveTimeMs = opts.moveTimeMs ?? 350;
    const multiPv = opts.multiPv ?? 3;
    const timeoutMs = opts.timeoutMs ?? moveTimeMs + 3500;
    const sideToMove = fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
    const sign = sideToMove === 'w' ? 1 : -1;

    return new Promise<StockfishAnalysisResult | null>((resolve) => {
      const lineMap = new Map<number, StockfishEvalLine>();
      let bestMove = '';
      let maxDepth = 0;
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        worker.removeEventListener('message', onMsg);
        this.busy = false;

        const lines = Array.from(lineMap.values()).sort((a, b) => a.multiPv - b.multiPv);
        if (!bestMove && lines[0]) bestMove = lines[0].uci;
        resolve({ bestMove, depth: maxDepth, lines });
      };

      const timer = setTimeout(() => {
        try {
          worker.postMessage('stop');
        } catch {
          // ignore
        }
        finish();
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
          if (pvMatch && (cpMatch || mateMatch)) {
            const d = depthMatch ? Number(depthMatch[1]) : 0;
            const mpv = mpvMatch ? Number(mpvMatch[1]) : 1;
            const pvTokens = pvMatch[1].trim().split(/\s+/);
            const uci = pvTokens[0] ?? '';
            if (!uci) return;
            if (d > maxDepth) maxDepth = d;

            const existing = lineMap.get(mpv);
            if (!existing || d >= existing.depth) {
              lineMap.set(mpv, {
                multiPv: mpv,
                uci,
                cp: cpMatch ? Number(cpMatch[1]) * sign : null,
                mate: mateMatch ? Number(mateMatch[1]) * sign : null,
                pv: pvTokens.slice(0, 6),
                depth: d,
              });
            }
          }
        } else if (line.startsWith('bestmove ')) {
          const parts = line.split(/\s+/);
          bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : '';
          finish();
        }
      };

      worker.addEventListener('message', onMsg);
      worker.postMessage('setoption name Skill Level value 20');
      worker.postMessage(`setoption name MultiPV value ${multiPv}`);
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${depth} movetime ${moveTimeMs}`);
    });
  }

  public stop() {
    if (this.worker && this.busy) {
      try {
        this.worker.postMessage('stop');
      } catch {
        // ignore
      }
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
    this.busy = false;
  }
}

export const stockfishClient = new StockfishClient();
