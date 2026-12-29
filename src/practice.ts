// Practice page: one scene = one voice chat (spec §4).
//
// Flow of a scene (bottom bar per phase, §4.3):
//   other-speaking  the other side's message arrived and is playing
//   my-turn         [Hold to speak] [Skip to answer]
//   recorded        [Hold to rerecord] [Show answer]   a new recording replaces my bubble
//   answer-shown    [Continue]
//   rating          [Again] [Hard] [Good]               → next scene, recordings cleared
//
// Shadowing (opts.shadowing set) uses the same chat without ratings:
//   my-line / repeated  my line is shown and played; [Hold to repeat] [Replay or Compare] [Next]
//   scene-end           [Learned it] [Next scene]
//
// Hold to talk: press and hold records, release sends, slide up cancels (§4.4).
// Which scene comes next is decided by the FSRS scheduler (scheduler.ts), or
// by the project order when shadowing (shadowing.ts).
import type { Line, OtherLine, Scene } from './scene.ts';
import { lineText, sceneLanguage } from './scene.ts';
import type { ProjectData } from './project.ts';
import { lineAudio } from './audio.ts';
import * as player from './player.ts';
import * as recorder from './recorder.ts';
import { onPress } from './press.ts';
import type { Settings } from './settings.ts';
import type { SceneRating, Scheduler } from './scheduler.ts';
import type { Shadowing } from './shadowing.ts';
import { button, contentText, h, sceneHeading } from './dom.ts';
import { icon, iconButton } from './icons.ts';
import { contentLang, localized, msg, setLabel, setText, t, titleOf, uiLanguage } from './i18n.ts';
import type { LocalizedText } from './i18n.ts';

type Phase = 'other-speaking' | 'my-turn' | 'recorded' | 'answer-shown' | 'rating' | 'my-line' | 'repeated' | 'scene-end';

export interface PracticeOptions {
  project: ProjectData;
  scheduler: Scheduler;
  /** Set to shadow the scenes in order instead of practising them. */
  shadowing: Shadowing | null;
  settings: Settings;
  onOpenSettings: () => void;
  /** The scene list, or the learned scenes when shadowing. */
  onOpenScenes: () => void;
  onBack: () => void;
}

export interface PracticeView {
  /** Call when the page is shown again: updates the count, goes on where it paused, or looks for work if done. */
  refresh(): void;
  /** Call when another page covers the practice page: stops sound and recording. */
  pause(): void;
  /** Call before throwing the view away (other project, or project updated). */
  destroy(): void;
}

