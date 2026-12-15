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
