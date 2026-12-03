// Listen to all the downloaded scenes in their project order.
import { lineAudio } from '../audio.ts';
import { button, h } from '../dom.ts';
import * as player from '../player.ts';
import type { ProjectData } from '../project.ts';
import type { Settings } from '../settings.ts';
import { pageShell } from './page.ts';

type Playback = 'idle' | 'playing' | 'paused' | 'failed';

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
      if (!clip) return pageShell('项目电台', onBack, h('p', 'empty', '项目音频不完整，请同步项目。'));
      tracks.push({ url: clip.url, sceneIndex });
    }
    tracks.push({ url: gapUrl, sceneIndex });
  }
  const urls = tracks.map((track) => track.url);
  if (!urls.length) return pageShell('项目电台', onBack, h('p', 'empty', '还没有场景'));

  let sceneIndex = 0;
  let playback: Playback = 'idle';
  let run = 0;
  const title = h('p', 'radio-scene');
  const position = h('p', 'radio-position');
  const current = h('div', 'radio-current', title, position);
  current.setAttribute('aria-live', 'polite');
  current.setAttribute('aria-atomic', 'true');
  const status = h('p', 'radio-status');
  status.setAttribute('role', 'status');
  const toggle = button('播放', 'btn btn-primary', togglePlayback);
  const previous = button('上一场', 'btn', () => move(-1));
  const next = button('下一场', 'btn', () => move(1));
  previous.disabled = next.disabled = scenes.length < 2;

  function showScene(index: number): void {
    sceneIndex = index;
    title.textContent = scenes[index].title;
    position.textContent = `${index + 1} / ${scenes.length} · 循环播放`;
  }

  function showPlayback(state: Playback): void {
    playback = state;
    toggle.textContent = { idle: '播放', playing: '暂停', paused: '继续播放', failed: '重试' }[state];
    status.textContent = state === 'failed' ? '播放失败。可以重试，或同步补全音频。' : '';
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
    '项目电台',
    onBack,
    h('section', 'radio-player',
      h('h1', 'radio-project', project.title),
      current,
      h('div', 'radio-controls', previous, toggle, next),
      status,
    ),
  );
}
