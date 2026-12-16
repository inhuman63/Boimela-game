import { useEffect, useRef, useState } from 'react';
import { startGame } from '../game';
import { startRun, type ApiErrorCode, type RunResult } from './api';
import { messageFor } from './messages';

type Props = {
  token: string;
  onGameOver: (result: RunResult, runId: string) => void;
  onTokenInvalid: () => void;
  onBack: () => void;
  /** First run: show the "ট্যাপ করো!" hint before the first wall. */
  showTapHint?: boolean;
  onTapHintDone?: () => void;
};

export function GameScreen({
  token,
  onGameOver,
  onTokenInvalid,
  onBack,
  showTapHint = false,
  onTapHintDone,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef(showTapHint);
  const hintDoneRef = useRef(onTapHintDone);
  hintDoneRef.current = onTapHintDone;
  const [phase, setPhase] = useState<'starting' | 'playing' | 'error'>('starting');
  const [errorCode, setErrorCode] = useState<ApiErrorCode>('UNKNOWN');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | null = null;
    let overFired = false;

    setPhase('starting');

    const boot = async () => {
      const started = await startRun(token);
      if (cancelled) return;

      if (!started.ok) {
        if (started.error === 'BAD_TOKEN') {
          onTokenInvalid();
          return;
        }
        setErrorCode(started.error);
        setPhase('error');
        return;
      }

      const runId = started.run_id;
      const parent = containerRef.current;
      if (!parent) {
        setErrorCode('UNKNOWN');
        setPhase('error');
        return;
      }

      try {
        setPhase('playing');
        destroy = startGame(
          parent,
          (result) => {
            if (overFired) return;
            overFired = true;
            const distance = Number.isFinite(result.distance)
              ? Math.max(0, Math.round(result.distance))
              : 0;
            const books = Number.isFinite(result.books) ? Math.max(0, Math.round(result.books)) : 0;
            onGameOver({ distance, books }, runId);
          },
          {
            tapHint: hintRef.current,
            onTapHintDone: () => hintDoneRef.current?.(),
          },
        );
      } catch {
        if (!cancelled) {
          setErrorCode('UNKNOWN');
          setPhase('error');
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      if (destroy) {
        try {
          destroy();
        } catch {
          // ignore cleanup errors
        }
        destroy = null;
      }
    };
  }, [token, onGameOver, onTokenInvalid, attempt]);

  const retry = () => {
    setErrorCode('UNKNOWN');
    setAttempt((n) => n + 1);
  };

  const canRetry = errorCode === 'NETWORK' || errorCode === 'UNKNOWN';

  return (
    <div className="game-page">
      <div className="game-root" ref={containerRef} />
      {phase === 'starting' && (
        <div className="game-overlay" role="status" aria-live="polite">
          <span className="spinner spinner--green" aria-hidden="true" />
          <p className="overlay-title">খেলা প্রস্তুত হচ্ছে…</p>
        </div>
      )}
      {phase === 'error' && (
        <div className="game-overlay">
          <div className="card overlay-card">
            <p className="error-banner" role="alert">
              {messageFor(errorCode)}
            </p>
            {canRetry && (
              <button type="button" className="btn btn--primary" onClick={retry}>
                আবার চেষ্টা করুন
              </button>
            )}
            <button
              type="button"
              className={canRetry ? 'btn btn--secondary' : 'btn btn--primary'}
              onClick={onBack}
            >
              হোমে ফিরে যান
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
