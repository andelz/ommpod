import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule, MinusIcon } from 'lucide-angular';
import { ConfirmService, List, ListItem } from 'omm-ui';
import { LibraryService } from '../../services/library.service';
import { Podcast } from '../../models/podcast.model';

@Component({
  selector: 'app-library',
  standalone: true,
  imports: [TranslateModule, LucideAngularModule, List, ListItem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './library.component.html',
  styleUrl: './library.component.scss',
})
export class LibraryComponent {
  library = inject(LibraryService);
  private router = inject(Router);
  private confirm = inject(ConfirmService);
  private translate = inject(TranslateService);

  icons = { unsubscribe: MinusIcon };

  select(podcast: Podcast): void {
    this.router.navigate(['/library', podcast.id], { state: { podcast } });
  }

  async unsubscribe(podcast: Podcast, event: Event): Promise<void> {
    event.stopPropagation();
    const message = this.translate.instant('library.unsubscribe.confirm', {
      title: podcast.title,
    });
    if (await this.confirm.confirmDestructive(message, this.translate.instant('library.unsubscribe'))) {
      await this.library.unsubscribe(podcast.id);
    }
  }
}
