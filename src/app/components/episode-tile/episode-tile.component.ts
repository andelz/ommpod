import { Component, ChangeDetectionStrategy, input, inject, computed } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { CheckIcon, LucideAngularModule } from 'lucide-angular';
import { ArtworkFallbackDirective } from '../../directives/artwork-fallback.directive';
import { Episode } from '../../models/podcast.model';
import { PlayerService } from '../../services/player.service';
import { LibraryService } from '../../services/library.service';
import { DurationPipe } from '../../pipes/duration.pipe';

/**
 * Artwork tile for an episode, used by the home grid. It has no controls of its
 * own: the whole tile is one list item, and the grid decides what activating it
 * does. `fallbackArtworkUrl` is there because many feeds leave per-episode art
 * empty and a tile without art is mostly blank.
 */
@Component({
  selector: 'app-episode-tile',
  standalone: true,
  imports: [ArtworkFallbackDirective, DatePipe, DurationPipe, LucideAngularModule, TranslateModule],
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

  icons = {
    done: CheckIcon,
  };

  artworkUrl = computed(() => this.episode().artworkUrl || this.fallbackArtworkUrl());
  active = computed(() => this.player.episode()?.id === this.episode().id);
  completed = computed(() => this.library.isCompleted(this.episode().id));
  timeLeft = computed(() => this.player.timeLeft(this.episode()));
}
