// Generates TTS audio for every line in every project (spec §7).
//
//   npm run audio          generate missing mp3s and rewrite audio/manifest.json
//                          (and private/audio/manifest.json for private/projects/)
//   npm run audio:prune    same, then delete mp3s no line uses any more
//   npm run audio -- --dry-run   only report what would be generated
//
// Each file is named by a hash of model + voice + text (after the fixes in
// scripts/pronunciation.json), so editing a line or its pronunciation, or
// changing its voice produces a new file automatically. Voices are set in
// scripts/voices.json: "me" has one voice per variant (male / female; the
// app setting picks one, so my lines get a file for each), "speakers" maps
// speaker names, and "other_default" covers any speaker not listed there.
// The API key is read from ELEVEN_API_KEY in .env and never printed.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Line } from '../src/scene.ts';
import { loadProjects } from './lib/projects.ts';
import { spoken } from './lib/pronunciation.ts';
import type { AudioManifest, LineAudio, ManifestLine, MyVoice } from '../src/audio.ts';

interface VoiceConfig {
  model: string;
  output_format: string;
  voices: Record<string, string>;
  me: Record<MyVoice, string>;
  other_default: string;
  speakers: Record<string, string>;
}

const root = join(import.meta.dirname, '..');
const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const prune = args.has('--prune');

const config = JSON.parse(readFileSync(join(import.meta.dirname, 'voices.json'), 'utf8')) as VoiceConfig;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

// --- Load and validate all projects ----------------------------------------
const loaded = loadProjects(root);
if (loaded.errors.length > 0) fail(`Validation failed. Fix these before generating audio:\n  - ${loaded.errors.join('\n  - ')}`);
const scenes = loaded.projects.flatMap((p) => p.scenes);
/** Each scene's audio goes next to its project: audio/ or private/audio/. */
const sceneAudioDir = loaded.projects.flatMap((p) => p.scenes.map(() => join(p.base, 'audio')));
const audioDirs = [...new Set([join(root, 'audio'), ...sceneAudioDir])];
for (const dir of audioDirs) mkdirSync(dir, { recursive: true });

// --- Decide voice(s) and file name(s) for every line ----------------------
interface Clip { voice: string; text: string; file: string; dir: string }
/** My lines: one clip per variant. Other lines: a single clip. */
type LinePlan = Clip | Record<MyVoice, Clip>;

const MY_VOICES = Object.keys(config.me) as MyVoice[];

/** `text` is the line as written; TTS gets it with scripts/pronunciation.json applied. */
function clip(voice: string, written: string, dir: string): Clip {
  const text = spoken(written);
  const voiceId = config.voices[voice];
  if (!voiceId) fail(`scripts/voices.json has no voice "${voice}"`);
  const hash = createHash('sha256').update(`${config.model}\n${voiceId}\n${text}`).digest('hex').slice(0, 16);
  return { voice, text, file: `${hash}.mp3`, dir };
}

function clipsOf(p: LinePlan): Clip[] {
  return 'file' in p ? [p as Clip] : Object.values(p);
}

const unmapped = new Set<string>();
const plan: LinePlan[][] = scenes.map((scene, i) =>
  scene.lines.map((line: Line): LinePlan => {
    const dir = sceneAudioDir[i];
    if (line.role === 'me') {
      return Object.fromEntries(MY_VOICES.map((v) => [v, clip(config.me[v], line.de, dir)])) as Record<MyVoice, Clip>;
    }
    if (line.speaker && !config.speakers[line.speaker]) unmapped.add(line.speaker);
    return clip((line.speaker && config.speakers[line.speaker]) || config.other_default, line.de, dir);
  }),
);
if (unmapped.size > 0) {
  console.warn(`Note: these speakers have no voice in voices.json, so they use the default ${config.other_default}: ${[...unmapped].join(', ')}`);
}

const allClips = plan.flat().flatMap(clipsOf);
// A clip already generated in the other audio folder (the same line used in a
// public and a private project) is copied rather than paid for again.
const todo = new Map<string, Clip>();
for (const c of allClips) {
  const target = join(c.dir, c.file);
  if (existsSync(target)) continue;
  const elsewhere = audioDirs.map((d) => join(d, c.file)).find((f) => existsSync(f));
  if (elsewhere && !dryRun) copyFileSync(elsewhere, target);
  else if (!elsewhere) todo.set(target, c);
}

if (dryRun) {
  const chars = [...todo.values()].reduce((n, t) => n + t.text.length, 0);
  console.log(`${todo.size} audio files to generate, about ${chars} characters`);
  for (const [file, t] of todo) console.log(`  ${file}  [${t.voice}] ${t.text}`);
  process.exit(0);
}

// --- Generate missing files -----------------------------------------------
async function synthesize(voice: string, text: string): Promise<Buffer> {
  const key = process.env.ELEVEN_API_KEY;
  if (!key) fail('ELEVEN_API_KEY is missing from .env');
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${config.voices[voice]}?output_format=${config.output_format}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: config.model, language_code: 'de' }),
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const body = (await res.text()).slice(0, 300);
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      console.warn(`  ${res.status}, retrying in ${attempt * 2} s`);
      await new Promise((r) => setTimeout(r, attempt * 2000));
      continue;
    }
    fail(`ElevenLabs returned ${res.status}: ${body}`);
  }
}

if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
let done = 0;
for (const [target, { voice, text, file }] of todo) {
  writeFileSync(target, await synthesize(voice, text));
  console.log(`  [${++done}/${todo.size}] ${file}  [${voice}] ${text}`);
}

// --- Durations and manifest -----------------------------------------------
// Duration of a constant-bitrate mp3: skip the ID3v2 tag, then bytes / (bitrate / 8).
function mp3Duration(buf: Buffer): number {
  let offset = 0;
  if (buf.subarray(0, 3).toString('latin1') === 'ID3') {
    offset = 10 + (((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f));
  }
  const kbps = Number(config.output_format.split('_')[2]);
  if (!kbps) fail(`Can't read a bitrate from output_format "${config.output_format}"`);
  return Math.round(((buf.length - offset) * 8) / (kbps * 1000) * 10) / 10;
}

function audioOf({ file, dir }: Clip): LineAudio {
  return { file, duration: mp3Duration(readFileSync(join(dir, file))) };
}

// One manifest per audio folder, listing only the scenes whose audio is there.
const manifests = new Map<string, AudioManifest>(audioDirs.map((d) => [d, {}]));
scenes.forEach((scene, i) => {
  manifests.get(sceneAudioDir[i])![scene.id] = plan[i].map((p): ManifestLine =>
    'file' in p
      ? audioOf(p as Clip)
      : (Object.fromEntries(MY_VOICES.map((v) => [v, audioOf(p[v])])) as Record<MyVoice, LineAudio>),
  );
});
for (const [dir, manifest] of manifests) writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// --- Optional cleanup -----------------------------------------------------
const used = new Set(allClips.map((c) => join(c.dir, c.file)));
const orphans = audioDirs.flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.mp3')).map((f) => join(d, f))).filter((f) => !used.has(f));
if (prune) {
  for (const f of orphans) unlinkSync(f);
  if (orphans.length > 0) console.log(`Deleted ${orphans.length} unused audio files`);
} else if (orphans.length > 0) {
  console.log(`${orphans.length} audio files are no longer used. Run npm run audio:prune to delete them`);
}

console.log(`Done: ${todo.size} new, ${used.size} audio files in total, manifest updated`);