export function mountPractice(root: HTMLElement, opts: PracticeOptions): PracticeView {
  const { settings, scheduler, shadowing, project } = opts;
  let scene!: Scene;
  /** False on the done screen. */
  let inScene = false;
  let lineIdx = 0;
  let phase: Phase = 'my-turn';
  /** Bumped on every scene start so callbacks from an old scene do nothing. */
  let sceneToken = 0;
  /** Object URLs of my recordings for the current scene, by line index. */
  const recordings = new Map<number, string>();
  /** My recording bubble per line index, so a re-recording replaces it. */
  const recordingBubbles = new Map<number, HTMLElement>();
  /** The sample answer shown last. */
  let sample: { play: () => Promise<player.PlayResult>; compare: () => Promise<player.PlayResult> };
  /** Another page covers this one: nothing may start playing. */
  let covered = false;
  /** The other side's line ended while covered; refresh() goes on from there. */
  let advanceLater = false;
  /** Set once the microphone is refused or missing; the talk button is then disabled. */
  let micProblem: LocalizedText | null = null;

  // --- Layout --------------------------------------------------------------
  const remainingEl = h('div', 'top-remaining');
  const top = h(
    'header',
    'top top-practice',
    iconButton('back', msg('library'), opts.onBack),
    h('div', 'top-project', () => titleOf(project)),
    remainingEl,
    shadowing
      ? iconButton('learned', msg('learned'), opts.onOpenScenes)
      : iconButton('list', msg('scenes'), opts.onOpenScenes),
    iconButton('settings', msg('settings'), opts.onOpenSettings),
  );
  const chat = h('main', 'chat');
  const bar = h('footer', 'bar');
  // Floating panel above the bar while recording.
  const recIcon = h('span', 'rec-dot');
  const recTime = h('span', 'rec-time', '0:00');
  const recHint = h('div', 'rec-hint');
  const recPanel = h('div', 'rec-panel', h('div', 'rec-row', recIcon, recTime), recHint);
  recPanel.hidden = true;
  root.replaceChildren(h('div', 'practice', top, chat, recPanel, bar));

  // --- Messages ------------------------------------------------------------
  function scrollToEnd(): void {
    requestAnimationFrame(() => chat.scrollTo({
      top: chat.scrollHeight,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    }));
  }

  function addHint(text: LocalizedText, lang?: LocalizedText): void {
    const hint = h('div', 'system-hint', text);
    if (lang) setLabel(hint, 'lang', lang);
    chat.append(hint);
    scrollToEnd();
  }

  /** Audio URL for a line, looked up when needed so a voice change applies at once. */
  function urlOf(i: number): string | undefined {
    return lineAudio(project, scene.id, i, settings.myVoice)?.url;
  }

  /**
   * Makes a bubble playable. `play(urls)` plays and marks the bubble while it
   * sounds; `toggle(urls)` stops it instead if this bubble is already playing.
   */
  function playable(el: HTMLElement): {
    play: (urls: (string | undefined)[]) => Promise<player.PlayResult>;
    toggle: (urls: (string | undefined)[]) => Promise<player.PlayResult>;
  } {
    let playing = false;
    let run = 0; // so a stopped earlier run can't clear the mark of a newer one
    el.tabIndex = 0;
    el.setAttribute('role', 'button');
    el.setAttribute('aria-pressed', 'false');
    const control = el.querySelector('.voice-control');
    const play = async (urls: (string | undefined)[]): Promise<player.PlayResult> => {
      const valid = urls.filter((u): u is string => Boolean(u));
      if (valid.length === 0) return 'failed';
      const myRun = ++run;
      const result = player.play(valid);
      el.classList.add('playing');
      el.setAttribute('aria-pressed', 'true');
      control?.replaceChildren(icon('pause'));
      playing = true;
      void result.then(() => {
        if (myRun !== run) return;
        playing = false;
        el.classList.remove('playing');
        el.setAttribute('aria-pressed', 'false');
        control?.replaceChildren(icon('play'));
      });
      return result;
    };
    const toggle = (urls: (string | undefined)[]): Promise<player.PlayResult> => {
      if (!playing) return play(urls);
      player.stop();
      return Promise.resolve('stopped');
    };
    return { play, toggle };
  }

  /** "3″" like a voice message; "–" when the line has no audio yet. */
  function lengthLabel(duration: number | undefined): string {
    return duration === undefined ? '–' : `${Math.max(1, Math.round(duration))}″`;
  }

  function voiceBody(duration: number | undefined, width?: number): HTMLElement {
    const wave = h('span', 'voice-wave', h('i'), h('i'), h('i'), h('i'), h('i'));
    wave.setAttribute('aria-hidden', 'true');
    const body = h(
      'div',
      'voice-body',
      h('span', 'voice-control', icon('play')),
      wave,
      h('span', 'voice-len', lengthLabel(duration)),
    );
    if (width !== undefined) body.style.width = `${width}px`;
    return body;
  }

  function addOther(i: number, line: OtherLine): () => Promise<player.PlayResult> {
    const audio = lineAudio(project, scene.id, i, settings.myVoice);
    const duration = audio?.duration;
    const body = voiceBody(duration, 92 + Math.min(duration ?? 2, 12) * 8);
    const transcript = h('div', 'transcript', lineText(line));
    transcript.lang = sceneLanguage(scene);
    transcript.hidden = true;
    const bubble = h('div', 'bubble bubble-other', body);
    const speaker = line.speaker;
    setLabel(bubble, 'aria-label', speaker ? msg('playSpeaker', { speaker }) : msg('playOther'));
    const { play, toggle } = playable(bubble);
    onPress(bubble, {
      tap: () => void toggle([urlOf(i)]),
      // Long press: show / hide the German text (§4.2).
      longPress: () => {
        transcript.hidden = !transcript.hidden;
        if (!transcript.hidden) scrollToEnd();
      },
    });
    chat.append(h('div', 'msg msg-other', h('div', 'message-speaker', speaker ?? msg('other')), bubble, transcript));
    scrollToEnd();
    return () => play([urlOf(i)]);
  }

  /** Adds the standard-answer bubble and makes it the current sample. */
  function addAnswer(i: number, line: Line): void {
    const audio = lineAudio(project, scene.id, i, settings.myVoice);
    const text = h('div', 'answer-text', lineText(line));
    text.lang = sceneLanguage(scene);
    const bubble = h(
      'div',
      'bubble bubble-answer',
      h('span', 'answer-tag', msg(shadowing ? 'sampleToRepeat' : 'sampleAnswer')),
      text,
      h('div', 'answer-foot', voiceBody(audio?.duration)),
    );
    const { play, toggle } = playable(bubble);
    const compare = () => play([recordings.get(i), urlOf(i)]);
    onPress(bubble, {
      tap: () => void toggle([urlOf(i)]),
      // Long press: compare — my recording first, then the standard audio (§4.2).
      longPress: () => void compare(),
    });
    chat.append(h('div', 'msg msg-me', bubble));
    scrollToEnd();
    sample = { play: () => play([urlOf(i)]), compare };
  }

  /** Shows my recording for line i; a new one replaces the previous bubble. */
  function setRecording(i: number, rec: recorder.Recording): void {
    const old = recordings.get(i);
    if (old) URL.revokeObjectURL(old);
    recordings.set(i, rec.url);
    const bubble = h(
      'div',
      'bubble bubble-mine',
      h('span', 'recording-label', msg('myRecording')),
      voiceBody(rec.duration),
    );
    const { toggle } = playable(bubble);
    onPress(bubble, { tap: () => void toggle([recordings.get(i)]), longPress: () => undefined });
    const row = h('div', 'msg msg-me', bubble);
    const previous = recordingBubbles.get(i);
    if (previous) previous.replaceWith(row);
    else chat.append(row);
    recordingBubbles.set(i, row);
    scrollToEnd();
  }

  // --- Hold to talk --------------------------------------------------------
  const CANCEL_DISTANCE_PX = 60;
  const MAX_SECONDS = 30;

  function showRecPanel(state: 'starting' | 'recording' | 'cancel' | 'short'): void {
    recPanel.hidden = false;
    recPanel.dataset.state = state;
    setText(recHint, msg(({
      starting: 'microphoneStarting',
      recording: 'recording',
      cancel: 'recordingCancel',
      short: 'recordingShort',
    } as const)[state]));
  }

  function hideRecPanel(): void {
    recPanel.hidden = true;
  }

  function showMicProblem(err: unknown): void {
    const kind = err instanceof recorder.RecorderError ? err.kind : 'failed';
    micProblem = msg(({
      unsupported: 'microphoneUnsupported',
      denied: 'microphoneDenied',
      failed: 'microphoneFailed',
    } as const)[kind]);
    addHint(micProblem);
    setPhase(phase);
  }

  function talkButton(label: LocalizedText): HTMLButtonElement {
    const btn = h('button', 'btn btn-talk', icon('mic'), label);
    btn.type = 'button';
    if (micProblem) {
      btn.disabled = true;
      return btn;
    }
    let pressing = false;
    let started = false;
    let cancelArmed = false;
    let startY = 0;
    let ticker: number | undefined;

    const finish = async (cancelled: boolean): Promise<void> => {
      pressing = false;
      clearInterval(ticker);
      btn.classList.remove('recording');
      if (!started) return hideRecPanel(); // released before the mic was ready
      started = false;
      if (cancelled) {
        recorder.cancel();
        return hideRecPanel();
      }
      const token = sceneToken;
      const i = lineIdx;
      const rec = await recorder.stop();
      if (token !== sceneToken) {
        if (rec) URL.revokeObjectURL(rec.url);
        return hideRecPanel();
      }
      if (!rec) {
        showRecPanel('short');
        window.setTimeout(hideRecPanel, 1200);
        return;
      }
      hideRecPanel();
      setRecording(i, rec);
      setPhase(shadowing ? 'repeated' : 'recorded');
    };

    btn.addEventListener('pointerdown', async (e) => {
      if (e.button !== 0 || pressing) return;
      e.preventDefault();
      try {
        btn.setPointerCapture(e.pointerId); // keep getting moves after the finger leaves the button
      } catch {
        // Pointer already gone; the press still works without capture.
      }
      pressing = true;
      started = false;
      cancelArmed = false;
      startY = e.clientY;
      player.stop(); // §4.4: recording stops any playing audio
      btn.classList.add('recording');
      showRecPanel('starting');
      const token = sceneToken;
      try {
        await recorder.start();
      } catch (err) {
        pressing = false;
        btn.classList.remove('recording');
        hideRecPanel();
        showMicProblem(err);
        return;
      }
      if (!pressing || token !== sceneToken) {
        recorder.cancel(); // let go while the mic was opening
        return;
      }
      started = true;
      showRecPanel(cancelArmed ? 'cancel' : 'recording');
      ticker = window.setInterval(() => {
        const s = recorder.elapsed();
        recTime.textContent = `0:${String(Math.floor(s)).padStart(2, '0')}`;
        if (s >= MAX_SECONDS) void finish(false);
      }, 200);
      recTime.textContent = '0:00';
    });
    btn.addEventListener('pointermove', (e) => {
      if (!pressing) return;
      const armed = startY - e.clientY > CANCEL_DISTANCE_PX;
      if (armed !== cancelArmed) {
        cancelArmed = armed;
        if (started) showRecPanel(armed ? 'cancel' : 'recording');
      }
    });
    btn.addEventListener('pointerup', () => {
      if (pressing) void finish(cancelArmed);
    });
    btn.addEventListener('pointercancel', () => {
      if (pressing) void finish(true);
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    return btn;
  }

  // --- Bottom bar ----------------------------------------------------------
  function setPhase(next: Phase): void {
    phase = next;
    let content: HTMLElement[];
    switch (phase) {
      case 'other-speaking':
        content = [h('div', 'bar-note', icon('waveform'), msg('otherSpeaking'))];
        break;
      case 'my-turn':
        content = [talkButton(msg('holdToTalk')), button(msg('skipToAnswer'), 'btn btn-small', showAnswer)];
        break;
      case 'recorded':
        content = [talkButton(msg('holdToRetry')), button(msg('showAnswer'), 'btn btn-primary', showAnswer)];
        break;
      case 'answer-shown':
        content = [button(msg('continue'), 'btn btn-primary btn-wide', advance)];
        break;
      case 'my-line':
      case 'repeated': {
        const repeated = phase === 'repeated';
        content = [
          talkButton(msg(repeated ? 'holdToRetry' : 'holdToRepeat')),
          button(msg(repeated ? 'compare' : 'replay'), 'btn btn-small', () => void (repeated ? sample.compare() : sample.play())),
          button(msg('nextLine'), 'btn btn-primary btn-small', nextLine),
        ];
        break;
      }
      case 'scene-end':
        content = [
          button(msg('markLearned'), 'btn btn-wide', () => void finishScene(true)),
          button(msg('nextScene'), 'btn btn-primary btn-wide', () => void finishScene(false)),
        ];
        break;
      case 'rating':
        content = [
          button(msg('again'), 'btn btn-again', () => rate('again')),
          button(msg('hard'), 'btn btn-hard', () => rate('hard')),
          button(msg('good'), 'btn btn-good', () => rate('good')),
        ];
        break;
    }
    bar.dataset.phase = phase;
    bar.replaceChildren(...content);
  }

  // --- Flow ----------------------------------------------------------------
  function advance(): void {
    if (lineIdx >= scene.lines.length) return setPhase(shadowing ? 'scene-end' : 'rating');
    const i = lineIdx;
    const line = scene.lines[i];
    if (line.role === 'other') {
      lineIdx++;
      const play = addOther(i, line);
      setPhase('other-speaking');
      const token = sceneToken;
      const proceed = (): void => {
        if (token !== sceneToken || phase !== 'other-speaking') return;
        if (covered) advanceLater = true;
        else advance();
      };
      if (shadowing || settings.autoPlayOther) void play().then(proceed);
      else proceed();
    } else {
      if (line.hint_zh) addHint(localized(line.hint_zh, line.hint_en), contentLang(line.hint_en));
      if (shadowing) {
        addAnswer(i, line);
        setPhase('my-line');
        void sample.play();
      } else {
        setPhase('my-turn');
      }
    }
  }

  /** Shadowing: on from my line. */
  function nextLine(): void {
    player.stop();
    lineIdx++;
    advance();
  }

  function showAnswer(): void {
    const i = lineIdx;
    addAnswer(i, scene.lines[i]);
    lineIdx++;
    setPhase(lineIdx >= scene.lines.length ? 'rating' : 'answer-shown');
    if (settings.autoPlayAnswer) void sample.play();
  }

  async function rate(rating: SceneRating): Promise<void> {
    if (!inScene) return;
    for (const b of bar.querySelectorAll('button')) b.disabled = true;
    try {
      await scheduler.rate(scene, rating);
    } catch (e) {
      console.error(e);
      alert(t('ratingFailed'));
    }
    startScene();
  }

  async function finishScene(learned: boolean): Promise<void> {
    if (!inScene || !shadowing) return;
    for (const b of bar.querySelectorAll('button')) b.disabled = true;
    try {
      await shadowing.finish(scene, learned);
    } catch (e) {
      console.error(e);
      alert(t('shadowingSaveFailed'));
    }
    startScene();
  }

  function clearRecordings(): void {
    recorder.cancel();
    hideRecPanel();
    for (const url of recordings.values()) URL.revokeObjectURL(url);
    recordings.clear();
    recordingBubbles.clear();
  }

  function updateRemaining(): void {
    if (shadowing) setText(remainingEl, `${project.scenes.indexOf(scene) + 1} / ${project.scenes.length}`);
    else setText(remainingEl, msg('remaining', { count: scheduler.remaining() }));
  }

  /** Starts the next scheduled scene, or shows the done screen. */
  function startScene(): void {
    sceneToken++;
    player.stop();
    clearRecordings();
    advanceLater = false;
    const next = shadowing ? shadowing.current() : scheduler.next();
    inScene = next !== null;
    if (!next) return showDone();
    scene = next;
    lineIdx = 0;
    updateRemaining();
    const context = contentText('p', 'practice-context', scene.context_zh, scene.context_en);
    chat.replaceChildren(h(
      'div',
      'practice-scene',
      h('p', 'practice-meta', msg(shadowing ? 'shadowing' : 'practice')),
      sceneHeading(scene.title, scene.title_en),
      context,
    ));
    if (!scheduler.persistent) addHint(msg('storageUnavailable'));
    advance();
  }

  function showDone(): void {
    sceneToken++;
    player.stop();
    clearRecordings();
    setText(remainingEl, msg('remaining', { count: 0 }));
    if (scheduler.sceneCount === 0) {
      chat.replaceChildren(h('div', 'done', h('div', 'done-title', msg('noScenes')), h('div', 'done-sub', msg('noScenesSync'))));
      bar.replaceChildren(button(msg('backToLibrary'), 'btn btn-wide', opts.onBack));
      return;
    }
    if (shadowing) {
      setText(remainingEl, '');
      chat.replaceChildren(
        h('div', 'done', h('div', 'done-title', () => t('allLearned', { title: titleOf(project) })), h('div', 'done-sub', msg('allLearnedHint'))),
      );
      bar.dataset.phase = 'done';
      bar.replaceChildren(
        button(msg('backToLibrary'), 'btn btn-wide', opts.onBack),
        button(msg('learned'), 'btn btn-primary btn-wide', opts.onOpenScenes),
      );
      return;
    }
    const later = scheduler.laterToday();
    const earliest = later.earliest;
    const sub = earliest
      ? () => t('laterToday', { count: later.count, time: earliest.toLocaleTimeString(uiLanguage(), { hour: '2-digit', minute: '2-digit' }) })
      : msg('comeBackTomorrow');
    chat.replaceChildren(
      h('div', 'done', h('div', 'done-title', () => t('projectComplete', { title: titleOf(project) })), h('div', 'done-sub', sub)),
    );
    bar.dataset.phase = 'done';
    bar.replaceChildren(
      ...(earliest ? [button(msg('refresh'), 'btn btn-primary', startScene)] : []),
      button(msg('backToLibrary'), earliest ? 'btn' : 'btn btn-primary btn-wide', opts.onBack),
    );
  }

  startScene();

  return {
    destroy() {
      sceneToken++; // late callbacks from this view do nothing
      player.stop();
      clearRecordings();
    },
    pause() {
      covered = true;
      player.stop();
      if (recorder.isRecording()) recorder.cancel();
      hideRecPanel();
      // Re-render the bar so a half-finished hold doesn't stay pressed.
      if (inScene) setPhase(phase);
    },
    refresh() {
      covered = false;
      if (!inScene) return startScene();
      updateRemaining();
      if (advanceLater) {
        advanceLater = false;
        advance();
      }
    },
  };
}
