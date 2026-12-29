// Shadowing: scenes in project order, without ratings or daily limits. A scene
// marked as learned is skipped until it is put back. Separate from the FSRS
// practice (scheduler.ts): neither changes the other.
//
// Kept in the meta store under one key, for all projects together. Marks are
// stored per scene id with the time they were set, so importing a backup can
// keep the newer one.
import type { ProjectData } from './project.ts';
import type { Scene } from './scene.ts';
import type { Store } from './db.ts';

const KEY = 'shadowing';

export interface LearnedMark {
  learned: boolean;
  /** When it was set, in ms. */
  at: number;
}

export type LearnedMarks = Record<string, LearnedMark>;

interface ShadowingRecord {
  marks: LearnedMarks;
  /** Per project id: the scene to continue with. */
  position: Record<string, string>;
}

async function load(store: Store): Promise<ShadowingRecord> {
  return (await store.getMeta<ShadowingRecord>(KEY)) ?? { marks: {}, position: {} };
}

export async function learnedMarks(store: Store): Promise<LearnedMarks> {
  return (await load(store)).marks;
}

export async function putLearnedMarks(store: Store, marks: LearnedMarks): Promise<void> {
  const record = await load(store);
  await store.putMeta(KEY, { ...record, marks: { ...record.marks, ...marks } });
}

export interface Shadowing {
  /** The scene to shadow now, or null when every scene is learned. */
  current(): Scene | null;
  /** Moves on to the next scene, after the last one back to the first. */
  finish(scene: Scene, learned: boolean): Promise<void>;
  learnedScenes(): Scene[];
  putBack(scene: Scene): Promise<void>;
}

export async function createShadowing(project: ProjectData, store: Store): Promise<Shadowing> {
  const { scenes } = project;
  const record = await load(store);
  const learned = new Set(scenes.filter((s) => record.marks[s.id]?.learned).map((s) => s.id));
  let position = Math.max(0, scenes.findIndex((s) => s.id === record.position[project.id]));

  /** Index of the first scene still to learn from `start` on, wrapping around; -1 if none. */
  function nextFrom(start: number): number {
    for (let n = 0; n < scenes.length; n++) {
      const i = (start + n) % scenes.length;
      if (!learned.has(scenes[i].id)) return i;
    }
    return -1;
  }

  return {
    current: () => scenes[nextFrom(position)] ?? null,

    async finish(scene, isLearned) {
      if (isLearned) learned.add(scene.id);
      position = (scenes.indexOf(scene) + 1) % scenes.length;
      const saved = await load(store);
      await store.putMeta(KEY, {
        marks: isLearned ? { ...saved.marks, [scene.id]: { learned: true, at: Date.now() } } : saved.marks,
        position: { ...saved.position, [project.id]: scenes[position].id },
      });
    },

    learnedScenes: () => scenes.filter((s) => learned.has(s.id)),

    async putBack(scene) {
      await putLearnedMarks(store, { [scene.id]: { learned: false, at: Date.now() } });
      learned.delete(scene.id);
    },
  };
}
