import { messages } from './messages.ts';

const languageIndex = { 'zh-CN': 0, de: 1, en: 2 } as const;
export type Language = keyof typeof languageIndex;
export type MessageKey = keyof typeof messages;
export type LocalizedText = string | (() => string);
type Values = Record<string, string | number>;

const textBindings = new WeakMap<Text, () => string>();
const attributeBindings = new WeakMap<Element, Map<string, () => string>>();
let language: Language = 'zh-CN';

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && Object.hasOwn(languageIndex, value);
}

export function uiLanguage(): Language {
  return language;
}

export function t(key: MessageKey, values?: Values): string {
  const template = messages[key][languageIndex[language]];
  return values ? template.replace(/\{(\w+)\}/g, (token, name: string) => String(values[name] ?? token)) : template;
}

/** Render a message in the current language, including after a locale switch. */
export function msg(key: MessageKey, values?: Values): () => string {
  return () => t(key, values);
}

/**
 * Authored content (scene titles, contexts, hints, project names) is written
 * in Chinese and English. The Chinese UI shows Chinese; the German and English
 * UIs show English, falling back to Chinese where a translation is missing
 * (for example a project cached before English text existed).
 */
export function pickContent(zh: string, en?: string): string {
  return language === 'zh-CN' || !en ? zh : en;
}

/** Like pickContent, but follows later language switches. */
export function localized(zh: string, en?: string): () => string {
  return () => pickContent(zh, en);
}

/** A project's title in the current UI language. */
export function titleOf(project: { title: string; title_en?: string }): string {
  return pickContent(project.title, project.title_en);
}

/** A project's description in the current UI language. */
export function descriptionOf(project: { description: string; description_en?: string }): string {
  return pickContent(project.description, project.description_en);
}

/** The language of what pickContent returns, for the `lang` attribute. */
export function contentLang(en?: string): () => string {
  return () => (language === 'zh-CN' || !en ? 'zh-CN' : 'en');
}

/** First visit: follow the browser's language (Chinese, German, else English). */
export function defaultLanguage(): Language {
  const preferred = typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language]);
  for (const tag of preferred) {
    const base = tag.toLowerCase().split('-')[0];
    if (base === 'zh') return 'zh-CN';
    if (base === 'de') return 'de';
    if (base === 'en') return 'en';
  }
  return 'en';
}

export function sceneCount(count: number): string {
  return count === 1 ? t('oneScene') : t('sceneCount', { count });
}

export class LocalizedError extends Error {
  readonly render: () => string;

  constructor(key: MessageKey, values?: Values) {
    super(t(key, values));
    this.render = msg(key, values);
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof LocalizedError) return error.render();
  return error instanceof Error ? error.message : String(error);
}

export function textNode(content: LocalizedText): Text {
  const node = document.createTextNode(typeof content === 'function' ? content() : content);
  if (typeof content === 'function') textBindings.set(node, content);
  return node;
}

export function setText(element: Element, content: LocalizedText): void {
  element.replaceChildren(textNode(content));
}

export function setLabel(element: Element, attribute: 'aria-label' | 'title' | 'lang', content: LocalizedText): void {
  const bindings = attributeBindings.get(element) ?? new Map<string, () => string>();
  if (typeof content === 'function') {
    bindings.set(attribute, content);
    attributeBindings.set(element, bindings);
  } else {
    bindings.delete(attribute);
  }
  element.setAttribute(attribute, typeof content === 'function' ? content() : content);
}

/** Refresh in place so forms, sync operations and practice recordings stay mounted. */
export function setLanguage(value: Language): void {
  language = value;
  document.documentElement.lang = value;
  const nodes = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node: Node | null = nodes.currentNode; node; node = nodes.nextNode()) {
    if (node instanceof Text) {
      const render = textBindings.get(node);
      if (render) node.data = render();
    } else if (node instanceof Element) {
      for (const [attribute, render] of attributeBindings.get(node) ?? []) node.setAttribute(attribute, render());
    }
  }
}
