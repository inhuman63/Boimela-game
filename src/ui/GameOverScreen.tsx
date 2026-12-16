import { useState } from 'react';
import type { ApiErrorCode, RunResult } from './api';
import { Leaderboard } from './Leaderboard';
import { EVENT_NOTE, messageFor, pickGameOverMessage } from './messages';

export type SubmitState =
  | { phase: 'submitting' }
  | { phase: 'done'; score: number; best: number; rank: number }
  | { phase: 'error'; code: ApiErrorCode };

type Props = {
  result: RunResult;
  state: SubmitState;
  onPlayAgain: () => void;
  onHome: () => void;
  onRetrySubmit: () => void;
  onRegister: () => void;
};

export function GameOverScreen({
  result,
  state,
  onPlayAgain,
  onHome,
  onRetrySubmit,
  onRegister,
}: Props) {
  const errorCode = state.phase === 'error' ? state.code : null;
  const [motivation] = useState(() => pickGameOverMessage());

  return (
    <div className="screen">
      <header className="hero card hero--compact">
        <p className="hero-kicker">ফলাফল</p>
        <h1 className="hero-title hero-title--small">খেলা শেষ!</h1>
        <p className="muted">
          দূরত্ব <strong>{result.distance}</strong> মিটার · বই <strong>{result.books}</strong> টি
        </p>
      </header>

      {state.phase === 'submitting' && (
        <section className="card center-card" role="status" aria-live="polite">
          <span className="spinner spinner--green" aria-hidden="true" />
          <p className="overlay-title">স্কোর জমা দেওয়া হচ্ছে…</p>
          <p className="muted small">অনুগ্রহ করে অপেক্ষা করুন, পাতা বন্ধ করবেন না।</p>
        </section>
      )}

      {state.phase === 'done' && (
        <section className="card result-card">
          <div className="stat-grid">
            <div className="stat">
              <span className="stat-label">স্কোর</span>
              <span className="stat-value">{state.score}</span>
            </div>
            <div className="stat">
              <span className="stat-label">সেরা স্কোর</span>
              <span className="stat-value">{state.best}</span>
            </div>
            <div className="stat">
              <span className="stat-label">র‍্যাঙ্ক</span>
              <span className="stat-value">#{state.rank}</span>
            </div>
          </div>
          <p className="muted small center">
            স্কোর = দূরত্ব {result.distance} + বই {result.books} × ৫০
          </p>
          <p className="gameover-message" role="note">
            {motivation}
          </p>
          <button type="button" className="btn btn--primary btn--big" onClick={onPlayAgain}>
            আবার খেলুন
          </button>
          <button type="button" className="btn btn--secondary" onClick={onHome}>
            হোম
          </button>
          <p className="muted small center">{EVENT_NOTE}</p>
        </section>
      )}

      {state.phase === 'error' && errorCode && (
        <section className="card result-card">
          <p className="error-banner" role="alert" aria-live="assertive">
            {messageFor(errorCode)}
          </p>

          {(errorCode === 'NETWORK' || errorCode === 'UNKNOWN') && (
            <>
              <button type="button" className="btn btn--primary btn--big" onClick={onRetrySubmit}>
                আবার চেষ্টা করুন
              </button>
              <button type="button" className="btn btn--secondary" onClick={onHome}>
                হোম
              </button>
            </>
          )}

          {errorCode === 'BAD_TOKEN' && (
            <>
              <button type="button" className="btn btn--primary btn--big" onClick={onRegister}>
                নতুন করে নিবন্ধন করুন
              </button>
              <button type="button" className="btn btn--secondary" onClick={onHome}>
                হোম
              </button>
            </>
          )}

          {errorCode === 'BANNED' && (
            <button type="button" className="btn btn--secondary" onClick={onHome}>
              হোম
            </button>
          )}

          {errorCode === 'EVENT_CLOSED' && (
            <button type="button" className="btn btn--secondary" onClick={onHome}>
              হোম ও লিডারবোর্ড দেখুন
            </button>
          )}

          {(errorCode === 'REJECTED' || errorCode === 'BAD_RUN') && (
            <>
              <button type="button" className="btn btn--primary btn--big" onClick={onPlayAgain}>
                আবার খেলুন
              </button>
              <button type="button" className="btn btn--secondary" onClick={onHome}>
                হোম
              </button>
            </>
          )}

          <p className="muted small center">{EVENT_NOTE}</p>
        </section>
      )}

      <Leaderboard />
    </div>
  );
}
