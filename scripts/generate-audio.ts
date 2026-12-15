// Generates TTS audio for every line in every project (spec §7).
//
//   npm run audio          generate missing mp3s and rewrite audio/manifest.json
//                          (and private/audio/manifest.json for private/projects/)
//   npm run audio:prune    same, then delete mp3s no line uses any more
//   npm run audio -- --dry-run          only report what would be generated
//   npm run audio -- --scenes=a,b       only generate the audio of these scene ids
//
// Each file is named by a hash of model + voice (+ style) + text (after the
// fixes in scripts/pronunciation.json for German), so editing a line or its
// pronunciation, or changing its voice produces a new file automatically.
//
// Voices are set per project language: scripts/voices.json for German
// (ElevenLabs) and scripts/voices-en.json for English (Gemini TTS). In each,
// "me" has one voice per variant (male / female; the app setting picks one,
// so my lines get a file for each), "speakers" maps speaker names, and
// "other_default" covers any speaker not listed there. Gemini configs may add
// "styles": a delivery note per speaker name, or "me" for my lines.
//
// API keys are read from .env (ELEVEN_API_KEY, GEMINI_API_KEY) and never
// printed. When a provider says its daily quota is used up, the script stops,
// keeps what it made and writes the manifest for the scenes that are complete:
// run it again the next day to continue.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Mp3Encoder } from '@breezystack/lamejs';
import type { ContentLanguage, Line } from '../src/scene.ts';
import { lineText } from '../src/scene.ts';
import { loadProjects, projectLanguage } from './lib/projects.ts';
import { spoken } from './lib/pronunciation.ts';
import type { AudioManifest, LineAudio, ManifestLine, MyVoice } from '../src/audio.ts';

interface VoiceConfig {
  provider: 'elevenlabs' | 'gemini';
  model: string;
  /** mp3_<sample rate>_<kbps>. For Gemini, the rate must match its PCM output (24000). */
  output_format: string;
  /** Name used in this file → the provider's voice id (for Gemini, its voice name). */
  voices: Record<string, string>;
  me: Record<MyVoice, string>;
  other_default: string;
  speakers: Record<string, string>;
  /** Gemini only: delivery note per speaker name, "me" for my lines. */
  styles?: Record<string, string>;
}

const root = join(import.meta.dirname, '..');
const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const prune = args.has('--prune');
const onlyArg = [...args].find((a) => a.startsWith('--scenes='));
const onlyScenes = onlyArg ? new Set(onlyArg.slice('--scenes='.length).split(',').filter(Boolean)) : undefined;

const configs = new Map<ContentLanguage, VoiceConfig>();
function configFor(language: ContentLanguage): VoiceConfig {
  let c = configs.get(language);
  if (!c) {
    const file = language === 'de' ? 'voices.json' : `voices-${language}.json`;
    const path = join(import.meta.dirname, file);
    if (!existsSync(path)) fail(`scripts/${file} is missing: it sets the voices for "${language}" projects`);
    c = JSON.parse(readFileSync(path, 'utf8')) as VoiceConfig;
    configs.set(language, c);
  }
  return c;
}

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
const sceneLanguages = loaded.projects.flatMap((p) => p.scenes.map(() => projectLanguage(p.meta)));
if (onlyScenes) {
  const known = new Set(scenes.map((s) => s.id));
  const unknown = [...onlyScenes].filter((id) => !known.has(id));
  if (unknown.length > 0) fail(`--scenes: no scene with id ${unknown.join(', ')}`);
}
const audioDirs = [...new Set([join(root, 'audio'), ...sceneAudioDir])];
for (const dir of audioDirs) mkdirSync(dir, { recursive: true });

// --- Decide voice(s) and file name(s) for every line ----------------------
interface Clip { voice: string; text: string; style?: string; file: string; dir: string; config: VoiceConfig; scene: string }
/** My lines: one clip per variant. Other lines: a single clip. */
type LinePlan = Clip | Record<MyVoice, Clip>;

const MY_VOICES: MyVoice[] = ['male', 'female'];

/** `written` is the line as written; German TTS gets it with scripts/pronunciation.json applied. */
function clip(config: VoiceConfig, language: ContentLanguage, voice: string, written: string, style: string | undefined, dir: string, scene: string): Clip {
  const text = language === 'de' ? spoken(written) : written;
  const voiceId = config.voices[voice];
  if (!voiceId) fail(`the ${language} voice config has no voice "${voice}"`);
  // The style only joins the hash when there is one, so existing German files keep their names.
  const key = style ? `${config.model}\n${voiceId}\n${style}\n${text}` : `${config.model}\n${voiceId}\n${text}`;
  const hash = createHash('sha256').update(key).digest('hex').slice(0, 16);
  return { voice, text, style, file: `${hash}.mp3`, dir, config, scene };
}

