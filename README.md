# Sprechprobe

A speaking trainer for German: you rehearse short dialogues out loud, like an actor running lines.

Live app: https://zhengnetlab.github.io/Sprechprobe/

## Layout

```
projects/<project-id>/project.json   project title, description and position in the library (order)
projects/<project-id>/scenes/        scene scripts, one JSON file per scene, named <scene-id>.json
audio/                               the audio for the scenes (don't edit by hand)
scripts/                             validation and icon scripts (run directly with Node as .ts)
src/                                 app code (Vite + TypeScript, no framework)
private/                             the author's local files (git-ignored)
```

- Project ids (folder names) and scene ids use only lowercase letters, digits and hyphens.
- Scene ids must be unique **across all projects**, because learning progress on the phone is stored by scene id.
- A project practises German unless its `project.json` says `"language": "en"`. In an English project, each line's text goes under `en` instead of `de`.
- Learner-facing text comes in Chinese and English. The Chinese interface shows the Chinese text; the German and English interfaces show the English text.

## Commands

```
npm install          install dependencies
npm run dev          local dev server
npm run validate     validate all projects and scenes
npm run build        validate + type check + bundle into dist/ (including content/ and sw.js for offline use)
npm run preview      preview the build locally (same path as production: /Sprechprobe/)
```

## How content gets to the phone

The build generates `dist/content/`: `catalog.json` (the list of projects), `projects/<id>.json` (each project's scenes and audio mapping) and `audio/` (the mp3s).
The phone downloads a project's scripts and audio only when you tap Add in the project library (for my lines, only the voice chosen in Settings). After that, it only goes online when you tap Sync.
The app itself is cached for offline use by a service worker, and Sync also checks for a new version.

## Deployment

Pushing to main triggers GitHub Actions, which builds the app and publishes it to GitHub Pages:
https://zhengnetlab.github.io/Sprechprobe/

The build fails if audio for a scene is missing.
The app icon (a sound wave) comes from `scripts/icon.svg`. After editing it, run `node scripts/make-icons.ts` to regenerate the PNGs in public/icons/.
