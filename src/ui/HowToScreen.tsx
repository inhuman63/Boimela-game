import { EVENT_NOTE } from './messages';

type Props = {
  onStart: () => void;
  onBack: () => void;
};

const RULES = [
  'দৌড় স্বয়ংক্রিয়ভাবে চলবে। বাধা এড়াতে স্ক্রিনে যেকোনো জায়গায় ট্যাপ করুন (কম্পিউটারে স্পেস চাপুন)।',
  'বাতাসে থাকা অবস্থায় আবার ট্যাপ করলে ডাবল জাম্প হবে — লম্বা দেয়াল পার হতে কাজে লাগবে।',
  'উঁচু দেয়াল লাফিয়ে পার হন। উপরের ঝুলন্ত বাধার নিচ দিয়ে যাওয়ার সময় লাফ দেবেন না, মাটিতেই দৌড়ান।',
  'রাস্তায় থাকা বই কুড়ান। প্রতিটি বইয়ে ৫০ পয়েন্ট যোগ হবে।',
  'স্কোর = দূরত্ব (মিটার) + বইয়ের সংখ্যা × ৫০। দূরত্ব ও বই সবসময় পূর্ণসংখ্যায় গণনা হয়।',
  'সময় যত যাবে গতি বাড়বে — শুরু ৮ মিটার/সেকেন্ড, সর্বোচ্চ ১৮ মিটার/সেকেন্ড।',
  'ট্যাব বা অ্যাপ থেকে সরে গেলে খেলা নিজে থেকেই থেমে যাবে।',
];

export function HowToScreen({ onStart, onBack }: Props) {
  return (
    <div className="screen">
      <header className="page-head">
        <button type="button" className="btn btn--ghost btn--small" onClick={onBack}>
          ← পেছনে
        </button>
        <h1 className="page-title">কীভাবে খেলবেন</h1>
      </header>

      <section className="card">
        <ol className="howto-list">
          {RULES.map((rule, index) => (
            <li key={index}>
              <span className="howto-num" aria-hidden="true">
                {index + 1}
              </span>
              <span>{rule}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="card event-card">
        <h2 className="section-title">ইভেন্টের সময়</h2>
        <p>
          এখন থেকে <strong>২০ ডিসেম্বর ২০২৬, রাত ১২টা (বাংলাদেশ সময়)</strong> পর্যন্ত খেলা যাবে।
        </p>
        <p className="muted small">{EVENT_NOTE}</p>
      </section>

      <button type="button" className="btn btn--primary" onClick={onStart}>
        খেলা শুরু করুন
      </button>
    </div>
  );
}
