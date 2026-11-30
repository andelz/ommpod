import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { LoaderCircleIcon, LucideAngularModule, PauseIcon, PlayIcon, XIcon } from 'lucide-angular';
import { Tooltip } from 'omm-ui';
import { PlayerService } from '../../services/player.service';
import { DurationPipe } from '../../pipes/duration.pipe';

@Component({
  selector: 'app-player-bar',
  standalone: true,
  imports: [CommonModule, DurationPipe, TranslateModule, LucideAngularModule, Tooltip],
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
    stop: XIcon,
    loading: LoaderCircleIcon,
  };

  openNowPlaying(): void {
    this.router.navigate(['/now-playing']);
  }

  onSeek(event: Event): void {
    this.player.seek(Number((event.target as HTMLInputElement).value));
  }

  skip(delta: number): void {
    this.player.seekRelative(delta);
  }
}
