import { inject, Injectable, InjectionToken } from '@angular/core';
import { openDB, IDBPDatabase, IDBPTransaction } from 'idb';
import { audioUrlId, Podcast, Episode } from '../models/podcast.model';

/** Overridden in tests, so that they never touch each other's data. */
export const DB_NAME = new InjectionToken<string>('DB_NAME', { factory: () => 'pod-db' });

/**
 * 3: `migrations` store, home list discarded once (stable episode identity).
 *
 * An older build cannot open a newer database, so never go back: fix forward.
 */
const DB_VERSION = 3;

/** What the carry-over needs to know about a loaded episode. */
export interface CarryOverEpisode {
  id: string;
  audioUrl: string;
  /** The index its old, position-based ID was built from. */
  legacyIndex: number;
}

/**
 * Old episode ID to new one, per kind of record. The two can disagree: an old
 * ID names a position, and a download may have been stored when another episode
 * held that position.
 */
export interface CarryOverMaps {
  /** Saved positions and completion marks, matched by position. */
  positions: Map<string, string>;
  /** Download records, matched by audio URL. */
  downloads: Map<string, string>;
}

interface ProgressEntry {
  episodeId: string;
  currentTime: number;
  updatedAt: number;
}

interface CompletedEntry {
  episodeId: string;
  completedAt: number;
}

export interface FeedCacheRecord {
  id: string;
  entries: { episode: Record<string, unknown>; podcastArtworkUrl: string }[];
  cachedAt: string;
  subsKey: string;
}

@Injectable({ providedIn: 'root' })
export class PersistenceService {
  private db: Promise<IDBPDatabase>;

