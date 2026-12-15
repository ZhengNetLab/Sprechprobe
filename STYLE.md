# Scene writing guide

Follow this guide when writing new scenes or editing existing ones. The data format is in spec §6; the workflow is in `.claude/commands/new-scenes.md`.

## Scenes

- **Only the core moment**: start at the key line and end at the key line. Leave out greetings, thank-yous and goodbyes unless that line is itself what the scene teaches.
- **Length**: usually 3–5 lines of mine per scene, depending on the content. Don't pad. If the content is long, split it into consecutive scenes (`...-1`, `...-2`, `...-3`). Validation warns above 5.
- **Monologues**: several of my lines in a row (with nothing from the other side in between) are fine for things like a self-introduction. They are practiced line by line, like an actor rehearsing. Every line of a monologue gets a hint.
- `id`: lowercase English or transliterated German (ä→ae, ö→oe, ü→ue, ß→ss) with a topic prefix, such as `bewerbung-...` or `baeckerei-...`
- `title` / `title_en`: "place or subject · what you do", with the German place name first, such as "Apotheke · 买头疼药" / "Apotheke · Buying headache tablets"
- `context_zh` / `context_en`: one line, in the second person ("You…"), setting up the situation
- `focus_zh` / `focus_en`: a short phrase on what the scene teaches (Chinese within 15 characters, English within about 8 words), such as "按重量点肉" / "Ordering meat by weight". It isn't shown while practicing, only in the scene list.

## Chinese and English text

- Every learner-facing field comes as a pair: `title`/`title_en`, `context_zh`/`context_en`, `focus_zh`/`focus_en`, `hint_zh`/`hint_en`. Validation fails if one half is missing.
- Write the English the way a native speaker would put it, not as a word-for-word translation of the Chinese. Keep the same meaning and the same level of detail.
- Keep German names and terms as they are (Apotheke, Spezi, Mittelstand), and explain them briefly in the context if a learner might not know them.

## My lines (me)

- **Short**: usually no more than 12 words (validation warns above that)
- **Common**: what people really say day to day. Simple beats elegant.
- Use common A2–B1 vocabulary and straightforward sentences in standard German. Keep more advanced terms when they are useful in the setting and help the learner express the whole idea.
- One way of saying each thing; du/Sie as is most common in that setting
- **No repeats in the whole library**: every line of mine must be new across all projects and scenes. General phrases like "please repeat that", "please speak more slowly" and "can we switch to English" appear only once, in the scene where they fit most naturally. The other side's lines may repeat.
- **What counts as a repeat**: two lines that are nearly the same, so practicing the second teaches nothing new (such as the same pattern with one noun swapped). Two lines with a similar meaning but clearly different wording are not repeats, and both can stay.

## The other side's lines (other)

- Write what Germans actually say in that situation. These can be a bit more complex than my lines.
- Match how things really go in Munich (the usual questions at a bakery, a butcher's or an Apotheke).
- `speaker` is the role name, such as Verkäuferin or Interviewer.
- **Voices**: no need to pick voices. Add female roles to `speakers` in `scripts/voices.json` with Sarah; male roles need nothing and use the default George. Never use "my" voices (Brian, Alice).

## Hints (hint_zh / hint_en)

- Give the intent, not a translation, and don't give away words from the answer.
- Only add a hint when the other side's line alone doesn't make it clear what to say. Every line of a monologue gets one.
- The English hint is a short imperative cue, such as "Ask how many times a day" or "Say you'd like a glass of water".

## Interview scenes

- The content must match my real background (see "My background" in `private/docs/bewerbung-plan.md`, which only exists on my computer). Don't invent anything. If something isn't in the background, ask me first.
- The job-search project lives in `private/` and is never committed or published. Its scenes, drafts, audio and docs all stay under `private/`; nothing about my background goes into the public repository.
- Even so, the scripts never include my name, my university or the titles of my papers.
- Use technical terms the way the industry does, such as Causal Inference in English.
- Write German abbreviations (VWL, BWL, WG…) as usual, but add the German reading to `scripts/pronunciation.json`, or TTS may read them as English letters.

## English projects

- Lines go under `en`. My lines follow the same rules: short, common, natural spoken English, no repeats within English projects.
- `hint_en` is shown in the English interface, so it must give the intent without using the answer's key words.
- Gemini voices: female roles go in `speakers` in `scripts/voices-en.json`; male roles use `other_default`. A delivery note per speaker can go in `styles`.

## Review checklist

1. Would a native speaker say this in this situation?
2. Are the grammar and register (du/Sie) right?
3. Does any of my lines repeat or closely resemble an existing one (check `docs/phrase-index.md`)?
4. Are my lines short and common enough?
5. Is there unnecessary small talk or a goodbye?
6. Is a hint unnecessary, or does it give away the answer?
7. Is the focus accurate, and does it duplicate an existing scene's?
8. Do the Chinese and English versions say the same thing, and does the English read naturally?
