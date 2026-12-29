// Entry point and page routing.
//
//   #/                  library (home): projects on the phone / to add
//   #/p/<id>            practice one project (chat)
//   #/p/<id>/scenes     that project's scene list
//   #/p/<id>/shadowing  go through the project's scenes in order, repeating each line
//   #/p/<id>/learned    scenes marked as learned while shadowing
//   #/p/<id>/radio      loop the project's scene audio
//   #/p/<id>/settings   that project's daily limits, plus the settings below
//   #/settings          settings and sync
//
// The practice (or shadowing) view stays mounted while its lists or the settings are
// open, so coming back keeps the scene where it was. Routes are URL hashes,
// so the phone's back gesture works.
import './style.css';
import { mountPractice } from './practice.ts';
import type { PracticeView } from './practice.ts';
import { loadSettings } from './settings.ts';
import { openStore } from './db.ts';
import { createScheduler } from './scheduler.ts';
import type { Scheduler } from './scheduler.ts';
import { createShadowing } from './shadowing.ts';
import type { Shadowing } from './shadowing.ts';
import type { ProjectData } from './project.ts';
import { learnedPage } from './pages/learned.ts';
import { libraryPage } from './pages/library.ts';
import { radioPage } from './pages/radio.ts';
import { scenesPage } from './pages/scenes.ts';
import { settingsPage } from './pages/settings.ts';
import * as player from './player.ts';
import { h } from './dom.ts';
import { setLanguage } from './i18n.ts';

const app = document.querySelector<HTMLDivElement>('#app')!;
const settings = loadSettings();
setLanguage(settings.language);
const store = await openStore();

const practiceRoot = h('div', 'route route-practice');
const pageRoot = h('div', 'route route-page');
app.replaceChildren(practiceRoot, pageRoot);

/** The project being practised or shadowed, if any. */
interface Active {
  project: ProjectData;
  scheduler: Scheduler;
  /** Set when shadowing instead of practising. */
  shadowing: Shadowing | null;
  view: PracticeView;
}
let active: Active | null = null;
let openRadio: HTMLElement | null = null;
let renderCount = 0;

function dropPractice(): void {
  active?.view.destroy();
  active = null;
  practiceRoot.replaceChildren();
}

async function practiceFor(id: string, shadow: boolean, renderId: number): Promise<Active | null> {
  if (active?.project.id === id && Boolean(active.shadowing) === shadow) return active;
  dropPractice();
  const project = (await store.getProjects()).find((p) => p.id === id);
  if (!project) return null;
  const scheduler = await createScheduler(project, settings, store);
  const shadowing = shadow ? await createShadowing(project, store) : null;
  if (renderId !== renderCount) return null;
  const view = mountPractice(practiceRoot, {
    project,
    scheduler,
    shadowing,
    settings,
    onBack: () => goBack('#/'),
    onOpenScenes: () => go(`#/p/${id}/${shadow ? 'learned' : 'scenes'}`),
    onOpenSettings: () => go(`#/p/${id}/settings`),
  });
  active = { project, scheduler, shadowing, view };
  return active;
}

// --- Navigation ------------------------------------------------------------
/** Forward navigation inside the app (back returns here). */
function go(route: string): void {
  history.pushState({ inApp: true }, '', route);
  void render();
}

/** Back: use history when we navigated here ourselves, else jump to `fallback`. */
function goBack(fallback: string): void {
  if (history.state?.inApp) history.back();
  else {
    history.replaceState(null, '', fallback);
    void render();
  }
}

function contentChanged(): void {
  dropPractice(); // rebuilt from fresh data next time a project is opened
}

function showPage(page: HTMLElement): void {
  active?.view.pause();
  practiceRoot.hidden = true;
  pageRoot.replaceChildren(page);
  pageRoot.hidden = false;
  window.scrollTo(0, 0);
}

async function render(): Promise<void> {
  const mine = ++renderCount;
  const route = location.hash.replace(/^#/, '') || '/';
  active?.view.pause(); // first, so the scene doesn't move on when its audio stops
  player.stop();
  openRadio?.remove();
  openRadio = null;
  const projectMatch = /^\/p\/([a-z0-9-]+)(?:\/(scenes|shadowing|learned|radio|settings))?$/.exec(route);

  if (projectMatch) {
    const [, id, view] = projectMatch;
    if (view === 'radio') {
      dropPractice();
      const project = (await store.getProjects()).find((p) => p.id === id);
      if (mine !== renderCount) return;
      if (project) {
        openRadio = radioPage(project, settings, () => goBack('#/'));
        showPage(openRadio);
        return;
      }
    } else if (view === 'settings') {
      // Opened from practice (kept mounted) or from the library.
      const project = (await store.getProjects()).find((p) => p.id === id);
      if (mine !== renderCount) return;
      if (project) {
        showPage(settingsPage(settings, store, () => goBack('#/'), contentChanged, project));
        return;
      }
    } else {
      const current = await practiceFor(id, view === 'shadowing' || view === 'learned', mine);
      if (mine !== renderCount) return;
      if (current) {
        if (view === 'scenes') {
          showPage(scenesPage(current.project, current.scheduler, settings, () => goBack(`#/p/${id}`)));
        } else if (view === 'learned' && current.shadowing) {
          showPage(learnedPage(current.project, current.shadowing, () => goBack(`#/p/${id}/shadowing`)));
        } else {
          pageRoot.hidden = true;
          pageRoot.replaceChildren();
          practiceRoot.hidden = false;
          current.view.refresh(); // settings may have changed limits or voices
        }
        return;
      }
    }
    // Not on this phone (removed, or an old link): back to the library.
    history.replaceState(null, '', '#/');
    return render();
  }

  if (route === '/settings') {
    showPage(settingsPage(settings, store, () => goBack('#/'), contentChanged));
    return;
  }

  // Library. Leaving practice for the library ends that session.
  dropPractice();
  const page = await libraryPage({
    store,
    settings,
    onOpenProject: (id) => go(`#/p/${id}`),
    onOpenShadowing: (id) => go(`#/p/${id}/shadowing`),
    onOpenRadio: (id) => go(`#/p/${id}/radio`),
    onOpenProjectSettings: (id) => go(`#/p/${id}/settings`),
    onOpenSettings: () => go('#/settings'),
    onContentChanged: contentChanged,
  });
  if (mine === renderCount) showPage(page);
}

window.addEventListener('popstate', () => void render());
await render();

// Offline support (built site only; the dev server always serves fresh files).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e: unknown) => {
    console.warn('Service worker registration failed', e);
  });
}
