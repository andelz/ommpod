import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateLoader, provideTranslateService, TranslateNoOpLoader } from '@ngx-translate/core';
import { deleteDB, IDBPDatabase } from 'idb';
import { Podcast } from '../../models/podcast.model';
import { DB_NAME, PersistenceService } from '../../services/persistence.service';
import { HomeComponent } from './home.component';

describe('HomeComponent after the episode id upgrade', () => {
  const name = `pod-test-${crypto.randomUUID()}`;
  let persistence: PersistenceService;

  afterEach(async () => {
    (await (persistence as unknown as { db: Promise<IDBPDatabase> }).db).close();
    await deleteDB(name);
  });

  it('shows progress that is carried over while the feed loads', async () => {
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideRouter([]),
        provideTranslateService({ loader: provideTranslateLoader(TranslateNoOpLoader) }),
        { provide: DB_NAME, useValue: name },
      ],
    });
    persistence = TestBed.inject(PersistenceService);
    await persistence.putSubscription({ id: '12', title: 'Show', artworkUrl: '', feedUrl: 'https://feeds.test/x' } as Podcast);
    await persistence.putProgress('12-0', 25);
    spyOn(window, 'fetch').and.resolveTo(new Response(`<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><item>
      <title>First</title><guid>https://show.test/?p=1</guid><enclosure url="https://cdn.test/1.mp3" /><itunes:duration>100</itunes:duration>
    </item></channel></rss>`));

    // Created before the library has read the subscriptions, as on app start.
    const fixture = TestBed.createComponent(HomeComponent);
    while (fixture.componentInstance.entries().length === 0) await new Promise(resolve => setTimeout(resolve, 5));
    await fixture.whenStable();

    const fill = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('app-episode-tile .listen-fill');
    expect(fill?.style.transform).toBe('scaleX(0.25)');
  });
});
