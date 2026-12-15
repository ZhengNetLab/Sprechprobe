// Scene list (spec §9): every scene with where it stands in the schedule.
// Tap a scene to see its script; tap a line to hear it.
import type { Scene } from '../scene.ts';
import { lineText, sceneLanguage } from '../scene.ts';
import type { ProjectData } from '../project.ts';
import type { Scheduler, SceneStatus } from '../scheduler.ts';
import { dayStart } from '../scheduler.ts';
import type { Settings } from '../settings.ts';
import { lineAudio } from '../audio.ts';
import * as player from '../player.ts';
import { contentText, h } from '../dom.ts';
import { icon } from '../icons.ts';
import { pageShell } from './page.ts';
import { msg, setLabel, t, titleOf, uiLanguage } from '../i18n.ts';

function time(d: Date): string {
  return d.toLocaleTimeString(uiLanguage(), { hour: '2-digit', minute: '2-digit' });
}

/** A relative due date in practice days, or the calendar date for a longer wait. */
function dayLabel(due: Date, now: Date): string {
  const days = Math.round((dayStart(due).getTime() - dayStart(now).getTime()) / 86_400_000);
  if (days <= 0) return t('today');
  if (days === 1) return t('tomorrow');
  if (days < 30) return t('inDays', { days });
  return due.toLocaleDateString(uiLanguage(), { month: 'long', day: 'numeric' });
}

function statusChip(status: SceneStatus, now: Date): HTMLElement {
  switch (status.kind) {
    case 'new':
      return h('span', 'chip chip-new', msg('sceneNew'));
    case 'learning':
      return h('span', 'chip chip-learning', () => `${t('sceneLearning')} · ${status.due <= now ? t('now') : time(status.due)}`);
    case 'review':
      return h('span', 'chip chip-review', () => `${t('sceneReviewing')} · ${dayLabel(status.due, now)}`);
  }
}

function scriptView(project: ProjectData, scene: Scene, settings: Settings): HTMLElement {
  const list = h('ol', 'script');
  scene.lines.forEach((line, i) => {
    const who = line.role === 'me' ? msg('me') : (line.speaker ?? msg('other'));
    const audio = lineAudio(project, scene.id, i, settings.myVoice);
    const text = h('span', 'script-de', lineText(line));
    text.lang = sceneLanguage(scene);
    const item = h(
      'li',
      `script-line script-${line.role}`,
      h('span', 'script-who', who),
      text,
    );
    if (line.role === 'me' && line.hint_zh) {
      item.append(contentText('span', 'script-hint', line.hint_zh, line.hint_en));
    }
    if (audio) {
      const playBtn = h('button', 'script-play', icon('play'));
      playBtn.type = 'button';
      setLabel(playBtn, 'aria-label', msg('play'));
      playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        void player.play([audio.url]);
      });
      item.prepend(playBtn);
    }
    list.append(item);
  });
  return list;
}

export function scenesPage(project: ProjectData, scheduler: Scheduler, settings: Settings, onBack: () => void): HTMLElement {
  const scenes = project.scenes;
  const now = new Date();
  const statuses = scenes.map((s) => scheduler.status(s.id));
  const count = (kind: SceneStatus['kind']): number => statuses.filter((s) => s.kind === kind).length;
  const summary = h(
    'div',
    'summary',
    h('div', 'summary-item', h('b', '', String(scenes.length)), msg('allScenes')),
    h('div', 'summary-item', h('b', '', String(count('new'))), msg('sceneNew')),
    h('div', 'summary-item', h('b', '', String(count('learning'))), msg('sceneLearning')),
    h('div', 'summary-item', h('b', '', String(count('review'))), msg('sceneReviewing')),
    h('div', 'summary-item summary-today', h('b', '', String(scheduler.remaining(now))), msg('dueToday')),
  );

  const list = h('ul', 'scene-list');
  scenes.forEach((scene, i) => {
    const mine = scene.lines.filter((l) => l.role === 'me').length;
    const head = h(
      'button',
      'scene-head',
      h(
        'div',
        'scene-main',
        contentText('div', 'scene-title', scene.title, scene.title_en),
        contentText('div', 'scene-context', scene.focus_zh, scene.focus_en),
      ),
      h('div', 'scene-side', statusChip(statuses[i], now), h('span', 'scene-count', msg('myLines', { count: mine }))),
      h('span', 'scene-chevron', icon('down')),
    );
    head.type = 'button';
    const item = h('li', 'scene-item', head);
    let script: HTMLElement | null = null;
    head.setAttribute('aria-expanded', 'false');
    head.addEventListener('click', () => {
      if (script) {
        script.remove();
        script = null;
        player.stop();
      } else {
        script = scriptView(project, scene, settings);
        item.append(script);
      }
      head.setAttribute('aria-expanded', String(Boolean(script)));
    });
    list.append(item);
  });

  return pageShell(() => titleOf(project), onBack, h('h1', 'display-title', msg('scenes')), summary, scenes.length ? list : h('p', 'empty', msg('noScenes')));
}
