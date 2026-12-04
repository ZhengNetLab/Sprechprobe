// The sync button (spec: manual sync only) and its status line, used on the
// library and the settings page.
import type { Store } from '../db.ts';
import type { Settings } from '../settings.ts';
import { describeSync, syncAll } from '../content.ts';
import { h } from '../dom.ts';
import { icon } from '../icons.ts';
import { errorMessage, msg, setLabel, setText, t } from '../i18n.ts';
import type { LocalizedText } from '../i18n.ts';

export interface SyncControl {
  button: HTMLButtonElement;
  status: HTMLElement;
}

let running = false;

/**
 * `style` 'icon' is a header button, 'row' an action in a settings row.
 * `onChanged` runs after a sync that changed something on the phone.
 * Audio for my lines is downloaded in the voice currently set in `settings`.
 */
export function syncControl(store: Store, settings: Settings, style: 'icon' | 'row', onChanged: () => void): SyncControl {
  const status = h('div', 'sync-status');
  status.hidden = true;
  status.setAttribute('role', 'status');
  const btn = style === 'icon'
    ? h('button', 'icon-button sync-button', icon('sync'))
    : h('button', 'btn setting-button sync-button', icon('sync'), msg('sync'));
  btn.type = 'button';
  setLabel(btn, 'aria-label', msg('sync'));
  setLabel(btn, 'title', msg('sync'));

  const show = (text: LocalizedText, kind: 'info' | 'ok' | 'error'): void => {
    status.hidden = false;
    status.dataset.kind = kind;
    setText(status, text);
  };

  btn.addEventListener('click', async () => {
    if (running) return;
    running = true;
    btn.disabled = true;
    btn.classList.add('spinning');
    try {
      const result = await syncAll(store, settings.myVoice, (text) => show(text, 'info'));
      show(() => describeSync(result), 'ok');
      if (result.updated.length || result.newProjects.length || result.repairedAudio) onChanged();
      if (result.appUpdated) {
        show(() => t('syncReopening', { result: describeSync(result) }), 'ok');
        window.setTimeout(() => location.reload(), 1200);
      }
    } catch (e) {
      console.error(e);
      // fetch() rejects with a TypeError when the server can't be reached.
      const offline = !navigator.onLine || e instanceof TypeError;
      show(offline ? msg('syncOffline') : () => t('syncFailed', { error: errorMessage(e) }), 'error');
    } finally {
      running = false;
      btn.disabled = false;
      btn.classList.remove('spinning');
    }
  });

  return { button: btn, status };
}