function clipsOf(p: LinePlan): Clip[] {
  return 'file' in p ? [p as Clip] : Object.values(p);
}

const unmapped = new Set<string>();
const plan: LinePlan[][] = scenes.map((scene, i) => {
  const language = sceneLanguages[i];
  const config = configFor(language);
  const dir = sceneAudioDir[i];
  return scene.lines.map((line: Line): LinePlan => {
    const text = lineText(line);
    if (line.role === 'me') {
      const style = config.styles?.me;
      return Object.fromEntries(MY_VOICES.map((v) => [v, clip(config, language, config.me[v], text, style, dir, scene.id)])) as Record<MyVoice, Clip>;
    }
    if (line.speaker && !config.speakers[line.speaker]) unmapped.add(`${line.speaker} (${language})`);
    const voice = (line.speaker && config.speakers[line.speaker]) || config.other_default;
    const style = line.speaker ? config.styles?.[line.speaker] : undefined;
    return clip(config, language, voice, text, style, dir, scene.id);
  });
});
if (unmapped.size > 0) {
  console.warn(`Note: these speakers have no voice in the voice config, so they use its default voice: ${[...unmapped].join(', ')}`);
}

const allClips = plan.flat().flatMap(clipsOf);
// A clip already generated in the other audio folder (the same line used in a
// public and a private project) is copied rather than paid for again.
const todo = new Map<string, Clip>();
for (const c of allClips) {
  if (onlyScenes && !onlyScenes.has(c.scene)) continue;
  const target = join(c.dir, c.file);
  if (existsSync(target)) continue;
  const elsewhere = audioDirs.map((d) => join(d, c.file)).find((f) => existsSync(f));
  if (elsewhere && !dryRun) copyFileSync(elsewhere, target);
  else if (!elsewhere) todo.set(target, c);
}

if (dryRun) {
  const chars = [...todo.values()].reduce((n, t) => n + t.text.length, 0);
  console.log(`${todo.size} audio files to generate, about ${chars} characters`);
  for (const [file, t] of todo) console.log(`  ${file}  [${t.config.provider} ${t.voice}] ${t.text}`);
  process.exit(0);
}

// --- Generate missing files -----------------------------------------------
/** Thrown when the provider's daily quota is used up: stop and keep what was made. */
class QuotaExhausted extends Error {}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function elevenlabs(config: VoiceConfig, voice: string, text: string): Promise<Buffer> {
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
    if (res.status === 401 && body.includes('quota_exceeded')) throw new QuotaExhausted(body);
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      console.warn(`  ${res.status}, retrying in ${attempt * 2} s`);
      await sleep(attempt * 2000);
      continue;
    }
    fail(`ElevenLabs returned ${res.status}: ${body}`);
  }
}

/** The 16-bit PCM samples of a WAV file (any chunk layout). */
function wavSamples(wav: Buffer): { samples: Int16Array; rate: number; channels: number } {
  if (wav.subarray(0, 4).toString('latin1') !== 'RIFF') fail('Gemini did not return a WAV file');
  let offset = 12;
  let rate = 24000;
  let channels = 1;
  while (offset + 8 <= wav.length) {
    const id = wav.subarray(offset, offset + 4).toString('latin1');
    const size = wav.readUInt32LE(offset + 4);
    if (id === 'fmt ') {
      channels = wav.readUInt16LE(offset + 10);
      rate = wav.readUInt32LE(offset + 12);
      if (wav.readUInt16LE(offset + 22) !== 16) fail('Gemini WAV is not 16-bit PCM');
    } else if (id === 'data') {
      // Gemini may stream an unknown length (0xffffffff): take the rest of the file.
      const data = wav.subarray(offset + 8, Math.min(wav.length, offset + 8 + size));
      const copy = new Int16Array(Math.floor(data.length / 2));
      for (let i = 0; i < copy.length; i++) copy[i] = data.readInt16LE(i * 2);
      return { samples: copy, rate, channels };
    }
    offset += 8 + size + (size % 2);
  }
  fail('Gemini WAV has no data chunk');
}

