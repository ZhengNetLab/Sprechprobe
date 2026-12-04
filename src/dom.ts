// Tiny DOM helper: h('div', 'class names', child, 'text', ...).
import { textNode } from './i18n.ts';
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

export function sceneHeading(title: string): HTMLElement {
  const [name, ...topics] = title.split(' · ');
  const heading = h('div', 'scene-heading', h('h1', 'display-title', name));
  if (topics.length) heading.append(h('p', 'scene-topic', topics.join(' · ')));
  return heading;
}
