import { DatePipe, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CheckIcon, DownloadIcon, LucideAngularModule, PauseIcon, PlayIcon, Trash2Icon } from 'lucide-angular';
import { ConfirmService, ToastService } from 'omm-ui';
import { ArtworkFallbackDirective } from '../../directives/artwork-fallback.directive';
import { Episode, Podcast } from '../../models/podcast.model';
import { DurationPipe } from '../../pipes/duration.pipe';
import { PlainTextPipe } from '../../pipes/plain-text.pipe';
import { DownloadService } from '../../services/download.service';
import { LibraryService } from '../../services/library.service';
import { PlayerService } from '../../services/player.service';

/** What the screen that opens the details hands over through the router state. */
export interface EpisodeDetailsState {
  episode?: Episode;
  podcast?: Podcast;
}

/**
 * Everything about one episode, whether or not it is the one in the player.
 * Opening it leaves the player alone; only the play button loads the episode.
 * Seeking and skipping stay in the player bar, which is visible below.
 */
@Component({
  selector: 'app-episode-details',
  standalone: true,
  imports: [ArtworkFallbackDirective, DatePipe, DurationPipe, LucideAngularModule, PlainTextPipe, RouterLink, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './episode-details.component.html',
  styleUrl: './episode-details.component.scss',
})
export class EpisodeDetailsComponent implements OnInit {
  private router = inject(Router);
  private location = inject(Location);
  private player = inject(PlayerService);
  private library = inject(LibraryService);
  private download = inject(DownloadService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);

  private state: EpisodeDetailsState =
    this.router.getCurrentNavigation()?.extras.state ?? history.state ?? {};

  episode = signal<Episode | null>(this.state.episode ?? null);
  podcast = signal<Podcast | null>(this.state.podcast ?? null);

  icons = {
    play: PlayIcon,
    pause: PauseIcon,
    download: DownloadIcon,
    remove: Trash2Icon,
    done: CheckIcon,
  };

  /** The podcast's episode list, under the tab it belongs to. */
  podcastLink = computed(() => {
    const id = this.podcast()?.id;
    return id ? [this.library.isSubscribed(id) ? '/library' : '/search', id] : null;
  });
  artworkUrl = computed(() => this.episode()?.artworkUrl || this.podcast()?.artworkUrl || '');
  playing = computed(() => this.player.episode()?.id === this.episode()?.id && this.player.isPlaying());
  completed = computed(() => this.library.isCompleted(this.episode()?.id ?? ''));
  progressRatio = computed(() => {
    const ep = this.episode();
    return ep ? this.player.listenedRatio(ep) : 0;
  });
  timeLeft = computed(() => {
    const ep = this.episode();
    return ep ? this.player.timeLeft(ep) : 0;
  });
  downloaded = computed(() =>
    this.download.downloadedEpisodes().some(e => e.audioUrl === this.episode()?.audioUrl),
  );
  downloadProgress = computed<number | undefined>(
    () => this.download.progress()[this.episode()?.id ?? ''],
  );

  ngOnInit(): void {
    // Opened by URL: there is no episode to show, and nothing to load it from.
    if (!this.episode()) {
      void this.router.navigate(['/home'], { replaceUrl: true });
    }
  }

  goBack(): void {
    this.location.back();
  }

  play(ep: Episode): void {
    void this.player.play(ep);
  }

  async downloadEpisode(ep: Episode): Promise<void> {
    try {
      await this.download.download(ep);
    } catch {
      // download.service has already cleared the progress; tell the user.
      this.toast.toast(this.translate.instant('downloads.failed', { title: ep.title }), 'error', {
        action: {
          label: this.translate.instant('common.retry'),
          callback: () => void this.downloadEpisode(ep),
        },
      });
    }
  }

  async removeDownload(ep: Episode): Promise<void> {
    const confirmed = await this.confirm.confirmDestructive(
      this.translate.instant('downloads.remove.confirm', { title: ep.title }),
      this.translate.instant('downloads.remove.action'),
    );
    if (!confirmed) return;
    try {
      await this.download.deleteDownload(ep);
    } catch {
      this.toast.toast(this.translate.instant('downloads.remove.failed'), 'error');
    }
  }
}
