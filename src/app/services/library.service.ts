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
  /** Saved playback positions in seconds, by episode id. */
  progress = signal<Record<string, number>>({});
  ready = signal(false);
  /** Settles once the stored state has been read. */
  readonly loaded: Promise<void>;

  constructor() {
    this.loaded = this.init();
  }

  private async init(): Promise<void> {
    const [subs, completedIds, progress] = await Promise.all([
      this.persistence.getSubscriptions(),
      this.persistence.getCompletedIds(),
      this.persistence.getAllProgress(),
    ]);
    this.subscriptions.set(subs);
    this.completedEpisodes.set(new Set(completedIds));
    // Positions saved while this was loading are newer than what was read.
    this.progress.update(current => ({ ...progress, ...current }));
    this.ready.set(true);
  }

  /** Follows episode ids that were renamed in storage. */
  async applyIdMap(map: Map<string, string>): Promise<void> {
    // The initial read may still hold the old ids.
    await this.loaded;
    if (map.size === 0) return;
    this.completedEpisodes.update(ids => new Set([...ids].map(id => map.get(id) ?? id)));
    this.progress.update(current => {
      const next = { ...current };
      for (const [oldId, newId] of map) {
        if (oldId in current) next[newId] ??= current[oldId];
        delete next[oldId];
      }
      return next;
    });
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
    this.progress.update(current => ({ ...current, [episodeId]: time }));
    await this.persistence.putProgress(episodeId, time);
  }

  async getProgress(episodeId: string): Promise<number> {
    return this.persistence.getProgress(episodeId);
  }

  async markCompleted(episodeId: string): Promise<void> {
    const ids = new Set(this.completedEpisodes());
    ids.add(episodeId);
    this.completedEpisodes.set(ids);
    this.progress.update(({ [episodeId]: _, ...rest }) => rest);
    await this.persistence.putCompleted(episodeId);
    await this.persistence.deleteProgress(episodeId);
  }

  isCompleted(episodeId: string): boolean {
    return this.completedEpisodes().has(episodeId);
  }
}

/** Feed URLs drift between http/https and trailing slashes across directories. */
export function feedKey(url: string): string {
  return url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
}
