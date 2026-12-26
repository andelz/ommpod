import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Podcast } from '../../models/podcast.model';
import { FeedEntry, FeedError, FeedService } from '../../services/feed.service';
import { LibraryService } from '../../services/library.service';
import { provideTesting, testEpisode, until } from '../../testing';
import { HomeComponent } from './home.component';

describe('HomeComponent', () => {
  it('shows progress that was written while the feeds loaded', async () => {
    const entries = signal<FeedEntry[]>([]);
    let finishLoad!: () => void;
    const feed = {
      entries,
      loading: signal(false),
      refreshing: signal(false),
      error: signal<FeedError>(''),
      loadFeed: () => new Promise<void>(resolve => (finishLoad = resolve)),
    };
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [...provideTesting(), provideRouter([]), { provide: FeedService, useValue: feed }],
    });
    const library = TestBed.inject(LibraryService);
    await library.loaded;
    library.subscriptions.set([{ id: 'p1' } as Podcast]);
    entries.set([{ episode: testEpisode('p1|g:a', { duration: 100 }), podcastArtworkUrl: '' }]);

    const fixture = TestBed.createComponent(HomeComponent);
    await fixture.whenStable();
    const fill = () => fixture.nativeElement.querySelector('.listen-fill') as HTMLElement | null;
    expect(fill()).toBeNull();

    // what the carry-over does while the feed loads
    await library.saveProgress('p1-0', 25);
    await library.applyIdMap(new Map([['p1-0', 'p1|g:a']]));
    finishLoad();

    await until(() => fill(), 'the progress bar');
    expect(fill()!.style.transform).toBe('scaleX(0.25)');
  });
});
