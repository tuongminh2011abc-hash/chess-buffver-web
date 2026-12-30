import { useEffect, useMemo, useRef, useState } from 'react';
import { ChessBoard } from './components/ChessBoard';
import { computeVirtualPremoveState, isQueueablePremove, type PremoveEntry } from './engine/premove';
import {
  BuffDraftModal,
  GameOverModal,
  GameSettingsModal,
  OnlineRoomModal,
} from './components/Modals';
import { EventRouletteModal } from './components/EventRouletteModal';
import {
  pushRoomState,
  subscribeToRoom,
  updateRoomFields,
  type OnlineSession,
} from './firebase/onlineRoom';
import { PlayerBar, computeMaterialDiff } from './components/PlayerBar';
import { CannonSidePanel } from './components/CannonSidePanel';
import { RightPanel, type ActiveBuffTargetState } from './components/RightPanel';
import { Sidebar } from './components/Sidebar';
import { AnalysisView } from './components/AnalysisView';
import { AppSettingsModal } from './components/AppSettingsModal';
import { MatchHistoryModal } from './components/MatchHistoryModal';
import {
  loadAppSettings,
  saveAppSettings,
  type AppSettings,
} from './utils/settings';
import {
  clearMatchHistory,
  createSavedMatchFromGame,
  deleteMatchFromHistory,
  loadMatchHistory,
  saveMatchToHistory,
  type SavedMatch,
} from './utils/matchHistory';
import { BUFF_CATALOG, STANDARD_GAME_SETTINGS } from './engine/buffs';
import { stockfishClient } from './engine/stockfishWorker';
import {
  chooseBotBuffDraftAction,
  computeBotTurn,
  DEFAULT_BOT_ELO,
  getEloLabel,
  recordBotMatchOutcome,
  type BotConfig,
} from './engine/botAI';
import { createPendingEvent } from './engine/events';
import { HERO_METEOR_SKILLS, getBoardCols } from './engine/heroEngine';
import type { BuffId, Color, EventId, HeroSkillId, UltimateAnimEvent } from './engine/types';
import type { SandboxTool } from './components/SandboxPanel';
import {
  activateFreeBuff,
  applyEventWithEngine,
  applyPendingEvent,
  canFusePieces,
  canTargetWithCannon,
  createInitialState,
  executeCannonStrike,
  executeFreezeEnemy,
  executeHeroAscension,
  executeHeroSkill,
  executeInstantPromote,
  executeKnightDoubleJump,
  executeMove,
  executePawnForwardCapture,
  executePawnRetreatAssign,
  executePawnRevive,
  executePawnSidestep,
  executePieceFusion,
  executePieceStep,
  executeRookCastleAny,
  executeRookRampage,
  executeSnipeOrMeteor,
  executeSwapAllies,
  executeVoidBanish,
  executeCelestialJudgment,
  findKing,
  getActiveSkillUnavailableReason,
  getKnightJumpTargets,
  getLegalHeroAscensionSquares,
  getLegalMovesForGame,
  getMovablePieceCount,
  getRookRampageTargets,
  getRookSnipeTargets,
  pieceHasType,
  getStalemateEscapingSkills,
  inBounds,
  isQueenKnightFusion,
  isSquareAttacked,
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
  const [sandboxMode, setSandboxMode] = useState(false);
  const [sandboxBotActive, setSandboxBotActive] = useState(false);
  const [sandboxTool, setSandboxTool] = useState<SandboxTool>('play');
  const [activeTab, setActiveTab] = useState<'play' | 'setup' | 'edit' | 'rules'>('play');
  const [cannonTargeting, setCannonTargeting] = useState(false);
  const [heroSkillTargeting, setHeroSkillTargeting] = useState<{
    heroPos: Pos;
    skillId: HeroSkillId;
  } | null>(null);
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadAppSettings());
  const [soundEnabled, setSoundEnabled] = useState(() => loadAppSettings().soundEnabled);
  const [showAppSettingsModal, setShowAppSettingsModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [savedMatches, setSavedMatches] = useState<SavedMatch[]>(() => loadMatchHistory());
  const [analysisMode, setAnalysisMode] = useState(false);
  const [reviewMatch, setReviewMatch] = useState<SavedMatch | null>(null);
  const [premoves, setPremoves] = useState<PremoveEntry[]>([]);
  const matchSavedRef = useRef(false);

  const updateAppSettings = (next: AppSettings) => {
    setAppSettings(next);
    saveAppSettings(next);
    sound.enabled = next.soundEnabled;
    setSoundEnabled(next.soundEnabled);
    setSimplifiedMode(next.simplifiedMode);
    if (!next.premoveEnabled) setPremoves([]);
  };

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
  const [buffDraftTimeLeft, setBuffDraftTimeLeft] = useState<number | null>(null);
  const [countdownNum, setCountdownNum] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToast(msg);
  };

  const [activeUltimateAnim, setActiveUltimateAnim] = useState<UltimateAnimEvent | null>(null);
  const [simplifiedMode, setSimplifiedMode] = useState(() => loadAppSettings().simplifiedMode);
  const lastSeenAnimIdRef = useRef<string | null>(null);
  const [botConfig, setBotConfig] = useState<BotConfig>({
    enabled: false,
    color: 'b',
    elo: DEFAULT_BOT_ELO,
  });
  const isBotActive = !onlineSession && botConfig.enabled && (!sandboxMode || sandboxBotActive);
  const [botThinking, setBotThinking] = useState(false);
  const botUsedBuffsRef = useRef<Set<BuffId>>(new Set());
  const botOutcomeRecordedRef = useRef(false);
  const [matchStarted, setMatchStarted] = useState(false);
  const localCountdownTimerRef = useRef<number | null>(null);

  const isMatchLocked =
    !sandboxMode &&
    (onlineSession
      ? onlineSession.status === 'playing' || onlineSession.status === 'countdown'
      : matchStarted && game.status === 'playing');

  const startLocalCountdown = (minutes: number | null, customSettings?: GameSettings) => {
    if (localCountdownTimerRef.current) {
      window.clearInterval(localCountdownTimerRef.current);
      localCountdownTimerRef.current = null;
    }
    botUsedBuffsRef.current.clear();
    botOutcomeRecordedRef.current = false;
    matchSavedRef.current = false;
    setPremoves([]);
    stockfishClient.stop();
    setBotThinking(false);
    setSelectedMinutes(minutes);
    const sec = minutes === null ? null : minutes * 60;
    setClocks({ w: sec, b: sec });
    setGame((prev) => createInitialState(customSettings ?? prev.settings));
    setSelectedSquare(null);
    setActiveBuffTarget(null);
    setViewIndex(null);
    setShowGameOverModal(false);
    setShowSettingsModal(false);
    setMatchStarted(true);
    setCountdownNum(3);

    let count = 3;
    localCountdownTimerRef.current = window.setInterval(() => {
      count -= 1;
      if (count > 0) {
        setCountdownNum(count);
      } else if (count === 0) {
        setCountdownNum(0);
      } else {
        setCountdownNum(null);
        if (localCountdownTimerRef.current) {
          window.clearInterval(localCountdownTimerRef.current);
          localCountdownTimerRef.current = null;
        }
      }
    }, 850);
  };

  useEffect(() => {
    return () => {
      if (localCountdownTimerRef.current) {
        window.clearInterval(localCountdownTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const anim = game.lastUltimateAnim;
    if (!anim || anim.id === lastSeenAnimIdRef.current) return;
    lastSeenAnimIdRef.current = anim.id;
    setActiveUltimateAnim(anim);

    let duration = 1600;
    if (anim.type === 'instant_promote') {
      duration = 2150;
      sound.instantPromoteStart();
      setTimeout(() => sound.sacrificeShatter(), 850);
      setTimeout(() => sound.queenTransform(), 1350);
    } else if (anim.type === 'meteor_strike') {
      duration = 1750;
      sound.meteorIncoming();
      setTimeout(() => sound.meteorImpact(), 720);
    } else if (anim.type === 'meteor_rain') {
      duration = 1850;
      sound.meteorIncoming();
      setTimeout(() => sound.meteorImpact(), 720);
      setTimeout(() => sound.meteorImpact(), 860);
    } else if (anim.type === 'queen_immortal') {
      duration = 1600;
      sound.immortalTrigger();
    } else if (anim.type === 'queen_frenzy') {
      duration = 1500;
      sound.frenzyTrigger();
    } else if (anim.type === 'void_banish') {
      duration = 1650;
      sound.immortalTrigger();
    } else if (anim.type === 'celestial_judgment') {
      duration = 1550;
      sound.meteorImpact();
    } else if (anim.type === 'piece_fusion') {
      duration = anim.pieceFusion?.isRoyalFusion ? 2350 : 2100;
      if (anim.pieceFusion?.isRoyalFusion) {
        sound.instantPromoteStart();
        setTimeout(() => sound.sacrificeShatter(), 820);
        setTimeout(() => sound.queenTransform(), 1180);
      } else {
        sound.magicCircle();
        setTimeout(() => sound.sacrificeShatter(), 760);
        setTimeout(() => sound.queenTransform(), 1080);
      }
    } else if (anim.type === 'cannon_strike') {
      duration = 2550;
      sound.cannonFire();
      setTimeout(() => sound.meteorIncoming(), 680);
      setTimeout(() => sound.meteorImpact(), 1480);
    } else if (anim.type === 'hero_ascend') {
      duration = 2100;
      sound.instantPromoteStart();
      setTimeout(() => sound.sacrificeShatter(), 700);
      setTimeout(() => sound.queenTransform(), 1150);
    } else if (anim.type === 'hero_burn_mark') {
      duration = 1500;
      sound.buff();
      setTimeout(() => sound.meteorImpact(), 320);
    } else if (anim.type === 'hero_fire_zone') {
      duration = 1650;
      sound.meteorIncoming();
      setTimeout(() => sound.meteorImpact(), 380);
    } else if (anim.type === 'hero_meteor_10') {
      duration = 2000;
      sound.meteorIncoming();
      setTimeout(() => sound.meteorImpact(), 680);
      setTimeout(() => sound.meteorImpact(), 820);
      setTimeout(() => sound.meteorImpact(), 980);
    } else if (anim.type === 'hero_great_sword') {
      duration = 2400;
      sound.instantPromoteStart();
      setTimeout(() => sound.meteorIncoming(), 320);
      setTimeout(() => sound.meteorImpact(), 820);
      setTimeout(() => sound.sacrificeShatter(), 980);
    }

    const t = setTimeout(() => setActiveUltimateAnim(null), duration);
    return () => clearTimeout(t);
  }, [game.lastUltimateAnim]);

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
          if (prev.status === 'waiting' && room.status === 'ready' && room.guest) {
            triggerToast(`🎉 ${room.guest.name} đã vào phòng! Chủ phòng bấm Bắt đầu để vào trận.`);
          }
          if (prev.drawOfferBy && !room.drawOfferBy && room.status === 'playing') {
            if (prev.drawOfferBy === prev.myColor) {
              triggerToast('🚫 Đối thủ đã từ chối lời mời hòa.');
            }
          }
          if (prev.rematchOfferBy && !room.rematchOfferBy && room.status === 'finished') {
            if (prev.rematchOfferBy === prev.myColor) {
              triggerToast('🚫 Đối thủ đã từ chối tái đấu.');
            }
          }
          const nextHostColor: Color = room.hostColor ?? prev.hostColor;
          const nextMyColor: Color = prev.isHost
            ? nextHostColor
            : nextHostColor === 'w'
              ? 'b'
              : 'w';
          if (nextMyColor !== prev.myColor) {
            setFlipped(nextMyColor === 'b');
          }
          return {
            ...prev,
            myColor: nextMyColor,
            hostColor: nextHostColor,
            hostName: room.host.name,
            guestName: room.guest?.name ?? null,
            status: room.status,
            turnStartedAt: room.turnStartedAt,
            countdownStartedAt: room.countdownStartedAt ?? null,
            drawOfferBy: room.drawOfferBy ?? null,
            rematchOfferBy: room.rematchOfferBy ?? null,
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
          } else {
            setShowGameOverModal(false);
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

  // 3 -> 0 Countdown effect for Online Match Start
  useEffect(() => {
    if (onlineSession?.status !== 'countdown' || !onlineSession.countdownStartedAt) {
      setCountdownNum(null);
      return;
    }
    const updateCountdown = () => {
      const elapsed = Math.floor((Date.now() - onlineSession.countdownStartedAt!) / 1000);
      const rem = 3 - elapsed;
      if (rem >= 0) {
        setCountdownNum(rem);
      } else {
        setCountdownNum(null);
        if (onlineSession.isHost) {
          void updateRoomFields(onlineSession.code, {
            status: 'playing',
            turnStartedAt: Date.now(),
            countdownStartedAt: null,
          });
        }
      }
    };
    updateCountdown();
    const id = setInterval(updateCountdown, 150);
    return () => clearInterval(id);
  }, [onlineSession?.status, onlineSession?.countdownStartedAt, onlineSession?.isHost, onlineSession?.code]);

  // 10-second Buff Draft timer in Online Mode
  useEffect(() => {
    if (!onlineSession || !game.pendingBuffDraft) {
      setBuffDraftTimeLeft(null);
      return;
    }
    if (game.pendingBuffDraft.color !== onlineSession.myColor) {
      setBuffDraftTimeLeft(null);
      return;
    }

    setBuffDraftTimeLeft(20);
    const id = setInterval(() => {
      setBuffDraftTimeLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [onlineSession, game.pendingBuffDraft]);

  // Auto-pick buff when 20s timer hits 0
  useEffect(() => {
    if (buffDraftTimeLeft !== 0 || !onlineSession || !game.pendingBuffDraft) return;
    if (game.pendingBuffDraft.color !== onlineSession.myColor) return;

    const draft = game.pendingBuffDraft;
    const randomChoice =
      draft.choices[Math.floor(Math.random() * draft.choices.length)] ?? draft.choices[0];
    let next = randomChoice ? selectBuffFromDraft(game, randomChoice) : rejectBuffDraft(game);
    if (next.pendingBuffDraft?.selectedNewBuff) {
      next = rejectBuffDraft(game);
    }
    setGame(next);
    syncOnlineIfNeeded(next);
    if (next.status === 'finished') {
      sound.gameOver();
      setShowGameOverModal(true);
    } else {
      triggerToast('⏱️ Hết 20s! Hệ thống đã tự chọn Buff.');
    }
  }, [buffDraftTimeLeft]);

  // Clock ticker
  useEffect(() => {
    if (
      game.status !== 'playing' ||
      selectedMinutes === null ||
      game.history.length === 0 ||
      game.pendingBuffDraft ||
      game.pendingEvent ||
      game.pendingPromotion ||
      (onlineSession && onlineSession.status !== 'playing')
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
  const stalemateEscapeSkills = useMemo(
    () =>
      game.status === 'playing' &&
      !game.inCheck[game.turn] &&
      legalMoves.length === 0
        ? getStalemateEscapingSkills(game)
        : [],
    [game, legalMoves.length]
  );

  const applyGameTransition = (next: GameState, wasCapture = false, wasCastle = false) => {
    const prevHistLen = game.history.length;
    setGame(next);
    setSelectedSquare(null);
    setActiveBuffTarget(null);
    setCannonTargeting(false);
    setHeroSkillTargeting(null);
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
          `💀 Vua ${latest.kingLost === 'w' ? 'Trắng' : 'Đen'} bị ăn! Mất hết Buff, điều kiện Buff +1 Tốt & còn 15 nước!`
        );
      } else if (latest.buffGained) {
        sound.buff();
        triggerToast(
          `✨ ${latest.buffGained.color === 'w' ? 'Trắng' : 'Đen'} nhận Buff: ${latest.buffGained.buff.icon} ${latest.buffGained.buff.name}`
        );
      }
    }
  };

  // Bot automatically handles its own Buff Draft (guaranteed 1-step resolution)
  useEffect(() => {
    if (
      !isBotActive ||
      game.status !== 'playing' ||
      !game.pendingBuffDraft ||
      game.pendingBuffDraft.color !== botConfig.color
    ) {
      return;
    }
    const timer = setTimeout(() => {
      if (
        game.status !== 'playing' ||
        !game.pendingBuffDraft ||
        game.pendingBuffDraft.color !== botConfig.color
      ) {
        return;
      }
      const next = chooseBotBuffDraftAction(game, botConfig.elo);
      if (next !== game) {
        setGame(next);
        if (next.status === 'finished') {
          sound.gameOver();
          setShowGameOverModal(true);
        } else {
          const gained = next.history[next.history.length - 1]?.buffGained;
          if (gained && gained.color === botConfig.color) {
            sound.buff();
            triggerToast(
              `🤖 Bot chọn Buff: ${gained.buff.icon} ${gained.buff.name}`
            );
          }
        }
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [
    isBotActive,
    botConfig.color,
    botConfig.elo,
    game.status,
    game.pendingBuffDraft,
  ]);

  // Sync sound engine on mount
  useEffect(() => {
    sound.enabled = appSettings.soundEnabled;
  }, [appSettings.soundEnabled]);

  // Save finished games into compact Match History
  useEffect(() => {
    if (
      sandboxMode ||
      game.status !== 'finished' ||
      !game.result ||
      game.history.length === 0 ||
      matchSavedRef.current
    ) {
      return;
    }
    matchSavedRef.current = true;
    const isBot = botConfig.enabled && !onlineSession;
    const whiteName = onlineSession
      ? onlineSession.hostColor === 'w'
        ? onlineSession.hostName
        : onlineSession.guestName ?? 'Khách'
      : isBot && botConfig.color === 'w'
      ? `Bot ${botConfig.elo}`
      : 'Trắng';
    const blackName = onlineSession
      ? onlineSession.hostColor === 'b'
        ? onlineSession.hostName
        : onlineSession.guestName ?? 'Khách'
      : isBot && botConfig.color === 'b'
      ? `Bot ${botConfig.elo}`
      : 'Đen';
    const saved = createSavedMatchFromGame(game, {
      whiteName,
      blackName,
      isBotGame: isBot,
      botElo: isBot ? botConfig.elo : undefined,
      isOnline: !!onlineSession,
    });
    if (saved) {
      setSavedMatches(saveMatchToHistory(saved));
    }
  }, [game, sandboxMode, onlineSession, botConfig]);

  // Execute queued Premove automatically when player's turn arrives
  const myPremoveColor: Color | null = useMemo(() => {
    if (!appSettings.premoveEnabled || sandboxMode) return null;
    if (onlineSession) return onlineSession.myColor;
    if (botConfig.enabled) return opposite(botConfig.color);
    return null;
  }, [appSettings.premoveEnabled, sandboxMode, onlineSession, botConfig]);

  const virtualPremoveState = useMemo(
    () => computeVirtualPremoveState(game.board, premoves, myPremoveColor, game.castling),
    [game.board, premoves, myPremoveColor, game.castling]
  );

  // Clear queued premoves if the match ends
  useEffect(() => {
    if (game.status !== 'playing' && premoves.length > 0) {
      setPremoves([]);
    }
  }, [game.status, premoves.length]);

  useEffect(() => {
    if (
      premoves.length === 0 ||
      !myPremoveColor ||
      game.status !== 'playing' ||
      game.turn !== myPremoveColor ||
      game.pendingBuffDraft ||
      game.pendingPromotion ||
      activeUltimateAnim ||
      viewIndex !== null ||
      (onlineSession && onlineSession.status !== 'playing') ||
      (!onlineSession && !matchStarted)
    ) {
      return;
    }
    const [first, ...rest] = premoves;
    const move = legalMoves.find(
      (m) => posEq(m.from, first.from) && posEq(m.to, first.to)
    );
    if (move) {
      const promoRow = game.turn === 'w' ? 0 : 7;
      const isPromo = move.piece.type === 'p' && move.to.r === promoRow;
      setPremoves(rest);
      const next = executeMove(game, move, isPromo ? (first.promotion ?? 'q') : undefined);
      applyGameTransition(next, !!move.captured, !!move.isCastle);
    } else {
      // Opponent's move invalidated the queued premove -> clear the entire remaining queue
      setPremoves([]);
    }
  }, [
    premoves,
    myPremoveColor,
    game,
    legalMoves,
    activeUltimateAnim,
    viewIndex,
    onlineSession,
    matchStarted,
  ]);

  // Record bot buff outcomes when a match finishes (lightweight persistent learning)
  useEffect(() => {
    if (
      !botConfig.enabled ||
      onlineSession ||
      sandboxMode ||
      game.status !== 'finished' ||
      !game.result ||
      botOutcomeRecordedRef.current
    ) {
      return;
    }
    botOutcomeRecordedRef.current = true;
    const outcome =
      game.result.winner === 'draw'
        ? 'draw'
        : game.result.winner === botConfig.color
        ? 'win'
        : 'loss';
    for (const b of game.buffs[botConfig.color]) {
      botUsedBuffsRef.current.add(b.defId);
    }
    recordBotMatchOutcome(Array.from(botUsedBuffsRef.current), outcome);
  }, [botConfig, onlineSession, sandboxMode, game.status, game.result, game.buffs]);

  // Bot automatically plays its turn (Hybrid: lightweight Skill AI + Stockfish WASM + fallback)
  useEffect(() => {
    if (
      !isBotActive ||
      !matchStarted ||
      countdownNum !== null ||
      activeUltimateAnim ||
      game.status !== 'playing' ||
      game.pendingBuffDraft ||
      game.pendingEvent ||
      game.pendingPromotion ||
      game.turn !== botConfig.color
    ) {
      setBotThinking(false);
      return;
    }

    let cancelled = false;
    setBotThinking(true);

    const timer = setTimeout(async () => {
      try {
        const action = await computeBotTurn(game, botConfig.elo);
        if (cancelled) return;
        if (action.kind === 'buff') {
          setGame(action.nextState);
          triggerToast(`🤖 Bot dùng skill: ${action.label}`);
          if (action.nextState.status === 'finished') {
            sound.gameOver();
            setShowGameOverModal(true);
          } else {
            sound.buff();
          }
        } else if (action.kind === 'move') {
          const next = executeMove(game, action.move, action.promotion);
          applyGameTransition(next, !!action.move.captured, !!action.move.isCastle);
        }
      } finally {
        if (!cancelled) setBotThinking(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    isBotActive,
    botConfig,
    countdownNum,
    matchStarted,
    activeUltimateAnim,
    game,
  ]);

  // Compute valid target squares when an active buff (or Cannon Siege / Hero Ascension / Hero Skill) is in targeting mode
  const buffTargetSquares = useMemo<Pos[]>(() => {
    if (game.heroAscensionPending) {
      return getLegalHeroAscensionSquares(game);
    }
    if (heroSkillTargeting) {
      const rows = game.board.length;
      const cols = getBoardCols(game.board);
      const targets: Pos[] = [];
      const enemy = opposite(game.turn);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p = game.board[r]?.[c];
          if (heroSkillTargeting.skillId === 'meteor_burn') {
            if (p && p.color === enemy) targets.push({ r, c });
          } else if (heroSkillTargeting.skillId === 'meteor_strike') {
            if (p && p.color === enemy && p.type !== 'k' && p.type !== 'q') targets.push({ r, c });
          } else if (heroSkillTargeting.skillId === 'meteor_fire_zone') {
            targets.push({ r, c });
          }
        }
      }
      return targets;
    }
    if (cannonTargeting) {
      const rows = game.board.length;
      const cols = getBoardCols(game.board);
      const targets: Pos[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (canTargetWithCannon(game.board, { r, c }, game.turn)) {
            targets.push({ r, c });
          }
        }
      }
      return targets;
    }
    if (!activeBuffTarget) return [];
    const { def, step, firstPos, selectedPositions = [] } = activeBuffTarget;
    const size = game.board.length;
    const color = game.turn;
    const enemy = opposite(color);
    const out: Pos[] = [];

    if (def.id === 'pawn_revive') {
      const r = color === 'w' ? size - 2 : 1;
      for (let c = 0; c < size; c++) {
        if (!game.board[r][c]) out.push({ r, c });
      }
    } else if (def.id === 'freeze_enemy') {
      if (getMovablePieceCount(game, enemy) >= 2) {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (p && p.color === enemy && p.type !== 'k' && !p.frozenForTurns) {
              out.push({ r, c });
            }
          }
        }
      }
    } else if (def.id === 'meteor_strike') {
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (p && p.color === enemy && p.type !== 'k' && p.type !== 'q') out.push({ r, c });
        }
      }
    } else if (def.id === 'void_banish') {
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (
            p &&
            p.color === enemy &&
            p.type !== 'k' &&
            p.type !== 'q' &&
            !selectedPositions.some((sp) => sp.r === r && sp.c === c)
          ) {
            out.push({ r, c });
          }
        }
      }
    } else if (def.id === 'celestial_judgment') {
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!game.board[r][c]) out.push({ r, c });
        }
      }
    } else if (def.id === 'pawn_double_step') {
      const dir = color === 'w' ? -1 : 1;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (p && p.color === color && pieceHasType(p, 'p') && inBounds(r + dir, c, size) && !game.board[r + dir][c]) {
            out.push({ r, c });
          }
        }
      }
    } else if (def.id === 'king_sidestep') {
      const kingPos = findKing(game.board, color);
      if (kingPos) {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = kingPos.r + dr;
            const nc = kingPos.c + dc;
            if (
              (dr !== 0 || dc !== 0) &&
              inBounds(nr, nc, size) &&
              !game.board[nr][nc] &&
              !isSquareAttacked(game.board, { r: nr, c: nc }, enemy, game)
            ) {
              out.push({ r: nr, c: nc });
            }
          }
        }
      }
    } else if (def.id === 'pawn_diagonal_step') {
      const dir = color === 'w' ? -1 : 1;
      if (step === 1) {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && pieceHasType(p, 'p')) {
              const hasLeft = inBounds(r + dir, c - 1, size) && !game.board[r + dir][c - 1];
              const hasRight = inBounds(r + dir, c + 1, size) && !game.board[r + dir][c + 1];
              if (hasLeft || hasRight) out.push({ r, c });
            }
          }
        }
      } else if (step === 2 && firstPos) {
        for (const dc of [-1, 1]) {
          const nr = firstPos.r + dir;
          const nc = firstPos.c + dc;
          if (inBounds(nr, nc, size) && !game.board[nr][nc]) out.push({ r: nr, c: nc });
        }
      }
    } else if (def.id === 'bishop_step' || def.id === 'rook_nudge') {
      const targetType: PieceType = def.id === 'bishop_step' ? 'b' : 'r';
      const offsets: [number, number][] =
        def.id === 'rook_nudge'
          ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
          : [[-1, 0], [1, 0], [0, -1], [0, 1]];
      if (step === 1) {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && pieceHasType(p, targetType)) {
              if (offsets.some(([dr, dc]) => inBounds(r + dr, c + dc, size) && !game.board[r + dr][c + dc])) {
                out.push({ r, c });
              }
            }
          }
        }
      } else if (step === 2 && firstPos) {
        for (const [dr, dc] of offsets) {
          const nr = firstPos.r + dr;
          const nc = firstPos.c + dc;
          if (inBounds(nr, nc, size) && !game.board[nr][nc]) out.push({ r: nr, c: nc });
        }
      }
    } else if (def.id === 'knight_double_jump') {
      if (step === 1) {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (
              p &&
              p.color === color &&
              pieceHasType(p, 'n') &&
              getKnightJumpTargets(game.board, { r, c }, color, false).length > 0
            ) {
              out.push({ r, c });
            }
          }
        }
      } else if (step === 2 && firstPos) {
        return getKnightJumpTargets(game.board, firstPos, color, false).filter(
          (mid) => getKnightJumpTargets(game.board, mid, color, true, firstPos).length > 0
        );
      } else if (step === 3 && selectedPositions[1] && firstPos) {
        return getKnightJumpTargets(game.board, selectedPositions[1], color, true, firstPos);
      }
    } else if (def.id === 'rook_castle_any') {
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (p && p.color === color && pieceHasType(p, 'r')) out.push({ r, c });
        }
      }
    } else if (def.id === 'rook_rampage') {
      if (step === 1) {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (
              p &&
              p.color === color &&
              pieceHasType(p, 'r') &&
              getRookRampageTargets(game.board, { r, c }, color).length > 0
            ) {
              out.push({ r, c });
            }
          }
        }
      } else if (step === 2 && firstPos) {
        return getRookRampageTargets(game.board, firstPos, color);
      }
    } else if (def.id === 'queen_blink') {
      if (step === 1) {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && pieceHasType(p, 'q')) out.push({ r, c });
          }
        }
      } else {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (
              !game.board[r][c] &&
              !isSquareAttacked(game.board, { r, c }, enemy, game)
            ) {
              out.push({ r, c });
            }
          }
        }
      }
    } else if (def.id === 'rook_snipe') {
      return getRookSnipeTargets(game.board, color);
    } else if (def.id === 'pawn_retreat') {
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (
            p &&
            p.color === color &&
            pieceHasType(p, 'p') &&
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
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && pieceHasType(p, 'p')) {
              const nr = r + dir;
              if (inBounds(nr, c, size)) {
                const target = game.board[nr][c];
                const enemyHasRookArmor = game.buffs[enemy].some(
                  (b) => b.defId === 'rook_armor'
                );
                if (
                  target &&
                  target.color === enemy &&
                  !(pieceHasType(target, 'r') && enemyHasRookArmor)
                ) {
                  out.push({ r, c });
                }
              }
            }
          }
        }
      } else if (step === 2 && firstPos) {
        const nr = firstPos.r + dir;
        if (inBounds(nr, firstPos.c, size) && game.board[nr][firstPos.c]?.color === enemy) {
          out.push({ r: nr, c: firstPos.c });
        }
      }
    } else if (def.id === 'instant_promote') {
      let totalPawns = 0;
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (p && p.color === color && p.type === 'p') totalPawns += 1;
        }
      }
      const extra = game.instantPromoteUses?.[color] ?? 0;
      const canMinorSac = totalPawns >= 3 + extra;
      const canRookSac = totalPawns >= 2 + extra;

      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (!p || p.color !== color) continue;
          const pos = { r, c };
          if (selectedPositions.some((sp) => posEq(sp, pos))) continue;
          if (step === 1 && p.type === 'p') {
            out.push(pos);
          } else if (
            step === 2 &&
            ((canMinorSac && (p.type === 'n' || p.type === 'b')) || (canRookSac && p.type === 'r'))
          ) {
            out.push(pos);
          } else if (step >= 3 && p.type === 'p') {
            out.push(pos);
          }
        }
      }
    } else if (def.id === 'pawn_sidestep') {
      if (step === 1) {
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && pieceHasType(p, 'p')) {
              const hasLeft = inBounds(r, c - 1) && !game.board[r][c - 1];
              const hasRight = inBounds(r, c + 1) && !game.board[r][c + 1];
              if (hasLeft || hasRight) out.push({ r, c });
            }
          }
        }
      } else if (step === 2 && firstPos) {
        for (const dc of [-1, 1]) {
          const nc = firstPos.c + dc;
          if (inBounds(firstPos.r, nc, size) && !game.board[firstPos.r][nc]) {
            out.push({ r: firstPos.r, c: nc });
          }
        }
      }
    } else if (def.id === 'swap_allies') {
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const p = game.board[r][c];
          if (p && p.color === color && (!firstPos || !posEq(firstPos, { r, c }))) {
            out.push({ r, c });
          }
        }
      }
    } else if (def.id === 'piece_fusion') {
      const maxFusionTypes = sandboxMode ? 2 : undefined;
      if (step === 1) {
        const allies: Pos[] = [];
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            const p = game.board[r][c];
            if (p && p.color === color && p.type !== 'k') allies.push({ r, c });
          }
        }
        for (const a of allies) {
          const p1 = game.board[a.r][a.c];
          if (!p1) continue;
          const hasPartner = allies.some((b) => {
            if (posEq(a, b)) return false;
            const p2 = game.board[b.r][b.c];
            return p2 && canFusePieces(p1, p2, { maxTypes: maxFusionTypes });
          });
          if (hasPartner) out.push(a);
        }
      } else if (step === 2 && firstPos) {
        const p1 = game.board[firstPos.r][firstPos.c];
        if (p1) {
          for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
              if (posEq(firstPos, { r, c })) continue;
              const p2 = game.board[r][c];
              if (p2 && p2.color === color && canFusePieces(p1, p2, { maxTypes: maxFusionTypes })) {
                out.push({ r, c });
              }
            }
          }
        }
      } else if (step === 3 && selectedPositions.length >= 2) {
        // Queen + Knight sacrifice step 1: pick 1 minor/major piece OR 1st of 2 pawns
        const [bp, mp] = selectedPositions;
        let pawnCount = 0;
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (posEq({ r, c }, bp) || posEq({ r, c }, mp)) continue;
            const p = game.board[r][c];
            if (p && p.color === color && p.type === 'p') pawnCount += 1;
          }
        }
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (posEq({ r, c }, bp) || posEq({ r, c }, mp)) continue;
            const p = game.board[r][c];
            if (!p || p.color !== color || p.type === 'k') continue;
            if (['n', 'b', 'r', 'q'].includes(p.type) || (p.type === 'p' && pawnCount >= 2)) {
              out.push({ r, c });
            }
          }
        }
      } else if (step === 4 && selectedPositions.length >= 3) {
        // Queen + Knight sacrifice step 2: pick 2nd pawn
        for (let r = 0; r < size; r++) {
          for (let c = 0; c < size; c++) {
            if (selectedPositions.some((sp) => posEq(sp, { r, c }))) continue;
            const p = game.board[r][c];
            if (p && p.color === color && p.type === 'p') {
              out.push({ r, c });
            }
          }
        }
      }
    }

    return out;
  }, [activeBuffTarget, cannonTargeting, heroSkillTargeting, game, sandboxMode]);

  const handleSquareClick = (pos: Pos) => {
    if (viewIndex !== null || activeUltimateAnim) return;

    // Sandbox Board Editor: place / remove pieces freely
    if (sandboxMode && sandboxTool !== 'play') {
      setGame((prev) => {
        const nextBoard = prev.board.map((row) => [...row]);
        const existing = nextBoard[pos.r][pos.c];
        if (sandboxTool === 'erase') {
          nextBoard[pos.r][pos.c] = null;
        } else if (
          existing &&
          existing.type === sandboxTool.type &&
          existing.color === sandboxTool.color
        ) {
          nextBoard[pos.r][pos.c] = null;
        } else {
          nextBoard[pos.r][pos.c] = {
            id: `sb_${sandboxTool.color}_${sandboxTool.type}_${Date.now()}_${Math.random()
              .toString(36)
              .slice(2, 6)}`,
            type: sandboxTool.type,
            color: sandboxTool.color,
          };
        }
        return {
          ...prev,
          board: nextBoard,
          status: 'playing',
          result: null,
          kingCaptured: { w: false, b: false },
        };
      });
      setSelectedSquare(null);
      return;
    }

    if (game.status !== 'playing') return;
    if (game.pendingPromotion || game.pendingBuffDraft || game.pendingEvent) return;
    if (!sandboxMode && !onlineSession && countdownNum !== null) return;
    if (!sandboxMode && !onlineSession && !matchStarted) {
      triggerToast('▶️ Bấm nút "Bắt đầu" để vào trận!');
      return;
    }
    if (onlineSession) {
      if (onlineSession.status !== 'playing') {
        triggerToast(
          onlineSession.status === 'waiting'
            ? '⏳ Đang chờ bạn bè vào phòng...'
            : onlineSession.status === 'ready'
            ? '⏳ Chờ chủ phòng bấm Bắt đầu...'
            : '⏳ Trận đấu sắp bắt đầu...'
        );
        return;
      }
      if (game.turn !== onlineSession.myColor) {
        if (appSettings.premoveEnabled) {
          const vBoard = virtualPremoveState.virtualBoard;
          if (selectedSquare && isQueueablePremove(vBoard, selectedSquare, pos, onlineSession.myColor, game.castling)) {
            setPremoves((prev) => [...prev, { from: selectedSquare, to: pos }]);
            setSelectedSquare(null);
            return;
          }
          const clicked = vBoard[pos.r]?.[pos.c];
          if (clicked && clicked.color === onlineSession.myColor) {
            setSelectedSquare(pos);
          } else {
            setSelectedSquare(null);
            setPremoves([]);
          }
          return;
        }
        triggerToast('⏳ Chưa tới lượt của bạn!');
        return;
      }
    }
    // Allow queuing multiple Premoves against Bot when it is Bot's turn
    if (
      !onlineSession &&
      !sandboxMode &&
      botConfig.enabled &&
      matchStarted &&
      game.turn === botConfig.color
    ) {
      if (appSettings.premoveEnabled) {
        const humanColor = opposite(botConfig.color);
        const vBoard = virtualPremoveState.virtualBoard;
        if (selectedSquare && isQueueablePremove(vBoard, selectedSquare, pos, humanColor, game.castling)) {
          setPremoves((prev) => [...prev, { from: selectedSquare, to: pos }]);
          setSelectedSquare(null);
          return;
        }
        const clicked = vBoard[pos.r]?.[pos.c];
        if (clicked && clicked.color === humanColor) {
          setSelectedSquare(pos);
        } else {
          setSelectedSquare(null);
          setPremoves([]);
        }
      }
      return;
    }
    if (isBotActive && game.turn === botConfig.color) {
      triggerToast('🤖 Đang tới lượt Bot!');
      return;
    }

    // -1. Handle Hero Ascension placement (choose empty safe square)
    if (game.heroAscensionPending) {
      const valid = getLegalHeroAscensionSquares(game).some((p) => posEq(p, pos));
      if (valid) {
        sound.queenTransform();
        applyGameTransition(executeHeroAscension(game, pos));
        triggerToast('🦸 Anh Hùng Hệ Thiên Thạch đã giáng thế!');
      } else {
        triggerToast('⚠️ Hãy chọn 1 ô trống không bị quân địch kiểm soát để hồi sinh Anh Hùng!');
      }
      return;
    }

    // -0.5. Handle Hero Skill targeting mode
    if (heroSkillTargeting) {
      const res = executeHeroSkill(game, heroSkillTargeting.heroPos, heroSkillTargeting.skillId, pos);
      if (res.ok) {
        sound.buff();
        applyGameTransition(res.nextState, true);
        setHeroSkillTargeting(null);
        setSelectedSquare(null);
        triggerToast(`⚔️ ${res.label}!`);
      } else {
        triggerToast(`⚠️ ${res.error}`);
      }
      return;
    }

    // 0. Handle Cannon Siege 2x2 Targeting Mode
    if (cannonTargeting) {
      if (canTargetWithCannon(game.board, pos, game.turn)) {
        applyGameTransition(executeCannonStrike(game, pos), !!game.board[pos.r][pos.c]);
      } else {
        setCannonTargeting(false);
        triggerToast('⚠️ Không thể bắn Vua, Hậu, Xe hoặc quân dung hợp của địch!');
      }
      return;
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
      } else if (def.id === 'pawn_double_step') {
        const dir = game.turn === 'w' ? -1 : 1;
        sound.buff();
        applyGameTransition(
          executePieceStep(game, instanceId, 'pawn_double_step', pos, { r: pos.r + dir, c: pos.c }, false)
        );
      } else if (def.id === 'king_sidestep') {
        const kingPos = findKing(game.board, game.turn);
        if (kingPos) {
          sound.buff();
          applyGameTransition(executePieceStep(game, instanceId, 'king_sidestep', kingPos, pos, false));
        }
      } else if (
        def.id === 'pawn_diagonal_step' ||
        def.id === 'bishop_step' ||
        def.id === 'rook_nudge'
      ) {
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos });
        } else if (step === 2 && firstPos) {
          sound.buff();
          applyGameTransition(executePieceStep(game, instanceId, def.id, firstPos, pos, false));
        }
      } else if (def.id === 'knight_double_jump') {
        const nextSel = [...selectedPositions, pos];
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos, selectedPositions: nextSel });
        } else if (step === 2) {
          sound.magicCircle();
          setActiveBuffTarget({
            instanceId,
            def,
            step: 3,
            firstPos: nextSel[0],
            selectedPositions: nextSel,
          });
        } else if (step === 3 && nextSel.length >= 3) {
          const wasCap = !!game.board[nextSel[1].r][nextSel[1].c];
          sound.buff();
          applyGameTransition(
            executeKnightDoubleJump(game, instanceId, nextSel[0], nextSel[1], nextSel[2]),
            wasCap
          );
        }
      } else if (def.id === 'rook_castle_any') {
        sound.buff();
        applyGameTransition(executeRookCastleAny(game, instanceId, pos), false, true);
      } else if (def.id === 'rook_rampage') {
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos });
        } else if (step === 2 && firstPos) {
          sound.buff();
          applyGameTransition(executeRookRampage(game, instanceId, firstPos, pos), true);
        }
      } else if (def.id === 'queen_blink') {
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos });
        } else if (step === 2 && firstPos) {
          sound.buff();
          applyGameTransition(executePieceStep(game, instanceId, 'queen_blink', firstPos, pos, true));
        }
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
      } else if (def.id === 'void_banish') {
        const nextSel = [...selectedPositions, pos];
        const remainingEligible = buffTargetSquares.filter((p) => !posEq(p, pos));
        if (nextSel.length < 2 && remainingEligible.length > 0) {
          sound.magicCircle();
          setActiveBuffTarget({
            instanceId,
            def,
            step: step + 1,
            firstPos: nextSel[0],
            selectedPositions: nextSel,
          });
        } else {
          sound.buff();
          applyGameTransition(executeVoidBanish(game, instanceId, nextSel));
        }
      } else if (def.id === 'celestial_judgment') {
        sound.buff();
        applyGameTransition(executeCelestialJudgment(game, instanceId, pos), false);
      } else if (def.id === 'instant_promote') {
        const nextSel = [...selectedPositions, pos];
        const extra = game.instantPromoteUses?.[game.turn] ?? 0;
        const firstSac = nextSel[1];
        const firstSacPiece = firstSac ? game.board[firstSac.r][firstSac.c] : null;
        const neededSacCount = firstSacPiece?.type === 'r' ? 2 + extra : 3 + extra;
        if (nextSel.length - 1 < neededSacCount) {
          if (step === 1) sound.magicCircle();
          else sound.sacrificeMark();
          setActiveBuffTarget({
            instanceId,
            def,
            step: step + 1,
            firstPos: nextSel[0],
            selectedPositions: nextSel,
          });
        } else {
          sound.sacrificeMark();
          applyGameTransition(
            executeInstantPromote(game, instanceId, nextSel[0], nextSel.slice(1))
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
      } else if (def.id === 'piece_fusion') {
        const maxFusionTypes = sandboxMode ? 2 : undefined;
        if (step === 1) {
          setActiveBuffTarget({ instanceId, def, step: 2, firstPos: pos, selectedPositions: [pos] });
        } else if (step === 2 && firstPos) {
          const p1 = game.board[firstPos.r]?.[firstPos.c];
          const p2 = game.board[pos.r]?.[pos.c];
          if (p1 && p2 && isQueenKnightFusion(p1, p2)) {
            sound.magicCircle();
            setActiveBuffTarget({
              instanceId,
              def,
              step: 3,
              firstPos,
              selectedPositions: [firstPos, pos],
            });
            triggerToast('👑 Hậu + Mã: chọn hi sinh 2 Tốt hoặc 1 quân nhẹ/nặng!');
          } else {
            applyGameTransition(
              executePieceFusion(game, instanceId, firstPos, pos, [], { maxTypes: maxFusionTypes })
            );
            triggerToast('🧬 Đã dung hợp 2 quân cờ thành công!');
          }
        } else if (step === 3 && selectedPositions.length >= 2) {
          const [bp, mp] = selectedPositions;
          const sacPiece = game.board[pos.r]?.[pos.c];
          if (!sacPiece) return;
          if (sacPiece.type === 'p') {
            sound.sacrificeMark();
            setActiveBuffTarget({
              instanceId,
              def,
              step: 4,
              firstPos: bp,
              selectedPositions: [bp, mp, pos],
            });
          } else {
            sound.sacrificeMark();
            applyGameTransition(
              executePieceFusion(game, instanceId, bp, mp, [pos], { maxTypes: maxFusionTypes })
            );
            triggerToast('👑⚡ Dung hợp Hoàng Gia (Hậu + Mã) thành công!');
          }
        } else if (step === 4 && selectedPositions.length >= 3) {
          const [bp, mp, sac1] = selectedPositions;
          sound.sacrificeMark();
          applyGameTransition(
            executePieceFusion(game, instanceId, bp, mp, [sac1, pos], { maxTypes: maxFusionTypes })
          );
          triggerToast('👑⚡ Dung hợp Hoàng Gia (Hậu + Mã) thành công!');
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
    if (
      viewIndex !== null ||
      game.status !== 'playing' ||
      activeBuffTarget ||
      game.pendingPromotion ||
      game.pendingBuffDraft ||
      game.pendingEvent
    ) {
      return;
    }
    if (onlineSession) {
      if (onlineSession.status !== 'playing') return;
      if (game.turn !== onlineSession.myColor) {
        if (
          appSettings.premoveEnabled &&
          isQueueablePremove(virtualPremoveState.virtualBoard, from, to, onlineSession.myColor, game.castling)
        ) {
          setPremoves((prev) => [...prev, { from, to }]);
          setSelectedSquare(null);
        }
        return;
      }
    } else if (isBotActive && matchStarted && game.turn === botConfig.color) {
      const humanColor = opposite(botConfig.color);
      if (
        appSettings.premoveEnabled &&
        isQueueablePremove(virtualPremoveState.virtualBoard, from, to, humanColor, game.castling)
      ) {
        setPremoves((prev) => [...prev, { from, to }]);
        setSelectedSquare(null);
      }
      return;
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
    if (
      game.status !== 'playing' ||
      viewIndex !== null ||
      game.pendingPromotion ||
      game.pendingBuffDraft ||
      game.pendingEvent
    ) {
      return;
    }
    if (onlineSession) {
      if (onlineSession.status !== 'playing') {
        triggerToast('⏳ Trận đấu chưa bắt đầu!');
        return;
      }
      if (game.turn !== onlineSession.myColor) {
        triggerToast('⏳ Chưa tới lượt của bạn!');
        return;
      }
    }
    if (isBotActive && game.turn === botConfig.color) {
      triggerToast('🤖 Đang tới lượt Bot!');
      return;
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

    // Single-source-of-truth validation (shared with stalemate detection & Bot AI)
    const unavailableReason = getActiveSkillUnavailableReason(game, def.id);
    if (unavailableReason) {
      triggerToast(unavailableReason);
      return;
    }

    setActiveBuffTarget({ instanceId: inst.instanceId, def, step: 1 });
  };

  const handleToggleSandboxMode = () => {
    if (isMatchLocked) {
      triggerToast('🔒 Đang trong trận! Hãy đầu hàng để chuyển sang Chế độ Test.');
      return;
    }
    if (onlineSession) {
      triggerToast('⚠️ Hãy thoát phòng Online trước khi vào Chế độ Test!');
      return;
    }
    setSandboxMode((prev) => {
      const next = !prev;
      setActiveNav(next ? 'sandbox' : 'play');
      setSandboxTool('play');
      setSelectedSquare(null);
      setActiveBuffTarget(null);
      setSandboxBotActive(false);
      stockfishClient.stop();
      setBotThinking(false);
      if (next) {
        setActiveTab('edit');
        setMatchStarted(true);
        setCountdownNum(null);
        triggerToast('🧪 Đã bật Chế độ Test (Sandbox) — chuyển tab Chỉnh sửa / Ván đấu tự do!');
      } else {
        setActiveTab('play');
      }
      return next;
    });
  };

  const handleSandboxToggleTurn = () => {
    setGame((prev) => ({
      ...prev,
      turn: opposite(prev.turn),
      status: 'playing',
      result: null,
    }));
    setSelectedSquare(null);
    setActiveBuffTarget(null);
  };

  const handleStartSandboxBot = () => {
    setSandboxTool('play');
    setSelectedSquare(null);
    setActiveBuffTarget(null);
    setBotConfig((prev) => ({ ...prev, enabled: true }));
    setGame((prev) => ({ ...prev, status: 'playing', result: null }));
    setMatchStarted(true);
    setCountdownNum(null);
    setSandboxBotActive(true);
    setActiveTab('play');
    triggerToast(`🤖 Đã bắt đầu đấu Bot (${botConfig.elo} Elo) trong Chế độ Test!`);
  };

  const handleStopSandboxBot = () => {
    stockfishClient.stop();
    setBotThinking(false);
    setSandboxBotActive(false);
    triggerToast('⏹️ Đã dừng Bot trong Chế độ Test.');
  };

  const handleSandboxClearBoard = () => {
    stockfishClient.stop();
    setBotThinking(false);
    setSandboxBotActive(false);
    setGame((prev) => ({
      ...prev,
      board: Array.from({ length: 8 }, () => Array(8).fill(null)),
      boardSize: 8,
      giftBoxes: [],
      activeEvent: null,
      pendingEvent: null,
      lastBoardExpandAt: null,
      lastMeteorRain: null,
      status: 'playing',
      result: null,
      lastMove: null,
      kingCaptured: { w: false, b: false },
    }));
    setSelectedSquare(null);
    setActiveBuffTarget(null);
  };

  const handleSandboxKingsOnly = () => {
    stockfishClient.stop();
    setBotThinking(false);
    setSandboxBotActive(false);
    const empty = Array.from({ length: 8 }, () => Array(8).fill(null));
    empty[7][4] = { id: `sb_wk_${Date.now()}`, type: 'k', color: 'w' };
    empty[0][4] = { id: `sb_bk_${Date.now()}`, type: 'k', color: 'b' };
    setGame((prev) => ({
      ...prev,
      board: empty,
      boardSize: 8,
      giftBoxes: [],
      activeEvent: null,
      pendingEvent: null,
      lastBoardExpandAt: null,
      lastMeteorRain: null,
      status: 'playing',
      result: null,
      lastMove: null,
      kingCaptured: { w: false, b: false },
    }));
    setSelectedSquare(null);
    setActiveBuffTarget(null);
  };

  const handleSandboxGiveBuff = (color: Color, buff: BuffDef) => {
    setGame((prev) => ({
      ...prev,
      status: 'playing',
      result: null,
      buffs: {
        ...prev.buffs,
        [color]: [
          ...prev.buffs[color],
          {
            instanceId: `sb_${buff.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            defId: buff.id,
            used: false,
          },
        ],
      },
    }));
    triggerToast(`🧪 Đã thêm "${buff.name}" cho ${color === 'w' ? 'Trắng' : 'Đen'}!`);
  };

  const handleSandboxClearBuffs = (color: Color) => {
    setGame((prev) => ({
      ...prev,
      buffs: {
        ...prev.buffs,
        [color]: [],
      },
    }));
    setActiveBuffTarget(null);
    triggerToast(`🗑️ Đã xóa hết Buff của ${color === 'w' ? 'Trắng' : 'Đen'}.`);
  };

  const handleSandboxTriggerEvent = (eventId?: EventId) => {
    setSelectedSquare(null);
    setActiveBuffTarget(null);
    setGame((prev) => {
      const playedIds = (prev.eventHistory ?? []).map((h) => h.eventId);
      if (eventId && playedIds.includes(eventId)) {
        triggerToast('ℹ️ Event này đã được kích hoạt trong ván này rồi!');
        return prev;
      }
      const pending = eventId
        ? {
            id: `sb_evt_${eventId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            moveNumber: prev.fullMoveNumber,
            winnerId: eventId,
          }
        : createPendingEvent(prev.fullMoveNumber, playedIds, prev.board.length);
      if (!pending) {
        triggerToast('ℹ️ Tất cả Event đã được quay hết trong ván này!');
        return prev;
      }
      return {
        ...prev,
        status: 'playing',
        result: null,
        pendingEvent: pending,
      };
    });
  };

  const handleSandboxApplyEventNow = (eventId: EventId) => {
    setSelectedSquare(null);
    setActiveBuffTarget(null);
    let summaryText = '';
    setGame((prev) => {
      const playedIds = (prev.eventHistory ?? []).map((h) => h.eventId);
      if (playedIds.includes(eventId)) {
        triggerToast('ℹ️ Event này đã được kích hoạt trong ván này rồi!');
        return prev;
      }
      const applied = applyEventWithEngine(
        { ...prev, status: 'playing', result: null, pendingEvent: null },
        eventId,
        prev.fullMoveNumber
      );
      summaryText = applied.summary;
      return applied.state;
    });
    if (summaryText) triggerToast(summaryText);
  };

  const handleSandboxClearEvents = () => {
    setGame((prev) => ({
      ...prev,
      activeEvent: null,
      pendingEvent: null,
      giftBoxes: [],
      lastMeteorRain: null,
    }));
    triggerToast('🧹 Đã xóa Event đang chạy & hộp quà trên bàn cờ.');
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
    setMatchStarted(false);
    setCountdownNum(null);
    setPremoves([]);
    matchSavedRef.current = false;
    stockfishClient.stop();
    setBotThinking(false);
    botUsedBuffsRef.current.clear();
    botOutcomeRecordedRef.current = false;
  };

  const handleResign = () => {
    if (game.status !== 'playing') return;
    if (!onlineSession && !sandboxMode && !matchStarted) return;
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
    if (!onlineSession && !sandboxMode && !matchStarted) return;
    if (onlineSession) {
      if (onlineSession.drawOfferBy === onlineSession.myColor) {
        triggerToast('⏳ Đã gửi lời mời hòa, đang chờ đối thủ...');
        return;
      }
      void updateRoomFields(onlineSession.code, { drawOfferBy: onlineSession.myColor });
      triggerToast('🤝 Đã gửi lời mời hòa tới đối thủ!');
      return;
    }
    sound.gameOver();
    const next: GameState = {
      ...game,
      status: 'finished',
      result: { winner: 'draw', reason: 'Hai bên đồng ý hòa!' },
    };
    setGame(next);
    setShowGameOverModal(true);
  };

  const handleStartOnlineMatch = () => {
    if (!onlineSession || !onlineSession.isHost) return;
    void updateRoomFields(onlineSession.code, {
      status: 'countdown',
      countdownStartedAt: Date.now(),
    });
  };

  const handleRespondDraw = (accept: boolean) => {
    if (!onlineSession) return;
    if (accept) {
      sound.gameOver();
      const next: GameState = {
        ...game,
        status: 'finished',
        result: { winner: 'draw', reason: 'Hai bên đồng ý hòa!' },
      };
      setGame(next);
      lastSyncedJsonRef.current = JSON.stringify(next);
      void updateRoomFields(onlineSession.code, {
        stateJson: JSON.stringify(next),
        status: 'finished',
        drawOfferBy: null,
        turnStartedAt: null,
      });
      setShowGameOverModal(true);
    } else {
      void updateRoomFields(onlineSession.code, { drawOfferBy: null });
    }
  };

  const handleRespondRematch = (accept: boolean) => {
    if (!onlineSession) return;
    if (accept) {
      const freshState = createInitialState(game.settings);
      const sec = onlineSession.minutes === null ? null : onlineSession.minutes * 60;
      const freshClocks = { w: sec, b: sec };
      const nextHostColor: Color = Math.random() < 0.5 ? 'w' : 'b';
      const nextMyColor: Color = onlineSession.isHost
        ? nextHostColor
        : nextHostColor === 'w'
          ? 'b'
          : 'w';
      lastSyncedJsonRef.current = JSON.stringify(freshState);
      setGame(freshState);
      setClocks(freshClocks);
      setFlipped(nextMyColor === 'b');
      setSelectedSquare(null);
      setActiveBuffTarget(null);
      setViewIndex(null);
      setShowGameOverModal(false);
      void updateRoomFields(onlineSession.code, {
        stateJson: JSON.stringify(freshState),
        clocks: freshClocks,
        hostColor: nextHostColor,
        status: 'countdown',
        countdownStartedAt: Date.now(),
        drawOfferBy: null,
        rematchOfferBy: null,
        turnStartedAt: null,
      });
    } else {
      void updateRoomFields(onlineSession.code, { rematchOfferBy: null });
    }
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
      ? onlineSession.hostColor === color
        ? `${onlineSession.hostName} (${color === 'w' ? 'Trắng' : 'Đen'})`
        : `${onlineSession.guestName ?? 'Đang chờ...'} (${color === 'w' ? 'Trắng' : 'Đen'})`
      : isBotActive && color === botConfig.color
      ? `🤖 Bot ${botConfig.elo} (${getEloLabel(botConfig.elo)})`
      : color === 'w'
      ? 'Người chơi 1 (Trắng)'
      : 'Người chơi 2 (Đen)';

    const isChoosingBuff =
      game.status === 'playing' &&
      ((!!onlineSession && game.pendingBuffDraft?.color === color) ||
        (isBotActive && game.pendingBuffDraft?.color === color));

    return (
      <PlayerBar
        color={color}
        name={playerName}
        rating={1200}
        isActiveTurn={
          game.status === 'playing' &&
          game.turn === color &&
          (!onlineSession || onlineSession.status === 'playing')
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
        kingLostMoves={game.kingLostMoves?.[color] ?? 0}
        isCheckmateIgnoreKing={game.isCheckmateIgnoreKing && game.turn === color}
        statusBadge={isChoosingBuff ? '✨ Đang chọn Buff...' : null}
      />
    );
  };

  return (
    <div className="app-shell">
      {/* Mobile Top Header Bar (Chess.com mobile style) */}
      <header className="mobile-topbar">
        <div
          className="mobile-topbar-brand"
          onClick={() => {
            setActiveTab('play');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <svg width="22" height="22" viewBox="0 0 36 36">
            <path
              d="M18 4c-3.1 0-5.6 2.5-5.6 5.6 0 1.9.9 3.6 2.4 4.6-2.4 1.4-4 4-4 7 0 2.1.8 4 2.1 5.4-3.7 1.3-6.4 4.8-6.9 9.4h24c-.5-4.6-3.2-8.1-6.9-9.4 1.3-1.4 2.1-3.3 2.1-5.4 0-3-1.6-5.6-4-7 1.5-1 2.4-2.7 2.4-4.6C23.6 6.5 21.1 4 18 4z"
              fill="#81b64c"
            />
          </svg>
          <span>ChessBuffer</span>
        </div>
        <div className="mobile-topbar-actions">
          <button
            className={`mobile-icon-btn${botConfig.enabled && !onlineSession && !sandboxMode ? ' active' : ''}`}
            title="Đấu Bot"
            onClick={() => {
              if (onlineSession || isMatchLocked) {
                triggerToast('🔒 Đang trong trận! Hãy đầu hàng để đổi chế độ.');
                return;
              }
              setBotConfig((prev) => {
                const nextEnabled = !prev.enabled;
                if (nextEnabled) {
                  setSandboxMode(false);
                  setFlipped(prev.color === 'w');
                  triggerToast(`🤖 Đã bật đấu Bot (${prev.elo} Elo)!`);
                } else {
                  triggerToast('Đã tắt chế độ đấu Bot.');
                }
                return { ...prev, enabled: nextEnabled };
              });
            }}
          >
            🤖
          </button>
          <button
            className="mobile-icon-btn"
            title="Cài đặt Buff"
            onClick={() => {
              if (isMatchLocked) {
                triggerToast('🔒 Đang trong trận! Hãy đầu hàng để đổi cài đặt.');
                return;
              }
              setShowSettingsModal(true);
            }}
          >
            ⚙️
          </button>
          <button
            className="mobile-icon-btn"
            title="Xoay bàn cờ"
            onClick={() => setFlipped((f) => !f)}
          >
            ⇅
          </button>
          <button
            className="mobile-icon-btn"
            title={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
            onClick={() => {
              updateAppSettings({ ...appSettings, soundEnabled: !appSettings.soundEnabled });
            }}
          >
            {soundEnabled ? '🔊' : '🔇'}
          </button>
        </div>
      </header>

      <Sidebar
        activeNav={activeNav}
        onSelectNav={(nav) => {
          if (nav === 'sandbox') {
            if (onlineSession) {
              triggerToast('⚠️ Hãy thoát phòng Online trước khi vào Chế độ Test!');
              return;
            }
            setSandboxMode(true);
            setActiveNav('sandbox');
            setActiveTab('play');
            setViewIndex(null);
            triggerToast('🧪 Đã bật Chế độ Test (Sandbox)!');
            return;
          }
          if (nav === 'analysis') {
            setReviewMatch(null);
            setAnalysisMode(true);
            setActiveNav('analysis');
            return;
          }
          if (nav === 'history') {
            setSavedMatches(loadMatchHistory());
            setShowHistoryModal(true);
            return;
          }
          if (nav === 'play') {
            setAnalysisMode(false);
            setReviewMatch(null);
            setSandboxMode(false);
            setSandboxTool('play');
            setActiveNav('play');
            return;
          }
          setActiveNav(nav);
          triggerToast('Bản Demo hiện đang tập trung vào Chơi cờ, Phân tích, Lịch sử và Chế độ Test.');
        }}
        soundEnabled={soundEnabled}
        onToggleSound={() => {
          updateAppSettings({ ...appSettings, soundEnabled: !appSettings.soundEnabled });
        }}
        onOpenRules={() => setActiveTab('rules')}
        onOpenSettings={() => setShowAppSettingsModal(true)}
      />

      {analysisMode ? (
        <AnalysisView
          reviewMatch={reviewMatch}
          showEvalBar={appSettings.showEvalBar}
          showBestMoveArrow={appSettings.showBestMoveArrow}
          onBackToPlay={() => {
            setAnalysisMode(false);
            setReviewMatch(null);
            setActiveNav('play');
          }}
          onOpenHistory={() => {
            setSavedMatches(loadMatchHistory());
            setShowHistoryModal(true);
          }}
          onStartSelfAnalysis={() => {
            setReviewMatch(null);
            setAnalysisMode(true);
            setActiveNav('analysis');
          }}
        />
      ) : (
      <main className="main-workspace">
        <div className={`board-section${simplifiedMode ? ' simplified' : ''}`}>
          {simplifiedMode && (() => {
            const isTurn = game.turn === topColor && game.status === 'playing';
            return (
              <div className={`simplified-skill-dock left-top${isTurn ? ' is-turn' : ''}`}>
                {game.buffs[topColor].map((b) => {
                  const def = BUFF_CATALOG[b.defId];
                  const isActive = def.kind === 'active';
                  const isSprintArmed = def.id === 'pawn_sprint' && game.pawnSprintActive[topColor];
                  const isTargetingThis = activeBuffTarget?.instanceId === b.instanceId;
                  const canUse =
                    isActive &&
                    isTurn &&
                    !isSprintArmed &&
                    viewIndex === null &&
                    !game.pendingBuffDraft &&
                    !game.pendingPromotion &&
                    !activeUltimateAnim &&
                    (!onlineSession || onlineSession.myColor === topColor);
                  const isLit = isActive && isTurn && !isSprintArmed;
                  const hasCharges = !isActive && b.usesLeft !== undefined;
                  const maxUses = Math.max(1, def.maxUses ?? b.usesLeft ?? 1);
                  const ratio = hasCharges ? Math.max(0, Math.min(1, (b.usesLeft ?? 0) / maxUses)) : 0;
                  const circumference = 2 * Math.PI * 22;
                  return (
                    <div
                      key={b.instanceId}
                      className={`skill-square-tile${isActive ? ' active-skill' : ''}${isTargetingThis ? ' targeting' : ''}`}
                      onClick={() => {
                        if (!canUse) return;
                        if (isTargetingThis) setActiveBuffTarget(null);
                        else handleTriggerActiveBuff(b, def);
                      }}
                      style={{
                        opacity: isActive && !isLit ? 0.45 : 1,
                        cursor: canUse ? 'pointer' : 'default',
                      }}
                    >
                      {isLit && <div className="vfx-skill-active-ring" />}
                      {hasCharges && (
                        <svg viewBox="0 0 52 52" className="skill-charge-ring-svg">
                          <circle
                            cx="26"
                            cy="26"
                            r="22"
                            fill="none"
                            stroke="rgba(255,255,255,0.18)"
                            strokeWidth="3"
                          />
                          <circle
                            cx="26"
                            cy="26"
                            r="22"
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth="3"
                            strokeDasharray={circumference}
                            strokeDashoffset={circumference * (1 - ratio)}
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                      <span>{def.icon}</span>
                      <div className="skill-square-tooltip">
                        <div style={{ fontWeight: 700, marginBottom: 2 }}>
                          {def.icon} {def.name}
                          {hasCharges ? ` (${b.usesLeft}/${maxUses})` : ''}
                        </div>
                        <div style={{ color: '#cbd5e1' }}>{def.description}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
          {game.cannonState && (
            <CannonSidePanel
              cannonState={game.cannonState}
              topColor={topColor}
              bottomColor={bottomColor}
              currentTurn={game.turn}
              isTargetingCannon={cannonTargeting}
              canClickCannon={(color) => {
                if (game.status !== 'playing' || game.turn !== color || viewIndex !== null) return false;
                if (onlineSession && onlineSession.myColor !== color) return false;
                if (isBotActive && botConfig.color === color) return false;
                return true;
              }}
              onActivateCannon={() => {
                setSelectedSquare(null);
                setActiveBuffTarget(null);
                setCannonTargeting((v) => !v);
              }}
            />
          )}
          {(() => {
            const isTallBoard = displayBoard.length > (displayBoard[0]?.length || 8);
            const heroBannerNode = game.heroAscensionPending ? (
              <div className="hero-ascension-banner">
                <span>
                  🦸 <strong>{game.heroAscensionPending.color === 'w' ? 'Trắng' : 'Đen'}</strong> đã đủ 4 Hộp Quà Anh Hùng! Chọn 1 ô trống an toàn để hi sinh 4 quân cầm quà &amp; triệu hồi <strong>Anh Hùng Hệ Thiên Thạch</strong>!
                </span>
              </div>
            ) : null;

            const heroSkillBarNode = (() => {
              if (!selectedSquare || viewIndex !== null || game.heroAscensionPending) return null;
              const selPiece = game.board[selectedSquare.r]?.[selectedSquare.c];
              if (!selPiece || !selPiece.isHero || selPiece.color !== game.turn) return null;
              const curEnergy = selPiece.heroEnergy ?? 0;
              const maxEnergy = selPiece.heroMaxEnergy ?? 100;
              return (
                <div className="hero-skill-bar">
                  <div className="hero-skill-bar-header">
                    <span className="hero-skill-title">
                      ☄️ Anh Hùng • HP {selPiece.hp ?? 100}/{selPiece.maxHp ?? 100}
                    </span>
                    <span className="hero-skill-energy">
                      ⚡ {curEnergy}/{maxEnergy} (+5)
                    </span>
                  </div>
                  <div className="hero-skill-slots">
                    {HERO_METEOR_SKILLS.map((sk) => {
                      const locked = sk.targetMode === 'locked';
                      const canAfford = !locked && curEnergy >= sk.energyCost;
                      const isActive = heroSkillTargeting?.skillId === sk.id;
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          disabled={locked || !canAfford}
                          className={`hero-skill-slot${locked ? ' locked' : ''}${isActive ? ' active' : ''}${canAfford ? ' ready' : ''}`}
                          title={sk.description}
                          onClick={() => {
                            if (locked || !canAfford) return;
                            if (sk.targetMode === 'instant') {
                              const res = executeHeroSkill(game, selectedSquare, sk.id);
                              if (res.ok) {
                                sound.buff();
                                applyGameTransition(res.nextState, true);
                                setHeroSkillTargeting(null);
                                setSelectedSquare(null);
                                triggerToast(`⚔️ ${sk.name}!`);
                              } else {
                                triggerToast(`⚠️ ${res.error}`);
                              }
                            } else {
                              setHeroSkillTargeting(
                                isActive ? null : { heroPos: selectedSquare, skillId: sk.id }
                              );
                            }
                          }}
                        >
                          <span className="hero-skill-icon">{sk.icon}</span>
                          <span className="hero-skill-name">{sk.shortName}</span>
                          {!locked && (
                            <span className="hero-skill-cost">⚡{sk.energyCost}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {heroSkillTargeting && (
                    <div className="hero-skill-hint">
                      🎯 {heroSkillTargeting.skillId === 'meteor_burn'
                        ? 'Chọn 1 quân địch để ám Hỏa Ám'
                        : heroSkillTargeting.skillId === 'meteor_strike'
                        ? 'Chọn 1 quân địch (trừ Vua & Hậu) để thả Thiên Thạch'
                        : 'Chọn 1 ô để thả Lửa Trời 2×2'}
                      <button
                        type="button"
                        className="hero-skill-cancel"
                        onClick={() => setHeroSkillTargeting(null)}
                      >
                        Hủy
                      </button>
                    </div>
                  )}
                </div>
              );
            })();

            return (
              <>
                <div
                  className={`board-column${isTallBoard ? ' is-tall-board' : ''}`}
                  style={{ position: 'relative' }}
                >
                  {!isTallBoard && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4, width: '100%' }}>
                      <button
                        type="button"
                        className={`simplified-toggle-btn${simplifiedMode ? ' active' : ''}`}
                        onClick={() => setSimplifiedMode((v) => !v)}
                      >
                        {simplifiedMode ? '📋 Chế độ đầy đủ' : '✨ Chế độ giản lược'}
                      </button>
                    </div>
                  )}
                  {!isTallBoard && renderPlayerBar(topColor)}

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
              activeBuffId={activeBuffTarget?.def.id}
              activeBuffStep={activeBuffTarget?.step}
              activeUltimateAnim={activeUltimateAnim}
              queenFrenzyColors={{
                w: game.buffs.w.some((b) => b.defId === 'queen_frenzy'),
                b: game.buffs.b.some((b) => b.defId === 'queen_frenzy'),
              }}
              ownedBuffIds={{
                w: game.buffs.w.map((b) => b.defId),
                b: game.buffs.b.map((b) => b.defId),
              }}
              sanctifiedSquares={game.sanctifiedSquares}
              burningZones={game.burningZones}
              giftBoxes={game.giftBoxes}
              boardExpandTrigger={game.lastBoardExpandAt}
              meteorRain={game.lastMeteorRain}
              isReviewMode={viewIndex !== null || !!activeUltimateAnim}
              premoves={premoves}
              onCancelPremove={() => setPremoves([])}
              allowPremoveSelection={!!myPremoveColor && game.turn !== myPremoveColor && game.status === 'playing' && (!!onlineSession ? onlineSession.status === 'playing' : matchStarted)}
              premoveColor={myPremoveColor}
            />

                  {!isTallBoard && renderPlayerBar(bottomColor)}

                  {countdownNum !== null && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(0, 0, 0, 0.55)',
                  zIndex: 40,
                  borderRadius: 6,
                  pointerEvents: 'none',
                }}
              >
                <div
                  style={{
                    fontSize: 72,
                    fontWeight: 900,
                    color: countdownNum === 0 ? '#a3d96c' : '#fff',
                    textShadow: '0 4px 24px rgba(0,0,0,0.8)',
                  }}
                >
                  {countdownNum === 0 ? 'BẮT ĐẦU!' : countdownNum}
                </div>
              </div>
            )}
                </div>

                {(isTallBoard || heroBannerNode || heroSkillBarNode) && (
                  <div className="board-side-info">
                    {isTallBoard && (
                      <div className="side-player-card">{renderPlayerBar(topColor)}</div>
                    )}
                    <div className="side-info-middle">
                      {isTallBoard && (
                        <button
                          type="button"
                          className={`simplified-toggle-btn${simplifiedMode ? ' active' : ''}`}
                          onClick={() => setSimplifiedMode((v) => !v)}
                        >
                          {simplifiedMode ? '📋 Chế độ đầy đủ' : '✨ Chế độ giản lược'}
                        </button>
                      )}
                      {heroBannerNode}
                      {heroSkillBarNode}
                    </div>
                    {isTallBoard && (
                      <div className="side-player-card">{renderPlayerBar(bottomColor)}</div>
                    )}
                  </div>
                )}
              </>
            );
          })()}

          {simplifiedMode && (() => {
            const isTurn = game.turn === bottomColor && game.status === 'playing';
            return (
              <div className={`simplified-skill-dock right-bottom${isTurn ? ' is-turn' : ''}`}>
                {game.buffs[bottomColor].map((b) => {
                  const def = BUFF_CATALOG[b.defId];
                  const isActive = def.kind === 'active';
                  const isSprintArmed = def.id === 'pawn_sprint' && game.pawnSprintActive[bottomColor];
                  const isTargetingThis = activeBuffTarget?.instanceId === b.instanceId;
                  const canUse =
                    isActive &&
                    isTurn &&
                    !isSprintArmed &&
                    viewIndex === null &&
                    !game.pendingBuffDraft &&
                    !game.pendingPromotion &&
                    !activeUltimateAnim &&
                    (!onlineSession || onlineSession.myColor === bottomColor);
                  const isLit = isActive && isTurn && !isSprintArmed;
                  const hasCharges = !isActive && b.usesLeft !== undefined;
                  const maxUses = Math.max(1, def.maxUses ?? b.usesLeft ?? 1);
                  const ratio = hasCharges ? Math.max(0, Math.min(1, (b.usesLeft ?? 0) / maxUses)) : 0;
                  const circumference = 2 * Math.PI * 22;
                  return (
                    <div
                      key={b.instanceId}
                      className={`skill-square-tile${isActive ? ' active-skill' : ''}${isTargetingThis ? ' targeting' : ''}`}
                      onClick={() => {
                        if (!canUse) return;
                        if (isTargetingThis) setActiveBuffTarget(null);
                        else handleTriggerActiveBuff(b, def);
                      }}
                      style={{
                        opacity: isActive && !isLit ? 0.45 : 1,
                        cursor: canUse ? 'pointer' : 'default',
                      }}
                    >
                      {isLit && <div className="vfx-skill-active-ring" />}
                      {hasCharges && (
                        <svg viewBox="0 0 52 52" className="skill-charge-ring-svg">
                          <circle
                            cx="26"
                            cy="26"
                            r="22"
                            fill="none"
                            stroke="rgba(255,255,255,0.18)"
                            strokeWidth="3"
                          />
                          <circle
                            cx="26"
                            cy="26"
                            r="22"
                            fill="none"
                            stroke="#ffffff"
                            strokeWidth="3"
                            strokeDasharray={circumference}
                            strokeDashoffset={circumference * (1 - ratio)}
                            strokeLinecap="round"
                          />
                        </svg>
                      )}
                      <span>{def.icon}</span>
                      <div className="skill-square-tooltip">
                        <div style={{ fontWeight: 700, marginBottom: 2 }}>
                          {def.icon} {def.name}
                          {hasCharges ? ` (${b.usesLeft}/${maxUses})` : ''}
                        </div>
                        <div style={{ color: '#cbd5e1' }}>{def.description}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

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
                updateAppSettings({ ...appSettings, soundEnabled: !appSettings.soundEnabled });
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
          stalemateEscapeSkills={stalemateEscapeSkills}
          onTriggerActiveBuff={handleTriggerActiveBuff}
          onCancelActiveBuff={() => setActiveBuffTarget(null)}
          onlineSession={onlineSession}
          onOpenOnline={() => setShowOnlineModal(true)}
          onLeaveOnline={() => {
            setOnlineSession(null);
            handleNewGame(selectedMinutes);
            triggerToast('Đã rời phòng Online.');
          }}
          onStartOnlineMatch={handleStartOnlineMatch}
          sandboxMode={sandboxMode}
          sandboxTool={sandboxTool}
          onSelectSandboxTool={(tool: SandboxTool) => {
            setSandboxTool(tool);
            if (tool !== 'play' && sandboxBotActive) {
              stockfishClient.stop();
              setBotThinking(false);
              setSandboxBotActive(false);
              triggerToast('⏸️ Đã tạm dừng Bot để chỉnh sửa bàn cờ.');
            }
          }}
          onToggleSandboxMode={handleToggleSandboxMode}
          onSandboxToggleTurn={handleSandboxToggleTurn}
          onSandboxClearBoard={handleSandboxClearBoard}
          onSandboxKingsOnly={handleSandboxKingsOnly}
          onSandboxResetBoard={() => {
            stockfishClient.stop();
            setBotThinking(false);
            setSandboxBotActive(false);
            handleNewGame(selectedMinutes);
          }}
          onSandboxGiveBuff={handleSandboxGiveBuff}
          onSandboxClearBuffs={handleSandboxClearBuffs}
          onSandboxTriggerEvent={handleSandboxTriggerEvent}
          onSandboxApplyEventNow={handleSandboxApplyEventNow}
          onSandboxClearEvents={handleSandboxClearEvents}
          sandboxBotActive={sandboxBotActive}
          onStartSandboxBot={handleStartSandboxBot}
          onStopSandboxBot={handleStopSandboxBot}
          botConfig={botConfig}
          botThinking={botThinking}
          isMatchLocked={isMatchLocked}
          matchStarted={matchStarted}
          onStartMatch={() => startLocalCountdown(selectedMinutes)}
          onToggleBot={() => {
            if (isMatchLocked) {
              triggerToast('🔒 Đang trong trận! Hãy đầu hàng để đổi chế độ.');
              return;
            }
            setBotConfig((prev) => {
              const nextEnabled = !prev.enabled;
              if (nextEnabled) {
                setSandboxMode(false);
                setFlipped(prev.color === 'w');
                triggerToast(`🤖 Đã bật đấu Bot (${prev.elo} Elo)!`);
              } else {
                triggerToast('Đã tắt chế độ đấu Bot.');
              }
              return { ...prev, enabled: nextEnabled };
            });
          }}
          onChangeBotElo={(elo: number) => {
            if (isMatchLocked) return;
            setBotConfig((prev) => ({ ...prev, elo }));
          }}
          onChangeBotColor={(color: Color) => {
            if (isMatchLocked) return;
            setBotConfig((prev) => ({ ...prev, color }));
            setFlipped(color === 'w');
          }}
        />
      </main>
      )}

      {game.pendingEvent && (
        <EventRouletteModal
          pendingEvent={game.pendingEvent}
          canConfirm={!onlineSession || onlineSession.isHost}
          autoCloseSeconds={onlineSession ? 3 : undefined}
          onConfirm={() => {
            if (!game.pendingEvent) return;
            const { state: next, summary } = applyPendingEvent(game);
            setGame(next);
            setSelectedSquare(null);
            setActiveBuffTarget(null);
            syncOnlineIfNeeded(next);
            if (summary) triggerToast(summary);
            if (next.status === 'finished') {
              sound.gameOver();
              setShowGameOverModal(true);
            }
          }}
        />
      )}

      {!game.pendingEvent &&
        game.pendingBuffDraft &&
        (!onlineSession || game.pendingBuffDraft.color === onlineSession.myColor) &&
        !(isBotActive && game.pendingBuffDraft.color === botConfig.color) && (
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
            if (next.status === 'finished') {
              sound.gameOver();
              setShowGameOverModal(true);
            } else if (!next.pendingBuffDraft) {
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
            if (next.status === 'finished') {
              sound.gameOver();
              setShowGameOverModal(true);
            } else {
              triggerToast(
                `🚫 ${c === 'w' ? 'Trắng' : 'Đen'} đã từ chối nhận Buff (+1 Reroll!)`
              );
            }
          }}
          onChooseReplace={(replaceId) => {
            sound.buff();
            const picked = game.pendingBuffDraft?.selectedNewBuff;
            const next = replaceBuffFromDraft(game, replaceId);
            setGame(next);
            syncOnlineIfNeeded(next);
            if (next.status === 'finished') {
              sound.gameOver();
              setShowGameOverModal(true);
            } else if (replaceId && picked) {
              triggerToast(`✨ Đã thay thế bằng: ${picked.icon} ${picked.name}`);
            }
          }}
          timeLeft={onlineSession ? buffDraftTimeLeft : null}
        />
      )}

      {showOnlineModal && (
        <OnlineRoomModal
          currentSettings={game.settings}
          currentMinutes={selectedMinutes}
          onRoomCreated={(session, initialState, nextClocks) => {
            lastSyncedJsonRef.current = JSON.stringify(initialState);
            setOnlineSession(session);
            setBotConfig((prev) => ({ ...prev, enabled: false }));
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
            setBotConfig((prev) => ({ ...prev, enabled: false }));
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

      {showAppSettingsModal && (
        <AppSettingsModal
          settings={appSettings}
          onChange={updateAppSettings}
          onClose={() => setShowAppSettingsModal(false)}
        />
      )}

      {showHistoryModal && (
        <MatchHistoryModal
          matches={savedMatches}
          onAnalyzeMatch={(match) => {
            setShowHistoryModal(false);
            setReviewMatch(match);
            setAnalysisMode(true);
            setActiveNav('analysis');
          }}
          onDeleteMatch={(id) => {
            setSavedMatches(deleteMatchFromHistory(id));
          }}
          onClearAll={() => {
            clearMatchHistory();
            setSavedMatches([]);
          }}
          onOpenSelfAnalysis={() => {
            setShowHistoryModal(false);
            setReviewMatch(null);
            setAnalysisMode(true);
            setActiveNav('analysis');
          }}
          onClose={() => setShowHistoryModal(false)}
        />
      )}

      {showGameOverModal && (
        <GameOverModal
          game={game}
          isOnline={!!onlineSession}
          rematchPending={
            !!onlineSession && onlineSession.rematchOfferBy === onlineSession.myColor
          }
          onNewGame={() => {
            if (onlineSession) {
              void updateRoomFields(onlineSession.code, {
                rematchOfferBy: onlineSession.myColor,
              });
              triggerToast('🔄 Đã gửi lời mời tái đấu tới đối thủ!');
            } else {
              startLocalCountdown(selectedMinutes);
            }
          }}
          onClose={() => setShowGameOverModal(false)}
        />
      )}

      {onlineSession &&
        onlineSession.drawOfferBy &&
        onlineSession.drawOfferBy !== onlineSession.myColor && (
          <div
            style={{
              position: 'fixed',
              top: 20,
              left: '50%',
              transform: 'translateX(-50%)',
              background: '#211f1d',
              color: '#fff',
              border: '1.5px solid #81b64c',
              borderRadius: 8,
              padding: '12px 18px',
              fontSize: 13.5,
              fontWeight: 600,
              boxShadow: '0 8px 28px rgba(0,0,0,0.65)',
              zIndex: 80,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <span>🤝 Đối thủ xin hòa! Bạn có chấp nhận không?</span>
            <button
              className="chess-btn-primary"
              style={{ padding: '4px 12px', fontSize: 12.5 }}
              onClick={() => handleRespondDraw(true)}
            >
              Chấp nhận
            </button>
            <button
              className="chess-btn-secondary"
              style={{ padding: '4px 12px', fontSize: 12.5 }}
              onClick={() => handleRespondDraw(false)}
            >
              Từ chối
            </button>
          </div>
        )}

      {onlineSession &&
        onlineSession.rematchOfferBy &&
        onlineSession.rematchOfferBy !== onlineSession.myColor && (
          <div
            style={{
              position: 'fixed',
              top: 20,
              left: '50%',
              transform: 'translateX(-50%)',
              background: '#211f1d',
              color: '#fff',
              border: '1.5px solid #81b64c',
              borderRadius: 8,
              padding: '12px 18px',
              fontSize: 13.5,
              fontWeight: 600,
              boxShadow: '0 8px 28px rgba(0,0,0,0.65)',
              zIndex: 80,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <span>🔄 Đối thủ muốn tái đấu! Bạn có đồng ý không?</span>
            <button
              className="chess-btn-primary"
              style={{ padding: '4px 12px', fontSize: 12.5 }}
              onClick={() => handleRespondRematch(true)}
            >
              Chấp nhận
            </button>
            <button
              className="chess-btn-secondary"
              style={{ padding: '4px 12px', fontSize: 12.5 }}
              onClick={() => handleRespondRematch(false)}
            >
              Từ chối
            </button>
          </div>
        )}

      {toast && (
        <div className="app-toast">
          {toast}
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Chess.com mobile style) */}
      <nav className="mobile-bottom-nav" aria-label="Điều hướng">
        <button
          className={`mobile-nav-item${activeTab === 'play' && !sandboxMode ? ' active' : ''}`}
          onClick={() => {
            setActiveTab('play');
            setActiveNav('play');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <span className="mobile-nav-icon">♟️</span>
          <span>Chơi</span>
        </button>
        <button
          className={`mobile-nav-item${botConfig.enabled && !onlineSession && !sandboxMode ? ' active' : ''}`}
          onClick={() => {
            if (onlineSession || isMatchLocked) {
              triggerToast(
                onlineSession
                  ? 'Rời phòng Online để đấu Bot.'
                  : '🔒 Đang trong trận! Hãy đầu hàng để đổi chế độ.'
              );
              return;
            }
            setActiveTab('play');
            setBotConfig((prev) => {
              const nextEnabled = !prev.enabled;
              if (nextEnabled) {
                setSandboxMode(false);
                setFlipped(prev.color === 'w');
                triggerToast(`🤖 Đã bật đấu Bot (${prev.elo} Elo)!`);
              } else {
                triggerToast('Đã tắt chế độ đấu Bot.');
              }
              return { ...prev, enabled: nextEnabled };
            });
            setTimeout(() => {
              document.querySelector('.panel-actions')?.scrollIntoView({ behavior: 'smooth', block: 'end' });
            }, 80);
          }}
        >
          <span className="mobile-nav-icon">🤖</span>
          <span>Bot</span>
        </button>
        <button
          className={`mobile-nav-item${onlineSession ? ' active' : ''}`}
          onClick={() => {
            if (isMatchLocked) {
              triggerToast('🔒 Đang trong trận! Hãy đầu hàng để vào phòng Online.');
              return;
            }
            setShowOnlineModal(true);
          }}
        >
          <span className="mobile-nav-icon">🌐</span>
          <span>Online</span>
        </button>
        <button
          className={`mobile-nav-item${sandboxMode ? ' active' : ''}`}
          onClick={() => {
            if (onlineSession) {
              triggerToast('Rời phòng Online để dùng Chế độ Test.');
              return;
            }
            handleToggleSandboxMode();
            setActiveTab('play');
          }}
        >
          <span className="mobile-nav-icon">🧪</span>
          <span>Test</span>
        </button>
        <button
          className={`mobile-nav-item${activeTab === 'rules' ? ' active' : ''}`}
          onClick={() => {
            setActiveTab('rules');
            setTimeout(() => {
              document.querySelector('.right-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 60);
          }}
        >
          <span className="mobile-nav-icon">📖</span>
          <span>Luật</span>
        </button>
      </nav>
    </div>
  );
}

export default App;
