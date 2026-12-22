// How some words should be read aloud when that differs from how they are
// written. private/tools/pronunciation.json maps the written form to the
// spoken one; the app always shows the written form. The file only exists on
// the author's computer: without it, lines are left as they are.
// Matching is case-sensitive and on whole words only.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const path = join(import.meta.dirname, '..', '..', 'private', 'tools', 'pronunciation.json');
const available = existsSync(path);
const dictionary = available ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, string>) : {};

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wholeWord = (w: string): RegExp => new RegExp(`(?<!\\p{L})${escape(w)}(?!\\p{L})`, 'gu');
const rules = Object.entries(dictionary)
  .sort(([a], [b]) => b.length - a.length)
  .map(([word, say]) => [wholeWord(word), say] as const);

/** The text to read aloud for a line. */
export function spoken(text: string): string {
  let out = text;
  for (const [re, say] of rules) out = out.replace(re, say);
  return out;
}

/** All-caps words (2+ letters) that have no entry yet. Empty when there is no dictionary here. */
export function unlistedAbbreviations(text: string): string[] {
  if (!available) return [];
  const found = text.match(/(?<!\p{L})\p{Lu}{2,}(?!\p{L})/gu) ?? [];
  return [...new Set(found.filter((w) => !(w in dictionary)))];
}
