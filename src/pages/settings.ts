// Settings page (spec §9). Every change is saved at once. Opened for a project,
// it starts with that project's daily limits.
import type { MyVoice } from '../audio.ts';
import type { DailyLimits, Settings } from '../settings.ts';
import type { ProjectData } from '../project.ts';
import { dailyLimits, saveSettings, setDailyLimit } from '../settings.ts';
import { h } from '../dom.ts';
import { pageShell } from './page.ts';
import type { Store } from '../db.ts';
import { syncControl } from './sync.ts';
import { backupControls } from './backup.ts';
import { isLanguage, msg, setLanguage, titleOf } from '../i18n.ts';
import type { LocalizedText } from '../i18n.ts';

function settingText(label: LocalizedText, note?: LocalizedText): HTMLElement {
  const text = h('span', 'setting-text', h('span', 'setting-label', label));
  if (note) text.append(h('span', 'setting-note', note));
  return text;
}

function row(label: LocalizedText, control: HTMLElement, note?: LocalizedText): HTMLElement {
  return h('label', 'setting', settingText(label, note), control);
}

function actionRow(label: LocalizedText, control: HTMLElement, status: HTMLElement): HTMLElement {
  return h('div', 'setting-action', h('div', 'setting', h('span', 'setting-label', label), control), status);
}

function group(title: LocalizedText, ...content: HTMLElement[]): HTMLElement {
  return h('section', 'setting-group', h('h2', 'section-title', title), ...content);
}

function limitInput(settings: Settings, projectId: string, key: keyof DailyLimits, max: number): HTMLInputElement {
  const input = h('input', 'setting-number');
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = '0';
  input.max = String(max);
  input.value = String(dailyLimits(settings, projectId)[key]);
  input.addEventListener('change', () => {
    const n = Math.min(max, Math.max(0, Math.round(Number(input.value)) || 0));
    input.value = String(n);
    setDailyLimit(settings, projectId, key, n);
  });
  return input;
}

export function settingsPage(
  settings: Settings,
  store: Store,
  onBack: () => void,
  onContentChanged: () => void,
  project?: ProjectData,
): HTMLElement {
  const sync = syncControl(store, settings, 'row', onContentChanged);
  const backup = backupControls(store, onContentChanged);
  const language = h('select');
  for (const [value, name] of [['de', 'Deutsch'], ['en', 'English'], ['zh-CN', '中文']] as const) {
    const option = h('option', '', name);
    option.value = value;
    option.lang = value;
    language.add(option);
  }
  language.value = settings.language;
  language.addEventListener('change', () => {
    if (!isLanguage(language.value)) return;
    settings.language = language.value;
    saveSettings(settings);
    setLanguage(settings.language);
  });

  const voice = h('select');
  for (const [value, label] of [['male', 'maleVoice'], ['female', 'femaleVoice']] as const) {
    const option = h('option', '', msg(label));
    option.value = value;
    voice.add(option);
  }
  voice.value = settings.myVoice;
  voice.addEventListener('change', () => {
    settings.myVoice = voice.value as MyVoice;
    saveSettings(settings);
  });

  const checkbox = (key: 'autoPlayOther' | 'autoPlayAnswer'): HTMLInputElement => {
    const box = h('input');
    box.type = 'checkbox';
    box.checked = settings[key];
    box.addEventListener('change', () => {
      settings[key] = box.checked;
      saveSettings(settings);
    });
    return box;
  };

  return pageShell(
    'Sprechprobe',
    onBack,
    h('h1', 'display-title', msg('settings')),
    ...(project ? [group(
      () => titleOf(project),
      row(msg('dailyNew'), limitInput(settings, project.id, 'newPerDay', 50), msg('dailyNewHint')),
      row(msg('dailyReview'), limitInput(settings, project.id, 'reviewLimit', 500), msg('dailyReviewHint')),
    )] : []),
    group(msg('display'), row(msg('language'), language)),
    group(
      msg('sound'),
      row(msg('answerVoice'), voice, msg('answerVoiceHint')),
      row(msg('autoPlayOther'), checkbox('autoPlayOther'), msg('autoPlayOtherHint')),
      row(msg('autoPlayAnswer'), checkbox('autoPlayAnswer'), msg('autoPlayAnswerHint')),
    ),
    group(msg('syncSection'), actionRow(msg('projectsAndApp'), sync.button, sync.status)),
    group(msg('progress'), actionRow(msg('learningProgress'), backup.actions, backup.status)),
  );
}
