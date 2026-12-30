import { Injectable, signal, computed, effect, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastService } from 'omm-ui';
import { isPositionId } from '../models/episode-id';
import { Episode, PlayerState } from '../models/podcast.model';
import { DownloadService } from './download.service';
import { LibraryService } from './library.service';

@Injectable({ providedIn: 'root' })
export class PlayerService {
  private audio = new Audio();
  private downloadService = inject(DownloadService);
  private libraryService = inject(LibraryService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);
  private lastSavedTime = 0;
  /** The episode whose source is loaded into `audio`. Differs from
   *  `episode()` while a new episode's source is being fetched; events from
   *  the old source in that window must not touch the new episode. */
  private audioEpisodeId: string | null = null;

  episode = signal<Episode | null>(null);
  isPlaying = signal(false);
  currentTime = signal(0);
  duration = signal(0);
  playbackRate = signal(1);
  loading = signal(false);

  state = computed<PlayerState>(() => ({
    episode: this.episode(),
    isPlaying: this.isPlaying(),
    currentTime: this.currentTime(),
    duration: this.duration(),
    playbackRate: this.playbackRate(),
    loading: this.loading(),
  }));

  /** Selectable playback speeds, in the order the rate control shows them. */
  static readonly RATES: readonly number[] = [1, 1.25, 1.5, 1.75, 2];

  /** How far through the episode we are, 0-100. Both the mini bar and the
   *  full player render a progress track from this. */
  progressPct = computed(() => {
    const total = this.duration();
    return total ? (this.currentTime() / total) * 100 : 0;
  });

  constructor() {
    this.audio.addEventListener('timeupdate', () => {
      if (!this.isCurrentSource()) return;
      const t = this.audio.currentTime;
      this.currentTime.set(t);
      // Save progress every 5 seconds
      if (t - this.lastSavedTime >= 5) {
        this.lastSavedTime = t;
        const ep = this.episode();
        if (ep) {
          this.libraryService.saveProgress(ep.id, t);
        }
      }
    });
    this.audio.addEventListener('durationchange', () => {
      if (!this.isCurrentSource()) return;
      this.duration.set(this.audio.duration || 0);
    });
    this.audio.addEventListener('ended', () => {
      this.isPlaying.set(false);
      const ep = this.episode();
      if (ep) {
        this.libraryService.markCompleted(ep.id);
      }
    });
    this.audio.addEventListener('playing', () => {
      this.isPlaying.set(true);
      this.loading.set(false);
    });
    this.audio.addEventListener('waiting', () => {
      this.loading.set(true);
    });
    this.audio.addEventListener('canplay', () => {
      this.loading.set(false);
    });
    this.audio.addEventListener('error', () => {
      this.loading.set(false);
      this.isPlaying.set(false);
      // stop() clears the source, which also raises 'error'; only a failure
      // while an episode is loaded is worth telling the user about.
      if (this.episode() && this.audio.error) {
        this.showPlaybackError();
      }
    });

    // Register media session
    this.setupMediaSession();

    effect(() => {
      const ep = this.episode();
      if (ep) {
        this.updateMediaSessionMetadata(ep);
      }
    });

    // A download started before its podcast's ids were migrated: follow the
    // rename, or its position would go on being saved under the old id.
    effect(() => {
      const ep = this.episode();
      if (!ep || this.loading() || !isPositionId(ep.podcastId, ep.id)) return;
      const renamed = this.downloadService.downloadedEpisodes()
        .find(e => e.podcastId === ep.podcastId && e.audioUrl === ep.audioUrl && e.id !== ep.id);
      if (!renamed || this.audioEpisodeId !== ep.id) return;
      this.audioEpisodeId = renamed.id;
      this.episode.set({ ...ep, id: renamed.id });
    });
  }

  /** How far through any episode the listener is, 0-1: live for the loaded
   *  episode, from the saved position for all others. */
  listenedRatio(episode: Episode): number {
    if (!episode.duration) return 0;
    const position =
      this.episode()?.id === episode.id
        ? this.currentTime()
        : (this.libraryService.progress()[episode.id] ?? 0);
    return Math.min(position / episode.duration, 1);
  }

  /** Seconds left in an episode the listener has started; 0 when it is
   *  unstarted, completed or of unknown length. */
  timeLeft(episode: Episode): number {
    const ratio = this.listenedRatio(episode);
    if (ratio === 0 || this.libraryService.isCompleted(episode.id)) return 0;
    return episode.duration * (1 - ratio);
  }

