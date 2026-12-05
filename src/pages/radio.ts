// Listen to all the downloaded scenes in their project order.
import { lineAudio } from '../audio.ts';
import { button, h, sceneHeading } from '../dom.ts';
import { icon } from '../icons.ts';
import * as player from '../player.ts';
import type { ProjectData } from '../project.ts';
import type { Settings } from '../settings.ts';
import { pageShell } from './page.ts';
import { msg, setText, titleOf } from '../i18n.ts';

type Playback = 'idle' | 'playing' | 'paused' | 'failed';
const playbackLabel = { idle: 'play', playing: 'pause', paused: 'resume', failed: 'retry' } as const;

const cueUrl = `${import.meta.env.BASE_URL}radio/scene-cue.mp3`;
const gapUrl = `${import.meta.env.BASE_URL}radio/scene-gap.mp3`;

export function radioPage(project: ProjectData, settings: Settings, onBack: () => void): HTMLElement {
  const { scenes } = project;
  const tracks: { url: string; sceneIndex: number }[] = [];
  const sceneStarts: number[] = [];
  for (const [sceneIndex, scene] of scenes.entries()) {
    sceneStarts.push(tracks.length);
    tracks.push({ url: cueUrl, sceneIndex });
    for (const lineIndex of scene.lines.keys()) {
      const clip = lineAudio(project, scene.id, lineIndex, settings.myVoice);
      if (!clip) return pageShell(msg('radio'), onBack, h('p', 'empty', msg('audioIncomplete')));
      tracks.push({ url: clip.url, sceneIndex });
    }
    tracks.push({ url: gapUrl, sceneIndex });
  }
  const urls = tracks.map((track) => track.url);
  if (!urls.length) return pageShell(msg('radio'), onBack, h('p', 'empty', msg('noScenes')));

  let sceneIndex = 0;
  let playback: Playback = 'idle';
  let run = 0;
  const title = h('div', 'radio-scene');
  const position = h('strong', 'radio-number');
  const total = h('span', 'radio-total', ` / ${String(scenes.length).padStart(2, '0')}`);
  const current = h(
    'div',
    'radio-current',
    h('p', 'radio-project', () => titleOf(project)),
    title,
    h(
      'div',
      'radio-track',
      h('p', 'radio-position', position, total),
      h('span', 'radio-repeat', icon('repeat'), msg('loop')),
    ),
  );
  current.setAttribute('aria-live', 'polite');
  current.setAttribute('aria-atomic', 'true');
  const status = h('p', 'radio-status');
  status.setAttribute('role', 'status');
  const toggle = button(msg('play'), 'btn btn-primary', togglePlayback);
  const previous = button(msg('previousScene'), 'btn', () => move(-1));
  const next = button(msg('nextScene'), 'btn', () => move(1));
  previous.disabled = next.disabled = scenes.length < 2;

  function showScene(index: number): void {
    sceneIndex = index;
    title.replaceChildren(sceneHeading(scenes[index].title, scenes[index].title_en));
    position.textContent = String(index + 1).padStart(2, '0');
  }

  function showPlayback(state: Playback): void {
    playback = state;
    setText(toggle, msg(playbackLabel[state]));
    setText(status, state === 'failed' ? msg('playbackFailed') : '');
  }

  function start(): void {
    const token = ++run;
    showPlayback('playing');
    void player.play(urls, {
      startAt: sceneStarts[sceneIndex],
      loop: true,
      onTrack(index) {
        const nextScene = tracks[index].sceneIndex;
        if (nextScene !== sceneIndex) showScene(nextScene);
      },
    }).then((result) => {
      if (token === run) showPlayback(result === 'failed' ? 'failed' : 'idle');
    });
  }

  function togglePlayback(): void {
    if (playback === 'playing') {
      player.pause();
      showPlayback('paused');
    } else if (playback === 'paused') {
      player.resume();
      showPlayback('playing');
    } else {
      start();
    }
  }

  function move(delta: number): void {
    showScene((sceneIndex + delta + scenes.length) % scenes.length);
    if (playback === 'playing') start();
    else {
      run++;
      player.stop();
      showPlayback('idle');
    }
  }

  showScene(0);
  return pageShell(
    msg('radio'),
    onBack,
    h('section', 'radio-player',
      current,
      h('div', 'radio-controls', previous, toggle, next),
      status,
    ),
  );
}
