// User settings, kept on this device only (spec §8).
// The settings page (spec §9) reads and writes these.
import type { MyVoice } from './audio.ts';
import { defaultLanguage, isLanguage } from './i18n.ts';
import type { Language } from './i18n.ts';

/** Daily limits of one project (spec §4.5). */
export interface DailyLimits {
  /** New scenes introduced per day. */
  newPerDay: number;
  /** Most review scenes per day. */
  reviewLimit: number;
}

export interface Settings extends DailyLimits {
  language: Language;
  /** Which voice reads my lines: male or female. */
  myVoice: MyVoice;
  /** Play the other side's message once when it arrives (spec §4.2). */
  autoPlayOther: boolean;
  /** Play the standard audio once when the answer is shown (spec §4.2). */
  autoPlayAnswer: boolean;
  /**
   * Limits per project id. newPerDay and reviewLimit above were once the
   * limits for every project; they now apply until a project has its own.
   */
  projectLimits: Record<string, DailyLimits>;
}

const KEY = 'sprechprobe.settings';
const DEFAULTS: Settings = { language: defaultLanguage(), myVoice: 'male', autoPlayOther: true, autoPlayAnswer: true, newPerDay: 5, reviewLimit: 50, projectLimits: {} };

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

export function dailyLimits(settings: Settings, projectId: string): DailyLimits {
  const { newPerDay, reviewLimit } = settings;
  return settings.projectLimits[projectId] ?? { newPerDay, reviewLimit };
}

export function setDailyLimit(settings: Settings, projectId: string, key: keyof DailyLimits, value: number): void {
  const limits = { ...dailyLimits(settings, projectId), [key]: value };
  settings.projectLimits = { ...settings.projectLimits, [projectId]: limits };
  saveSettings(settings);
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage unavailable (private mode etc.): the setting lasts until reload.
  }
}
