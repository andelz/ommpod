import { Injectable, signal, inject } from '@angular/core';
import { urlEpisodeId } from '../models/episode-id';
import { Episode } from '../models/podcast.model';
import { PersistenceService } from './persistence.service';
import { StorageService } from './storage.service';

/** Shared with public/sw.js, which serves these copies to <audio>. */
const AUDIO_CACHE = 'pod-audio-v1';

@Injectable({ providedIn: 'root' })
export class DownloadService {
  private persistence = inject(PersistenceService);
  private storage = inject(StorageService);

  /** Percent by episode id, while downloading. Stays 0 to the end where the
   *  audio server hides the size or the bytes from the app. */
  progress = signal<Record<string, number>>({});
  downloadedEpisodes = signal<Episode[]>([]);

  private loaded: Promise<void>;

  constructor() {
    this.loaded = this.init();
  }

  /** Follows episode ids that were renamed in storage. */
  async applyIdMap(map: Map<string, string>): Promise<void> {
    // The initial read may still hold the old ids.
    await this.loaded;
    if (map.size === 0) return;
    this.downloadedEpisodes.update(list => {
      const renamed = list.map(e => ({ ...e, id: map.get(e.id) ?? e.id }));
      return renamed.filter((e, i) => renamed.findIndex(other => other.id === e.id) === i);
    });
  }

  private async init(): Promise<void> {
    const episodes = await this.persistence.getDownloadedEpisodes();
    this.downloadedEpisodes.set(episodes);
    await this.reconcile(episodes);
  }

  /**
   * Episode bytes live in Cache Storage while the metadata rows live in
   * IndexedDB, and nothing keeps the two in step. An evicted cache leaves rows
   * pointing at audio that is gone, so the UI offers an offline play that
   * fails. Drop those orphans at startup, but only when the cache could
   * actually be read: "can't tell" must not look like "everything is gone".
   */
  private async reconcile(episodes: Episode[]): Promise<void> {
    if (episodes.length === 0) return;

    let urls: string[];
    try {
      urls = await this.readCachedUrls();
    } catch {
      return;
    }

    const cached = new Set(urls);
    // The cache lists normalized URLs; feeds may contain spaces or capitals.
    const isStored = (e: Episode) => cached.has(normalizeUrl(e.audioUrl));
    const orphans = episodes.filter(e => !isStored(e));
    if (orphans.length === 0) return;

    this.downloadedEpisodes.set(episodes.filter(isStored));
    await Promise.all(orphans.map(e => this.persistence.deleteDownloadMeta(e.id)));
  }

  /** The active worker, or null where there is none (yet). */
  private async getSW(): Promise<ServiceWorker | null> {
    if (!('serviceWorker' in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return reg?.active ?? null;
  }

  async isDownloaded(episode: Episode): Promise<boolean> {
    const urls = await this.listDownloadedUrls();
    return urls.includes(normalizeUrl(episode.audioUrl));
  }

  /**
   * What to hand to <audio>. A worker in control of the page swaps in the
   * stored copy by itself; without one, a downloaded episode plays from a blob
   * URL, which the caller revokes when it is done with it.
   */
  async getPlaybackUrl(episode: Episode): Promise<string> {
    if (navigator.serviceWorker?.controller) return episode.audioUrl;
    try {
      const stored = await (await caches.open(AUDIO_CACHE)).match(episode.audioUrl);
      // The worker may have stored a response the page is not allowed to read.
      if (stored && stored.type !== 'opaque') return URL.createObjectURL(await stored.blob());
    } catch {
      // No readable cache: stream it.
    }
    return episode.audioUrl;
  }

  /** Stores the episode's audio on the device. Rejects when that fails. */
  async download(episode: Episode): Promise<void> {
    this.setProgress(episode.id, 0);
    // Downloads are the heaviest thing this app stores, so make sure the origin
    // is durable before filling it up.
    void this.storage.claimPersistence();
    try {
      const sw = await this.getSW();
      await (sw ? this.downloadViaSW(sw, episode) : this.downloadInPage(episode));
      await this.addMeta(episode);
    } catch (err) {
      this.clearProgress(episode.id);
      throw err;
    }
    this.setProgress(episode.id, 100);
    setTimeout(() => this.clearProgress(episode.id), 2000);
  }

  /**
   * The same streaming download as in public/sw.js, for when no worker is
   * running. It needs a server that lets the page read the audio: an unreadable
   * copy could only be played through the worker.
   */
  private async downloadInPage(episode: Episode): Promise<void> {
    const response = await fetch(episode.audioUrl, { cache: 'no-store' });
    if (!response.ok || !response.body) throw new Error(`audio server answered ${response.status}`);

    const total = Number(response.headers.get('content-length') ?? '0');
    let received = 0;
    let shown = 0;
    const counter = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      transform: (chunk, controller) => {
        received += chunk.byteLength;
        const pct = total > 0 ? Math.min(99, Math.round((received / total) * 99)) : 0;
        if (pct !== shown) {
          shown = pct;
          this.setProgress(episode.id, pct);
        }
        controller.enqueue(chunk);
      },
    });

    const cache = await caches.open(AUDIO_CACHE);
    // Resolves once the stream has been drained to disk.
    await cache.put(
      episode.audioUrl,
      new Response(response.body.pipeThrough(counter), {
        headers: { 'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg' },
      }),
    );
  }

  private downloadViaSW(sw: ServiceWorker, episode: Episode): Promise<void> {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();

      channel.port1.onmessage = (event) => {
        const msg = event.data;
        if (msg.type === 'progress') {
          this.setProgress(episode.id, msg.pct);
        } else if (msg.type === 'done') {
          resolve();
        } else if (msg.type === 'error') {
          reject(new Error(msg.message));
        }
      };

      sw.postMessage(
        { type: 'DOWNLOAD', id: episode.id, url: episode.audioUrl, title: episode.title },
        [channel.port2]
      );
    });
  }

  async deleteDownload(episode: Episode): Promise<void> {
    if ('caches' in window) {
      await (await caches.open(AUDIO_CACHE)).delete(episode.audioUrl);
    }
    await this.removeMeta(episode.audioUrl);
  }

  async listDownloadedUrls(): Promise<string[]> {
    try {
      return await this.readCachedUrls();
    } catch {
      return [];
    }
  }

  /** Rejects where Cache Storage is unavailable, such as on plain http. */
  private async readCachedUrls(): Promise<string[]> {
    const cache = await caches.open(AUDIO_CACHE);
    return (await cache.keys()).map(request => request.url);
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
    const list = this.downloadedEpisodes();
    if (list.some(e => e.audioUrl === episode.audioUrl)) return;
    // A publisher can swap an episode's audio, and records of podcasts that
    // have not been loaded since the upgrade still carry position-based ids.
    // Two audio files must not share one record.
    const record = list.some(e => e.id === episode.id)
      ? { ...episode, id: urlEpisodeId(episode.podcastId, episode.audioUrl) }
      : episode;
    this.downloadedEpisodes.set([record, ...list]);
    await this.persistence.putDownloadMeta(record);
  }

  /** By audio URL: the id may meanwhile belong to a different episode. */
  private async removeMeta(audioUrl: string): Promise<void> {
    const removed = this.downloadedEpisodes().filter(e => e.audioUrl === audioUrl);
    this.downloadedEpisodes.update(list => list.filter(e => e.audioUrl !== audioUrl));
    await Promise.all(removed.map(e => this.persistence.deleteDownloadMeta(e.id)));
  }
}

function normalizeUrl(url: string): string {
  try {
    return new URL(url, location.href).href;
  } catch {
    return url;
  }
}
