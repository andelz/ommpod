import { Component, ChangeDetectionStrategy, effect, inject, computed, untracked, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { List, ListItem, ToastService } from 'omm-ui';
import { FeedService, FeedEntry } from '../../services/feed.service';
import { LibraryService } from '../../services/library.service';
import { PlayerService } from '../../services/player.service';
import { Episode } from '../../models/podcast.model';
import { EpisodeTileComponent } from '../episode-tile/episode-tile.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [TranslateModule, List, ListItem, EpisodeTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private feed = inject(FeedService);
  private library = inject(LibraryService);
  private router = inject(Router);
  private player = inject(PlayerService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);

  entries = this.feed.entries;
  loading = this.feed.loading;
  refreshing = this.feed.refreshing;
  /** Still drives the template, but only to suppress the "no episodes"
   *  empty state — the message itself is now a toast. */
  error = this.feed.error;
  hasSubscriptions = computed(() => this.library.subscriptions().length > 0);

  private list = viewChild(List<Episode>);

  constructor() {
    // FeedService keeps the error as shared state: 'all' when no feed could
    // be fetched, 'partial' when only some failed. Either way the feed shows
    // what it has, and the toast offers a fresh try.
    effect(() => {
      const error = this.feed.error();
      if (error) {
        const key = error === 'partial' ? 'home.error.partial' : 'home.error';
        // toast() reads the toast list; untracked keeps that read from
        // re-running this effect for every toast shown.
        untracked(() =>
          this.toast.toast(this.translate.instant(key), 'error', {
            action: {
              label: this.translate.instant('common.retry'),
              callback: () => void this.feed.loadFeed(true),
            },
          }),
        );
      }
    });

    this.feed.loadFeed();
  }

  /**
   * omm-list's key manager is one-dimensional (up/down step one item). In the
   * tile grid, left/right step one tile and up/down step one row. Runs on the
   * tile, before the event bubbles to the list's own handler.
   */
  onGridKey(event: KeyboardEvent): void {
    const list = this.list();
    if (!list) return;
    const items = list.items();
    const index = list.activeIndex();
    let target: number;

    switch (event.key) {
      case 'ArrowLeft':
        target = index - 1;
        break;
      case 'ArrowRight':
        target = index + 1;
        break;
      case 'ArrowUp':
      case 'ArrowDown': {
        const firstTop = items[0]?.el.offsetTop;
        const columns = Math.max(1, items.filter(i => i.el.offsetTop === firstTop).length);
        target = index + (event.key === 'ArrowDown' ? columns : -columns);
        break;
      }
      default:
        return;
    }

    event.preventDefault();
    event.stopPropagation();
    if (target >= 0 && target < items.length) {
      list.keyManager.setActiveItem(target);
    }
  }

  openEpisode(episode: Episode): void {
    const podcast = this.library.subscriptions().find(p => p.id === episode.podcastId);
    this.router.navigate(['/home', episode.id], { state: { episode, podcast } });
  }

  listenProgressRatio(ep: Episode): number {
    return this.player.listenedRatio(ep);
  }
}
