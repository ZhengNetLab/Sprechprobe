// Reads and checks everything under projects/. Shared by the validate and
// audio scripts and by the build (vite.config.ts).
//
//   projects/<project-id>/project.json      { title, title_en, description?, description_en?, order? }
//   projects/<project-id>/scenes/<id>.json  one scene per file (spec §6)
//
// Scene ids must be unique across all projects: learning progress on the
// phone is stored per scene id.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { validateScene } from '../../src/scene.ts';
import type { Scene } from '../../src/scene.ts';

export interface ProjectMeta {
  /** Chinese title and description; English in the _en fields (spec §6). */
  title: string;
  title_en: string;
  description?: string;
  description_en?: string;
  /** Position in the library; lower comes first. */
  order?: number;
}

export interface LoadedProject {
  id: string;
  meta: ProjectMeta;
  scenes: Scene[];
}

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KNOWN_META_KEYS = new Set(['title', 'title_en', 'description', 'description_en', 'order']);

export const projectsDir = (root: string): string => join(root, 'projects');

function readJson(path: string, errors: string[], label: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (e) {
    errors.push(`${label}: invalid JSON — ${(e as Error).message}`);
    return undefined;
  }
}

function checkMeta(data: unknown, label: string, errors: string[]): data is ProjectMeta {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    errors.push(`${label}: must be a JSON object`);
    return false;
  }
  const m = data as Record<string, unknown>;
  const before = errors.length;
  for (const key of Object.keys(m)) if (!KNOWN_META_KEYS.has(key)) errors.push(`${label}: unknown field "${key}"`);
  for (const key of ['title', 'title_en']) {
    const v = m[key];
    if (typeof v !== 'string' || !v.trim()) errors.push(`${label}: missing ${key}`);
  }
  for (const key of ['description', 'description_en']) {
    if (key in m && typeof m[key] !== 'string') errors.push(`${label}: ${key} must be a string`);
  }
  if (('description' in m) !== ('description_en' in m)) errors.push(`${label}: description and description_en go together`);
  if ('order' in m && typeof m.order !== 'number') errors.push(`${label}: order must be a number`);
  return errors.length === before;
}

/** Loads all projects. Problems are returned in `errors` (empty = all valid). */
export function loadProjects(root: string): { projects: LoadedProject[]; errors: string[] } {
  const errors: string[] = [];
  const dir = projectsDir(root);
  if (!existsSync(dir)) return { projects: [], errors: ['projects/ folder not found'] };

  const projects: LoadedProject[] = [];
  const sceneOwner = new Map<string, string>();

  for (const id of readdirSync(dir).sort()) {
    const pdir = join(dir, id);
    if (!statSync(pdir).isDirectory()) continue;
    const label = `projects/${id}`;
    if (!ID_PATTERN.test(id)) errors.push(`${label}: folder name may only contain lowercase letters, digits and hyphens`);

    const metaPath = join(pdir, 'project.json');
    if (!existsSync(metaPath)) {
      errors.push(`${label}: missing project.json`);
      continue;
    }
    const meta = readJson(metaPath, errors, `${label}/project.json`);
    if (!checkMeta(meta, `${label}/project.json`, errors)) continue;

    const scenesDir = join(pdir, 'scenes');
    const files = existsSync(scenesDir) ? readdirSync(scenesDir).filter((f) => f.endsWith('.json')).sort() : [];
    const scenes: Scene[] = [];
    for (const file of files) {
      const where = `${label}/scenes/${file}`;
      const data = readJson(join(scenesDir, file), errors, where);
      if (data === undefined) continue;
      const problems = validateScene(data);
      for (const p of problems) errors.push(`${where}: ${p}`);
      if (problems.length > 0) continue;
      const scene = data as Scene;
      if (file !== `${scene.id}.json`) errors.push(`${where}: file should be named ${scene.id}.json`);
      const owner = sceneOwner.get(scene.id);
      if (owner) errors.push(`${where}: scene id "${scene.id}" is also used by ${owner} (ids must be unique across all projects)`);
      else sceneOwner.set(scene.id, where);
      scenes.push(scene);
    }
    projects.push({ id, meta, scenes });
  }

  projects.sort((a, b) => (a.meta.order ?? 999) - (b.meta.order ?? 999) || a.id.localeCompare(b.id));
  return { projects, errors };
}

// --- Drafts ----------------------------------------------------------------
//
//   drafts/<project-id>/<scene-id>.json
//
// Scenes waiting for review. Only `validate --with-drafts` and the phrase
// index read them; the build and the audio script never do.

export interface DraftScene {
  project: string;
  /** Path for messages, e.g. drafts/alltag/baeckerei-brot.json */
  where: string;
  scene: Scene;
}

export function loadDrafts(root: string): { drafts: DraftScene[]; errors: string[] } {
  const errors: string[] = [];
  const drafts: DraftScene[] = [];
  const dir = join(root, 'drafts');
  if (!existsSync(dir)) return { drafts, errors };

  for (const project of readdirSync(dir).sort()) {
    const pdir = join(dir, project);
    if (!statSync(pdir).isDirectory()) continue;
    if (!ID_PATTERN.test(project)) errors.push(`drafts/${project}: folder name may only contain lowercase letters, digits and hyphens`);
    for (const file of readdirSync(pdir).filter((f) => f.endsWith('.json')).sort()) {
      const where = `drafts/${project}/${file}`;
      const data = readJson(join(pdir, file), errors, where);
      if (data === undefined) continue;
      const problems = validateScene(data);
      for (const p of problems) errors.push(`${where}: ${p}`);
      if (problems.length > 0) continue;
      const scene = data as Scene;
      if (file !== `${scene.id}.json`) errors.push(`${where}: file should be named ${scene.id}.json`);
      drafts.push({ project, where, scene });
    }
  }
  return { drafts, errors };
}
