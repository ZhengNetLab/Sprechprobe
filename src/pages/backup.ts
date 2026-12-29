// The Progress block on the settings page: export progress to a file and import
// it on another device (see src/progress.ts).
import type { Store } from '../db.ts';
import { button, h } from '../dom.ts';
import { errorMessage, msg, sceneCount, setText, t, uiLanguage } from '../i18n.ts';
import type { LocalizedText } from '../i18n.ts';
import { describeImport, exportFileName, exportProgress, importProgress, parseProgress, scenesIn } from '../progress.ts';

/** Phones get the share sheet (save to Files, AirDrop, chat…); computers a normal download. */
async function saveFile(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
      // Sharing failed for another reason: fall back to a download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = h('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}

/** `onChanged` runs after an import changed progress on this device. */
export function backupControls(store: Store, onChanged: () => void): { actions: HTMLElement; status: HTMLElement } {
  const status = h('div', 'sync-status');
  status.hidden = true;
  status.setAttribute('role', 'status');
  const show = (text: LocalizedText, kind: 'ok' | 'error'): void => {
    status.hidden = false;
    status.dataset.kind = kind;
    setText(status, text);
  };

  const exportBtn = button(msg('export'), 'btn setting-button', async () => {
    try {
      const data = await exportProgress(store);
      const file = new File([JSON.stringify(data)], exportFileName(), { type: 'application/json' });
      const how = await saveFile(file);
      if (how !== 'cancelled') show(() => t('exported', { scenes: sceneCount(scenesIn(data)), file: file.name }), 'ok');
    } catch (e) {
      console.error(e);
      show(() => t('exportFailed', { error: errorMessage(e) }), 'error');
    }
  });

  const input = h('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.hidden = true;
  input.addEventListener('change', async () => {
    const chosen = input.files?.[0];
    input.value = ''; // so choosing the same file again fires change
    if (!chosen) return;
    try {
      const file = parseProgress(await chosen.text());
      const date = new Date(file.exportedAt).toLocaleString(uiLanguage(), { dateStyle: 'medium', timeStyle: 'short' });
      const ok = confirm([
        t('importConfirm', { file: chosen.name }),
        t('importDetails', { date, scenes: scenesIn(file), reviews: file.reviews.length }),
        t('importMerge'),
      ].join('\n\n'));
      if (!ok) return;
      const result = await importProgress(store, file);
      show(() => describeImport(result), 'ok');
      if (result.scenesUpdated || result.reviewsAdded) onChanged();
    } catch (e) {
      console.error(e);
      show(() => t('importFailed', { error: errorMessage(e) }), 'error');
    }
  });

  const importBtn = button(msg('import'), 'btn setting-button', () => input.click());
  return { actions: h('div', 'setting-actions', exportBtn, importBtn, input), status };
}
