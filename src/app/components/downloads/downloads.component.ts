import { LiveAnnouncer } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, Injector, viewChildren } from '@angular/core';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { GripVerticalIcon, LucideAngularModule, PauseIcon, PlayIcon, Trash2Icon } from 'lucide-angular';
import { List, ListItem, ToastService } from 'omm-ui';
import { DownloadService } from '../../services/download.service';
import { EpisodeActionsService } from '../../services/episode-actions.service';
import { PlayerService } from '../../services/player.service';
import { Episode } from '../../models/podcast.model';
import { DurationPipe } from '../../pipes/duration.pipe';

@Component({
  selector: 'app-downloads',
  standalone: true,
  imports: [DurationPipe, TranslateModule, LucideAngularModule, List, ListItem, CdkDropList, CdkDrag, CdkDragHandle, CdkScrollable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './downloads.component.html',
  styleUrl: './downloads.component.scss',
})
export class DownloadsComponent {
  download = inject(DownloadService);
  player = inject(PlayerService);
  actions = inject(EpisodeActionsService);
  private toast = inject(ToastService);
  private translate = inject(TranslateService);

  private announcer = inject(LiveAnnouncer);
  private injector = inject(Injector);
  private handles = viewChildren<string, ElementRef<HTMLElement>>('handle', { read: ElementRef });

  icons = {
    play: PlayIcon,
    pause: PauseIcon,
    remove: Trash2Icon,
    move: GripVerticalIcon,
  };

  play(ep: Episode): void {
    this.player.play(ep);
  }

  isActive(ep: Episode): boolean {
    return this.player.episode()?.id === ep.id;
  }

  isPlaying(ep: Episode): boolean {
    return this.isActive(ep) && this.player.isPlaying();
  }

  async move(from: number, to: number): Promise<void> {
    if (from === to) return;
    try {
      await this.download.move(from, to);
    } catch {
      this.toast.toast(this.translate.instant('downloads.move.failed'), 'error');
    }
  }

  /** Arrow keys on a row's handle move the row; elsewhere they move the focus. */
  moveByKey(index: number, event: KeyboardEvent): void {
    const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const list = this.download.downloadedEpisodes();
    const to = index + step;
    if (to < 0 || to >= list.length) return;

    void this.move(index, to);
    // The browser drops the focus of an element that moves in the document.
    afterNextRender(() => this.handles()[to]?.nativeElement.focus(), { injector: this.injector });
    void this.announcer.announce(
      this.translate.instant('downloads.moved', { title: list[index].title, position: to + 1, count: list.length }),
    );
  }
}
