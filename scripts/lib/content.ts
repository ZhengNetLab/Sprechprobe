// Turns projects/ + audio/ (and private/projects/ + private/audio/ when that
// git-ignored folder exists) into the files the app downloads (see src/project.ts).
// Used by vite.config.ts: written to dist/content/ on build, served from
// memory by the dev server.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { AudioManifest } from '../../src/audio.ts';
import type { Catalog, ProjectData } from '../../src/project.ts';
import { audioFilesOf } from '../../src/project.ts';
import { loadProjects } from './projects.ts';

export interface BuiltContent {
  /** JSON files by path under content/. */
  json: Map<string, string>;
  /** Audio files to publish under content/audio/: file name → path on disk. */
  audio: Map<string, string>;
}

export function buildContent(root: string): BuiltContent {
  const { projects, errors } = loadProjects(root);
  if (errors.length > 0) throw new Error(`projects/ failed validation:\n  - ${errors.join('\n  - ')}`);

  const manifests = new Map<string, AudioManifest>();
  const manifestOf = (base: string): AudioManifest => {
    let m = manifests.get(base);
    if (!m) {
      const path = join(base, 'audio', 'manifest.json');
      m = (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {}) as AudioManifest;
      manifests.set(base, m);
    }
    return m;
  };

  const json = new Map<string, string>();
  const audio = new Map<string, string>();
  const catalog: Catalog = { projects: [] };
  const missing: string[] = [];

  for (const p of projects) {
    const audioDir = join(p.base, 'audio');
    const manifest = manifestOf(p.base);
    const audioMap: ProjectData['audio'] = {};
    for (const scene of p.scenes) {
      const lines = manifest[scene.id];
      if (!lines || lines.length !== scene.lines.length) missing.push(`${p.id}/${scene.id}`);
      else audioMap[scene.id] = lines;
    }
    const body = {
      id: p.id,
      title: p.meta.title,
      title_en: p.meta.title_en,
      description: p.meta.description ?? '',
      description_en: p.meta.description_en ?? '',
      // Only non-German projects carry it, so German projects keep their version hash.
      ...(p.meta.language && p.meta.language !== 'de' ? { language: p.meta.language } : {}),
      scenes: p.scenes,
      audio: audioMap,
    };
    const version = createHash('sha256').update(JSON.stringify(body)).digest('hex').slice(0, 12);
    const data: ProjectData = { ...body, version };

    const size = new Map<string, number>();
    for (const file of audioFilesOf(data)) {
      const path = join(audioDir, file);
      if (!existsSync(path)) {
        missing.push(`${p.id}: audio/${file}`);
        continue;
      }
      audio.set(file, path);
      size.set(file, statSync(path).size);
    }
    const bytes = (files: string[]): number => files.reduce((n, f) => n + (size.get(f) ?? 0), 0);

    json.set(`projects/${p.id}.json`, JSON.stringify(data));
    catalog.projects.push({
      id: p.id,
      title: data.title,
      title_en: data.title_en,
      description: data.description,
      description_en: data.description_en,
      version,
      sceneCount: p.scenes.length,
      audioBytes: bytes(audioFilesOf(data)),
      voiceBytes: { male: bytes(audioFilesOf(data, 'male')), female: bytes(audioFilesOf(data, 'female')) },
    });
  }

  if (missing.length > 0) {
    throw new Error(`These scenes or files have no audio yet. Run npm run audio first:\n  - ${missing.join('\n  - ')}`);
  }
  json.set('catalog.json', JSON.stringify(catalog));
  return { json, audio };
}
