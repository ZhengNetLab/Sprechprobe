// Shared shell for secondary pages: header with a back button and a title.
import { h } from '../dom.ts';
import { iconButton } from '../icons.ts';
import { msg } from '../i18n.ts';
import type { LocalizedText } from '../i18n.ts';

export function pageShell(title: LocalizedText, onBack: () => void, ...content: (Node | LocalizedText)[]): HTMLElement {
  const header = h('header', 'top page-top', iconButton('back', msg('back'), onBack), h('div', 'page-title', title));
  return h('div', 'page', header, h('main', 'page-body', ...content));
}
