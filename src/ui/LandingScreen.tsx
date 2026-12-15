import { isMock } from './api';
import { Leaderboard } from './Leaderboard';
import { EVENT_NOTE } from './messages';
import type { Session } from './session';

type Props = {
  session: Session | null;
  notice?: string | null;
  onStart: () => void;
  onHowTo: () => void;
  onChangePlayer: () => void;
};

export function LandingScreen({ session, notice, onStart, onHowTo, onChangePlayer }: Props) {
  return (
    <div className="screen">
      <header className="hero card">
        <div className="hero-stripe" aria-hidden="true" />
        <p className="hero-kicker">বইমেলা এন্ডলেস রানার</p>
        <h1 className="hero-title">বিজয়ের পথে</h1>
        <p className="hero-sub">
          দৌড়ান, বাধা এড়ান, বই কুড়ান — আর শীর্ষ ১০-এ নিজের নাম তুলে ধরুন।
        </p>
        {session && (
          <p className="welcome">
            স্বাগতম, <strong>{session.name || 'খেলোয়াড়'}</strong>
          </p>
        )}
      </header>

      {notice && (
        <p className="notice-banner" role="status">
          {notice}
        </p>
      )}

      <section className="card actions-card">
        {session ? (
          <>
            <button type="button" className="btn btn--primary btn--big" onClick={onStart}>
              খেলা শুরু করুন
            </button>
            <div className="btn-row">
              <button type="button" className="btn btn--secondary" onClick={onHowTo}>
                কীভাবে খেলবেন
              </button>
              <button type="button" className="btn btn--outline-danger" onClick={onChangePlayer}>
                খেলোয়াড় পরিবর্তন
              </button>
            </div>
          </>
        ) : (
          <>
            <button type="button" className="btn btn--primary btn--big" onClick={onStart}>
              নিবন্ধন করে খেলুন
            </button>
            <button type="button" className="btn btn--secondary" onClick={onHowTo}>
              কীভাবে খেলবেন
            </button>
          </>
        )}
        <p className="muted small center">{EVENT_NOTE}</p>
        {isMock && (
          <p className="muted small center">
            ডেমো মোড: Supabase সংযুক্ত নেই, ফলাফল শুধু এই ব্রাউজারে সংরক্ষিত হচ্ছে।
          </p>
        )}
      </section>

      <Leaderboard />
    </div>
  );
}
