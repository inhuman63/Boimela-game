import { useCallback, useEffect, useRef, useState } from 'react';
import { leaderboard, type ApiErrorCode, type LeaderboardEntry } from './api';
import { messageFor } from './messages';

const REFRESH_MS = 10_000;

export function Leaderboard() {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await leaderboard();
      if (!mounted.current) return;
      if (res.ok) {
        setEntries(res.entries);
        setError(null);
      } else {
        setError(res.error);
      }
    } finally {
      inFlight.current = false;
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    const id = window.setInterval(() => {
      void load();
    }, REFRESH_MS);
    return () => {
      mounted.current = false;
      window.clearInterval(id);
    };
  }, [load, tick]);

  const retry = () => {
    setLoading(true);
    setTick((t) => t + 1);
  };

  return (
    <section className="card leaderboard" aria-label="শীর্ষ ১০ লিডারবোর্ড">
      <div className="lb-head">
        <div>
          <h2 className="section-title">শীর্ষ ১০</h2>
          <p className="muted small">প্রতি ১০ সেকেন্ডে স্বয়ংক্রিয়ভাবে হালনাগাদ হয়</p>
        </div>
        <button
          type="button"
          className="btn btn--secondary btn--small"
          onClick={retry}
          disabled={loading}
        >
          রিফ্রেশ
        </button>
      </div>

      {loading && entries === null && (
        <div className="lb-state" role="status">
          <span className="spinner spinner--green" aria-hidden="true" />
          <span>লিডারবোর্ড লোড হচ্ছে…</span>
        </div>
      )}

      {error && entries === null && !loading && (
        <div className="lb-state">
          <p className="error-banner" role="alert">
            {messageFor(error)}
          </p>
          <button type="button" className="btn btn--secondary btn--small" onClick={retry}>
            আবার চেষ্টা করুন
          </button>
        </div>
      )}

      {entries !== null && entries.length === 0 && (
        <p className="lb-empty">এখনো কোনো স্কোর জমা হয়নি। প্রথম খেলোয়াড় হতে এগিয়ে আসুন!</p>
      )}

      {entries !== null && entries.length > 0 && (
        <>
          {error && (
            <p className="muted small" role="status">
              হালনাগাদ করা যায়নি — পুরোনো তালিকা দেখানো হচ্ছে।
            </p>
          )}
          <div className="lb-list" role="table" aria-label="শীর্ষ ১০ খেলোয়াড়">
            {entries.map((entry) => (
              <div
                key={`${entry.rank}-${entry.name}-${entry.score}`}
                className={`lb-row${entry.rank <= 3 ? ` lb-row--top lb-row--top${entry.rank}` : ''}`}
                role="row"
              >
                <span className="lb-rank" role="cell">
                  {entry.rank}
                </span>
                <span className="lb-name" role="cell">
                  {entry.name}
                </span>
                <span className="lb-score" role="cell">
                  {entry.score}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
