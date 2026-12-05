// Downloading projects to the phone, removing them, and syncing (manual only).
//
// A project's scenes go into IndexedDB (db.ts); its audio goes into Cache
// Storage ("sprechprobe-content"), where the service worker plays it from
// offline. Audio files are named by content hash and shared between projects,
// so an update only downloads files the phone doesn't have yet, and a file is
// deleted only when no added project uses it any more.
import type { Store } from './db.ts';
import type { Catalog, CatalogEntry, ProjectData } from './project.ts';
import { audioFilesOf } from './project.ts';
import { audioUrl } from './audio.ts';
import type { MyVoice } from './audio.ts';
import { LocalizedError, msg, t, titleOf, uiLanguage } from './i18n.ts';
import type { LocalizedText } from './i18n.ts';

const CONTENT_CACHE = 'sprechprobe-content';
const CATALOG_KEY = 'catalog';
const PARALLEL_DOWNLOADS = 4;

export type Progress = (done: number, total: number) => void;

const contentUrl = (path: string): string => `${import.meta.env.BASE_URL}content/${path}`;
const absolute = (url: string): string => new URL(url, location.href).href;
const hasCacheStorage = (): boolean => typeof caches !== 'undefined';

// The browser also checks for a new app version by itself (e.g. when the app
// is opened) and the new service worker takes over at once (skipWaiting), but
// this page keeps running the old code. Remember that, so the next sync
// reloads instead of saying everything is up to date.
const startController = typeof navigator !== 'undefined' ? (navigator.serviceWorker?.controller ?? null) : null;
let replacedInBackground = false;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  // No controller at start = first install: the page already is that version.
  if (startController) replacedInBackground = true;
});

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(contentUrl(path), { cache: 'no-store' });
  if (!res.ok) throw new LocalizedError('downloadHttpError', { status: res.status, path });
  return (await res.json()) as T;
}

// --- Catalog -------------------------------------------------------------

/** The catalog from the last sync, or null if never fetched. */
export function savedCatalog(store: Store): Promise<Catalog | undefined> {
  return store.getMeta<Catalog>(CATALOG_KEY);
}

export async function fetchCatalog(store: Store): Promise<Catalog> {
  const catalog = await fetchJson<Catalog>('catalog.json');
  await store.putMeta(CATALOG_KEY, catalog);
  return catalog;
}

// --- Audio ---------------------------------------------------------------

/** Downloads the audio files the phone doesn't have yet. */
async function downloadAudio(files: string[], onProgress?: Progress): Promise<void> {
  if (!hasCacheStorage()) return; // no offline storage: play from the network
  const cache = await caches.open(CONTENT_CACHE);
  const missing: string[] = [];
  for (const f of files) if (!(await cache.match(absolute(audioUrl(f))))) missing.push(f);
  let done = 0;
  onProgress?.(0, missing.length);
  const queue = [...missing];
  const worker = async (): Promise<void> => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const url = absolute(audioUrl(f));
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new LocalizedError('audioHttpError', { status: res.status, path: f });
      await cache.put(url, res);
      onProgress?.(++done, missing.length);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_DOWNLOADS }, worker));
}

/**
 * Deletes cached audio that no added project uses. Both voices of my lines
 * count as used: only the chosen voice is downloaded, but audio already on
 * the phone in the other voice is kept.
 */
async function pruneAudio(store: Store): Promise<number> {
  if (!hasCacheStorage()) return 0;
  const keep = new Set((await store.getProjects()).flatMap((p) => audioFilesOf(p)).map((f) => absolute(audioUrl(f))));
  const cache = await caches.open(CONTENT_CACHE);
  let removed = 0;
  for (const req of await cache.keys()) {
    if (!keep.has(req.url)) {
      await cache.delete(req);
      removed++;
    }
  }
  return removed;
}

// --- Projects ------------------------------------------------------------

export function addedProjects(store: Store): Promise<ProjectData[]> {
  return store.getProjects();
}

/** Downloads a project with its audio (my lines in `voice` only) and keeps it on the phone. */
export async function addProject(store: Store, id: string, voice: MyVoice, onProgress?: Progress): Promise<ProjectData> {
  const project = await fetchJson<ProjectData>(`projects/${id}.json`);
  await downloadAudio(audioFilesOf(project, voice), onProgress);
  // Saved last: a project only appears once all its audio is there.
  await store.putProject(project);
  return project;
}

/** Removes a project's scenes and audio. Learning progress is kept. */
export async function removeProject(store: Store, id: string): Promise<void> {
  await store.deleteProject(id);
  await pruneAudio(store);
}

