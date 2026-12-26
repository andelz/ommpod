import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LoaderCircleIcon, LucideAngularModule, PauseIcon, PlayIcon } from 'lucide-angular';
import { Tooltip } from 'omm-ui';
import { PlayerService } from '../../services/player.service';
import { DurationPipe } from '../../pipes/duration.pipe';
import { WakeSliderComponent } from '../wake-slider/wake-slider.component';

@Component({
  selector: 'app-player-bar',
  standalone: true,
  imports: [TranslateModule, LucideAngularModule, Tooltip, WakeSliderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './player-bar.component.html',
  styleUrl: './player-bar.component.scss',
})
export class PlayerBarComponent {
  player = inject(PlayerService);
  private router = inject(Router);

  icons = {
    play: PlayIcon,
    pause: PauseIcon,
    loading: LoaderCircleIcon,
  };

  openNowPlaying(): void {
    this.router.navigate(['/now-playing']);
  }

  private durationPipe = new DurationPipe();
  formatTime = (seconds: number): string => this.durationPipe.transform(seconds);
}