  async play(episode: Episode): Promise<void> {
    const current = this.episode();
    if (current?.id === episode.id) {
      await this.togglePlay();
      return;
    }

    if (await this.loadSource(episode)) {
      await this.startPlayback();
    }
  }

  /**
   * Switches to `episode`: stops the old one, resets the position, loads the
   * new source and restores its saved position. Resolves false when another
   * episode was picked while this one was still loading.
   */
  private async loadSource(episode: Episode): Promise<boolean> {
    this.audio.pause();
    this.audioEpisodeId = null;
    this.episode.set(episode);
    this.isPlaying.set(false);
    this.currentTime.set(0);
    this.duration.set(0);
    this.loading.set(true);
    this.lastSavedTime = 0;

    const src = await this.downloadService.getPlaybackUrl(episode);
    // Downloads may play from a blob URL; revoking any other URL does nothing.
    if (this.episode()?.id !== episode.id) {
      URL.revokeObjectURL(src);
      return false;
    }
    URL.revokeObjectURL(this.audio.src);
    this.audio.src = src;
    this.audio.playbackRate = this.playbackRate();
    this.audio.load();
    this.audioEpisodeId = episode.id;

    const savedTime = await this.libraryService.getProgress(episode.id);
    if (this.episode()?.id !== episode.id) return false;
    if (savedTime > 0) {
      this.audio.currentTime = savedTime;
      this.currentTime.set(savedTime);
      this.lastSavedTime = savedTime;
    }
    return true;
  }

  private isCurrentSource(): boolean {
    return this.audioEpisodeId !== null && this.audioEpisodeId === this.episode()?.id;
  }

  async togglePlay(): Promise<void> {
    if (this.isPlaying()) {
      this.audio.pause();
      this.isPlaying.set(false);
    } else {
      await this.startPlayback();
    }
  }

  /**
   * `audio.play()` rejects when playback can't start. AbortError only means a
   * newer load or pause interrupted it, and a source that can't be loaded
   * (NotSupportedError) is already reported by the 'error' listener; anything
   * else gets a toast instead of an unhandled rejection.
   */
  private async startPlayback(): Promise<void> {
    try {
      await this.audio.play();
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name !== 'AbortError' && name !== 'NotSupportedError') {
        this.loading.set(false);
        this.showPlaybackError();
      }
    }
  }

  private showPlaybackError(): void {
    this.toast.toast(this.translate.instant('player.error'), 'error', {
      action: {
        label: this.translate.instant('common.retry'),
        callback: () => {
          const position = this.audio.currentTime;
          this.loading.set(true);
          this.audio.load();
          this.audio.currentTime = position;
          void this.startPlayback();
        },
      },
    });
  }

  seek(seconds: number): void {
    this.audio.currentTime = Math.max(0, Math.min(seconds, this.audio.duration || 0));
  }

  seekRelative(delta: number): void {
    this.seek(this.audio.currentTime + delta);
  }

  stop(): void {
    this.audio.pause();
    URL.revokeObjectURL(this.audio.src);
    this.audio.src = '';
    this.audioEpisodeId = null;
    this.episode.set(null);
    this.isPlaying.set(false);
    this.currentTime.set(0);
    this.duration.set(0);
    this.loading.set(false);
    this.lastSavedTime = 0;
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate.set(rate);
    this.audio.playbackRate = rate;
  }

  /** Step to the next speed, wrapping. Used by the mini bar, which has no
   *  room for a segmented control. */
  cycleRate(): void {
    const rates = PlayerService.RATES;
    const next = rates[(rates.indexOf(this.playbackRate()) + 1) % rates.length];
    this.setPlaybackRate(next);
  }

  /** Seek to a fraction (0-1) of the episode — what a click on a progress
   *  track resolves to. */
  seekToRatio(ratio: number): void {
    this.seek(Math.max(0, Math.min(1, ratio)) * this.duration());
  }

  private setupMediaSession(): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.setActionHandler('play', () => this.togglePlay());
    navigator.mediaSession.setActionHandler('pause', () => this.togglePlay());
    navigator.mediaSession.setActionHandler('seekbackward', () => this.seekRelative(-15));
    navigator.mediaSession.setActionHandler('seekforward', () => this.seekRelative(30));
  }

  private updateMediaSessionMetadata(episode: Episode): void {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: episode.title,
      artist: episode.podcastTitle,
    });
  }
}
