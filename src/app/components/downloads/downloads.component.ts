import { Component, inject, ChangeDetectionStrategy, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule, PauseIcon, PlayIcon, Trash2Icon } from 'lucide-angular';
import { ConfirmService, List, ListItem, ToastService } from 'omm-ui';
import { DownloadService } from '../../services/download.service';
import { LibraryService } from '../../services/library.service';
import { PlayerService } from '../../services/player.service';
import { Episode } from '../../models/podcast.model';
import { DurationPipe } from '../../pipes/duration.pipe';

@Component({
  selector: 'app-downloads',
  standalone: true,
  imports: [CommonModule, DurationPipe, TranslateModule, LucideAngularModule, List, ListItem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './downloads.component.html',
  styleUrl: './downloads.component.scss',
})
export class DownloadsComponent {
  download = inject(DownloadService);
  player = inject(PlayerService);
  private library = inject(LibraryService);
  private router = inject(Router);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);

  nowPlaying = output<void>();

  icons = {
    play: PlayIcon,
    pause: PauseIcon,
    remove: Trash2Icon,
  };

  openEpisode(episode: Episode): void {
    // Downloads outlive a subscription, so the podcast may be unknown.
    const podcast = this.library.subscriptions().find(p => p.id === episode.podcastId);
    this.router.navigate(['/downloads', episode.id], { state: { episode, podcast } });
  }

  isActive(ep: Episode): boolean {
    return this.player.episode()?.id === ep.id;
  }

  isPlaying(ep: Episode): boolean {
    return this.isActive(ep) && this.player.isPlaying();
  }

  async remove(ep: Episode, event: Event): Promise<void> {
    event.stopPropagation();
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
