import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type RunResult = { distance: number; books: number };

export type ApiErrorCode =
  | 'BAD_NAME'
  | 'BAD_PHONE'
  | 'PHONE_TAKEN'
  | 'BAD_TOKEN'
  | 'BANNED'
  | 'BAD_RUN'
  | 'REJECTED'
  | 'EVENT_CLOSED'
  | 'NETWORK'
  | 'UNKNOWN';

export type RegisterResult =
  | { ok: true; token: string }
  | { ok: false; error: ApiErrorCode };

export type StartRunResult =
  | { ok: true; run_id: string }
  | { ok: false; error: ApiErrorCode };

export type SubmitRunResult =
  | { ok: true; score: number; best: number; rank: number }
  | { ok: false; error: ApiErrorCode };

export type LeaderboardEntry = { rank: number; name: string; score: number };

export type LeaderboardResult =
  | { ok: true; entries: LeaderboardEntry[] }
  | { ok: false; error: ApiErrorCode };

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

/** True when the env vars are missing: the app runs fully offline with mock data. */
export const isMock = SUPABASE_URL === '' || SUPABASE_ANON_KEY === '';

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

class NetworkError extends Error {}
class RpcError extends Error {}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isNetworkLike(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  const message =
    err && typeof err === 'object' && 'message' in err
      ? String((err as { message: unknown }).message)
      : String(err);
  return /fetch|network|timeout|timed out|abort|offline|load failed/i.test(message);
}

function parseJsonData(data: unknown): unknown {
  if (typeof data === 'string') {
    try {
      return JSON.parse(data) as unknown;
    } catch {
      throw new RpcError('Invalid JSON from RPC');
    }
  }
  if (data === null || data === undefined) {
    throw new RpcError('Empty response from RPC');
  }
  return data;
}

/** Calls a Supabase RPC and retries only on network-level failures. */
async function rpcCall(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const sb = getClient();
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { data, error } = await sb.rpc(fn, args);
      if (error) {
        if (isNetworkLike(error)) {
          lastError = new NetworkError(error.message);
        } else {
          throw new RpcError(error.message);
        }
      } else {
        return parseJsonData(data);
      }
    } catch (err) {
      if (err instanceof RpcError) throw err;
      lastError = err;
    }

    if (attempt < 2) {
      await sleep(350 * (attempt + 1));
    }
  }

  throw lastError instanceof Error ? lastError : new NetworkError('Network error');
}

