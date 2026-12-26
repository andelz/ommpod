import { Injectable, signal, inject } from '@angular/core';
import { Podcast } from '../models/podcast.model';
import { PersistenceService } from './persistence.service';
import { StorageService } from './storage.service';

@Injectable({ providedIn: 'root' })
export class LibraryService {
  private persistence = inject(PersistenceService);
  private storage = inject(StorageService);

  subscriptions = signal<Podcast[]>([]);
  completedEpisodes = signal<Set<string>>(new Set());
  ready = signal(false);
  /** Saved positions in seconds. Kept in memory because the player must not
   *  wait for storage when it moves on to the next episode in the background. */
  private positions = signal<ReadonlyMap<string, number>>(new Map());
  /** Resolves once the stored data has been read. Never rejects: without
   *  storage the app starts empty, but can still play. */
  readonly loaded: Promise<void>;

  constructor() {
    this.loaded = this.init().catch(err => {
      console.warn('Could not read the library:', err);
      this.ready.set(true);
    });
  }

  private async init(): Promise<void> {
    const [subs, completedIds, progress] = await Promise.all([
      this.persistence.getSubscriptions(),
      this.persistence.getCompletedIds(),
      this.persistence.getAllProgress(),
    ]);
    this.positions.set(new Map(Object.entries(progress)));
    this.subscriptions.set(subs);
    this.completedEpisodes.set(new Set(completedIds));
    this.ready.set(true);
  }

  async subscribe(podcast: Podcast): Promise<void> {
    const current = this.subscriptions();
    if (current.some(p => p.id === podcast.id) || this.isSubscribedToFeed(podcast.feedUrl)) return;
    this.subscriptions.set([...current, podcast]);
    await this.persistence.putSubscription(podcast);
    // A first subscription is the earliest point the user has data worth keeping,
    // and so the best moment to ask the browser not to evict it.
    void this.storage.claimPersistence();
  }

  async unsubscribe(podcastId: string): Promise<void> {
    this.subscriptions.set(this.subscriptions().filter(p => p.id !== podcastId));
    await this.persistence.deleteSubscription(podcastId);
  }

  isSubscribed(podcastId: string): boolean {
    return this.subscriptions().some(p => p.id === podcastId);
  }

  /** The same show can arrive with different ids (iTunes vs. OPML import), but one feed. */
  isSubscribedToFeed(feedUrl: string): boolean {
    const key = feedKey(feedUrl);
    return this.subscriptions().some(p => feedKey(p.feedUrl) === key);
  }

  async saveProgress(episodeId: string, time: number): Promise<void> {
    this.setPosition(episodeId, time);
    await this.persistence.putProgress(episodeId, time);
  }

  /** The saved position, 0 without one. Right only once `ready` is set. */
  position(episodeId: string): number {
    return this.positions().get(episodeId) ?? 0;
  }

  async markCompleted(episodeId: string): Promise<void> {
    const ids = new Set(this.completedEpisodes());
    ids.add(episodeId);
    this.completedEpisodes.set(ids);
    this.setPosition(episodeId, null);
    await this.persistence.putCompleted(episodeId);
    await this.persistence.deleteProgress(episodeId);
  }

  /** The episode starts from the beginning again, also if it was replayed
   *  in part after it was completed. */
  async markUnplayed(episodeId: string): Promise<void> {
    this.completedEpisodes.update(ids => new Set([...ids].filter(id => id !== episodeId)));
    this.setPosition(episodeId, null);
    await this.persistence.deleteCompleted(episodeId);
    await this.persistence.deleteProgress(episodeId);
  }

  private setPosition(episodeId: string, time: number | null): void {
    this.positions.update(current => {
      const next = new Map(current);
      if (time === null) next.delete(episodeId);
      else next.set(episodeId, time);
      return next;
    });
  }

  /** Follows the carry-over to stable episode IDs. */
  async applyIdMap(map: Map<string, string>): Promise<void> {
    if (map.size === 0) return;
    await this.loaded;
    this.completedEpisodes.update(ids => new Set([...ids].map(id => map.get(id) ?? id)));
    this.positions.update(current => {
      const next = new Map(current);
      for (const [oldId, id] of map) {
        const position = next.get(oldId);
        next.delete(oldId);
        if (position !== undefined && !next.has(id)) next.set(id, position);
      }
      return next;
    });
  }

  isCompleted(episodeId: string): boolean {
    return this.completedEpisodes().has(episodeId);
  }
}

/** Feed URLs drift between http/https and trailing slashes across directories. */
export function feedKey(url: string): string {
  return url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
}
