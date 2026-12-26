import { computed, Injectable, signal, inject } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { Episode } from '../models/podcast.model';
import { PersistenceService } from './persistence.service';
import { StorageService } from './storage.service';

/** Why a download failed, as far as anyone can tell. */
export type DownloadFailure = 'offline' | 'storage' | 'unavailable' | 'no-worker' | 'unknown';

export class DownloadError extends Error {
  constructor(readonly reason: DownloadFailure) {
    super(`download failed: ${reason}`);
  }
}

function isQuotaError(err: unknown): boolean {
  return (err as DOMException | null)?.name === 'QuotaExceededError';
}

const ANSWER_TIMEOUT_MS = 5000;
const PLAYABLE_TIMEOUT_MS = 15000;

/** The worker sends a sign of life every 5 seconds while it downloads. */
const WATCHDOG_TICK_MS = 10000;
const MAX_SILENT_TICKS = 3;

/**
 * `registerWhenStable:30000` gives Angular until 30s to register, so a wait
 * longer than this is a worker that will never arrive, not a slow one.
 */
const SW_READY_TIMEOUT_MS = 45000;

@Injectable({ providedIn: 'root' })
export class DownloadService {
  private persistence = inject(PersistenceService);
  private storage = inject(StorageService);
  /** Absent only where the app never provided a worker at all, tests included. */
  private swUpdate = inject(SwUpdate, { optional: true });

  progress = signal<Record<string, number>>({});
  downloadedEpisodes = signal<Episode[]>([]);

  private swReady: Promise<ServiceWorker | null>;
  /** Resolves once the stored list has been read. Never rejects. */
  readonly loaded: Promise<void>;

  constructor() {
    this.swReady = this.resolveSW();
    this.loaded = this.init().catch(err => console.warn('Could not read the downloads:', err));
    void this.loaded.then(() => this.reconcile());
  }

  private async init(): Promise<void> {
    this.downloadedEpisodes.set(await this.persistence.getDownloadedEpisodes());
  }

  /** Follows the carry-over to stable episode IDs. */
  async applyIdMap(map: Map<string, string>): Promise<void> {
    if (map.size === 0) return;
    await this.loaded;
    this.downloadedEpisodes.update(list => {
      const renamed = list.map(e => ({ ...e, id: map.get(e.id) ?? e.id }));
      // The same audio stored under two old IDs is one record now.
      return renamed.filter((e, i) => renamed.findIndex(other => other.id === e.id) === i);
    });
  }

  /**
   * Episode bytes live in the service worker's cache while the metadata rows
   * live in IndexedDB, and nothing keeps the two in step. An evicted cache
   * leaves rows pointing at audio that is gone, so the UI offers an offline
   * play that fails. Drop those orphans at startup.
   *
   * Only the SW can answer what is actually cached, and only a real answer is
   * safe to act on: with no SW `listDownloadedUrls()` returns an empty list,
   * which is indistinguishable from "every download was evicted".
   */
  private async reconcile(): Promise<void> {
    // Waiting for the worker can take a while, and the list may change in the
    // meantime. Judge only what was there at the start, as it is at the end.
    const atStart = new Set(this.downloadedEpisodes().map(e => e.audioUrl));
    if (atStart.size === 0) return;
    if (!(await this.getSW())) return;

    const urls = await this.listDownloadedUrls().catch(() => null);
    if (!urls) return;

    const cached = new Set(urls);
    const isOrphan = (e: Episode) => atStart.has(e.audioUrl) && !cached.has(e.audioUrl);
    const orphans = this.downloadedEpisodes().filter(isOrphan);
    if (orphans.length === 0) return;

    this.downloadedEpisodes.update(list => list.filter(e => !isOrphan(e)));
    await Promise.all(orphans.map(e => this.persistence.deleteDownloadMeta(e.id)));
  }

