import { CommonModule, Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LucideAngularModule, PauseIcon, PlayIcon, TextAlignStartIcon } from 'lucide-angular';
import { ButtonToggle, ButtonToggleOption } from 'omm-ui';
import { DurationPipe } from '../../pipes/duration.pipe';
import { PlayerService } from '../../services/player.service';
import { WakeSliderComponent } from '../wake-slider/wake-slider.component';

@Component({
  selector: 'app-now-playing',
  standalone: true,
  imports: [CommonModule, DurationPipe, TranslateModule, ButtonToggle, LucideAngularModule, WakeSliderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './now-playing.component.html',
  styleUrl: './now-playing.component.scss',
})
export class NowPlayingComponent {
  player = inject(PlayerService);
  private location = inject(Location);
  private router = inject(Router);

  rateOptions: ButtonToggleOption<number>[] = PlayerService.RATES.map((rate) => ({
    value: rate,
    label: `${rate}x`,
  }));

  private durationPipe = new DurationPipe();
  formatTime = (seconds: number): string => this.durationPipe.transform(seconds);

  icons = {
    play: PlayIcon,
    pause: PauseIcon,
    description: TextAlignStartIcon,
  };

  constructor() {
    // Playback ran out, or the app was opened here with nothing to restore.
    effect(() => {
      if (this.player.ready() && !this.player.episode()) this.goBack();
    });
  }

  goBack(): void {
    // Opened directly, by a reload for example, there is no screen to go back
    // to: the browser's own history may lead out of the app.
    const { navigationId } = (this.location.getState() ?? {}) as { navigationId?: number };
    if ((navigationId ?? 1) > 1) this.location.back();
    else void this.router.navigate(['/home'], { replaceUrl: true });
  }
}
