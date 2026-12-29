// Library (home screen): the projects on this phone and the ones that can be
// added. Tap an added project to practise it; projects are only downloaded
// or updated when you tap Add or Sync (no automatic syncing).
import type { Store } from '../db.ts';
import type { Catalog, CatalogEntry, ProjectData } from '../project.ts';
import type { Settings } from '../settings.ts';
import { createScheduler } from '../scheduler.ts';
import { addProject, fetchCatalog, removeProject, savedCatalog } from '../content.ts';
import { button, h } from '../dom.ts';
import { icon, iconButton } from '../icons.ts';
import { syncControl } from './sync.ts';
import { descriptionOf, msg, sceneCount, setLabel, setText, t, titleOf, uiLanguage } from '../i18n.ts';
import type { LocalizedText } from '../i18n.ts';

export interface LibraryOptions {
  store: Store;
  settings: Settings;
  onOpenProject: (id: string) => void;
  onOpenShadowing: (id: string) => void;
  onOpenRadio: (id: string) => void;
  onOpenProjectSettings: (id: string) => void;
  onOpenSettings: () => void;
  /** Projects were added, removed or updated: drop anything built from old data. */
  onContentChanged: () => void;
}

function megabytes(bytes: number): string {
  const mb = bytes / 1_048_576;
  const size = Math.max(0.1, mb).toLocaleString(uiLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return t(mb < 0.1 ? 'sizeLessThan' : 'sizeAbout', { size });
}

function arrowButton(label: LocalizedText, onClick: () => void): HTMLButtonElement {
  const action = button('', 'text-action', onClick);
  const arrow = h('span', 'action-arrow', '→');
  arrow.setAttribute('aria-hidden', 'true');
  action.append(h('span', 'action-label', label, arrow));
  return action;
}

async function addedCard(project: ProjectData, opts: LibraryOptions, rerender: () => void): Promise<HTMLElement> {
  const scheduler = await createScheduler(project, opts.settings, opts.store);
  const due = scheduler.remaining();
  const open = () => opts.onOpenProject(project.id);
  const title = button(() => titleOf(project), 'project-open', open);
  const start = arrowButton(msg('startPractice'), open);
  setLabel(start, 'aria-label', () => `${t('startPractice')} · ${titleOf(project)}`);
  const badge = due > 0
    ? h('p', 'project-due', h('strong', '', msg('dueToday')), h('span', '', () => sceneCount(due)))
    : h('p', 'project-due', msg('doneForToday'));
  const radio = arrowButton(msg('radio'), () => opts.onOpenRadio(project.id));
  setLabel(radio, 'aria-label', () => `${t('radio')} · ${titleOf(project)}`);
  const shadowing = arrowButton(msg('shadowing'), () => opts.onOpenShadowing(project.id));
  setLabel(shadowing, 'aria-label', () => `${t('shadowing')} · ${titleOf(project)}`);
  const settings = button(msg('settings'), 'link-button', () => opts.onOpenProjectSettings(project.id));
  setLabel(settings, 'aria-label', () => `${t('settings')} · ${titleOf(project)}`);
  const remove = button(msg('remove'), 'link-button', async () => {
    const ok = confirm([t('removeProject', { title: titleOf(project) }), t('removeProjectDetail')].join('\n\n'));
    if (!ok) return;
    remove.disabled = true;
    await removeProject(opts.store, project.id);
    opts.onContentChanged();
    rerender();
  });
  setLabel(remove, 'aria-label', () => `${t('remove')} · ${titleOf(project)}`);
  return h(
    'li',
    'project-card project-added',
    h('p', 'project-meta', () => sceneCount(project.scenes.length)),
    h('h3', 'project-title', title),
    project.description ? h('p', 'project-desc', () => descriptionOf(project)) : '',
    h('div', due > 0 ? 'project-today' : 'project-today project-today-done', badge, start),
    h('div', 'project-actions', ...(project.scenes.length ? [shadowing, radio] : []), settings, remove),
  );
}

function availableCard(entry: CatalogEntry, opts: LibraryOptions, rerender: () => void): HTMLElement {
  const add = button(msg('add'), 'btn btn-add', async () => {
    add.disabled = true;
    setText(add, msg('downloading'));
    try {
      await addProject(opts.store, entry.id, opts.settings.myVoice, (done, total) => {
        if (total) add.textContent = `${done}/${total}`;
      });
      opts.onContentChanged();
      rerender();
    } catch (e) {
      console.error(e);
      add.disabled = false;
      setText(add, msg('retry'));
      alert(t('projectDownloadFailed', { title: titleOf(entry) }));
    }
  });
  return h(
    'li',
    'project-card project-available',
    h(
      'div',
      'project-info',
      h('h3', 'project-title', () => titleOf(entry)),
      entry.description ? h('p', 'project-desc', () => descriptionOf(entry)) : '',
      h('p', 'project-meta', () => `${sceneCount(entry.sceneCount)} · ${megabytes(entry.voiceBytes?.[opts.settings.myVoice] ?? entry.audioBytes)}`),
    ),
    add,
  );
}

export async function libraryPage(opts: LibraryOptions): Promise<HTMLElement> {
  const root = h('div', 'page library');
  const body = h('main', 'page-body');

  const rerender = (): void => {
    void fill();
  };

  const sync = syncControl(opts.store, opts.settings, 'icon', () => {
    opts.onContentChanged();
    rerender();
  });
  const header = h(
    'header',
    'top page-top library-top',
    h('div', 'library-title', h('span', 'brand-mark', icon('waveform')), 'Sprechprobe'),
    sync.button,
    iconButton('settings', msg('settings'), opts.onOpenSettings),
  );
  root.append(header, body);

  async function fill(): Promise<void> {
    const added = (await opts.store.getProjects()).sort((a, b) => titleOf(a).localeCompare(titleOf(b), uiLanguage()));
    let catalog: Catalog | undefined = await savedCatalog(opts.store);
    let catalogProblem: LocalizedText | undefined;
    if (!catalog) {
      // First launch: fetch the list of projects once (not a sync).
      try {
        catalog = await fetchCatalog(opts.store);
      } catch {
        catalogProblem = msg('catalogUnavailable');
      }
    }
    // Keep the server's order for added projects too.
    const order = new Map(catalog?.projects.map((p, i) => [p.id, i]) ?? []);
    added.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));

    const addedIds = new Set(added.map((p) => p.id));
    const available = catalog?.projects.filter((p) => !addedIds.has(p.id)) ?? [];

    const sections: Node[] = [h('h1', 'display-title', msg('library')), sync.status];
    sections.push(h('h2', 'section-title', msg('myProjects')));
    if (added.length) {
      sections.push(h('ul', 'project-list', ...(await Promise.all(added.map((p) => addedCard(p, opts, rerender))))));
    } else {
      sections.push(h('p', 'section-empty', msg('libraryEmpty')));
    }
    if (available.length || catalogProblem) {
      sections.push(h('h2', 'section-title', msg('availableProjects')));
      if (catalogProblem) sections.push(h('p', 'section-empty', catalogProblem));
      sections.push(h('ul', 'project-list', ...available.map((e) => availableCard(e, opts, rerender))));
    }
    sections.push(h('p', 'section-note', msg('librarySyncNote')));
    body.replaceChildren(...sections);
  }

  await fill();
  return root;
}