function toMp3(wav: Buffer, config: VoiceConfig): Buffer {
  const { samples, rate, channels } = wavSamples(wav);
  const [, wantRate, kbps] = config.output_format.split('_').map(Number);
  if (channels !== 1) fail(`Gemini returned ${channels} channels; expected mono`);
  if (rate !== wantRate) fail(`Gemini returned ${rate} Hz but output_format says ${wantRate}; update scripts/voices-en.json`);
  const encoder = new Mp3Encoder(1, rate, kbps);
  const parts: ArrayBufferView[] = [];
  for (let i = 0; i < samples.length; i += 1152 * 10) parts.push(encoder.encodeBuffer(samples.subarray(i, i + 1152 * 10)));
  parts.push(encoder.flush());
  return Buffer.concat(parts.map((p) => Buffer.from(p.buffer as ArrayBuffer, p.byteOffset, p.byteLength)));
}

async function gemini(config: VoiceConfig, voice: string, text: string, style: string | undefined): Promise<Buffer> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) fail('GEMINI_API_KEY is missing from .env');
  const content: Record<string, unknown> = { type: 'text', text };
  if (style) content.annotations = [{ type: 'speech_metadata', style }];
  const body = JSON.stringify({
    model: config.model,
    input: [{ type: 'user_input', content: [content] }],
    response_format: { type: 'audio' },
    generation_config: { speech_config: [{ voice: config.voices[voice] }] },
  });
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body,
    });
    if (res.ok) {
      const json = (await res.json()) as { steps?: { type?: string; content?: { type?: string; data?: string }[] }[] };
      const audio = (json.steps ?? [])
        .filter((s) => s.type === 'model_output')
        .flatMap((s) => s.content ?? [])
        .filter((c) => c.type === 'audio' && c.data)
        .at(-1);
      if (!audio?.data) fail(`Gemini returned no audio: ${JSON.stringify(json).slice(0, 300)}`);
      return toMp3(Buffer.from(audio.data, 'base64'), config);
    }
    const text = await res.text();
    if (res.status === 429) {
      // Per-day quota: stop for today. Per-minute limit: wait as told and retry.
      if (/per.?day|daily/i.test(text) || attempt >= 6) throw new QuotaExhausted(text.slice(0, 300));
      const delay = Number(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(text)?.[1] ?? 20);
      console.warn(`  rate limited, waiting ${Math.ceil(delay)} s`);
      await sleep(Math.ceil(delay) * 1000 + 500);
      continue;
    }
    if (res.status >= 500 && attempt < 4) {
      console.warn(`  ${res.status}, retrying in ${attempt * 2} s`);
      await sleep(attempt * 2000);
      continue;
    }
    fail(`Gemini returned ${res.status}: ${text.slice(0, 300)}`);
  }
}

function synthesize(c: Clip): Promise<Buffer> {
  return c.config.provider === 'gemini' ? gemini(c.config, c.voice, c.text, c.style) : elevenlabs(c.config, c.voice, c.text);
}

if (existsSync(join(root, '.env'))) process.loadEnvFile(join(root, '.env'));
let done = 0;
let stoppedEarly = false;
for (const [target, c] of todo) {
  try {
    writeFileSync(target, await synthesize(c));
  } catch (e) {
    if (!(e instanceof QuotaExhausted)) throw e;
    console.warn(`\nThe ${c.config.provider} quota is used up for now (${done} of ${todo.size} made). Run npm run audio again later to continue.\n  ${e.message}`);
    stoppedEarly = true;
    break;
  }
  console.log(`  [${++done}/${todo.size}] ${c.file}  [${c.voice}] ${c.text}`);
}

// --- Durations and manifest -----------------------------------------------
// Duration of a constant-bitrate mp3: skip the ID3v2 tag, then bytes / (bitrate / 8).
function mp3Duration(buf: Buffer, config: VoiceConfig): number {
  let offset = 0;
  if (buf.subarray(0, 3).toString('latin1') === 'ID3') {
    offset = 10 + (((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f));
  }
  const kbps = Number(config.output_format.split('_')[2]);
  if (!kbps) fail(`Can't read a bitrate from output_format "${config.output_format}"`);
  return Math.round(((buf.length - offset) * 8) / (kbps * 1000) * 10) / 10;
}

function audioOf({ file, dir, config }: Clip): LineAudio {
  return { file, duration: mp3Duration(readFileSync(join(dir, file)), config) };
}

// One manifest per audio folder, listing only the scenes whose audio is all there.
const manifests = new Map<string, AudioManifest>(audioDirs.map((d) => [d, {}]));
const incomplete: string[] = [];
scenes.forEach((scene, i) => {
  if (!plan[i].flatMap(clipsOf).every((c) => existsSync(join(c.dir, c.file)))) {
    incomplete.push(scene.id);
    return;
  }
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

if (incomplete.length > 0) console.log(`${incomplete.length} scenes still have no complete audio: ${incomplete.join(', ')}`);
console.log(`${stoppedEarly ? 'Stopped' : 'Done'}: ${done} new, ${used.size} audio files in use, manifest updated`);
