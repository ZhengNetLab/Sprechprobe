// Tiny DOM helper: h('div', 'class names', child, 'text', ...).
import { contentLang, localized, pickContent, setLabel, textNode } from './i18n.ts';
import type { LocalizedText } from './i18n.ts';

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: (Node | LocalizedText)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children.map((child) => typeof child === 'function' ? textNode(child) : child));
  return el;
}

export function button(label: LocalizedText, className: string, onClick: () => void): HTMLButtonElement {
  const b = h('button', className, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** An element showing authored Chinese/English text, with a matching lang attribute. */
export function contentText<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  zh: string,
  en?: string,
): HTMLElementTagNameMap[K] {
  const el = h(tag, className, localized(zh, en));
  setLabel(el, 'lang', contentLang(en));
  return el;
}

/** "Bäckerei · Ordering bread": the German name as the heading, the topic below it. */
export function sceneHeading(zh: string, en?: string): HTMLElement {
  const parts = (): string[] => pickContent(zh, en).split(' · ');
  const heading = h('div', 'scene-heading', h('h1', 'display-title', () => parts()[0]));
  if (parts().length > 1) {
    const topic = h('p', 'scene-topic', () => parts().slice(1).join(' · '));
    setLabel(topic, 'lang', contentLang(en));
    heading.append(topic);
  }
  return heading;
}
