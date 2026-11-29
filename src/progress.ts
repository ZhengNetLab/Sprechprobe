// Progress export and import: moves learning progress between devices (or
// keeps a backup) as a JSON file. Only progress travels: the FSRS cards and
// the review log. Settings stay per device, and projects are downloaded
// again from the library; the file lists which ones were added.
//
// Import merges instead of replacing, so an old backup can never wipe newer
// progress: per scene the card with the later last review wins, and review
// log entries are added unless the same review (scene + time) is already here.
import type { CardRecord, ReviewRecord, Store } from './db.ts';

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
}

export interface ImportResult {
  /** Scenes whose card came from the file (new here, or newer in the file). */
  scenesUpdated: number;
  reviewsAdded: number;
  /** Projects in the file that are not added on this device. */
  missingProjects: { id: string; title: string }[];
}

export async function exportProgress(store: Store): Promise<ProgressFile> {
  const [cards, reviews, projects] = await Promise.all([store.getCards(), store.getReviews(), store.getProjects()]);
  return {
    app: APP,
    kind: KIND,
    version: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    projects: projects.map((p) => ({ id: p.id, title: p.title })),
    cards,
    reviews,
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
    throw new Error('文件不是有效的 JSON');
  }
  if (!isObject(data) || data.app !== APP || data.kind !== KIND) throw new Error('这不是 Sprechprobe 导出的进度文件');
  if (typeof data.version !== 'number' || data.version > FORMAT_VERSION) {
    throw new Error('这个文件来自更新版本的应用，先同步更新应用再导入');
  }
  if (!Array.isArray(data.cards) || !Array.isArray(data.reviews)) throw new Error('文件内容不完整');

  for (const c of data.cards) {
    if (!isObject(c) || typeof c.sceneId !== 'string' || !isObject(c.card) || !reviveDates(c.card, CARD_DATES, 'due')) {
      throw new Error('文件里有损坏的场景记录');
    }
  }
  for (const r of data.reviews) {
    if (!isObject(r) || typeof r.sceneId !== 'string' || !reviveDates(r, REVIEW_DATES, 'review')) {
      throw new Error('文件里有损坏的练习记录');
    }
  }
  const projects = Array.isArray(data.projects)
    ? data.projects.filter((p): p is { id: string; title: string } => isObject(p) && typeof p.id === 'string' && typeof p.title === 'string')
    : [];
  return { ...(data as unknown as ProgressFile), projects };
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

  const added = new Set(projects.map((p) => p.id));
  return {
    scenesUpdated: newCards.length,
    reviewsAdded: newReviews.length,
    missingProjects: file.projects.filter((p) => !added.has(p.id)),
  };
}

export function describeImport(r: ImportResult): string {
  const parts =
    r.scenesUpdated || r.reviewsAdded
      ? [`已导入：${r.scenesUpdated} 个场景的进度更新，新增 ${r.reviewsAdded} 条练习记录`]
      : ['这台设备上的进度已经包含文件里的全部记录，没有变化'];
  if (r.missingProjects.length) {
    parts.push(`还需要在项目库添加：${r.missingProjects.map((p) => `「${p.title}」`).join('、')}`);
  }
  return parts.join('。');
}
