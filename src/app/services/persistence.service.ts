import { inject, Injectable, InjectionToken } from '@angular/core';
import { openDB, IDBPDatabase } from 'idb';
import { isPositionId, urlEpisodeId } from '../models/episode-id';
import { Podcast, Episode } from '../models/podcast.model';

/** Replaced in tests, so that they don't share a database. */
export const DB_NAME = new InjectionToken<string>('DB_NAME', {
  providedIn: 'root',
  factory: () => 'pod-db',
});
/** Builds that know a lower version cannot open the database any more. */
const DB_VERSION = 3;

interface ProgressEntry {
  episodeId: string;
  currentTime: number;
  updatedAt: number;
}

interface CompletedEntry {
  episodeId: string;
  completedAt: number;
}

/** An episode's stable id, with the feed position its id was built from before. */
export interface FeedPosition {
  id: string;
  audioUrl: string;
  legacyIndex: number;
}

/**
 * Old to new episode ids. Downloads have their own map: they are matched by
 * audio URL, so the same old id can stand for a different episode there.
 */
export interface EpisodeIdMaps {
  state: Map<string, string>;
  downloads: Map<string, string>;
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
      upgrade(db, oldVersion, _newVersion, tx) {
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
        // The stored home list embeds position-based episode ids.
        if (oldVersion < 3) {
          void tx.objectStore('feed-cache').clear();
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

  // ── Episode id migration ──

  /**
   * Moves a podcast's records from position-based to stable episode ids, in one
   * transaction and only once: repeating it after the next release would attach
   * them to the wrong episodes. Returns what was renamed.
   */
  async migrateEpisodeIds(podcastId: string, episodes: FeedPosition[]): Promise<EpisodeIdMaps> {
    const maps: EpisodeIdMaps = { state: new Map(), downloads: new Map() };
    const tx = (await this.db).transaction(['progress', 'completed', 'downloads', 'migrations'], 'readwrite');
    try {
      if (await tx.objectStore('migrations').get(podcastId)) {
        await tx.done;
        return maps;
      }

      const idByPosition = new Map(episodes.map(e => [`${podcastId}-${e.legacyIndex}`, e.id]));
      for (const name of ['progress', 'completed'] as const) {
        const store = tx.objectStore(name);
        const keys = (await store.getAllKeys()) as string[];
        for (const oldId of keys.filter(key => isPositionId(podcastId, key))) {
          const newId = idByPosition.get(oldId);
          // A record already stored under the stable id is the newer one.
          if (newId && !keys.includes(newId)) {
            await store.put({ ...(await store.get(oldId)), episodeId: newId });
            maps.state.set(oldId, newId);
          }
          await store.delete(oldId);
        }
      }

      const downloads = tx.objectStore('downloads');
      for (const record of (await downloads.getAll()) as Episode[]) {
        if (record.podcastId !== podcastId) continue;
        const newId =
          episodes.find(e => e.audioUrl === record.audioUrl)?.id ??
          (isPositionId(podcastId, record.id) ? urlEpisodeId(podcastId, record.audioUrl) : record.id);
        if (newId === record.id) continue;
        await downloads.delete(record.id);
        await downloads.put({ ...record, id: newId });
        maps.downloads.set(record.id, newId);
      }

      await tx.objectStore('migrations').put({ podcastId, migratedAt: Date.now() });
      await tx.done;
      return maps;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        // Already aborted by the request that failed.
      }
      await tx.done.catch(() => {});
      throw err;
    }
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
