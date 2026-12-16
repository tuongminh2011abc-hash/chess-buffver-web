import { useEffect, useMemo, useRef, useState } from 'react';
import { ChessBoard } from './components/ChessBoard';
import {
  BuffDraftModal,
  GameOverModal,
  GameSettingsModal,
  OnlineRoomModal,
} from './components/Modals';
import { pushRoomState, subscribeToRoom, type OnlineSession } from './firebase/onlineRoom';
import { PlayerBar, computeMaterialDiff } from './components/PlayerBar';
import { RightPanel, type ActiveBuffTargetState } from './components/RightPanel';
import { Sidebar } from './components/Sidebar';
import { STANDARD_GAME_SETTINGS } from './engine/buffs';
import {
  activateFreeBuff,
  createInitialState,
  executeFreezeEnemy,
  executeInstantPromote,
  executeMove,
  executePawnForwardCapture,
  executePawnRetreatAssign,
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
  const [game, setGame] = useState<GameState>(() =>
    createInitialState(STANDARD_GAME_SETTINGS)
  );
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
  const [showOnlineModal, setShowOnlineModal] = useState(false);
  const [onlineSession, setOnlineSession] = useState<OnlineSession | null>(null);
  const lastSyncedJsonRef = useRef<string>('');
  const [toast, setToast] = useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Subscribe to online room updates
  useEffect(() => {
    if (!onlineSession?.code) return;
    const unsub = subscribeToRoom(
      onlineSession.code,
      (room) => {
        setOnlineSession((prev) => {
          if (!prev) return prev;
          if (prev.status === 'waiting' && room.status === 'playing' && room.guest) {
            triggerToast(`🎉 ${room.guest.name} đã vào phòng! Trận đấu bắt đầu!`);
          }
          return {
            ...prev,
            hostName: room.host.name,
            guestName: room.guest?.name ?? null,
            status: room.status,
            turnStartedAt: room.turnStartedAt,
          };
        });

        if (room.stateJson && room.stateJson !== lastSyncedJsonRef.current) {
          lastSyncedJsonRef.current = room.stateJson;
          const remoteState = JSON.parse(room.stateJson) as GameState;
          setGame(remoteState);
          setClocks(room.clocks);
          setSelectedSquare(null);
          setActiveBuffTarget(null);
          setViewIndex(null);
          if (remoteState.status === 'finished') {
            sound.gameOver();
            setShowGameOverModal(true);
          }
        }
      },
      () => {
        triggerToast('⚠️ Mất kết nối tạm thời với phòng Online.');
      }
    );
    return () => unsub();
  }, [onlineSession?.code]);

  const syncOnlineIfNeeded = (
    nextState: GameState,
    nextClocks: { w: number | null; b: number | null } = clocks
  ) => {
    if (!onlineSession) return;
    lastSyncedJsonRef.current = JSON.stringify(nextState);
    void pushRoomState(onlineSession.code, nextState, nextClocks);
  };

  // Clock ticker
  useEffect(() => {
    if (
      game.status !== 'playing' ||
      selectedMinutes === null ||
      game.history.length === 0 ||
      game.pendingBuffDraft ||
      game.pendingPromotion ||
      onlineSession?.status === 'waiting'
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
    syncOnlineIfNeeded(next);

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
    const { def, step, firstPos, selectedPositions = [] } = activeBuffTarget;
    const color = game.turn;
    const enemy = opposite(color);
    const out: Pos[] = [];

    if (def.id === 'pawn_revive') {
      const r = color === 'w' ? 6 : 1;
      for (let c = 0; c < 8; c++) {
        if (!game.board[r][c]) out.push({ r, c });
      }
    } else if (def.id === 'freeze_enemy') {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (p && p.color === enemy && p.type !== 'k') out.push({ r, c });
        }
      }
    } else if (def.id === 'meteor_strike') {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (p && p.color === enemy && p.type !== 'k' && p.type !== 'q') {
            out.push({ r, c });
          }
        }
      }
    } else if (def.id === 'rook_snipe') {
      return getRookSnipeTargets(game.board, color);
    } else if (def.id === 'pawn_retreat') {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (
            p &&
            p.color === color &&
            p.type === 'p' &&
            !p.canRetreat &&
            (!firstPos || !posEq(firstPos, { r, c }))
          ) {
            out.push({ r, c });
          }
        }
      }
    } else if (def.id === 'pawn_forward_capture') {
      const dir = color === 'w' ? -1 : 1;
      if (step === 1) {
        for (let r = 0; r < 8; r++) {
          for (let c = 0; c < 8; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && p.type === 'p') {
              const nr = r + dir;
              if (inBounds(nr, c)) {
                const target = game.board[nr][c];
                const enemyHasRookArmor = game.buffs[enemy].some(
                  (b) => b.defId === 'rook_armor'
                );
                if (
                  target &&
                  target.color === enemy &&
                  !(target.type === 'r' && enemyHasRookArmor)
                ) {
                  out.push({ r, c });
                }
              }
            }
          }
        }
      } else if (step === 2 && firstPos) {
        const nr = firstPos.r + dir;
        if (inBounds(nr, firstPos.c) && game.board[nr][firstPos.c]?.color === enemy) {
          out.push({ r: nr, c: firstPos.c });
        }
      }
    } else if (def.id === 'instant_promote') {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (!p || p.color !== color) continue;
          const pos = { r, c };
          if (selectedPositions.some((sp) => posEq(sp, pos))) continue;
          if (step === 1 && p.type === 'p') {
            out.push(pos);
          } else if (step === 2 && (p.type === 'n' || p.type === 'b')) {
            out.push(pos);
          } else if ((step === 3 || step === 4) && p.type === 'p') {
            out.push(pos);
          }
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
  }, [activeBuffTarget, game.board, game.turn, game.buffs]);

  const handleSquareClick = (pos: Pos) => {
    if (viewIndex !== null || game.status !== 'playing') return;
    if (game.pendingPromotion || game.pendingBuffDraft) return;
    if (onlineSession) {
      if (onlineSession.status === 'waiting') {
        triggerToast('⏳ Đang chờ bạn bè vào phòng...');
        return;
      }
      if (game.turn !== onlineSession.myColor) {
        triggerToast('⏳ Chưa tới lượt của bạn!');
        return;
      }
    }

    // 1. Handle Active Buff Targeting Mode
    if (activeBuffTarget) {
      const isTarget = buffTargetSquares.some((p) => posEq(p, pos));
      if (!isTarget) {
        setActiveBuffTarget(null);
        return;
      }

      const { instanceId, def, step, firstPos, selectedPositions = [] } = activeBuffTarget;
      if (def.id === 'pawn_revive') {
        sound.buff();
        applyGameTransition(executePawnRevive(game, instanceId, pos));
      } else if (def.id === 'freeze_enemy') {
        sound.buff();
        applyGameTransition(executeFreezeEnemy(game, instanceId, pos));
      } else if (def.id === 'rook_snipe' || def.id === 'meteor_strike') {
        sound.buff();
        applyGameTransition(executeSnipeOrMeteor(game, instanceId, def.id, pos), true);
      } else if (def.id === 'pawn_retreat') {
        if (step === 1) {
          const remainingEligible = buffTargetSquares.filter((p) => !posEq(p, pos));
          if (remainingEligible.length === 0) {
            sound.buff();
            applyGameTransition(executePawnRetreatAssign(game, instanceId, [pos]));
            triggerToast('↩️ Đã gắn Tốt Lùi Bước vĩnh viễn cho quân Tốt!');
          } else {
            setActiveBuffTarget({
              instanceId,
              def,
              step: 2,
              firstPos: pos,
              selectedPositions: [pos],
            });
          }
        } else if (step === 2 && firstPos) {
          sound.buff();
          applyGameTransition(executePawnRetreatAssign(game, instanceId, [firstPos, pos]));
          triggerToast('↩️ Đã gắn Tốt Lùi Bước vĩnh viễn cho 2 quân Tốt!');
        }
      } else if (def.id === 'pawn_forward_capture') {
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos });
        } else if (step === 2 && firstPos) {
          sound.buff();
          applyGameTransition(executePawnForwardCapture(game, instanceId, firstPos, pos), true);
        }
      } else if (def.id === 'instant_promote') {
        const nextSel = [...selectedPositions, pos];
        if (step < 4) {
          setActiveBuffTarget({
            instanceId,
            def,
            step: step + 1,
            firstPos: nextSel[0],
            selectedPositions: nextSel,
          });
        } else {
          sound.buff();
          applyGameTransition(
            executeInstantPromote(game, instanceId, nextSel[0], nextSel[1], nextSel[2], nextSel[3])
          );
        }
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
    if (onlineSession) {
      if (onlineSession.status === 'waiting' || game.turn !== onlineSession.myColor) {
        return;
      }
    }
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
    if (onlineSession) {
      if (onlineSession.status === 'waiting') {
        triggerToast('⏳ Đang chờ bạn bè vào phòng...');
        return;
      }
      if (game.turn !== onlineSession.myColor) {
        triggerToast('⏳ Chưa tới lượt của bạn!');
        return;
      }
    }
    setSelectedSquare(null);

    if (def.id === 'pawn_sprint') {
      if (game.pawnSprintActive[game.turn]) {
        triggerToast('⚡ Tốt Thần Tốc đã được kích hoạt sẵn!');
        return;
      }
      sound.buff();
      const next = activateFreeBuff(game, inst.instanceId, def.id);
      setGame(next);
      syncOnlineIfNeeded(next);
      triggerToast(`✨ Đã kích hoạt: ${def.icon} ${def.name}`);
      return;
    }

    if (def.id === 'double_turn') {
      sound.buff();
      const next = activateFreeBuff(game, inst.instanceId, def.id);
      setGame(next);
      syncOnlineIfNeeded(next);
      triggerToast(`✨ Đã kích hoạt: ${def.icon} ${def.name}`);
      return;
    }

    // Check if there are valid targets before entering targeting mode
    if (def.id === 'rook_snipe' && getRookSnipeTargets(game.board, game.turn).length === 0) {
      triggerToast('⚠️ Cần 2 Xe liên kết và 1 Xe ở hàng cuối có mục tiêu trong tầm bắn!');
      return;
    }

    if (def.id === 'pawn_retreat') {
      let count = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (p && p.color === game.turn && p.type === 'p' && !p.canRetreat) count += 1;
        }
      }
      if (count === 0) {
        triggerToast('⚠️ Không có quân Tốt nào chưa có khả năng Lùi Bước!');
        return;
      }
    }

    if (def.id === 'pawn_forward_capture') {
      const dir = game.turn === 'w' ? -1 : 1;
      const enemy = opposite(game.turn);
      const enemyHasRookArmor = game.buffs[enemy].some((b) => b.defId === 'rook_armor');
      let hasTarget = false;
      for (let r = 0; r < 8 && !hasTarget; r++) {
        for (let c = 0; c < 8 && !hasTarget; c++) {
          const p = game.board[r][c];
          if (p && p.color === game.turn && p.type === 'p' && inBounds(r + dir, c)) {
            const t = game.board[r + dir][c];
            if (t && t.color === enemy && !(t.type === 'r' && enemyHasRookArmor)) {
              hasTarget = true;
            }
          }
        }
      }
      if (!hasTarget) {
        triggerToast('⚠️ Không có quân Tốt nào có quân địch ngay phía trước!');
        return;
      }
    }

    if (def.id === 'instant_promote') {
      let pawns = 0;
      let minors = 0;
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const p = game.board[r][c];
          if (!p || p.color !== game.turn) continue;
          if (p.type === 'p') pawns += 1;
          else if (p.type === 'n' || p.type === 'b') minors += 1;
        }
      }
      if (pawns < 3 || minors < 1) {
        triggerToast('⚠️ Cần ít nhất 3 quân Tốt và 1 Mã hoặc Tượng để Phong Hậu Tức Thì!');
        return;
      }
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
    const winner = onlineSession
      ? opposite(onlineSession.myColor)
      : opposite(game.turn);
    const loserColor = onlineSession ? onlineSession.myColor : game.turn;
    sound.gameOver();
    const next: GameState = {
      ...game,
      status: 'finished',
      result: {
        winner,
        reason: `${loserColor === 'w' ? 'Trắng' : 'Đen'} đã đầu hàng!`,
      },
    };
    setGame(next);
    syncOnlineIfNeeded(next);
    setShowGameOverModal(true);
  };

  const handleDraw = () => {
    if (game.status !== 'playing') return;
    sound.gameOver();
    const next: GameState = {
      ...game,
      status: 'finished',
      result: { winner: 'draw', reason: 'Hai bên đồng ý hòa!' },
    };
    setGame(next);
    syncOnlineIfNeeded(next);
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

  const renderPlayerBar = (color: 'w' | 'b') => {
    const playerName = onlineSession
      ? color === 'w'
        ? `${onlineSession.hostName} (Trắng)`
        : `${onlineSession.guestName ?? 'Đang chờ...'} (Đen)`
      : color === 'w'
      ? 'Người chơi 1 (Trắng)'
      : 'Người chơi 2 (Đen)';

    return (
      <PlayerBar
        color={color}
        name={playerName}
        rating={1200}
        isActiveTurn={
          game.status === 'playing' &&
          game.turn === color &&
          onlineSession?.status !== 'waiting'
        }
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
  };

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
                activeBuffTarget?.selectedPositions && activeBuffTarget.selectedPositions.length > 0
                  ? activeBuffTarget.selectedPositions
                  : activeBuffTarget?.firstPos
                  ? [activeBuffTarget.firstPos]
                  : []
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
          onlineSession={onlineSession}
          onOpenOnline={() => setShowOnlineModal(true)}
          onLeaveOnline={() => {
            setOnlineSession(null);
            handleNewGame(selectedMinutes);
            triggerToast('Đã rời phòng Online.');
          }}
        />
      </main>

      {game.pendingBuffDraft &&
        (!onlineSession || game.pendingBuffDraft.color === onlineSession.myColor) && (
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
            syncOnlineIfNeeded(next);
            if (!next.pendingBuffDraft) {
              triggerToast(
                `✨ ${game.pendingBuffDraft!.color === 'w' ? 'Trắng' : 'Đen'} đã chọn: ${buff.icon} ${buff.name}`
              );
            }
          }}
          onReroll={() => {
            sound.move();
            const next = rerollBuffDraft(game);
            setGame(next);
            syncOnlineIfNeeded(next);
          }}
          onReject={() => {
            sound.move();
            const c = game.pendingBuffDraft?.color;
            const next = rejectBuffDraft(game);
            setGame(next);
            syncOnlineIfNeeded(next);
            triggerToast(
              `🚫 ${c === 'w' ? 'Trắng' : 'Đen'} đã từ chối nhận Buff (+1 Reroll!)`
            );
          }}
          onChooseReplace={(replaceId) => {
            sound.buff();
            const picked = game.pendingBuffDraft?.selectedNewBuff;
            const next = replaceBuffFromDraft(game, replaceId);
            setGame(next);
            syncOnlineIfNeeded(next);
            if (replaceId && picked) {
              triggerToast(`✨ Đã thay thế bằng: ${picked.icon} ${picked.name}`);
            }
          }}
        />
      )}

      {showOnlineModal && (
        <OnlineRoomModal
          currentSettings={game.settings}
          currentMinutes={selectedMinutes}
          onRoomCreated={(session, initialState, nextClocks) => {
            lastSyncedJsonRef.current = JSON.stringify(initialState);
            setOnlineSession(session);
            setGame(initialState);
            setClocks(nextClocks);
            setSelectedMinutes(session.minutes);
            setFlipped(false);
            setSelectedSquare(null);
            setActiveBuffTarget(null);
            setViewIndex(null);
            setShowGameOverModal(false);
            setShowOnlineModal(false);
            triggerToast(`🌐 Đã tạo phòng ${session.code}! Gửi mã cho bạn bè để vào.`);
          }}
          onRoomJoined={(session, gameState, nextClocks) => {
            lastSyncedJsonRef.current = JSON.stringify(gameState);
            setOnlineSession(session);
            setGame(gameState);
            setClocks(nextClocks);
            setSelectedMinutes(session.minutes);
            setFlipped(session.myColor === 'b');
            setSelectedSquare(null);
            setActiveBuffTarget(null);
            setViewIndex(null);
            setShowGameOverModal(false);
            setShowOnlineModal(false);
            triggerToast(`🎉 Đã vào phòng ${session.code} (bạn cầm ${session.myColor === 'w' ? 'Trắng' : 'Đen'})!`);
          }}
          onClose={() => setShowOnlineModal(false)}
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
