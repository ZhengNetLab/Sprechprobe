// Content format the build publishes and the phone downloads.
//
//   content/catalog.json          list of all projects (Catalog)
//   content/projects/<id>.json    one project with its scenes and audio map
//   content/audio/<hash>.mp3      audio, shared by all projects
//
// `version` is a hash of the project's data: when it changes, sync downloads
// the project again. Audio files never change (their name is a content hash),
// so sync only fetches the ones the phone doesn't have yet.
import type { ContentLanguage, Scene } from './scene.ts';
import type { ManifestLine, MyVoice } from './audio.ts';

export interface CatalogEntry {
  id: string;
  /** Chinese title; English in title_en (missing in catalogs built before it existed). */
  title: string;
  title_en?: string;
  description: string;
  description_en?: string;
  version: string;
  sceneCount: number;
  /** Total size of the project's audio files (both voices of my lines). */
  audioBytes: number;
  /** Download size with one voice for my lines, for "about 2.3 MB". Missing in catalogs built before it existed. */
  voiceBytes?: Record<MyVoice, number>;
}

export interface Catalog {
  projects: CatalogEntry[];
}

export interface ProjectData {
  id: string;
  title: string;
  title_en?: string;
  description: string;
  description_en?: string;
  /** The language practised; missing means German. */
  language?: ContentLanguage;
  version: string;
  scenes: Scene[];
  /** Per scene id: one entry per line, same order as scene.lines. */
  audio: Record<string, ManifestLine[]>;
}

/**
 * The audio files a project uses. With `voice`, my lines count only in that
 * voice (what the phone downloads); without it, in both (what it may keep).
 */
export function audioFilesOf(project: ProjectData, voice?: MyVoice): string[] {
  const files = new Set<string>();
  for (const lines of Object.values(project.audio)) {
    for (const line of lines) {
      if ('file' in line) files.add((line as { file: string }).file);
      else if (voice) files.add(line[voice].file);
      else for (const v of Object.values(line)) files.add(v.file);
    }
  }
  return [...files];
}
