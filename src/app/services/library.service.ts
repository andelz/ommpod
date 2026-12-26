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
  /** Resolves once the stored data has been read. */
  readonly loaded: Promise<void>;

  constructor() {
    this.loaded = this.init();
  }

  private async init(): Promise<void> {
    const [subs, completedIds] = await Promise.all([
      this.persistence.getSubscriptions(),
      this.persistence.getCompletedIds(),
    ]);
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
    await this.persistence.putProgress(episodeId, time);
  }

  async getProgress(episodeId: string): Promise<number> {
    return this.persistence.getProgress(episodeId);
  }

  async markCompleted(episodeId: string): Promise<void> {
    const ids = new Set(this.completedEpisodes());
    ids.add(episodeId);
    this.completedEpisodes.set(ids);
    await this.persistence.putCompleted(episodeId);
    await this.persistence.deleteProgress(episodeId);
  }

  /** Follows the carry-over to stable episode IDs. */
  async applyIdMap(map: Map<string, string>): Promise<void> {
    if (map.size === 0) return;
    await this.loaded;
    this.completedEpisodes.update(ids => new Set([...ids].map(id => map.get(id) ?? id)));
  }

  isCompleted(episodeId: string): boolean {
    return this.completedEpisodes().has(episodeId);
  }
}

/** Feed URLs drift between http/https and trailing slashes across directories. */
export function feedKey(url: string): string {
  return url.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, '');
}
