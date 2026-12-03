// Settings page (spec §9). Every change is saved at once.
import type { MyVoice } from '../audio.ts';
import type { Settings } from '../settings.ts';
import { saveSettings } from '../settings.ts';
import { h } from '../dom.ts';
import { pageShell } from './page.ts';
import type { Store } from '../db.ts';
import { syncControl } from './sync.ts';
import { backupBlock } from './backup.ts';

function row(label: string, note: string, control: HTMLElement): HTMLElement {
  const text = h('span', 'setting-text', h('span', 'setting-label', label));
  if (note) text.append(h('span', 'setting-note', note));
  return h('label', 'setting', text, control);
}

function group(title: string, ...content: HTMLElement[]): HTMLElement {
  return h('section', 'setting-group', h('h2', 'section-title', title), ...content);
}

function numberInput(settings: Settings, key: 'newPerDay' | 'reviewLimit', min: number, max: number): HTMLInputElement {
  const input = h('input', 'setting-number');
  input.type = 'number';
  input.inputMode = 'numeric';
  input.min = String(min);
  input.max = String(max);
  input.value = String(settings[key]);
  input.addEventListener('change', () => {
    const n = Math.min(max, Math.max(min, Math.round(Number(input.value)) || 0));
    input.value = String(n);
    settings[key] = n;
    saveSettings(settings);
  });
  return input;
}

export function settingsPage(settings: Settings, store: Store, onBack: () => void, onContentChanged: () => void): HTMLElement {
  const sync = syncControl(store, settings, 'wide', onContentChanged);
  const voice = h('select');
  for (const [value, text] of [['male', '男声'], ['female', '女声']] as const) {
    voice.add(new Option(text, value, false, settings.myVoice === value));
  }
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
    h('h1', 'display-title', '设置'),
    group(
      '练习',
      row('每日新场景', '每个项目每天最多引入几个新场景', numberInput(settings, 'newPerDay', 0, 50)),
      row('每日复习上限', '每个项目每天最多复习几个场景', numberInput(settings, 'reviewLimit', 0, 500)),
    ),
    group(
      '声音',
      row('参考回答音色', '切换后点同步，下载对应音色的音频。', voice),
      row('对方语音自动播放', '对方的消息到达时自动播放一次', checkbox('autoPlayOther')),
      row('参考回答自动播放', '显示参考回答时自动播放一次', checkbox('autoPlayAnswer')),
    ),
    group('同步', h('div', 'setting-block', h('p', 'setting-note', '下载已添加项目的新场景和音频，并检查应用新版本。'), sync.button, sync.status)),
    group('进度', backupBlock(store, onContentChanged)),
    h('p', 'setting-footer', '设置和学习进度只保存在这台设备上，换设备时用上面的导出和导入。'),
  );
}
