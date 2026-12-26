import {
  Component, inject, signal, OnInit, ChangeDetectionStrategy
} from '@angular/core';
import { Location } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ConfirmService, List, ListItem } from 'omm-ui';
import { Podcast, Episode } from '../../models/podcast.model';
import { PodcastSearchService } from '../../services/podcast-search.service';
import { PlayerService } from '../../services/player.service';
import { DownloadService } from '../../services/download.service';
import { LibraryService } from '../../services/library.service';
import { EpisodeActionsService } from '../../services/episode-actions.service';
import { EpisodeRowComponent } from '../episode-row/episode-row.component';

@Component({
  selector: 'app-episode-list',
  standalone: true,
  imports: [TranslateModule, List, ListItem, EpisodeRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './episode-list.component.html',
  styleUrl: './episode-list.component.scss',
})
export class EpisodeListComponent implements OnInit {
  private searchSvc = inject(PodcastSearchService);
  private location = inject(Location);
  private router = inject(Router);
  player = inject(PlayerService);
  actions = inject(EpisodeActionsService);
  private download = inject(DownloadService);
  private confirm = inject(ConfirmService);
  private translate = inject(TranslateService);
  library = inject(LibraryService);

  podcast = signal<Podcast | null>((this.router.getCurrentNavigation()?.extras.state ?? history.state)?.podcast ?? null);

  episodes = signal<Episode[]>([]);
  loading = signal(false);
  error = signal(false);
  async ngOnInit(): Promise<void> {
    if (!this.podcast()) {
      this.location.back();
      return;
    }
    await this.loadEpisodes();
  }

  goBack(): void {
    this.location.back();
  }

  async loadEpisodes(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      this.episodes.set(await this.searchSvc.fetchEpisodes(this.podcast()!));
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  playEpisode(ep: Episode): void {
    this.player.play(ep);
  }

  selectEpisode(ep: Episode): void {
    this.player.loadEpisode(ep);
    this.router.navigate(['/now-playing']);
  }

  isDownloaded(ep: Episode): boolean {
    return this.download.isDownloaded(ep);
  }

  downloadProgress(ep: Episode): number | undefined {
    return this.download.progress()[ep.id];
  }

  async toggleSubscribe(event: Event): Promise<void> {
    event.stopPropagation();
    const p = this.podcast();
    if (!p) return;
    if (this.library.isSubscribed(p.id)) {
      const confirmed = await this.confirm.confirmDestructive(
        this.translate.instant('library.unsubscribe.confirm', { title: p.title }),
        this.translate.instant('library.unsubscribe'),
      );
      if (confirmed) {
        await this.library.unsubscribe(p.id);
      }
    } else {
      await this.library.subscribe(p);
    }
  }
}