function errorCodeFromException(err: unknown): ApiErrorCode {
  return err instanceof NetworkError || isNetworkLike(err) ? 'NETWORK' : 'UNKNOWN';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readError(data: unknown): ApiErrorCode {
  if (isObject(data) && data.ok === false && typeof data.error === 'string') {
    const allowed: ApiErrorCode[] = [
      'BAD_NAME',
      'BAD_PHONE',
      'PHONE_TAKEN',
      'BAD_TOKEN',
      'BANNED',
      'BAD_RUN',
      'REJECTED',
      'EVENT_CLOSED',
    ];
    if ((allowed as string[]).includes(data.error)) {
      return data.error as ApiErrorCode;
    }
  }
  return 'UNKNOWN';
}

// ---------------------------------------------------------------------------
// Real Supabase RPC wrappers
// ---------------------------------------------------------------------------

export async function register(name: string, phone: string): Promise<RegisterResult> {
  if (isMock) return mockRegister(name, phone);
  try {
    const data = await rpcCall('register', { p_name: name, p_phone: phone });
    if (isObject(data) && data.ok === true && typeof data.token === 'string') {
      return { ok: true, token: data.token };
    }
    return { ok: false, error: readError(data) };
  } catch (err) {
    return { ok: false, error: errorCodeFromException(err) };
  }
}

export async function startRun(token: string): Promise<StartRunResult> {
  if (isMock) return mockStartRun(token);
  try {
    const data = await rpcCall('start_run', { p_token: token });
    if (isObject(data) && data.ok === true && typeof data.run_id === 'string') {
      return { ok: true, run_id: data.run_id };
    }
    return { ok: false, error: readError(data) };
  } catch (err) {
    return { ok: false, error: errorCodeFromException(err) };
  }
}

export async function submitRun(
  token: string,
  runId: string,
  distance: number,
  books: number,
): Promise<SubmitRunResult> {
  if (isMock) return mockSubmitRun(token, runId, distance, books);
  try {
    const data = await rpcCall('submit_run', {
      p_token: token,
      p_run_id: runId,
      p_distance: Math.trunc(distance),
      p_books: Math.trunc(books),
    });
    if (
      isObject(data) &&
      data.ok === true &&
      typeof data.score === 'number' &&
      typeof data.best === 'number' &&
      typeof data.rank === 'number'
    ) {
      return { ok: true, score: data.score, best: data.best, rank: data.rank };
    }
    return { ok: false, error: readError(data) };
  } catch (err) {
    return { ok: false, error: errorCodeFromException(err) };
  }
}

export async function leaderboard(): Promise<LeaderboardResult> {
  if (isMock) return mockLeaderboard();
  try {
    const data = await rpcCall('leaderboard', {});
    if (!Array.isArray(data)) {
      return { ok: false, error: 'UNKNOWN' };
    }
    const entries: LeaderboardEntry[] = [];
    for (const item of data) {
      if (!isObject(item)) continue;
      const rank = Number(item.rank);
      const score = Number(item.score);
      const name = typeof item.name === 'string' ? item.name : '';
      if (!Number.isFinite(rank) || !Number.isFinite(score) || name === '') continue;
      entries.push({ rank, name, score });
    }
    return { ok: true, entries };
  } catch (err) {
    return { ok: false, error: errorCodeFromException(err) };
  }
}

// ---------------------------------------------------------------------------
// Mock backend (used only when VITE_SUPABASE_* env vars are missing)
// ---------------------------------------------------------------------------

type MockPlayer = {
  id: number;
  name: string;
  phone: string;
  token: string;
  is_banned: boolean;
  created_at: number;
};

type MockRun = {
  id: string;
  player_id: number;
  started_at: number;
  submitted_at: number | null;
  distance: number;
  books: number;
  score: number;
  status: 'started' | 'submitted' | 'rejected';
};

type MockDb = {
  nextId: number;
  players: MockPlayer[];
  runs: MockRun[];
};

const MOCK_KEY = 'boimela.mockdb.v1';
const MOCK_ENDS_AT = new Date('2026-12-20T00:00:00+06:00').getTime();
const PHONE_RE = /^01[3-9][0-9]{8}$/;

function emptyDb(): MockDb {
  return { nextId: 1, players: [], runs: [] };
}

function loadDb(): MockDb {
  try {
    const raw = localStorage.getItem(MOCK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MockDb>;
      if (Array.isArray(parsed.players) && Array.isArray(parsed.runs)) {
        return {
          nextId: typeof parsed.nextId === 'number' ? parsed.nextId : 1,
          players: parsed.players,
          runs: parsed.runs,
        };
      }
    }
  } catch {
    // ignore corrupted storage
  }
  return emptyDb();
}

function saveDb(db: MockDb): void {
  try {
    localStorage.setItem(MOCK_KEY, JSON.stringify(db));
  } catch {
    // ignore storage quota / privacy mode
  }
}

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function mockDelay(): Promise<void> {
  return sleep(80);
}

function mockEventOpen(now: number): boolean {
  return now < MOCK_ENDS_AT;
}

function compareBestRuns(a: MockRun, b: MockRun): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.distance !== b.distance) return b.distance - a.distance;
  const at = a.submitted_at ?? 0;
  const bt = b.submitted_at ?? 0;
  if (at !== bt) return at - bt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function mockBestRuns(db: MockDb): Array<{ run: MockRun; player: MockPlayer }> {
  const bestByPlayer = new Map<number, MockRun>();
  for (const run of db.runs) {
    if (run.status !== 'submitted') continue;
    const current = bestByPlayer.get(run.player_id);
    if (!current || compareBestRuns(run, current) < 0) {
      bestByPlayer.set(run.player_id, run);
    }
  }
  const result: Array<{ run: MockRun; player: MockPlayer }> = [];
  for (const player of db.players) {
    if (player.is_banned) continue;
    const run = bestByPlayer.get(player.id);
    if (run) result.push({ run, player });
  }
  result.sort((a, b) => compareBestRuns(a.run, b.run));
  return result;
}

