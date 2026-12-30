import { CommonModule, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule, PauseIcon, PlayIcon, TextAlignStartIcon } from 'lucide-angular';
import { ButtonToggle, ButtonToggleOption, Tooltip } from 'omm-ui';
import { ArtworkFallbackDirective } from '../../directives/artwork-fallback.directive';
import { DurationPipe } from '../../pipes/duration.pipe';
import { PlainTextPipe } from '../../pipes/plain-text.pipe';
import { LibraryService } from '../../services/library.service';
import { PlayerService } from '../../services/player.service';
import { WakeSliderComponent } from '../wake-slider/wake-slider.component';

@Component({
  selector: 'app-now-playing',
  standalone: true,
  imports: [ArtworkFallbackDirective, CommonModule, DurationPipe, TranslateModule, ButtonToggle, LucideAngularModule, PlainTextPipe, Tooltip, WakeSliderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './now-playing.component.html',
  styleUrl: './now-playing.component.scss',
})
export class NowPlayingComponent {
  player = inject(PlayerService);
  private location = inject(Location);
  private library = inject(LibraryService);

  podcastArtworkUrl = computed(() =>
    this.library.subscriptions().find(p => p.id === this.player.episode()?.podcastId)?.artworkUrl,
  );

  /** The full player has room to show every speed at once, so it uses a
   *  segmented control rather than the mini bar's cycling button. */
  rateOptions: ButtonToggleOption<number>[] = PlayerService.RATES.map((rate) => ({
    value: rate,
    label: `${rate}x`,
  }));

  private durationPipe = new DurationPipe();
  formatTime = (seconds: number): string => this.durationPipe.transform(seconds);

  /** Skip steps in seconds, either side of the play button. */
  readonly skipsBack = [30, 15];
  readonly skipsFwd = [30, 60];

  icons = {
    play: PlayIcon,
    pause: PauseIcon,
    description: TextAlignStartIcon,
  };

  goBack(): void {
    this.location.back();
  }
}