  /** Resolves `null` rather than hanging when the SW never answers. */
  private withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
    return Promise.race([p, new Promise<null>(resolve => setTimeout(() => resolve(null), ms))]);
  }

  /**
   * `provideServiceWorker` in app.config.ts owns registration now, so this only
   * waits for the worker to come up. Both guards matter: `ready` never settles
   * when nothing was ever registered, which is exactly the case in dev, where
   * the worker is deliberately off.
   */
  private async resolveSW(): Promise<ServiceWorker | null> {
    if (!this.swUpdate?.isEnabled) return null;
    try {
      const reg = await this.withTimeout(navigator.serviceWorker.ready, SW_READY_TIMEOUT_MS);
      return reg?.active ?? null;
    } catch {
      return null;
    }
  }

  private async getSW(): Promise<ServiceWorker | null> {
    const sw = await this.swReady;
    if (sw) return sw;
    if (!this.swUpdate?.isEnabled) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg?.active ?? null;
  }

  private downloadedUrls = computed(() => new Set(this.downloadedEpisodes().map(e => e.audioUrl)));

  isDownloaded(episode: Episode): boolean {
    return this.downloadedUrls().has(episode.audioUrl);
  }

  /** The episode the queue plays after this one: the one directly below it. */
  nextAfter(episode: Episode): Episode | null {
    const list = this.downloadedEpisodes();
    const index = list.findIndex(e => e.id === episode.id);
    return index < 0 ? null : list[index + 1] ?? null;
  }

  /** Moves a queue entry. On a storage failure the old order comes back. */
  async move(from: number, to: number): Promise<void> {
    const before = this.downloadedEpisodes();
    const list = [...before];
    list.splice(to, 0, ...list.splice(from, 1));
    this.downloadedEpisodes.set(list);
    try {
      await this.persistence.putDownloadOrder(list.map(e => e.id));
    } catch (err) {
      this.downloadedEpisodes.set(before);
      throw err;
    }
  }

  /**
   * Stores the episode's audio and puts it at the top of the queue, but only
   * once the stored audio has proved playable: many hosts do not let the app
   * read the response, so an error page looks just like an episode until
   * something tries to play it. Rejects with a `DownloadError`.
   */
  async download(episode: Episode): Promise<void> {
    if (this.isDownloaded(episode) || this.progress()[episode.id] !== undefined) return;
    this.setProgress(episode.id, 0);
    try {
      const sw = await this.getSW();
      if (!sw) throw new DownloadError('no-worker');
      // Downloads are the heaviest thing this app stores, so make sure the
      // origin is durable before filling it up.
      void this.storage.claimPersistence();

      try {
        await this.store(sw, episode);
        if (!(await this.isPlayable(episode.audioUrl))) throw new DownloadError('unavailable');
        await this.addMeta(episode);
      } catch (err) {
        await this.ask(sw, { type: 'DELETE', url: episode.audioUrl }).catch(() => undefined);
        throw err;
      }
    } catch (err) {
      this.clearProgress(episode.id);
      throw err instanceof DownloadError ? err : new DownloadError(isQuotaError(err) ? 'storage' : 'unknown');
    }
    this.setProgress(episode.id, 100);
    setTimeout(() => this.clearProgress(episode.id), 2000);
  }

  /** Has the worker fetch the audio into its cache. */
  private store(sw: ServiceWorker, episode: Episode): Promise<void> {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      let silentTicks = 0;
      // The browser may stop a worker in the middle of a long download, and
      // then nobody answers any more. Ticks rather than one deadline: after
      // the phone wakes up, waiting messages get their turn before the next.
      const watchdog = setInterval(() => {
        if (++silentTicks > MAX_SILENT_TICKS) settle(() => reject(new DownloadError('unknown')));
      }, WATCHDOG_TICK_MS);
      const settle = (done: () => void) => {
        clearInterval(watchdog);
        channel.port1.close();
        done();
      };

      channel.port1.onmessage = ({ data }) => {
        silentTicks = 0;
        if (data.type === 'progress') this.setProgress(episode.id, data.pct);
        else if (data.type === 'done') settle(resolve);
        else if (data.type === 'error') settle(() => reject(new DownloadError(data.reason)));
      };
      sw.postMessage({ type: 'DOWNLOAD', url: episode.audioUrl }, [channel.port2]);
    });
  }

  /** Loads the stored copy the way the player would. */
  private isPlayable(url: string): Promise<boolean> {
    return new Promise(resolve => {
      const audio = new Audio();
      const finish = (playable: boolean) => {
        clearTimeout(timer);
        audio.onloadedmetadata = audio.onerror = null;
        audio.removeAttribute('src');
        audio.load();
        resolve(playable);
      };
      const timer = setTimeout(() => finish(false), PLAYABLE_TIMEOUT_MS);
      audio.onloadedmetadata = () => finish(true);
      audio.onerror = () => finish(false);
      audio.preload = 'metadata';
      audio.src = url;
    });
  }

  async deleteDownload(episode: Episode): Promise<void> {
    const sw = await this.getSW();
    if (sw) await this.ask(sw, { type: 'DELETE', url: episode.audioUrl });
    await this.removeMeta(episode.id);
  }

  async listDownloadedUrls(): Promise<string[]> {
    const sw = await this.getSW();
    if (!sw) return [];
    return (await this.ask<{ urls?: string[] }>(sw, { type: 'LIST_CACHED' })).urls ?? [];
  }

  /** One question, one answer. Rejects when the worker stays silent. */
  private ask<T>(sw: ServiceWorker, message: { type: string; url?: string }): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => reject(new Error('the worker did not answer')), ANSWER_TIMEOUT_MS);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        channel.port1.close();
        if (data.type === 'error') reject(new Error(data.reason));
        else resolve(data);
      };
      sw.postMessage(message, [channel.port2]);
    });
  }

  private setProgress(id: string, value: number): void {
    this.progress.update(p => ({ ...p, [id]: value }));
  }

  private clearProgress(id: string): void {
    this.progress.update(p => {
      const next = { ...p };
      delete next[id];
      return next;
    });
  }

  private async addMeta(episode: Episode): Promise<void> {
    await this.persistence.putDownloadMeta(episode);
    this.downloadedEpisodes.update(current => [episode, ...current]);
  }

  private async removeMeta(episodeId: string): Promise<void> {
    this.downloadedEpisodes.update(list => list.filter(e => e.id !== episodeId));
    await this.persistence.deleteDownloadMeta(episodeId);
  }
}
