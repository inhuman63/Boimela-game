import aiImg from '../game/assets/ai-orb.svg';
import bookImg from '../game/assets/book.svg';
import obstacleImg from '../game/assets/obstacle-phone.svg';
import tapImg from '../game/assets/tap-hand.svg';
import { EVENT_NOTE } from './messages';

type Props = {
  onStart: () => void;
  onBack: () => void;
};

export function HowToScreen({ onStart, onBack }: Props) {
  return (
    <div className="screen">
      <header className="page-head">
        <button type="button" className="btn btn--ghost btn--small" onClick={onBack}>
          ← পেছনে
        </button>
        <h1 className="page-title">কীভাবে খেলবেন</h1>
      </header>

      <section className="card tutorial-card">
        <ul className="tutorial-list">
          <li className="tutorial-row">
            <img
              className="tutorial-pic tutorial-pic--good"
              src={bookImg}
              alt="সোনালি বই"
            />
            <div className="tutorial-text">
              <p className="tutorial-title">
                বই ধরো <span className="tutorial-plus">(+50)</span>
              </p>
              <p className="tutorial-sub">সোনালি বই কুড়ালে ৫০ পয়েন্ট যোগ হবে।</p>
            </div>
          </li>

          <li className="tutorial-row">
            <img
              className="tutorial-pic tutorial-pic--bad"
              src={obstacleImg}
              alt="লাল বাধা"
            />
            <div className="tutorial-text">
              <p className="tutorial-title">বাধা টপকাও</p>
              <p className="tutorial-sub">
                লাল বাধা লাফিয়ে পার হও, আর ঝুলন্ত নোটিফিকেশনের নিচ দিয়ে মাটিতে দৌড়াও।
              </p>
            </div>
          </li>

          <li className="tutorial-row">
            <img
              className="tutorial-pic tutorial-pic--ai"
              src={aiImg}
              alt="AI সহায়ক"
            />
            <div className="tutorial-text">
              <p className="tutorial-title">AI = ঢাল</p>
              <p className="tutorial-sub">
                AI সহায়ক: বুঝতে সাহায্য করে, পড়াটা তোমার! একটি বাধা থেকে বাঁচায়।
              </p>
            </div>
          </li>

          <li className="tutorial-row">
            <img className="tutorial-pic" src={tapImg} alt="ট্যাপ করে লাফ" />
            <div className="tutorial-text">
              <p className="tutorial-title">ট্যাপ = লাফ, দুইবার ট্যাপ = ডাবল লাফ</p>
              <p className="tutorial-sub">বাধা এড়াতে সময়মতো স্ক্রিনে ট্যাপ করো।</p>
            </div>
          </li>
        </ul>
      </section>

      <button type="button" className="btn btn--primary btn--big" onClick={onStart}>
        শুরু করো
      </button>
      <p className="muted small center">{EVENT_NOTE}</p>
    </div>
  );
}
