import { Injectable, signal, computed, effect, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastRef, ToastService } from 'omm-ui';
import { Episode } from '../models/podcast.model';
import { DownloadService } from './download.service';
import { LibraryService } from './library.service';
import { PersistenceService } from './persistence.service';

const RATE_KEY = 'playback-rate';
const SAVE_INTERVAL_S = 5;

@Injectable({ providedIn: 'root' })
export class PlayerService {
  private audio = new Audio();
  private downloads = inject(DownloadService);
  private library = inject(LibraryService);
  private persistence = inject(PersistenceService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);
  private lastSavedTime = 0;
  /** False for a restored episode until it is played: loading its audio at
   *  startup would cost data, and fail with an error when offline. */
  private sourceLoaded = false;
  private errorToast: ToastRef | null = null;

  /** Selectable playback speeds, in the order the rate control shows them. */
  static readonly RATES: readonly number[] = [1, 1.25, 1.5, 1.75, 2];

  episode = signal<Episode | null>(null);
  /** Follows the audio element's events, never what the app asked for. */
  isPlaying = signal(false);
  currentTime = signal(0);
  duration = signal(0);
  playbackRate = signal(storedRate());
  loading = signal(false);
  /** Set once the last episode is restored, or there was none. */
  ready = signal(false);

  /** How far through the episode we are, 0-100. Both the mini bar and the
   *  full player render a progress track from this. */
  progressPct = computed(() => {
    const total = this.duration();
    return total ? (this.currentTime() / total) * 100 : 0;
  });

  /** How far the listener got in any episode, 0-1. */
  listenedRatio(episode: Episode): number {
    const current = this.episode()?.id === episode.id;
    const total = (current && this.duration()) || episode.duration;
    if (!total) return 0;
    return Math.min((current ? this.currentTime() : this.library.position(episode.id)) / total, 1);
  }

