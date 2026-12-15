// Checks across all scenes (spec §6): my lines must be new everywhere, plus
// warnings for near-duplicates, long scenes and lines, and repeated focus_zh.
// Used by scripts/validate.ts.
import type { Scene } from '../../src/scene.ts';
import { lineText, normalizeLine, sceneLanguage, sceneWarnings } from '../../src/scene.ts';
import { unlistedAbbreviations } from './pronunciation.ts';

export interface CheckedScene {
  /** Path for messages, e.g. projects/alltag/scenes/x.json */
  where: string;
  scene: Scene;
  draft: boolean;
}

/** Two of my lines at or above either score count as "very similar". */
const WORD_OVERLAP_LIMIT = 0.7;
const CHAR_SIMILARITY_LIMIT = 0.85;

/** Shared words / all words (Jaccard), on normalized lines. */
function wordOverlap(a: string, b: string): number {
  const wa = new Set(a.split(' '));
  const wb = new Set(b.split(' '));
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / (wa.size + wb.size - shared);
}

/** 1 − edit distance / longer length, on normalized lines. */
function charSimilarity(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[b.length] / Math.max(a.length, b.length, 1);
}

/** Every scene for the checks: projects/, plus drafts when given. */
export function collectScenes(
  projects: { id: string; scenes: Scene[] }[],
  drafts: { where: string; scene: Scene }[],
): CheckedScene[] {
  return [
    ...projects.flatMap((p) =>
      p.scenes.map((scene) => ({ where: `projects/${p.id}/scenes/${scene.id}.json`, scene, draft: false })),
    ),
    ...drafts.map((d) => ({ where: d.where, scene: d.scene, draft: true })),
  ];
}

export function checkAll(entries: CheckedScene[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Scene ids. loadProjects already reports clashes inside projects/, so only
  // clashes involving a draft are reported here.
  const ids = new Map<string, CheckedScene>();
  for (const e of entries) {
    const other = ids.get(e.scene.id);
    if (!other) ids.set(e.scene.id, e);
    else if (e.draft || other.draft) errors.push(`${e.where}: scene id "${e.scene.id}" is also used by ${other.where}`);
  }

  for (const e of entries) for (const w of sceneWarnings(e.scene)) warnings.push(`${e.where}: ${w}`);

  for (const e of entries) {
    // pronunciation.json holds German readings; English TTS reads abbreviations fine.
    if (sceneLanguage(e.scene) !== 'de') continue;
    for (const line of e.scene.lines) {
      for (const w of unlistedAbbreviations(lineText(line))) {
        warnings.push(`${e.where}: abbreviation "${w}" has no reading in scripts/pronunciation.json, so TTS may spell it out in English`);
      }
    }
  }

  const focus = new Map<string, string>();
  for (const e of entries) {
    const key = e.scene.focus_zh.trim();
    const other = focus.get(key);
    if (other) warnings.push(`${e.where}: focus_zh "${key}" is the same as in ${other}`);
    else focus.set(key, e.where);
  }

  // My lines: exact duplicates (after normalizing) are errors, near ones warnings.
  const mine = entries.flatMap((e) =>
    e.scene.lines.flatMap((l, i) =>
      l.role === 'me'
        ? [{ at: `${e.where} lines[${i}]`, de: lineText(l), norm: normalizeLine(lineText(l)), lang: sceneLanguage(e.scene) }]
        : [],
    ),
  );
  for (let i = 0; i < mine.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = mine[i];
      const b = mine[j];
      if (a.lang !== b.lang) continue;
      if (a.norm === b.norm) {
        errors.push(`${a.at}: my line duplicates ${b.at}: "${a.de}"`);
        continue;
      }
      const words = wordOverlap(a.norm, b.norm);
      const chars = charSimilarity(a.norm, b.norm);
      if (words >= WORD_OVERLAP_LIMIT || chars >= CHAR_SIMILARITY_LIMIT) {
        warnings.push(
          `${a.at}: my line is very close to ${b.at} (word overlap ${words.toFixed(2)}, character similarity ${chars.toFixed(2)}): "${a.de}" ↔ "${b.de}"`,
        );
      }
    }
  }

  return { errors, warnings };
}
