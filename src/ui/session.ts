export type Session = { token: string; name: string };

const SESSION_KEY = 'boimela.session.v1';

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Session>;
    if (typeof parsed.token === 'string' && parsed.token !== '') {
      return {
        token: parsed.token,
        name: typeof parsed.name === 'string' ? parsed.name : '',
      };
    }
  } catch {
    // ignore malformed storage
  }
  return null;
}

export function saveSession(session: Session): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage failures (private mode)
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

const TUTORIAL_KEY = 'boimela.tutorialSeen.v1';
const TAP_HINT_KEY = 'boimela.tapHintSeen.v1';

function loadFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function saveFlag(key: string): void {
  try {
    localStorage.setItem(key, '1');
  } catch {
    // ignore storage failures (private mode)
  }
}

/** Has the player seen the picture tutorial card before a run? */
export function loadTutorialSeen(): boolean {
  return loadFlag(TUTORIAL_KEY);
}

export function saveTutorialSeen(): void {
  saveFlag(TUTORIAL_KEY);
}

/** Has the first-run "ট্যাপ করো!" hint already been shown? */
export function loadTapHintSeen(): boolean {
  return loadFlag(TAP_HINT_KEY);
}

export function saveTapHintSeen(): void {
  saveFlag(TAP_HINT_KEY);
}