  constructor() {
    this.applyRate();
    this.listenToAudio();
    this.setupMediaSession();

    // The phone can end a background app without another word.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.savePosition();
    });
    window.addEventListener('pagehide', () => this.savePosition());

    effect(() => this.updateMediaSession(this.episode(), this.isPlaying()));

    void this.restore();
  }

  /** Plays the episode, or toggles play/pause when it is the current one. */
  async play(episode: Episode): Promise<void> {
    if (this.episode()?.id === episode.id) return this.togglePlay();
    if (await this.loadEpisode(episode)) await this.start();
  }

  /** Makes the episode current, paused at its saved position. Resolves false
   *  when another one was picked before the saved positions were known. */
  async loadEpisode(episode: Episode): Promise<boolean> {
    if (this.episode()?.id === episode.id) return true;
    if (!this.library.ready()) {
      const before = this.episode();
      await this.library.loaded;
      if (this.episode() !== before) return false;
    }
    this.savePosition();
    this.audio.pause();
    this.isPlaying.set(false);
    this.makeCurrent(episode);
    this.loadSource();
    return true;
  }

  async togglePlay(): Promise<void> {
    if (this.isPlaying()) this.audio.pause();
    else await this.start();
  }

  /** `position` is clamped to the episode. */
  seek(position: number): void {
    if (!this.episode()) return;
    const target = Math.max(0, Math.min(position, this.duration() || Infinity));
    this.currentTime.set(target);
    if (this.sourceLoaded) this.audio.currentTime = target;
    this.savePosition();
  }

  seekRelative(delta: number): void {
    this.seek((this.sourceLoaded ? this.audio.currentTime : this.currentTime()) + delta);
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate.set(rate);
    localStorage.setItem(RATE_KEY, String(rate));
    this.applyRate();
  }

  /**
   * Marks the episode as played by hand: the same as playing it to its end,
   * except that nothing else starts. Rejects when that could not be stored.
   */
  async markPlayed(episode: Episode): Promise<void> {
    if (this.episode()?.id === episode.id) this.close();
    await this.finish(episode);
  }

  /** Follows the carry-over to stable episode IDs. Only a download can be
   *  current under an old ID; everything else comes from a loaded feed. */
  applyIdMap(map: Map<string, string>): void {
    const episode = this.episode();
    const id = episode && map.get(episode.id);
    if (!episode || !id) return;
    this.episode.set({ ...episode, id });
    this.lastSavedTime = NaN; // nothing is saved under the new ID yet
    this.savePosition();
    this.rememberEpisode();
  }

  // ── Audio ──

  private listenToAudio(): void {
    const on = (type: string, handler: () => void) =>
      this.audio.addEventListener(type, () => {
        // A closed player has no source, but its last events may still arrive.
        if (this.episode()) handler();
      });

    on('play', () => this.isPlaying.set(true));
    on('playing', () => {
      this.isPlaying.set(true);
      this.loading.set(false);
    });
    on('pause', () => {
      // At the end of an episode 'pause' comes right before 'ended', which
      // decides what happens next. Until then nothing has paused.
      if (this.audio.ended) return;
      this.isPlaying.set(false);
      this.savePosition();
    });
    on('ended', () => this.onEnded());
    on('timeupdate', () => {
      this.currentTime.set(this.audio.currentTime);
      if (Math.abs(this.audio.currentTime - this.lastSavedTime) >= SAVE_INTERVAL_S) this.savePosition();
    });
    on('durationchange', () => {
      const duration = this.audio.duration;
      if (!Number.isFinite(duration) || duration <= 0) return;
      this.duration.set(duration);
      this.rememberEpisode();
    });
    on('waiting', () => this.loading.set(true));
    on('canplay', () => this.loading.set(false));
    on('error', () => {
      if (this.audio.error) this.onPlaybackFailed();
    });
  }

  /**
   * An episode in the downloads is followed by the one below it. Everything up
   * to `play()` is synchronous and on the same audio element: in a locked phone
   * the browser may refuse a start that is not part of the running playback.
   */
  private onEnded(): void {
    const ended = this.episode()!;
    const next = this.downloads.nextAfter(ended);
    if (next) {
      this.makeCurrent(next);
      this.loadSource();
      void this.start();
    } else {
      this.close();
    }
    this.finish(ended).catch(() =>
      this.toast.toast(this.translate.instant('player.finish.failed', { title: ended.title }), 'error'),
    );
  }

  private async finish(episode: Episode): Promise<void> {
    await this.library.markCompleted(episode.id);
    if (this.downloads.isDownloaded(episode)) await this.downloads.deleteDownload(episode);
  }

  /** Sets the state only; `loadSource()` or `start()` bring in the audio. */
  private makeCurrent(episode: Episode, duration = episode.duration): void {
    this.errorToast?.dismiss();
    const position = this.library.position(episode.id);
    this.episode.set(episode);
    this.currentTime.set(position);
    this.duration.set(duration || 0);
    this.loading.set(false);
    this.lastSavedTime = position;
    this.sourceLoaded = false;
    this.rememberEpisode();
  }

  /** (Re)loads the current episode's audio at the current position. */
  private loadSource(): void {
    const position = this.currentTime();
    this.loading.set(true);
    this.sourceLoaded = true;
    this.audio.src = this.episode()!.audioUrl;
    this.audio.load();
    this.audio.currentTime = position;
  }

  /** `audio.play()` rejects with AbortError when a newer load or a pause
   *  interrupted it, which is no failure. */
  private async start(): Promise<void> {
    if (!this.episode()) return;
    this.errorToast?.dismiss();
    // A failed source stays failed, however often it is played.
    if (!this.sourceLoaded || this.audio.error) this.loadSource();
    try {
      await this.audio.play();
    } catch (err) {
      if ((err as DOMException)?.name !== 'AbortError') this.onPlaybackFailed();
    }
  }

  /** The episode stays current, paused at its position. */
  private onPlaybackFailed(): void {
    this.audio.pause();
    this.loading.set(false);
    this.isPlaying.set(false);
    this.errorToast?.dismiss();
    this.errorToast = this.toast.toast(this.translate.instant('player.error'), 'error', {
      action: { label: this.translate.instant('common.retry'), callback: () => void this.start() },
    });
  }

  private close(): void {
    this.errorToast?.dismiss();
    this.episode.set(null);
    this.isPlaying.set(false);
    this.currentTime.set(0);
    this.duration.set(0);
    this.loading.set(false);
    this.lastSavedTime = 0;
    this.sourceLoaded = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    // Worst case the episode comes back once more after a restart.
    this.persistence.deleteLastEpisode().catch(() => undefined);
  }

  private applyRate(): void {
    // Loading a source resets the speed to the default one, so set both.
    this.audio.defaultPlaybackRate = this.playbackRate();
    this.audio.playbackRate = this.playbackRate();
  }

  // ── Position and last episode ──

  private savePosition(): void {
    const episode = this.episode();
    if (!episode) return;
    // After a failure the element's own time is no longer the listener's.
    if (this.sourceLoaded && !this.audio.error) this.currentTime.set(this.audio.currentTime);
    const position = this.currentTime();
    if (position === this.lastSavedTime) return;
    this.lastSavedTime = position;
    // Tried again within seconds; a toast every time would help nobody.
    this.library.saveProgress(episode.id, position).catch(() => undefined);
  }

  private rememberEpisode(): void {
    const episode = this.episode();
    if (!episode) return;
    this.persistence.putLastEpisode({ episode, duration: this.duration() }).catch(() => undefined);
  }

  private async restore(): Promise<void> {
    try {
      const [last] = await Promise.all([this.persistence.getLastEpisode(), this.library.loaded]);
      // The user may have picked something in the meantime.
      if (last && !this.episode()) this.makeCurrent(last.episode, last.duration);
    } catch {
      // Without storage there is nothing to restore.
    } finally {
      this.ready.set(true);
    }
  }

  // ── System media controls ──

  private setupMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', () => void this.start());
    navigator.mediaSession.setActionHandler('pause', () => this.audio.pause());
    navigator.mediaSession.setActionHandler('seekbackward', () => this.seekRelative(-15));
    navigator.mediaSession.setActionHandler('seekforward', () => this.seekRelative(30));
  }

  private updateMediaSession(episode: Episode | null, playing: boolean): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = episode && new MediaMetadata({
      title: episode.title,
      artist: episode.podcastTitle,
    });
    navigator.mediaSession.playbackState = !episode ? 'none' : playing ? 'playing' : 'paused';
  }
}

function storedRate(): number {
  const rate = Number(localStorage.getItem(RATE_KEY));
  return PlayerService.RATES.includes(rate) ? rate : 1;
}
