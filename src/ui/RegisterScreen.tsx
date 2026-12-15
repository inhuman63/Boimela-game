import { useState, type FormEvent } from 'react';
import { register, type ApiErrorCode } from './api';
import { messageFor } from './messages';
import type { Session } from './session';

const PHONE_RE = /^01[3-9][0-9]{8}$/;

type Props = {
  notice?: string | null;
  onRegistered: (session: Session) => void;
  onBack: () => void;
};

export function RegisterScreen({ notice, onRegistered, onBack }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [errorCode, setErrorCode] = useState<ApiErrorCode | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();

    if (trimmedName.length < 2 || trimmedName.length > 30) {
      setLocalError(messageFor('BAD_NAME'));
      setErrorCode(null);
      return;
    }
    if (!PHONE_RE.test(trimmedPhone)) {
      setLocalError(messageFor('BAD_PHONE'));
      setErrorCode(null);
      return;
    }

    setLocalError(null);
    setErrorCode(null);
    setBusy(true);
    try {
      const res = await register(trimmedName, trimmedPhone);
      if (res.ok) {
        onRegistered({ token: res.token, name: trimmedName });
      } else {
        setErrorCode(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const errorText = localError ?? (errorCode ? messageFor(errorCode) : null);

  return (
    <div className="screen">
      <header className="page-head">
        <button type="button" className="btn btn--ghost btn--small" onClick={onBack}>
          ← পেছনে
        </button>
        <h1 className="page-title">নিবন্ধন</h1>
      </header>

      {notice && !errorText && (
        <p className="notice-banner" role="status">
          {notice}
        </p>
      )}

      <form className="card form-card" onSubmit={handleSubmit} noValidate>
        <p className="muted">
          খেলার জন্য আপনার নাম ও মোবাইল নম্বর দিন। নম্বরটি শুধু আয়োজকদের জন্য সংরক্ষিত থাকে,
          লিডারবোর্ডে দেখানো হয় না।
        </p>

        <div className="field">
          <label htmlFor="player-name">নাম</label>
          <input
            id="player-name"
            name="name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="যেমন: রহিম উদ্দিন"
            autoComplete="name"
            maxLength={40}
            disabled={busy}
            required
          />
          <span className="muted small">২ থেকে ৩০ অক্ষর</span>
        </div>

        <div className="field">
          <label htmlFor="player-phone">মোবাইল নম্বর</label>
          <input
            id="player-phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, ''))}
            placeholder="01XXXXXXXXX"
            autoComplete="tel"
            maxLength={11}
            disabled={busy}
            required
          />
          <span className="muted small">১১ সংখ্যা, 01 দিয়ে শুরু (যেমন 01712345678)</span>
        </div>

        {errorText && (
          <p className="error-banner" role="alert" aria-live="assertive">
            {errorText}
          </p>
        )}

        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'নিবন্ধন হচ্ছে…' : 'নিবন্ধন করুন'}
        </button>

        <p className="muted small">
          একই নম্বর ও একই নাম দিয়ে আবার নিবন্ধন করলে আপনার আগের অ্যাকাউন্টেই ফিরে আসবেন।
        </p>
      </form>
    </div>
  );
}
