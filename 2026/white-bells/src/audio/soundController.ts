export class SoundController {
  private audio: HTMLAudioElement;
  private fadeActive = false;
  private fadeStartTime = 0;
  private fadeDuration = 0;
  private fadeFrom = 1.0;
  private fadeTo = 0.0;
  private needsResume = false;
  private targetSeekSeconds = 0;

  constructor(basePath = '.') {
    this.audio = document.createElement('audio');
    const canPlayMp3 =
      typeof this.audio.canPlayType === 'function' &&
      this.audio.canPlayType('audio/mpeg') !== '';
    const fileName = canPlayMp3
      ? 'cyrf_white_bells.mp3'
      : 'cyrf_white_bells.ogg';
    this.audio.src = `${basePath}/se/${fileName}`;
    this.audio.preload = 'auto';
  }

  load(): Promise<void> {
    return new Promise((resolve) => {
      if (this.audio.readyState >= 2) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        this.audio.removeEventListener('canplaythrough', done);
        this.audio.removeEventListener('loadeddata', done);
        this.audio.removeEventListener('error', done);
        resolve();
      };
      this.audio.addEventListener('canplaythrough', done);
      this.audio.addEventListener('loadeddata', done);
      this.audio.addEventListener('error', done);
      this.audio.load();
      setTimeout(done, 4000);
    });
  }

  play(seekSeconds = 0): void {
    this.audio.muted = false;
    this.audio.volume = 1.0;
    this.targetSeekSeconds = seekSeconds;
    if (seekSeconds > 0) {
      try {
        this.audio.currentTime = seekSeconds;
      } catch {
        // Ignore seek errors if metadata isn't ready
      }
    }
    const playPromise = this.audio.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          this.needsResume = false;
        })
        .catch((err) => {
          console.warn('Audio playback was blocked, will retry on tap:', err);
          this.needsResume = true;
        });
    }
  }

  resumeIfNeeded(): void {
    if (!this.needsResume) return;
    this.play(this.targetSeekSeconds);
  }

  startFadeOut(
    startAnimTime: number,
    durationFrames: number,
    fromVol = 1.0,
    toVol = 0.0
  ): void {
    this.fadeActive = true;
    this.fadeStartTime = startAnimTime;
    this.fadeDuration = durationFrames;
    this.fadeFrom = fromVol;
    this.fadeTo = toVol;
  }

  update(currentAnimTime: number): void {
    if (!this.fadeActive) return;

    const rate = Math.min(
      1.0,
      Math.max(0.0, (currentAnimTime - this.fadeStartTime) / this.fadeDuration)
    );
    const vol = this.fadeFrom + (this.fadeTo - this.fadeFrom) * rate;
    this.audio.volume = Math.min(1.0, Math.max(0.0, vol));

    if (rate >= 1.0) {
      this.fadeActive = false;
      if (this.fadeTo <= 0.0) {
        this.audio.pause();
      }
    }
  }
}
