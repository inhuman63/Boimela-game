import { useCallback, useRef, useState } from 'react';
import { submitRun, type RunResult } from './ui/api';
import { GameOverScreen, type SubmitState } from './ui/GameOverScreen';
import { GameScreen } from './ui/GameScreen';
import { HowToScreen } from './ui/HowToScreen';
import { LandingScreen } from './ui/LandingScreen';
import { messageFor } from './ui/messages';
import { RegisterScreen } from './ui/RegisterScreen';
import {
  clearSession,
  loadSession,
  loadTapHintSeen,
  loadTutorialSeen,
  saveSession,
  saveTapHintSeen,
  saveTutorialSeen,
  type Session,
} from './ui/session';

type Screen = 'landing' | 'register' | 'howto' | 'game' | 'gameover';

export default function App() {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [screen, setScreen] = useState<Screen>('landing');
  const [notice, setNotice] = useState<string | null>(null);
  const [tutorialSeen, setTutorialSeen] = useState(() => loadTutorialSeen());
  const [tapHintSeen, setTapHintSeen] = useState(() => loadTapHintSeen());
  const [gameKey, setGameKey] = useState(0);
  const [result, setResult] = useState<RunResult | null>(null);
  const [submitState, setSubmitState] = useState<SubmitState>({ phase: 'submitting' });
  const submitInFlight = useRef(false);
  const lastSubmittedRun = useRef<string | null>(null);
  const currentRunId = useRef<string | null>(null);

  const beginGame = useCallback(() => {
    setNotice(null);
    setResult(null);
    setSubmitState({ phase: 'submitting' });
    lastSubmittedRun.current = null;
    currentRunId.current = null;
    submitInFlight.current = false;
    setGameKey((k) => k + 1);
    setScreen('game');
  }, []);

  const sendSubmit = useCallback(async (token: string, runId: string, run: RunResult) => {
    submitInFlight.current = true;
    setSubmitState({ phase: 'submitting' });
    try {
      const res = await submitRun(token, runId, run.distance, run.books);
      if (res.ok) {
        setSubmitState({
          phase: 'done',
          score: res.score,
          best: res.best,
          rank: res.rank,
        });
      } else if (res.error === 'BAD_TOKEN') {
        clearSession();
        setSession(null);
        setNotice(messageFor('BAD_TOKEN'));
        setScreen('register');
      } else {
        setSubmitState({ phase: 'error', code: res.error });
      }
    } finally {
      submitInFlight.current = false;
    }
  }, []);

  const handleGameOver = useCallback(
    (run: RunResult, runId: string) => {
      currentRunId.current = runId;
      setResult(run);
      setScreen('gameover');

      if (!session) {
        setSubmitState({ phase: 'error', code: 'BAD_TOKEN' });
        return;
      }
      if (lastSubmittedRun.current === runId || submitInFlight.current) return;
      lastSubmittedRun.current = runId;
      void sendSubmit(session.token, runId, run);
    },
    [session, sendSubmit],
  );

  const handleTokenInvalid = useCallback(() => {
    clearSession();
    setSession(null);
    setNotice(messageFor('BAD_TOKEN'));
    setScreen('register');
  }, []);

  const handleRegistered = useCallback((next: Session) => {
    saveSession(next);
    setSession(next);
    setNotice(null);
    setScreen('howto');
  }, []);

  const handleChangePlayer = useCallback(() => {
    clearSession();
    setSession(null);
    setNotice('নতুন খেলোয়াড় হিসেবে খেলতে নাম ও নম্বর দিন।');
    setScreen('register');
  }, []);

  const handleRetrySubmit = useCallback(() => {
    if (!session || !result || !currentRunId.current) return;
    if (submitInFlight.current) return;
    void sendSubmit(session.token, currentRunId.current, result);
  }, [session, result, sendSubmit]);

  const handleTapHintDone = useCallback(() => {
    saveTapHintSeen();
    setTapHintSeen(true);
  }, []);

  const startFirstRun = useCallback(() => {
    if (!session) {
      setNotice(null);
      setScreen('register');
      return;
    }
    if (!tutorialSeen) {
      setNotice(null);
      setScreen('howto');
      return;
    }
    beginGame();
  }, [session, tutorialSeen, beginGame]);

  const finishTutorial = useCallback(() => {
    saveTutorialSeen();
    setTutorialSeen(true);
    if (session) beginGame();
    else {
      setNotice(null);
      setScreen('register');
    }
  }, [session, beginGame]);

  if (screen === 'game' && session) {
    return (
      <div className="app app--game">
        <GameScreen
          key={gameKey}
          token={session.token}
          onGameOver={handleGameOver}
          onTokenInvalid={handleTokenInvalid}
          onBack={() => setScreen('landing')}
          showTapHint={!tapHintSeen}
          onTapHintDone={handleTapHintDone}
        />
      </div>
    );
  }

  if (screen === 'gameover' && result) {
    return (
      <div className="app">
        <GameOverScreen
          result={result}
          state={submitState}
          onPlayAgain={beginGame}
          onHome={() => setScreen('landing')}
          onRetrySubmit={handleRetrySubmit}
          onRegister={handleChangePlayer}
        />
      </div>
    );
  }

  if (screen === 'register' || (screen === 'game' && !session)) {
    return (
      <div className="app">
        <RegisterScreen
          notice={notice}
          onRegistered={handleRegistered}
          onBack={() => {
            setNotice(null);
            setScreen('landing');
          }}
        />
      </div>
    );
  }

  if (screen === 'howto') {
    return (
      <div className="app">
        <HowToScreen
          onStart={finishTutorial}
          onBack={() => setScreen('landing')}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <LandingScreen
        session={session}
        notice={notice}
        onStart={startFirstRun}
        onHowTo={() => setScreen('howto')}
        onChangePlayer={handleChangePlayer}
      />
    </div>
  );
}
