import { get, onValue, ref, set, update, type Unsubscribe } from '@firebase/database';
import { createInitialState } from '../engine/chessEngine';
import type { Color, GameSettings, GameState } from '../engine/types';
import { getRealtimeDb } from './config';

export interface OnlinePlayerInfo {
  id: string;
  name: string;
}

export type RoomStatus = 'waiting' | 'ready' | 'countdown' | 'playing' | 'finished';

export interface RoomData {
  code: string;
  status: RoomStatus;
  host: OnlinePlayerInfo;
  guest: OnlinePlayerInfo | null;
  hostColor?: Color;
  minutes: number | null;
  clocks: { w: number | null; b: number | null };
  turnStartedAt: number | null;
  countdownStartedAt?: number | null;
  drawOfferBy?: Color | null;
  rematchOfferBy?: Color | null;
  stateJson: string;
  updatedAt: number;
}

export interface OnlineSession {
  code: string;
  myColor: Color;
  isHost: boolean;
  hostColor: Color;
  hostName: string;
  guestName: string | null;
  status: RoomStatus;
  minutes: number | null;
  turnStartedAt: number | null;
  countdownStartedAt?: number | null;
  drawOfferBy?: Color | null;
  rematchOfferBy?: Color | null;
}

const CLIENT_ID_KEY = 'chess_buff_client_id';
const PLAYER_NAME_KEY = 'chess_buff_player_name';

export function getOrCreateClientId(): string {
  let id = sessionStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

export function getSavedPlayerName(): string {
  return sessionStorage.getItem(PLAYER_NAME_KEY) || localStorage.getItem(PLAYER_NAME_KEY) || '';
}

export function savePlayerName(name: string): void {
  const trimmed = name.trim();
  sessionStorage.setItem(PLAYER_NAME_KEY, trimmed);
  localStorage.setItem(PLAYER_NAME_KEY, trimmed);
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function createOnlineRoom(
  hostName: string,
  settings: GameSettings,
  minutes: number | null
): Promise<{ session: OnlineSession; initialState: GameState; clocks: { w: number | null; b: number | null } }> {
  const db = getRealtimeDb();
  if (!db) {
    throw new Error('Chưa cấu hình Firebase Realtime Database.');
  }

  const clientId = getOrCreateClientId();
  const cleanName = hostName.trim() || 'Người chơi 1';
  savePlayerName(cleanName);

  // Pick a unique 6-char room code
  let code = generateRoomCode();
  for (let attempt = 0; attempt < 5; attempt++) {
    const snap = await get(ref(db, `rooms/${code}`));
    if (!snap.exists()) break;
    code = generateRoomCode();
  }

  const initialState = createInitialState(settings);
  const sec = minutes === null ? null : minutes * 60;
  const clocks = { w: sec, b: sec };
  const now = Date.now();
  const hostColor: Color = Math.random() < 0.5 ? 'w' : 'b';

  const room: RoomData = {
    code,
    status: 'waiting',
    host: { id: clientId, name: cleanName },
    guest: null,
    hostColor,
    minutes,
    clocks,
    turnStartedAt: null,
    stateJson: JSON.stringify(initialState),
    updatedAt: now,
  };

  await set(ref(db, `rooms/${code}`), room);

  return {
    session: {
      code,
      myColor: hostColor,
      isHost: true,
      hostColor,
      hostName: cleanName,
      guestName: null,
      status: 'waiting',
      minutes,
      turnStartedAt: null,
    },
    initialState,
    clocks,
  };
}

export async function joinOnlineRoom(
  rawCode: string,
  guestName: string
): Promise<{
  session: OnlineSession;
  gameState: GameState;
  clocks: { w: number | null; b: number | null };
}> {
  const db = getRealtimeDb();
  if (!db) {
    throw new Error('Chưa cấu hình Firebase Realtime Database.');
  }

  const code = rawCode.trim().toUpperCase();
  if (code.length < 4) {
    throw new Error('Mã phòng không hợp lệ.');
  }

  const clientId = getOrCreateClientId();
  const cleanName = guestName.trim() || 'Người chơi 2';
  savePlayerName(cleanName);

  const roomRef = ref(db, `rooms/${code}`);
  const snap = await get(roomRef);
  if (!snap.exists()) {
    throw new Error(`Không tìm thấy phòng "${code}". Vui lòng kiểm tra lại mã!`);
  }

  const room = snap.val() as RoomData;
  const parsedState = JSON.parse(room.stateJson) as GameState;
  const hostColor: Color = room.hostColor ?? 'w';
  const guestColor: Color = hostColor === 'w' ? 'b' : 'w';

  // Reconnect if same clientId
  if (room.host.id === clientId) {
    return {
      session: {
        code,
        myColor: hostColor,
        isHost: true,
        hostColor,
        hostName: room.host.name,
        guestName: room.guest?.name ?? null,
        status: room.status,
        minutes: room.minutes,
        turnStartedAt: room.turnStartedAt,
      },
      gameState: parsedState,
      clocks: room.clocks,
    };
  }

  if (room.guest && room.guest.id === clientId) {
    return {
      session: {
        code,
        myColor: guestColor,
        isHost: false,
        hostColor,
        hostName: room.host.name,
        guestName: room.guest.name,
        status: room.status,
        minutes: room.minutes,
        turnStartedAt: room.turnStartedAt,
      },
      gameState: parsedState,
      clocks: room.clocks,
    };
  }

  if (room.guest) {
    throw new Error(`Phòng "${code}" đã đủ 2 người chơi!`);
  }

  const now = Date.now();
  await update(roomRef, {
    guest: { id: clientId, name: cleanName },
    status: 'ready',
    turnStartedAt: null,
    updatedAt: now,
  });

  return {
    session: {
      code,
      myColor: guestColor,
      isHost: false,
      hostColor,
      hostName: room.host.name,
      guestName: cleanName,
      status: 'ready',
      minutes: room.minutes,
      turnStartedAt: null,
    },
    gameState: parsedState,
    clocks: room.clocks,
  };
}

export function subscribeToRoom(
  code: string,
  onUpdate: (room: RoomData) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = getRealtimeDb();
  if (!db) {
    return () => {};
  }
  const roomRef = ref(db, `rooms/${code}`);
  return onValue(
    roomRef,
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.val() as RoomData);
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function pushRoomState(
  code: string,
  nextState: GameState,
  clocks: { w: number | null; b: number | null },
  statusOverride?: RoomStatus
): Promise<void> {
  const db = getRealtimeDb();
  if (!db) return;

  const now = Date.now();
  const nextStatus: RoomStatus =
    statusOverride ?? (nextState.status === 'finished' ? 'finished' : 'playing');

  await update(ref(db, `rooms/${code}`), {
    stateJson: JSON.stringify(nextState),
    clocks,
    status: nextStatus,
    turnStartedAt: nextState.status === 'playing' ? now : null,
    updatedAt: now,
  });
}

export async function updateRoomFields(
  code: string,
  fields: Partial<RoomData>
): Promise<void> {
  const db = getRealtimeDb();
  if (!db) return;
  await update(ref(db, `rooms/${code}`), {
    ...fields,
    updatedAt: Date.now(),
  });
}
