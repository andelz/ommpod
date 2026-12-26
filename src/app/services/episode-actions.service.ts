import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { marker } from '@colsen1991/ngx-translate-extract-marker';
import { ConfirmService, ToastService } from 'omm-ui';
import { Episode } from '../models/podcast.model';
import { DownloadError, DownloadFailure, DownloadService } from './download.service';
import { LibraryService } from './library.service';
import { PlayerService } from './player.service';

const DOWNLOAD_FAILED: Record<DownloadFailure, string> = {
  offline: marker('downloads.failed.offline'),
  storage: marker('downloads.failed.storage'),
  unavailable: marker('downloads.failed.unavailable'),
  'no-worker': marker('downloads.failed.no-worker'),
  unknown: marker('downloads.failed'),
};

/** What the user can do with an episode in any list, including the questions
 *  asked before and the messages shown when it fails. */
@Injectable({ providedIn: 'root' })
export class EpisodeActionsService {
  private downloads = inject(DownloadService);
  private library = inject(LibraryService);
  private player = inject(PlayerService);
  private confirm = inject(ConfirmService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);

  async download(episode: Episode): Promise<void> {
    try {
      await this.downloads.download(episode);
    } catch (err) {
      const reason = err instanceof DownloadError ? err.reason : 'unknown';
      this.toast.toast(this.translate.instant(DOWNLOAD_FAILED[reason], { title: episode.title }), 'error', {
        action: {
          label: this.translate.instant('common.retry'),
          callback: () => void this.download(episode),
        },
      });
    }
  }

  async removeDownload(episode: Episode): Promise<void> {
    const confirmed = await this.confirm.confirmDestructive(
      this.translate.instant('downloads.remove.confirm', { title: episode.title }),
      this.translate.instant('downloads.remove.action'),
    );
    if (!confirmed) return;
    try {
      await this.downloads.deleteDownload(episode);
    } catch {
      this.toast.toast(this.translate.instant('downloads.remove.failed'), 'error');
    }
  }

  async togglePlayed(episode: Episode): Promise<void> {
    const played = this.library.isCompleted(episode.id);
    // Only this direction deletes something.
    if (!played && this.downloads.isDownloaded(episode)) {
      const confirmed = await this.confirm.confirmDestructive(
        this.translate.instant('episode-list.mark-played.confirm', { title: episode.title }),
        this.translate.instant('episode-list.mark-played.action'),
      );
      if (!confirmed) return;
    }
    try {
      if (played) await this.library.markUnplayed(episode.id);
      else await this.player.markPlayed(episode);
    } catch {
      this.toast.toast(this.translate.instant('episode-list.mark.failed'), 'error');
    }
  }
}
