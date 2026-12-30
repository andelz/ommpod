import { Injectable, inject } from '@angular/core';
import { DownloadService } from './download.service';
import { LibraryService } from './library.service';
import { FeedPosition, PersistenceService } from './persistence.service';

/**
 * Carries state stored under position-based episode ids over to the stable
 * ones, once per podcast. It needs the feed, so it runs when a feed loads.
 */
@Injectable({ providedIn: 'root' })
export class EpisodeMigrationService {
  private persistence = inject(PersistenceService);
  private library = inject(LibraryService);
  private downloads = inject(DownloadService);

  /** Finished and running carry-overs; home and an episode list may ask at once. */
  private runs = new Map<string, Promise<void>>();

  /** Never rejects: a failed carry-over is retried when the feed loads again. */
  migrate(podcastId: string, episodes: FeedPosition[]): Promise<void> {
    // An empty feed says nothing about where the stored state belongs.
    if (episodes.length === 0) return Promise.resolve();
    let run = this.runs.get(podcastId);
    if (!run) {
      run = this.run(podcastId, episodes).catch(() => {
        this.runs.delete(podcastId);
      });
      this.runs.set(podcastId, run);
    }
    return run;
  }

  private async run(podcastId: string, episodes: FeedPosition[]): Promise<void> {
    const { state, downloads } = await this.persistence.migrateEpisodeIds(podcastId, episodes);
    await Promise.all([this.library.applyIdMap(state), this.downloads.applyIdMap(downloads)]);
  }
}
