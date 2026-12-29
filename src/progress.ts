// Progress export and import: moves learning progress between devices (or
// keeps a backup) as a JSON file. Only progress travels: the FSRS cards,
// the review log and which scenes are marked as learned in shadowing. Settings
// stay per device, and projects are downloaded again from the library; the
// file lists which ones were added.
//
// Import merges instead of replacing, so an old backup can never wipe newer
// progress: per scene the card with the later last review wins, and review
// log entries are added unless the same review (scene + time) is already here.
import type { CardRecord, ReviewRecord, Store } from './db.ts';
import { learnedMarks, putLearnedMarks } from './shadowing.ts';
import type { LearnedMark, LearnedMarks } from './shadowing.ts';
import { LocalizedError, t, titleOf, uiLanguage } from './i18n.ts';

const APP = 'sprechprobe';
const KIND = 'progress';
const FORMAT_VERSION = 1;

export interface ProgressFile {
  app: typeof APP;
  kind: typeof KIND;
  version: number;
  exportedAt: string;
  /** Projects added on the exporting device, so the user knows what to add. */
  projects: { id: string; title: string }[];
  cards: CardRecord[];
  reviews: ReviewRecord[];
  /** Missing in files from before shadowing existed. */
  learned?: LearnedMarks;
}

/** Number of scenes a file has progress for. */
export function scenesIn(file: ProgressFile): number {
  return new Set([...file.cards.map((c) => c.sceneId), ...Object.keys(file.learned ?? {})]).size;
}

export interface ImportResult {
  /** Scenes whose card or learned mark came from the file (new here, or newer in the file). */
  scenesUpdated: number;
  reviewsAdded: number;
  /** Projects in the file that are not added on this device. */
  missingProjects: { id: string; title: string }[];
}

export async function exportProgress(store: Store): Promise<ProgressFile> {
  const [cards, reviews, projects, learned] = await Promise.all([
    store.getCards(),
    store.getReviews(),
    store.getProjects(),
    learnedMarks(store),
  ]);
  return {
    app: APP,
    kind: KIND,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    projects: projects.map((p) => ({ id: p.id, title: titleOf(p) })),
    cards,
    reviews,
    learned,
  };
}

export function exportFileName(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `sprechprobe-progress-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

// --- Reading a file --------------------------------------------------------
const CARD_DATES = ['due', 'last_review'] as const;
const REVIEW_DATES = ['due', 'review'] as const;

/** JSON turns Dates into strings; turns the named fields back into Dates. Returns false if one is invalid. */
function reviveDates(obj: Record<string, unknown>, keys: readonly string[], required: string): boolean {
  for (const key of keys) {
    if (obj[key] === undefined || obj[key] === null) continue;
    const d = new Date(obj[key] as string);
    if (Number.isNaN(d.getTime())) return false;
    obj[key] = d;
  }
  return obj[required] instanceof Date;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parses and checks an exported file. Throws an Error with a message for the user. */
export function parseProgress(text: string): ProgressFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new LocalizedError('invalidJson');
  }
  if (!isObject(data) || data.app !== APP || data.kind !== KIND) throw new LocalizedError('invalidBackup');
  if (typeof data.version !== 'number' || data.version > FORMAT_VERSION) {
    throw new LocalizedError('newerBackup');
  }
  if (!Array.isArray(data.cards) || !Array.isArray(data.reviews)) throw new LocalizedError('incompleteBackup');

  for (const c of data.cards) {
    if (!isObject(c) || typeof c.sceneId !== 'string' || !isObject(c.card) || !reviveDates(c.card, CARD_DATES, 'due')) {
      throw new LocalizedError('invalidCard');
    }
  }
  for (const r of data.reviews) {
    if (!isObject(r) || typeof r.sceneId !== 'string' || !reviveDates(r, REVIEW_DATES, 'review')) {
      throw new LocalizedError('invalidReview');
    }
  }
  const projects = Array.isArray(data.projects)
    ? data.projects.filter((p): p is { id: string; title: string } => isObject(p) && typeof p.id === 'string' && typeof p.title === 'string')
    : [];
  const validMark = (m: unknown): m is LearnedMark => isObject(m) && typeof m.learned === 'boolean' && typeof m.at === 'number';
  const learned = isObject(data.learned)
    ? Object.fromEntries(Object.entries(data.learned).filter((e): e is [string, LearnedMark] => validMark(e[1])))
    : {};
  return { ...(data as unknown as ProgressFile), projects, learned };
}

// --- Merging ---------------------------------------------------------------
const lastReview = (c: CardRecord): number => (c.card.last_review ? new Date(c.card.last_review).getTime() : 0);
const reviewKey = (r: ReviewRecord): string => `${r.sceneId}|${new Date(r.review).getTime()}`;

export async function importProgress(store: Store, file: ProgressFile): Promise<ImportResult> {
  const [cards, reviews, projects] = await Promise.all([store.getCards(), store.getReviews(), store.getProjects()]);

  const here = new Map(cards.map((c) => [c.sceneId, c]));
  const newCards = file.cards.filter((c) => {
    const mine = here.get(c.sceneId);
    return !mine || lastReview(c) > lastReview(mine);
  });

  const seen = new Set(reviews.map(reviewKey));
  const newReviews: ReviewRecord[] = [];
  for (const r of file.reviews) {
    const key = reviewKey(r);
    if (seen.has(key)) continue;
    seen.add(key);
    newReviews.push(r);
  }

  if (newCards.length || newReviews.length) await store.putProgress(newCards, newReviews);

  const marks = await learnedMarks(store);
  const newMarks = Object.entries(file.learned ?? {}).filter(([id, m]) => m.at > (marks[id]?.at ?? 0));
  if (newMarks.length) await putLearnedMarks(store, Object.fromEntries(newMarks));

  const added = new Set(projects.map((p) => p.id));
  return {
    scenesUpdated: new Set([...newCards.map((c) => c.sceneId), ...newMarks.map(([id]) => id)]).size,
    reviewsAdded: newReviews.length,
    missingProjects: file.projects.filter((p) => !added.has(p.id)),
  };
}

export function describeImport(r: ImportResult): string {
  const parts =
    r.scenesUpdated || r.reviewsAdded
      ? [t('imported', { scenes: r.scenesUpdated, reviews: r.reviewsAdded })]
      : [t('importUnchanged')];
  if (r.missingProjects.length) {
    const titles = new Intl.ListFormat(uiLanguage()).format(r.missingProjects.map((p) => p.title));
    parts.push(t('importMissing', { titles }));
  }
  return parts.join(' · ');
}
