import { Component, ChangeDetectionStrategy, effect, inject, computed, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { List, ListItem, ToastService } from 'omm-ui';
import { FeedService, FeedEntry } from '../../services/feed.service';
import { LibraryService } from '../../services/library.service';
import { PlayerService } from '../../services/player.service';
import { PersistenceService } from '../../services/persistence.service';
import { DownloadService } from '../../services/download.service';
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
  private persistence = inject(PersistenceService);
  private download = inject(DownloadService);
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

  downloadedUrls = signal<Set<string>>(new Set());
  private progressCache: Record<string, number> = {};

  private list = viewChild(List<Episode>);

  constructor() {
    // FeedService keeps the error as shared state, and swallows it entirely
    // when it still has cached entries to show. Surface it as a toast when
    // it does surface, rather than as a line of text inside the feed.
    effect(() => {
      if (this.feed.error()) {
        this.toast.toast(this.translate.instant('home.error'), 'error');
      }
    });

    this.feed.loadFeed();
    this.loadData();
  }

  private async loadData(): Promise<void> {
    const [progress, urls] = await Promise.all([
      this.persistence.getAllProgress(),
      this.download.listDownloadedUrls(),
    ]);
    this.progressCache = progress;
    this.downloadedUrls.set(new Set(urls));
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

  select(ep: Episode): void {
    this.player.loadEpisode(ep);
    this.router.navigate(['/now-playing']);
  }

  play(ep: Episode): void {
    this.player.play(ep);
  }

  openPodcast(ep: Episode): void {
    const podcast = this.library.subscriptions().find(p => p.id === ep.podcastId);
    if (podcast) {
      this.router.navigate(['/library', podcast.id], { state: { podcast } });
    }
  }

  isDownloaded(ep: Episode): boolean {
    return this.downloadedUrls().has(ep.audioUrl);
  }

  downloadProgress(ep: Episode): number | undefined {
    return this.download.progress()[ep.id];
  }

  async downloadEpisode(ep: Episode): Promise<void> {
    try {
      await this.download.download(ep);
      const urls = this.downloadedUrls();
      urls.add(ep.audioUrl);
      this.downloadedUrls.set(new Set(urls));
    } catch {
      // download.service handles cleanup
    }
  }

  async removeDownload(ep: Episode): Promise<void> {
    await this.download.deleteDownload(ep);
    const urls = this.downloadedUrls();
    urls.delete(ep.audioUrl);
    this.downloadedUrls.set(new Set(urls));
  }

  listenProgressRatio(ep: Episode): number {
    if (!ep.duration) return 0;
    if (this.player.episode()?.id === ep.id) {
      return Math.min(this.player.currentTime() / ep.duration, 1);
    }
    const saved = this.progressCache[ep.id] ?? 0;
    return saved > 0 ? Math.min(saved / ep.duration, 1) : 0;
  }
}
