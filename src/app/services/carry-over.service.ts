import { inject, Injectable } from '@angular/core';
import { DownloadService } from './download.service';
import { LibraryService } from './library.service';
import { CarryOverEpisode, PersistenceService } from './persistence.service';
import { PlayerService } from './player.service';

/**
 * Carries state stored under position-based episode IDs over to stable ones,
 * the first time a podcast's episodes load. The storage part is in
 * `PersistenceService.carryOver`; this keeps the copies in memory in step.
 */
@Injectable({ providedIn: 'root' })
export class CarryOverService {
  private persistence = inject(PersistenceService);
  private library = inject(LibraryService);
  private downloads = inject(DownloadService);
  private player = inject(PlayerService);

  /** Home and an episode list can load the same podcast at the same time. */
  private running = new Map<string, Promise<void>>();

  /** Never rejects: episodes stay usable, and the next load tries again. */
  run(podcastId: string, episodes: CarryOverEpisode[]): Promise<void> {
    // An empty answer says nothing about positions, and would drop them all.
    if (episodes.length === 0) return Promise.resolve();

    let run = this.running.get(podcastId);
    if (!run) {
      run = this.carryOver(podcastId, episodes)
        .catch(err => console.warn('Could not carry over stored episode state:', err))
        .finally(() => this.running.delete(podcastId));
      this.running.set(podcastId, run);
    }
    return run;
  }

  private async carryOver(podcastId: string, episodes: CarryOverEpisode[]): Promise<void> {
    const maps = await this.persistence.carryOver(podcastId, episodes);
    if (!maps) return;
    this.player.applyIdMap(maps.downloads);
    await Promise.all([
      this.library.applyIdMap(maps.positions),
      this.downloads.applyIdMap(maps.downloads),
    ]);
  }
}
