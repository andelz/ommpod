import { Component, ChangeDetectionStrategy, input, output, inject, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CheckIcon, DownloadIcon, LucideAngularModule, PauseIcon, PlayIcon, Trash2Icon } from 'lucide-angular';
import { Episode } from '../../models/podcast.model';
import { PlayerService } from '../../services/player.service';
import { LibraryService } from '../../services/library.service';
import { DurationPipe } from '../../pipes/duration.pipe';

/**
 * Card-sized counterpart of EpisodeRowComponent, used by the home grid.
 * Same inputs and outputs as the row, so the two are interchangeable in a
 * template; the tile adds `fallbackArtworkUrl` because many feeds leave
 * per-episode art empty and a tile without art is mostly blank.
 */
@Component({
  selector: 'app-episode-tile',
  standalone: true,
  imports: [DatePipe, DurationPipe, LucideAngularModule, TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './episode-tile.component.html',
  styleUrl: './episode-tile.component.scss',
  host: {
    '[class.active]': 'active()',
    '[class.completed]': 'completed()',
  },
})
export class EpisodeTileComponent {
  private player = inject(PlayerService);
  private library = inject(LibraryService);

  episode = input.required<Episode>();
  fallbackArtworkUrl = input<string>('');
  progressRatio = input<number>(0);
  downloaded = input(false);
  downloadProgress = input<number | undefined>(undefined);

  podcastClicked = output<Episode>();
  playClicked = output<Episode>();
  downloadClicked = output<Episode>();
  removeDownloadClicked = output<Episode>();

  icons = {
    play: PlayIcon,
    pause: PauseIcon,
    download: DownloadIcon,
    remove: Trash2Icon,
    done: CheckIcon,
  };

  artworkUrl = computed(() => this.episode().artworkUrl || this.fallbackArtworkUrl());
  active = computed(() => this.player.episode()?.id === this.episode().id);
  playing = computed(() => this.active() && this.player.isPlaying());
  completed = computed(() => this.library.isCompleted(this.episode().id));

  onPlay(event: Event): void {
    event.stopPropagation();
    this.playClicked.emit(this.episode());
  }

  onDownload(event: Event): void {
    event.stopPropagation();
    this.downloadClicked.emit(this.episode());
  }

  onRemoveDownload(event: Event): void {
    event.stopPropagation();
    this.removeDownloadClicked.emit(this.episode());
  }

  onPodcastClick(event: Event): void {
    event.stopPropagation();
    this.podcastClicked.emit(this.episode());
  }
}
