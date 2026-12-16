import type { ApiErrorCode } from './api';

export const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  BAD_NAME: 'নাম ২ থেকে ৩০ অক্ষরের মধ্যে হতে হবে।',
  BAD_PHONE: 'সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (01 দিয়ে শুরু, যেমন 01712345678)।',
  PHONE_TAKEN: 'এই নম্বরটি অন্য নামে নিবন্ধিত। অন্য নম্বর দিন, অথবা আগের নামটি লিখুন।',
  BAD_TOKEN: 'আপনার সেশন আর বৈধ নেই। অনুগ্রহ করে আবার নিবন্ধন করুন।',
  BANNED: 'আপনার অ্যাকাউন্ট নিষিদ্ধ করা হয়েছে। বিস্তারিত জানতে আয়োজকদের সাথে যোগাযোগ করুন।',
  BAD_RUN: 'এই খেলার তথ্য সঠিক নয় বা আগেই জমা দেওয়া হয়েছে। আবার খেলা শুরু করুন।',
  REJECTED: 'আপনার স্কোর সন্দেহজনক হিসেবে বাতিল হয়েছে। এটি লিডারবোর্ডে যোগ হবে না।',
  EVENT_CLOSED: 'ইভেন্ট এখন বন্ধ। খেলার সময়সীমা শেষ হয়েছে।',
  NETWORK: 'ইন্টারনেট সংযোগে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।',
  UNKNOWN: 'কিছু একটা ভুল হয়েছে। আবার চেষ্টা করুন।',
};

export function messageFor(code: ApiErrorCode): string {
  return ERROR_MESSAGES[code] ?? ERROR_MESSAGES.UNKNOWN;
}

export const EVENT_NOTE = 'সন্দেহজনক স্কোর যাচাই করে আয়োজকরা বাতিল করতে পারেন।';

/** Fixed game-over messages from DESIGN_V2.md; one is shown after each run. */
export const GAME_OVER_MESSAGES = [
  'আজকের দশ পাতা পড়া, আগামী দিনের বড় শক্তি।',
  'বই প্রশ্ন করতে শেখায়, আর প্রশ্ন থেকেই জ্ঞান শুরু।',
  'ফোনটা একটু রাখো, একটা গল্প তোমার অপেক্ষায়।',
  'AI দিয়ে বোঝো, কিন্তু ভাবনাটা নিজের রাখো।',
  'AI ভুল করতে পারে। তথ্য যাচাই করে নাও।',
  'AI-কে উত্তর নয়, বুঝিয়ে দিতে বলো।',
  'যত বেশি পড়বে, তত ভালো প্রশ্ন করতে পারবে।',
  'বইমেলা থেকে আজ অন্তত একটা বই উল্টে দেখো।',
  'প্রযুক্তি শেখো, বইকে সঙ্গে রেখো।',
  'ইতিহাস পড়ো, বিজয়ের গল্পটা নিজে জানো।',
  'ব্যক্তিগত তথ্য AI-কে দেওয়ার আগে দুবার ভাবো।',
  'পড়া শুরু করতে সঠিক সময় লাগে না, একটা বই লাগে।',
] as const;

const LAST_MESSAGE_KEY = 'boimela.lastMessage.v1';

/** Pick one game-over message at random, never the same twice in a row. */
export function pickGameOverMessage(): string {
  const count = GAME_OVER_MESSAGES.length;
  let last = -1;
  try {
    const raw = localStorage.getItem(LAST_MESSAGE_KEY);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isInteger(n) && n >= 0 && n < count) last = n;
    }
  } catch {
    // ignore storage failures (private mode)
  }
  const span = last === -1 ? count : count - 1;
  let index = Math.floor(Math.random() * span);
  if (last !== -1 && index >= last) index += 1;
  try {
    localStorage.setItem(LAST_MESSAGE_KEY, String(index));
  } catch {
    // ignore storage failures (private mode)
  }
  return GAME_OVER_MESSAGES[index];
}
