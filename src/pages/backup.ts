// The 进度 block on the settings page: export progress to a file and import
// it on another device (see src/progress.ts).
import type { Store } from '../db.ts';
import { h } from '../dom.ts';
import { describeImport, exportFileName, exportProgress, importProgress, parseProgress } from '../progress.ts';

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
export function backupBlock(store: Store, onChanged: () => void): HTMLElement {
  const status = h('div', 'sync-status');
  status.hidden = true;
  status.setAttribute('role', 'status');
  const show = (text: string, kind: 'info' | 'ok' | 'error'): void => {
    status.hidden = false;
    status.dataset.kind = kind;
    status.textContent = text;
  };

  const exportBtn = h('button', 'btn btn-wide', '导出进度');
  exportBtn.type = 'button';
  exportBtn.addEventListener('click', async () => {
    try {
      const data = await exportProgress(store);
      const file = new File([JSON.stringify(data)], exportFileName(), { type: 'application/json' });
      const how = await saveFile(file);
      if (how !== 'cancelled') show(`已导出 ${data.cards.length} 个场景的进度（${file.name}）`, 'ok');
    } catch (e) {
      console.error(e);
      show(`导出失败：${(e as Error).message}`, 'error');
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
      const when = new Date(file.exportedAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
      const ok = confirm(
        `导入 ${chosen.name}？\n\n导出于 ${when}，含 ${file.cards.length} 个场景的进度、${file.reviews.length} 条练习记录。\n\n` +
          '会和这台设备上的进度合并：每个场景保留最近练过的那份，不会覆盖更新的进度。',
      );
      if (!ok) return;
      const result = await importProgress(store, file);
      show(describeImport(result), 'ok');
      if (result.scenesUpdated || result.reviewsAdded) onChanged();
    } catch (e) {
      console.error(e);
      show(`导入失败：${(e as Error).message}`, 'error');
    }
  });

  const importBtn = h('button', 'btn btn-wide', '导入进度');
  importBtn.type = 'button';
  importBtn.addEventListener('click', () => input.click());

  return h(
    'div',
    'setting-block',
    h('p', 'setting-note', '把学习进度存成文件，换手机或备份时用。导入时和这台设备上的进度合并，不会覆盖更新的记录。'),
    h('div', 'setting-actions', exportBtn, importBtn),
    input,
    status,
  );
}