async function mockRegister(pName: string, pPhone: string): Promise<RegisterResult> {
  await mockDelay();
  const name = (pName ?? '').trim();
  const phone = (pPhone ?? '').trim();
  if (name.length < 2 || name.length > 30) {
    return { ok: false, error: 'BAD_NAME' };
  }
  if (!PHONE_RE.test(phone)) {
    return { ok: false, error: 'BAD_PHONE' };
  }
  const db = loadDb();
  const existing = db.players.find((p) => p.phone === phone);
  if (existing) {
    if (existing.name === name) {
      return { ok: true, token: existing.token };
    }
    return { ok: false, error: 'PHONE_TAKEN' };
  }
  const player: MockPlayer = {
    id: db.nextId,
    name,
    phone,
    token: randomId(),
    is_banned: false,
    created_at: Date.now(),
  };
  db.nextId += 1;
  db.players.push(player);
  saveDb(db);
  return { ok: true, token: player.token };
}

async function mockStartRun(token: string): Promise<StartRunResult> {
  await mockDelay();
  const db = loadDb();
  const player = db.players.find((p) => p.token === token);
  if (!player) return { ok: false, error: 'BAD_TOKEN' };
  if (player.is_banned) return { ok: false, error: 'BANNED' };
  const now = Date.now();
  if (!mockEventOpen(now)) return { ok: false, error: 'EVENT_CLOSED' };
  const run: MockRun = {
    id: randomId(),
    player_id: player.id,
    started_at: now,
    submitted_at: null,
    distance: 0,
    books: 0,
    score: 0,
    status: 'started',
  };
  db.runs.push(run);
  saveDb(db);
  return { ok: true, run_id: run.id };
}

async function mockSubmitRun(
  token: string,
  runId: string,
  distance: number,
  books: number,
): Promise<SubmitRunResult> {
  await mockDelay();
  const db = loadDb();
  const player = db.players.find((p) => p.token === token);
  if (!player) return { ok: false, error: 'BAD_TOKEN' };
  if (player.is_banned) return { ok: false, error: 'BANNED' };
  const now = Date.now();
  if (!mockEventOpen(now)) return { ok: false, error: 'EVENT_CLOSED' };

  const run = db.runs.find((r) => r.id === runId && r.player_id === player.id);
  if (!run || run.status !== 'started') return { ok: false, error: 'BAD_RUN' };

  const elapsed = (now - run.started_at) / 1000;
  const rejected =
    elapsed > 900 ||
    distance < 0 ||
    books < 0 ||
    distance > elapsed * 20 + 20 ||
    books > Math.floor(elapsed / 2) + 1;

  run.submitted_at = now;
  if (rejected) {
    run.distance = distance;
    run.books = books;
    run.score = 0;
    run.status = 'rejected';
    saveDb(db);
    return { ok: false, error: 'REJECTED' };
  }

  const score = Math.trunc(distance) + Math.trunc(books) * 50;
  run.distance = Math.trunc(distance);
  run.books = Math.trunc(books);
  run.score = score;
  run.status = 'submitted';

  const playerRuns = db.runs.filter(
    (r) => r.player_id === player.id && r.status === 'submitted',
  );
  const best = Math.max(score, ...playerRuns.map((r) => r.score));
  const ranked = mockBestRuns(db);
  const index = ranked.findIndex((entry) => entry.player.id === player.id);
  const rank = index >= 0 ? index + 1 : ranked.length + 1;
  saveDb(db);
  return { ok: true, score, best, rank };
}

async function mockLeaderboard(): Promise<LeaderboardResult> {
  await mockDelay();
  const db = loadDb();
  const entries: LeaderboardEntry[] = mockBestRuns(db)
    .slice(0, 10)
    .map((entry, index) => ({
      rank: index + 1,
      name: entry.player.name,
      score: entry.run.score,
    }));
  return { ok: true, entries };
}
