// User settings, kept on this device only (spec §8).
// The settings page (spec §9) reads and writes these.
import type { MyVoice } from './audio.ts';
import { defaultLanguage, isLanguage } from './i18n.ts';
import type { Language } from './i18n.ts';

export interface Settings {
  language: Language;
  /** Which voice reads my lines: male = Brian, female = Alice (scripts/voices.json). */
  myVoice: MyVoice;
  /** Play the other side's message once when it arrives (spec §4.2). */
  autoPlayOther: boolean;
  /** Play the standard audio once when the answer is shown (spec §4.2). */
  autoPlayAnswer: boolean;
  /** New scenes introduced per day (spec §4.5). */
  newPerDay: number;
  /** Most review scenes per day. */
  reviewLimit: number;
}

const KEY = 'sprechprobe.settings';
const DEFAULTS: Settings = { language: defaultLanguage(), myVoice: 'male', autoPlayOther: true, autoPlayAnswer: true, newPerDay: 5, reviewLimit: 50 };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Settings> | null) : null;
    const language = isLanguage(saved?.language) ? saved.language : DEFAULTS.language;
    return { ...DEFAULTS, ...saved, language };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable (private mode etc.): the setting lasts until reload.
  }
}
