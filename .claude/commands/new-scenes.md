---
description: Write a batch of new scenes for one topic (list → drafts → checks → review → final approval → publish)
argument-hint: <topic, e.g. shopping>
---

Write a batch of new scenes for the topic "$ARGUMENTS". Follow these steps exactly. Wherever it says **Stop**, wait for my reply.

## 1. Make a list

- Read `STYLE.md` and `docs/scene-plan.md`, run `npm run index -- --with-drafts`, and read `docs/phrase-index.md`.
- From the plan, take 5–10 scenes in this topic with the status "planned" and list them in a table: id, title / title_en, focus_zh / focus_en, and the planned key points of my lines.
- Flag anything that might repeat or closely resemble existing lines. List anything you need from me as questions (for example, experience not covered in the background for an interview scene).
- **Stop and wait for me to approve the list.**

## 2. Write drafts

- Write the scene JSON following `STYLE.md` and save it to `drafts/<project-id>/<scene-id>.json` (the project for each topic is given in `docs/scene-plan.md`). Fill in both the Chinese and the English fields.
- Add new female roles to `speakers` in `scripts/voices.json` with Sarah; male roles need nothing.
- Set the status of these scenes in `docs/scene-plan.md` to "draft".

## 3. Automatic checks

- Run `npm run validate -- --with-drafts`. Fix errors until there are none.
- Go through the warnings one by one: either keep it (and say why) or say what you changed.

## 4. Independent review

- Start a subagent to review. Give it only `STYLE.md`, the paths of this batch of drafts and `docs/phrase-index.md` (regenerate it first with `npm run index -- --with-drafts`), not the writing process. Have it check each scene against the review checklist in `STYLE.md` and return a list of problems.
- Revise based on the review, and list what you changed, which suggestions you didn't take and why. Then run step 3 again.

## 5. Final approval from me

- For each scene, show: the title, the context, the focus, and each line (the other side's line / my line + hint), in both Chinese and English.
- **Stop and wait for me to approve each scene or ask for changes.** After changes, show me the revised scenes again.

## 6. Publish

- Move the approved drafts to `projects/<project-id>/scenes/` (for the job-search project `bewerbung`, and anything about my own background: `private/projects/bewerbung/scenes/`, with drafts in `private/drafts/`; never commit them) (if the project doesn't exist, create its `project.json` first, with `title` and `title_en`).
- Run `npm run audio` to generate audio and `npm run build` to make sure it passes.
- Set the status in `docs/scene-plan.md` to "published".
- Commit (including the generated mp3s). **Don't push.** Remind me to listen with `npm run dev`; only push once I explicitly say so (pushing deploys automatically).

If a scene turns out to have problems later (wrong phrasing, or I keep getting stuck on it), fix it with steps 2–6 as well.
