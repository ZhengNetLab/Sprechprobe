// Scene data format (spec §6). One JSON file per scene in scenes/.
// This file has no browser or Node dependencies, so both the app and
// the scripts import it. Cross-scene checks (duplicate lines etc.) are in
// scripts/lib/checks.ts.

export type Role = 'me' | 'other';

export interface MyLine {
  role: 'me';
  de: string;
  /** What to say, as a cue in the learner's language. hint_zh and hint_en come as a pair. */
  hint_zh?: string;
  hint_en?: string;
}

export interface OtherLine {
  role: 'other';
  de: string;
  speaker?: string;
}

export type Line = MyLine | OtherLine;

// Learner-facing text is written in Chinese (_zh) and English (_en). The
// Chinese UI shows the Chinese text; the German and English UIs show English.
export interface Scene {
  id: string;
  /** "German place · topic", e.g. "Bäckerei · 点面包" / "Bäckerei · Ordering bread". */
  title: string;
  title_en: string;
  context_zh: string;
  context_en: string;
  /** What the scene teaches, one short phrase. Shown in the scene list, never while practising. */
  focus_zh: string;
  focus_en: string;
  lines: Line[];
}

/** Soft limits: going over gives a warning, not an error (spec §2). */
export const SOFT_MAX_MY_LINES = 5;
export const SOFT_MAX_WORDS = 12;
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KNOWN_SCENE_KEYS = new Set(['id', 'title', 'title_en', 'context_zh', 'context_en', 'focus_zh', 'focus_en', 'lines']);
const KNOWN_LINE_KEYS = new Set(['role', 'de', 'speaker', 'hint_zh', 'hint_en']);

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

/** Returns a list of problems; empty means the scene is valid. */
export function validateScene(data: unknown): string[] {
  const errors: string[] = [];
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return ['a scene must be a JSON object'];
  }
  const s = data as Record<string, unknown>;

  for (const key of Object.keys(s)) {
    if (!KNOWN_SCENE_KEYS.has(key)) errors.push(`unknown field "${key}"`);
  }
  if (!isNonEmptyString(s.id)) errors.push('missing id');
  else if (!ID_PATTERN.test(s.id)) errors.push(`id "${s.id}" may only contain lowercase letters, digits and hyphens`);
  for (const key of ['title', 'title_en', 'context_zh', 'context_en', 'focus_zh', 'focus_en']) {
    if (!isNonEmptyString(s[key])) errors.push(`missing ${key}`);
  }

  if (!Array.isArray(s.lines) || s.lines.length === 0) {
    errors.push('lines must be a non-empty array');
    return errors;
  }

  let myLines = 0;
  s.lines.forEach((raw: unknown, i: number) => {
    const at = `lines[${i}]`;
    if (typeof raw !== 'object' || raw === null) {
      errors.push(`${at} must be an object`);
      return;
    }
    const line = raw as Record<string, unknown>;
    for (const key of Object.keys(line)) {
      if (!KNOWN_LINE_KEYS.has(key)) errors.push(`${at} unknown field "${key}"`);
    }
    if (line.role === 'me') {
      myLines++;
      if ('speaker' in line) errors.push(`${at} a "me" line has no speaker`);
      if (('hint_zh' in line) !== ('hint_en' in line)) errors.push(`${at} hint_zh and hint_en go together: give both or neither`);
    } else if (line.role === 'other') {
      if ('hint_zh' in line || 'hint_en' in line) errors.push(`${at} an "other" line has no hint`);
    } else {
      errors.push(`${at} role must be "me" or "other"`);
    }
    if (!isNonEmptyString(line.de)) errors.push(`${at} de must not be empty`);
    for (const key of ['speaker', 'hint_zh', 'hint_en']) {
      if (key in line && !isNonEmptyString(line[key])) errors.push(`${at} ${key} must not be an empty string`);
    }
  });

  if (myLines === 0) errors.push('a scene needs at least one line with role "me"');

  return errors;
}

/** Lowercase, punctuation removed, single spaces: used to compare my lines. */
export function normalizeLine(de: string): string {
  return de
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function wordCount(de: string): number {
  const n = normalizeLine(de);
  return n ? n.split(' ').length : 0;
}

/** Soft-limit problems of one valid scene; they are printed but don't fail the build. */
export function sceneWarnings(scene: Scene): string[] {
  const warnings: string[] = [];
  const mine = scene.lines.filter((l) => l.role === 'me');
  if (mine.length > SOFT_MAX_MY_LINES) {
    warnings.push(`${mine.length} "me" lines; aim for at most ${SOFT_MAX_MY_LINES}. Split a long scene into several consecutive ones`);
  }
  scene.lines.forEach((line, i) => {
    if (line.role !== 'me') return;
    const words = wordCount(line.de);
    if (words > SOFT_MAX_WORDS) warnings.push(`lines[${i}] has ${words} words; aim for at most ${SOFT_MAX_WORDS}: "${line.de}"`);
  });
  return warnings;
}
