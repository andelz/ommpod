import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Podcast } from '../models/podcast.model';
import { provideTesting, testEpisode } from '../testing';
import { DownloadService } from './download.service';
import { LibraryService } from './library.service';
import { PersistenceService } from './persistence.service';
import { PlayerService } from './player.service';
import { PodcastSearchService } from './podcast-search.service';

const podcast: Podcast = {
  id: '12', title: 'Show', author: '', feedUrl: 'https://feeds.test/a.xml', artworkUrl: '', genre: '', episodeCount: 0,
};

describe('carry-over while loading episodes', () => {
  let persistence: PersistenceService;
  let search: PodcastSearchService;

  /** Items a and b, from the Podcast Index: the feed itself is blocked. */
  function answerFromIndex() {
    spyOn(window, 'fetch').and.callFake(async (input: RequestInfo | URL) => {
      if (!String(input).startsWith('/api/episodes')) throw new TypeError('Failed to fetch');
      return Response.json({
        episodes: ['a', 'b'].map(guid => ({
          guid, title: guid, description: '', audioUrl: `https://c.test/${guid}.mp3`, duration: 0, published: null, image: '',
        })),
      });
    });
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...provideTesting(), provideHttpClient()] });
    persistence = TestBed.inject(PersistenceService);
    await persistence.putCompleted('12-1');
    await persistence.putProgress('12-0', 30);
    await persistence.putDownloadMeta(testEpisode('12-1', { podcastId: '12', audioUrl: 'https://c.test/a.mp3' }));
    answerFromIndex();
    search = TestBed.inject(PodcastSearchService);
  });

  it('renames completed and downloaded episodes in memory, by position in the index', async () => {
    const library = TestBed.inject(LibraryService);
    const downloads = TestBed.inject(DownloadService);

    await search.fetchEpisodes(podcast);

    expect(library.isCompleted('12|g:b')).toBeTrue();
    expect(library.isCompleted('12-1')).toBeFalse();
    expect(library.isCompleted('12|g:a')).toBeFalse();
    expect(downloads.downloadedEpisodes().map(e => e.id)).toEqual(['12|g:a']);
    expect(await persistence.getProgress('12|g:a')).toBe(30);
  });

  it('renames the episode that is playing from the downloads', async () => {
    const player = TestBed.inject(PlayerService);
    player.episode.set(testEpisode('12-1', { podcastId: '12', audioUrl: 'https://c.test/a.mp3' }));

    await search.fetchEpisodes(podcast);

    expect(player.episode()?.id).toBe('12|g:a');
  });

  it('runs once for two loads at the same time', async () => {
    const carryOver = spyOn(persistence, 'carryOver').and.callThrough();
    await Promise.all([search.fetchEpisodes(podcast), search.fetchEpisodes(podcast)]);
    expect(carryOver).toHaveBeenCalledTimes(1);
  });

  it('still returns the episodes when the carry-over fails', async () => {
    spyOn(persistence, 'carryOver').and.rejectWith(new Error('no database'));
    spyOn(console, 'warn');
    expect((await search.fetchEpisodes(podcast)).length).toBe(2);
  });
});
