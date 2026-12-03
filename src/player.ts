// The one audio output of the app (spec §4.4: only one sound at a time).
// A single shared <audio> element is reused so iOS keeps it unlocked after
// the first tap.

export type PlayResult = 'ended' | 'stopped' | 'failed';

interface PlaybackOptions {
  startAt?: number;
  loop?: boolean;
  onTrack?: (index: number) => void;
}

const audio = new Audio();
let current: ((result: PlayResult) => void) | null = null;
let paused = false;
let playAttempt = 0;

function playCurrent(): void {
  const finish = current;
  if (!finish || paused) return;
  const attempt = ++playAttempt;
  void audio.play().catch(() => {
    // Pausing, stopping or switching clips can abort a pending play request.
    if (attempt === playAttempt) finish('failed');
  });
}

export function pause(): void {
  paused = true;
  playAttempt++;
  audio.pause();
}

export function resume(): void {
  paused = false;
  playCurrent();
}

/** Stops whatever is playing; its play() promise resolves with 'stopped'. */
export function stop(): void {
  const finish = current;
  if (!finish) return;
  pause();
  finish('stopped');
}

/** Plays the URLs one after another. Resolves when done, stopped or failed. */
export function play(urls: string[], { startAt = 0, loop = false, onTrack }: PlaybackOptions = {}): Promise<PlayResult> {
  stop();
  if (urls.length === 0) return Promise.resolve('ended');
  paused = false;
  return new Promise((resolve) => {
    let i = startAt;
    const finish = (result: PlayResult): void => {
      if (current !== finish) return;
      current = null;
      audio.onended = null;
      audio.onerror = null;
      resolve(result);
    };
    const next = (): void => {
      if (current !== finish) return;
      if (i >= urls.length) {
        if (!loop) return finish('ended');
        i = 0;
      }
      const index = i++;
      audio.src = urls[index];
      onTrack?.(index);
      playCurrent();
    };
    current = finish;
    audio.onended = next;
    audio.onerror = () => finish('failed');
    next();
  });
}