  constructor() {
    this.db = openDB(inject(DB_NAME), DB_VERSION, {
      async upgrade(db, oldVersion, _newVersion, tx) {
        if (!db.objectStoreNames.contains('subscriptions')) {
          db.createObjectStore('subscriptions', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('progress')) {
          db.createObjectStore('progress', { keyPath: 'episodeId' });
        }
        if (!db.objectStoreNames.contains('completed')) {
          db.createObjectStore('completed', { keyPath: 'episodeId' });
        }
        if (!db.objectStoreNames.contains('downloads')) {
          db.createObjectStore('downloads', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('feed-cache')) {
          db.createObjectStore('feed-cache', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('migrations')) {
          db.createObjectStore('migrations', { keyPath: 'podcastId' });
        }
        // The stored home list embeds position-based episode IDs.
        if (oldVersion > 0 && oldVersion < 3) {
          await tx.objectStore('feed-cache').clear();
        }
      },
    });
  }

  // ── Subscriptions ──

  async getSubscriptions(): Promise<Podcast[]> {
    return (await this.db).getAll('subscriptions');
  }

  async putSubscription(podcast: Podcast): Promise<void> {
    await (await this.db).put('subscriptions', podcast);
  }

  async deleteSubscription(podcastId: string): Promise<void> {
    await (await this.db).delete('subscriptions', podcastId);
  }

  async replaceAllSubscriptions(podcasts: Podcast[]): Promise<void> {
    const db = await this.db;
    const tx = db.transaction('subscriptions', 'readwrite');
    await tx.store.clear();
    for (const p of podcasts) {
      await tx.store.put(p);
    }
    await tx.done;
  }

  // ── Playback progress ──

  async getProgress(episodeId: string): Promise<number> {
    const entry: ProgressEntry | undefined = await (await this.db).get('progress', episodeId);
    return entry?.currentTime ?? 0;
  }

  async getAllProgress(): Promise<Record<string, number>> {
    const entries: ProgressEntry[] = await (await this.db).getAll('progress');
    const result: Record<string, number> = {};
    for (const e of entries) {
      result[e.episodeId] = e.currentTime;
    }
    return result;
  }

  async putProgress(episodeId: string, currentTime: number): Promise<void> {
    const entry: ProgressEntry = { episodeId, currentTime, updatedAt: Date.now() };
    await (await this.db).put('progress', entry);
  }

  async deleteProgress(episodeId: string): Promise<void> {
    await (await this.db).delete('progress', episodeId);
  }

  async replaceAllProgress(progress: Record<string, number>): Promise<void> {
    const db = await this.db;
    const tx = db.transaction('progress', 'readwrite');
    await tx.store.clear();
    const now = Date.now();
    for (const [episodeId, currentTime] of Object.entries(progress)) {
      await tx.store.put({ episodeId, currentTime, updatedAt: now } satisfies ProgressEntry);
    }
    await tx.done;
  }

  // ── Completed episodes ──

  async getCompletedIds(): Promise<string[]> {
    const entries: CompletedEntry[] = await (await this.db).getAll('completed');
    return entries.map(e => e.episodeId);
  }

  async putCompleted(episodeId: string): Promise<void> {
    const entry: CompletedEntry = { episodeId, completedAt: Date.now() };
    await (await this.db).put('completed', entry);
  }

  async replaceAllCompleted(ids: string[]): Promise<void> {
    const db = await this.db;
    const tx = db.transaction('completed', 'readwrite');
    await tx.store.clear();
    const now = Date.now();
    for (const episodeId of ids) {
      await tx.store.put({ episodeId, completedAt: now } satisfies CompletedEntry);
    }
    await tx.done;
  }

  // ── Download metadata ──

  async getDownloadedEpisodes(): Promise<Episode[]> {
    return (await this.db).getAll('downloads');
  }

  async putDownloadMeta(episode: Episode): Promise<void> {
    await (await this.db).put('downloads', episode);
  }

  async deleteDownloadMeta(episodeId: string): Promise<void> {
    await (await this.db).delete('downloads', episodeId);
  }

  // ── Carry-over to stable episode IDs ──

  /**
   * Moves a podcast's records from position-based IDs (`<podcastId>-<n>`) to
   * the stable IDs of `episodes`, once per podcast. Resolves `null` when that
   * has already happened. All or nothing: a failure leaves no marker, so the
   * next load tries again.
   */
  async carryOver(podcastId: string, episodes: CarryOverEpisode[]): Promise<CarryOverMaps | null> {
    const db = await this.db;
    const tx = db.transaction(['progress', 'completed', 'downloads', 'migrations'], 'readwrite');
    try {
      const maps = await this.carryOverIn(tx, podcastId, episodes);
      await tx.done;
      return maps;
    } catch (err) {
      tx.done.catch(() => undefined); // reported through `err`
      try {
        tx.abort();
      } catch { /* already aborted */ }
      throw err;
    }
  }

  private async carryOverIn(
    tx: IDBPTransaction<unknown, string[], 'readwrite'>,
    podcastId: string,
    episodes: CarryOverEpisode[],
  ): Promise<CarryOverMaps | null> {
    if (await tx.objectStore('migrations').get(podcastId)) return null;

    const prefix = `${podcastId}-`;
    const isOldId = (id: string) => id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length));
    const byPosition = new Map(episodes.map(e => [`${prefix}${e.legacyIndex}`, e.id]));
    const byUrl = new Map(episodes.map(e => [e.audioUrl, e.id]));
    const maps: CarryOverMaps = { positions: new Map(), downloads: new Map() };

    for (const name of ['progress', 'completed'] as const) {
      const store = tx.objectStore(name);
      for (const record of await store.getAll() as { episodeId: string }[]) {
        if (!isOldId(record.episodeId)) continue;
        await store.delete(record.episodeId);
        const id = byPosition.get(record.episodeId);
        if (!id) continue;
        maps.positions.set(record.episodeId, id);
        // A record under the new ID is newer than anything carried over.
        if (!(await store.get(id))) await store.put({ ...record, episodeId: id });
      }
    }

    const downloads = tx.objectStore('downloads');
    for (const record of await downloads.getAll() as Episode[]) {
      if (record.podcastId !== podcastId || !isOldId(record.id)) continue;
      const id = byUrl.get(record.audioUrl) ?? audioUrlId(podcastId, record.audioUrl);
      maps.downloads.set(record.id, id);
      await downloads.delete(record.id);
      await downloads.put({ ...record, id });
    }

    await tx.objectStore('migrations').put({ podcastId, migratedAt: Date.now() });
    return maps;
  }

  // ── Feed cache ──

  async getFeedCache(id: string): Promise<FeedCacheRecord | undefined> {
    return (await this.db).get('feed-cache', id);
  }

  async putFeedCache(record: FeedCacheRecord): Promise<void> {
    await (await this.db).put('feed-cache', record);
  }

  async clearFeedCache(): Promise<void> {
    await (await this.db).clear('feed-cache');
  }
}
