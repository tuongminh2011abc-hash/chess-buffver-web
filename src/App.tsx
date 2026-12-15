import { useEffect, useMemo, useState } from 'react';
import { ChessBoard } from './components/ChessBoard';
import { BuffDraftModal, GameOverModal, GameSettingsModal } from './components/Modals';
import { PlayerBar, computeMaterialDiff } from './components/PlayerBar';
import { RightPanel, type ActiveBuffTargetState } from './components/RightPanel';
import { Sidebar } from './components/Sidebar';
import {
  activateFreeBuff,
  createInitialState,
  executeFreezeEnemy,
  executeInstantPromote,
  executeMove,
  executePawnRevive,
  executePawnSidestep,
  executeSnipeOrMeteor,
  executeSwapAllies,
  getLegalMovesForGame,
  getRookSnipeTargets,
  inBounds,
  opposite,
  rejectBuffDraft,
  replaceBuffFromDraft,
  rerollBuffDraft,
  selectBuffFromDraft,
} from './engine/chessEngine';
import type { BuffDef, BuffInstance, GameSettings, GameState, PieceType, Pos } from './engine/types';
import { sound } from './utils/sound';

function posEq(a: Pos, b: Pos): boolean {
  return a.r === b.r && a.c === b.c;
}

export function App() {
  const [game, setGame] = useState<GameState>(() => createInitialState());
  const [selectedSquare, setSelectedSquare] = useState<Pos | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [activeNav, setActiveNav] = useState('play');
  const [activeTab, setActiveTab] = useState<'play' | 'rules'>('play');
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [selectedMinutes, setSelectedMinutes] = useState<number | null>(10);
  const [clocks, setClocks] = useState<{ w: number | null; b: number | null }>({
    w: 600,
    b: 600,
  });

  const [activeBuffTarget, setActiveBuffTarget] =
    useState<ActiveBuffTargetState | null>(null);
  const [showGameOverModal, setShowGameOverModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Clock ticker
  useEffect(() => {
    if (
      game.status !== 'playing' ||
      selectedMinutes === null ||
      game.history.length === 0 ||
      game.pendingBuffDraft ||
      game.pendingPromotion
    ) {
      return;
    }

    const timer = setInterval(() => {
      setClocks((prev) => {
        const current = prev[game.turn];
        if (current === null) return prev;
        if (current <= 1) {
          const winner = opposite(game.turn);
          sound.gameOver();
          setGame((g) => ({
            ...g,
            status: 'finished',
            result: {
              winner,
              reason: `${game.turn === 'w' ? 'Trắng' : 'Đen'} đã hết thời gian!`,
            },
          }));
          setShowGameOverModal(true);
          return { ...prev, [game.turn]: 0 };
        }
        return { ...prev, [game.turn]: current - 1 };
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [
    game.status,
    game.turn,
    game.history.length,
    game.pendingBuffDraft,
    game.pendingPromotion,
    selectedMinutes,
  ]);

  const legalMoves = useMemo(() => getLegalMovesForGame(game), [game]);

  const applyGameTransition = (next: GameState, wasCapture = false, wasCastle = false) => {
    const prevHistLen = game.history.length;
    setGame(next);
    setSelectedSquare(null);
    setActiveBuffTarget(null);
    setViewIndex(null);

    if (next.status === 'finished') {
      sound.gameOver();
      setShowGameOverModal(true);
    } else if (next.inCheck[next.turn]) {
      sound.check();
    } else if (wasCastle) {
      sound.castle();
    } else if (wasCapture) {
      sound.capture();
    } else {
      sound.move();
    }

    if (next.history.length > prevHistLen) {
      const latest = next.history[next.history.length - 1];
      if (latest.kingLost) {
        triggerToast(
          `💀 Vua ${latest.kingLost === 'w' ? 'Trắng' : 'Đen'} bị ăn! Mất toàn bộ Buff!`
        );
      } else if (latest.buffGained) {
        sound.buff();
        triggerToast(
          `✨ ${latest.buffGained.color === 'w' ? 'Trắng' : 'Đen'} nhận Buff: ${latest.buffGained.buff.icon} ${latest.buffGained.buff.name}`
        );
      }
    }
  };

  // Compute valid target squares when an active buff is in targeting mode
  const buffTargetSquares = useMemo<Pos[]>(() => {
    if (!activeBuffTarget) return [];
    const { def, step, firstPos } = activeBuffTarget;
    const color = game.turn;
    const enemy = opposite(color);
    const out: Pos[] = [];

    if (def.id === 'pawn_revive') {
      const r = color === 'w' ? 6 : 1;
      for (let c = 0; c < 8; c++) {
        if (!game.board[r][c]) out.push({ r, c });
      }
    } else if (def.id === 'freeze_enemy' || def.id === 'meteor_strike') {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (p && p.color === enemy && p.type !== 'k') out.push({ r, c });
        }
      }
    } else if (def.id === 'rook_snipe') {
      return getRookSnipeTargets(game.board, color);
    } else if (def.id === 'instant_promote') {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (p && p.color === color && p.type === 'p') out.push({ r, c });
        }
      }
    } else if (def.id === 'pawn_sidestep') {
      if (step === 1) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && p.type === 'p') {
              const hasLeft = inBounds(r, c - 1) && !game.board[r][c - 1];
              const hasRight = inBounds(r, c + 1) && !game.board[r][c + 1];
              if (hasLeft || hasRight) out.push({ r, c });
            }
          }
        }
      } else if (step === 2 && firstPos) {
        for (const dc of [-1, 1]) {
          const nc = firstPos.c + dc;
          if (inBounds(firstPos.r, nc) && !game.board[firstPos.r][nc]) {
            out.push({ r: firstPos.r, c: nc });
          }
        }
      }
    } else if (def.id === 'swap_allies') {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (p && p.color === color && (!firstPos || !posEq(firstPos, { r, c }))) {
            out.push({ r, c });
          }
        }
      }
    }

    return out;
  }, [activeBuffTarget, game.board, game.turn]);

  const handleSquareClick = (pos: Pos) => {
    if (viewIndex !== null || game.status !== 'playing') return;
    if (game.pendingPromotion || game.pendingBuffDraft) return;

    // 1. Handle Active Buff Targeting Mode
    if (activeBuffTarget) {
      const isTarget = buffTargetSquares.some((p) => posEq(p, pos));
      if (!isTarget) {
        setActiveBuffTarget(null);
        return;
      }

      const { instanceId, def, step, firstPos } = activeBuffTarget;
      if (def.id === 'pawn_revive') {
        sound.buff();
        applyGameTransition(executePawnRevive(game, instanceId, pos));
      } else if (def.id === 'freeze_enemy') {
        sound.buff();
        applyGameTransition(executeFreezeEnemy(game, instanceId, pos));
      } else if (def.id === 'rook_snipe' || def.id === 'meteor_strike') {
        sound.buff();
        applyGameTransition(executeSnipeOrMeteor(game, instanceId, def.id, pos), true);
      } else if (def.id === 'instant_promote') {
        sound.buff();
        applyGameTransition(executeInstantPromote(game, instanceId, pos));
      } else if (def.id === 'pawn_sidestep') {
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos });
        } else if (step === 2 && firstPos) {
          sound.buff();
          applyGameTransition(executePawnSidestep(game, instanceId, firstPos, pos));
        }
      } else if (def.id === 'swap_allies') {
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos });
        } else if (step === 2 && firstPos) {
          sound.buff();
          applyGameTransition(executeSwapAllies(game, instanceId, firstPos, pos));
        }
      }
      return;
    }

    // 2. Standard Chess Move Selection
    if (selectedSquare) {
      const move = legalMoves.find(
        (m) => posEq(m.from, selectedSquare) && posEq(m.to, pos)
      );
      if (move) {
        const next = executeMove(game, move);
        applyGameTransition(next, !!move.captured, !!move.isCastle);
        return;
      }
    }

    const clickedPiece = game.board[pos.r][pos.c];
    if (clickedPiece && clickedPiece.color === game.turn) {
      setSelectedSquare(pos);
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePieceDrop = (from: Pos, to: Pos) => {
    if (viewIndex !== null || game.status !== 'playing' || activeBuffTarget) return;
    const move = legalMoves.find((m) => posEq(m.from, from) && posEq(m.to, to));
    if (move) {
      const next = executeMove(game, move);
      applyGameTransition(next, !!move.captured, !!move.isCastle);
    }
  };

  const handleSelectPromotion = (type: PieceType) => {
    if (!game.pendingPromotion) return;
    const { from, to, isCastle, isEnPassant } = game.pendingPromotion;
    const piece = game.board[from.r][from.c];
    if (!piece) return;
    const move = {
      from,
      to,
      piece,
      captured: game.board[to.r][to.c],
      isCastle,
      isEnPassant,
    };
    const next = executeMove(game, move, type);
    applyGameTransition(next, !!move.captured, false);
  };

  const handleTriggerActiveBuff = (inst: BuffInstance, def: BuffDef) => {
    if (game.status !== 'playing' || viewIndex !== null) return;
    setSelectedSquare(null);

    if (def.id === 'pawn_forward_capture' || def.id === 'double_turn') {
      sound.buff();
      const next = activateFreeBuff(game, inst.instanceId, def.id);
      setGame(next);
      triggerToast(`✨ Đã kích hoạt: ${def.icon} ${def.name}`);
      return;
    }

    // Check if there are valid targets before entering targeting mode
    if (def.id === 'rook_snipe' && getRookSnipeTargets(game.board, game.turn).length === 0) {
      triggerToast('⚠️ Không có Tốt/Mã/Tượng địch nào trong tầm bắn của Xe!');
      return;
    }

    setActiveBuffTarget({ instanceId: inst.instanceId, def, step: 1 });
  };

  const handleNewGame = (minutes: number | null, customSettings?: GameSettings) => {
    setSelectedMinutes(minutes);
    const sec = minutes === null ? null : minutes * 60;
    setClocks({ w: sec, b: sec });
    setGame((prev) => createInitialState(customSettings ?? prev.settings));
    setSelectedSquare(null);
    setActiveBuffTarget(null);
    setViewIndex(null);
    setShowGameOverModal(false);
    setShowSettingsModal(false);
  };

  const handleResign = () => {
    if (game.status !== 'playing') return;
    const winner = opposite(game.turn);
    sound.gameOver();
    setGame((g) => ({
      ...g,
      status: 'finished',
      result: {
        winner,
        reason: `${g.turn === 'w' ? 'Trắng' : 'Đen'} đã đầu hàng!`,
      },
    }));
    setShowGameOverModal(true);
  };

  const handleDraw = () => {
    if (game.status !== 'playing') return;
    sound.gameOver();
    setGame((g) => ({
      ...g,
      status: 'finished',
      result: { winner: 'draw', reason: 'Hai bên đồng ý hòa!' },
    }));
    setShowGameOverModal(true);
  };

  const displayBoard =
    viewIndex !== null && game.history[viewIndex]
      ? game.history[viewIndex].boardSnapshot
      : game.board;

  const displayLastMove =
    viewIndex !== null && game.history[viewIndex]
      ? game.history[viewIndex].lastMove
      : game.lastMove;

  const materialDiff = computeMaterialDiff(game.capturedBy.w, game.capturedBy.b);

  const topColor = flipped ? 'w' : 'b';
  const bottomColor = flipped ? 'b' : 'w';

  const renderPlayerBar = (color: 'w' | 'b') => (
    <PlayerBar
      color={color}
      name={color === 'w' ? 'Người chơi 1 (Trắng)' : 'Người chơi 2 (Đen)'}
      rating={1200}
      isActiveTurn={game.status === 'playing' && game.turn === color}
      timeSeconds={clocks[color]}
      capturedPieces={game.capturedBy[color]}
      materialAdvantage={
        color === 'w'
          ? materialDiff > 0
            ? materialDiff
            : 0
          : materialDiff < 0
          ? -materialDiff
          : 0
      }
      kingCaptured={game.kingCaptured[color]}
      isCheckmateIgnoreKing={game.isCheckmateIgnoreKing && game.turn === color}
    />
  );

  return (
    <div className="app-shell">
      <Sidebar
        activeNav={activeNav}
        onSelectNav={(nav) => {
          setActiveNav(nav);
          if (nav !== 'play') {
            triggerToast('Bản Demo hiện đang tập trung vào chế độ Chơi cờ 2 người.');
          }
        }}
        soundEnabled={soundEnabled}
        onToggleSound={() => {
          const next = !soundEnabled;
          sound.enabled = next;
          setSoundEnabled(next);
        }}
        onOpenRules={() => setActiveTab('rules')}
      />

      <main className="main-workspace">
        <div className="board-section">
          <div className="board-column">
            {renderPlayerBar(topColor)}

            <ChessBoard
              board={displayBoard}
              flipped={flipped}
              turn={game.turn}
              inCheck={viewIndex === null ? game.inCheck : { w: false, b: false }}
              lastMove={displayLastMove}
              legalMoves={viewIndex === null ? legalMoves : []}
              selectedSquare={viewIndex === null ? selectedSquare : null}
              onSquareClick={handleSquareClick}
              onPieceDrop={handlePieceDrop}
              pendingPromotion={viewIndex === null ? game.pendingPromotion : null}
              onSelectPromotion={handleSelectPromotion}
              buffTargetSquares={buffTargetSquares}
              buffSelectedSquares={
                activeBuffTarget?.firstPos ? [activeBuffTarget.firstPos] : []
              }
              isReviewMode={viewIndex !== null}
            />

            {renderPlayerBar(bottomColor)}
          </div>

          <div className="board-strip">
            <button
              className="strip-btn"
              title="Xoay bàn cờ"
              onClick={() => setFlipped((f) => !f)}
            >
              ⇅
            </button>
            <button
              className="strip-btn"
              title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
              onClick={() => {
                const next = !soundEnabled;
                sound.enabled = next;
                setSoundEnabled(next);
              }}
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            <button
              className="strip-btn"
              title="Luật & Danh sách Buff"
              onClick={() => setActiveTab((t) => (t === 'play' ? 'rules' : 'play'))}
            >
              ℹ️
            </button>
          </div>
        </div>

        <RightPanel
          game={game}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          viewIndex={viewIndex}
          onSelectPly={setViewIndex}
          onFlipBoard={() => setFlipped((f) => !f)}
          onNewGame={(mins) => handleNewGame(mins)}
          onOpenSettings={() => setShowSettingsModal(true)}
          selectedMinutes={selectedMinutes}
          onResign={handleResign}
          onDraw={handleDraw}
          activeBuffTarget={activeBuffTarget}
          onTriggerActiveBuff={handleTriggerActiveBuff}
          onCancelActiveBuff={() => setActiveBuffTarget(null)}
        />
      </main>

      {game.pendingBuffDraft && (
        <BuffDraftModal
          draft={game.pendingBuffDraft}
          tierMax={game.settings.tierConfig[game.pendingBuffDraft.tier].max}
          existingBuffs={game.buffs[game.pendingBuffDraft.color]}
          rerollsLeft={game.rerollsLeft[game.pendingBuffDraft.color]}
          maxRerolls={game.settings.maxRerolls}
          onSelectBuff={(buff) => {
            sound.buff();
            const next = selectBuffFromDraft(game, buff);
            setGame(next);
            if (!next.pendingBuffDraft) {
              triggerToast(
                `✨ ${game.pendingBuffDraft!.color === 'w' ? 'Trắng' : 'Đen'} đã chọn: ${buff.icon} ${buff.name}`
              );
            }
          }}
          onReroll={() => {
            sound.move();
            setGame((g) => rerollBuffDraft(g));
          }}
          onReject={() => {
            sound.move();
            const c = game.pendingBuffDraft?.color;
            setGame((g) => rejectBuffDraft(g));
            triggerToast(
              `🚫 ${c === 'w' ? 'Trắng' : 'Đen'} đã từ chối nhận Buff (+1 Reroll!)`
            );
          }}
          onChooseReplace={(replaceId) => {
            sound.buff();
            const picked = game.pendingBuffDraft?.selectedNewBuff;
            setGame((g) => replaceBuffFromDraft(g, replaceId));
            if (replaceId && picked) {
              triggerToast(`✨ Đã thay thế bằng: ${picked.icon} ${picked.name}`);
            }
          }}
        />
      )}

      {showSettingsModal && (
        <GameSettingsModal
          currentSettings={game.settings}
          currentMinutes={selectedMinutes}
          onStartGame={(newSettings, mins) => handleNewGame(mins, newSettings)}
          onClose={() => setShowSettingsModal(false)}
        />
      )}

      {showGameOverModal && (
        <GameOverModal
          game={game}
          onNewGame={() => handleNewGame(selectedMinutes)}
          onClose={() => setShowGameOverModal(false)}
        />
      )}

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            left: 165,
            background: '#211f1d',
            color: '#fff',
            border: '1px solid #81b64c',
            borderRadius: 6,
            padding: '10px 16px',
            fontSize: 13,
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
            zIndex: 60,
            animation: 'popIn 0.16s ease-out',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