// --- Sync ----------------------------------------------------------------

export interface ProjectChange {
  title: string;
  added: number;
  removed: number;
  changed: number;
}

export interface SyncResult {
  updated: ProjectChange[];
  /** Projects on the server that weren't in the previous catalog. */
  newProjects: CatalogEntry[];
  /** Audio files downloaded because they were missing (evicted, or the voice was switched). */
  repairedAudio: number;
  appUpdated: boolean;
}

function diff(before: ProjectData, after: ProjectData): ProjectChange {
  const old = new Map(before.scenes.map((s) => [s.id, JSON.stringify(s)]));
  const now = new Map(after.scenes.map((s) => [s.id, JSON.stringify(s)]));
  let added = 0;
  let changed = 0;
  for (const [id, text] of now) {
    if (!old.has(id)) added++;
    else if (old.get(id) !== text) changed++;
  }
  const removed = [...old.keys()].filter((id) => !now.has(id)).length;
  return { title: titleOf(after), added, removed, changed };
}

/**
 * Fetches the catalog, updates every added project whose version changed,
 * fills in missing audio (my lines only in `voice`, the voice set in settings), deletes unused audio, and checks for a new version
 * of the app itself. `onStatus` receives short progress texts.
 */
export async function syncAll(store: Store, voice: MyVoice, onStatus: (text: LocalizedText) => void): Promise<SyncResult> {
  onStatus(msg('syncChecking'));
  const previous = await savedCatalog(store);
  const catalog = await fetchCatalog(store);
  const known = new Set(previous?.projects.map((p) => p.id) ?? []);
  const result: SyncResult = {
    updated: [],
    newProjects: previous ? catalog.projects.filter((p) => !known.has(p.id)) : [],
    repairedAudio: 0,
    appUpdated: false,
  };

  for (const local of await store.getProjects()) {
    const entry = catalog.projects.find((p) => p.id === local.id);
    if (!entry) continue; // gone from the server: keep the phone's copy
    if (entry.version !== local.version) {
      onStatus(msg('syncProject', { title: titleOf(entry) }));
      const fresh = await addProject(store, local.id, voice, (done, total) => {
        if (total) onStatus(msg('syncProjectAudio', { title: titleOf(entry), done, total }));
      });
      result.updated.push(diff(local, fresh));
    } else {
      // Same version: make sure no audio went missing on the phone.
      let fixed = 0;
      await downloadAudio(audioFilesOf(local, voice), (done, total) => {
        fixed = total;
        if (total) onStatus(msg('syncRepairAudio', { title: titleOf(local), done, total }));
      });
      result.repairedAudio += fixed;
    }
  }
  await pruneAudio(store);

  onStatus(msg('syncCheckingApp'));
  result.appUpdated = await updateApp();
  return result;
}

/**
 * Asks the browser to check for a new service worker (= new app version)
 * and waits until it has taken over. The caller reloads the page to use it.
 * Also true when a new version already took over in the background since
 * this page was loaded.
 */
async function updateApp(): Promise<boolean> {
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) return false;
  try {
    await reg.update();
  } catch {
    return replacedInBackground;
  }
  const sw = reg.installing ?? reg.waiting;
  if (!sw) return replacedInBackground;
  await new Promise<void>((resolve) => {
    const done = (): void => {
      if (sw.state === 'activated' || sw.state === 'redundant') resolve();
    };
    sw.addEventListener('statechange', done);
    done();
    window.setTimeout(resolve, 30_000);
  });
  return sw.state === 'activated';
}

/** A one-paragraph summary of a sync for the screen. */
export function describeSync(r: SyncResult): string {
  const parts: string[] = [];
  for (const u of r.updated) {
    const project = t('syncUpdated', { title: u.title });
    const changes = [
      u.added && t('syncAdded', { count: u.added }),
      u.changed && t('syncChanged', { count: u.changed }),
      u.removed && t('syncRemoved', { count: u.removed }),
    ].filter(Boolean);
    parts.push(changes.length ? t('syncScenesChanged', { project, changes: changes.join(', ') }) : project);
  }
  if (r.newProjects.length) {
    const titles = new Intl.ListFormat(uiLanguage()).format(r.newProjects.map(titleOf));
    parts.push(t('syncNewProjects', { titles }));
  }
  if (r.repairedAudio) parts.push(t('syncRepaired', { count: r.repairedAudio }));
  if (r.appUpdated) parts.push(t('syncAppUpdated'));
  return parts.length ? parts.join(' · ') : t('syncUpToDate');
}
