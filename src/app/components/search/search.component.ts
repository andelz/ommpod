import {
  Component, inject, signal, ChangeDetectionStrategy
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { LucideAngularModule, MinusIcon, PlusIcon } from 'lucide-angular';
import { ConfirmService, List, ListItem, ToastService } from 'omm-ui';
import { PodcastSearchService } from '../../services/podcast-search.service';
import { LibraryService } from '../../services/library.service';
import { Podcast } from '../../models/podcast.model';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [FormsModule, TranslateModule, LucideAngularModule, List, ListItem],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './search.component.html',
  styleUrl: './search.component.scss',
})
export class SearchComponent {
  private searchSvc = inject(PodcastSearchService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private translate = inject(TranslateService);
  library = inject(LibraryService);

  icons = { subscribe: PlusIcon, unsubscribe: MinusIcon };

  query = signal('');
  results = signal<Podcast[]>([]);
  loading = signal(false);

  async search(): Promise<void> {
    const q = this.query().trim();
    if (!q) return;
    this.loading.set(true);
    this.results.set([]);
    try {
      const res = await this.searchSvc.search(q).toPromise();
      this.results.set(res ?? []);
    } catch {
      this.toast.toast(this.translate.instant('search.error'), 'error', {
        action: {
          label: this.translate.instant('common.retry'),
          callback: () => void this.search(),
        },
      });
    } finally {
      this.loading.set(false);
    }
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter') this.search();
  }

  select(podcast: Podcast): void {
    this.router.navigate(['/search', podcast.id], { state: { podcast } });
  }

  async toggleSubscribe(podcast: Podcast, event: Event): Promise<void> {
    event.stopPropagation();
    if (this.library.isSubscribed(podcast.id)) {
      const confirmed = await this.confirm.confirmDestructive(
        this.translate.instant('library.unsubscribe.confirm', { title: podcast.title }),
        this.translate.instant('library.unsubscribe'),
      );
      if (confirmed) {
        await this.library.unsubscribe(podcast.id);
      }
    } else {
      await this.library.subscribe(podcast);
    }
  }
}
