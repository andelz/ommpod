import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Podcast } from '../models/podcast.model';
import { EpisodeMigrationService } from './episode-migration.service';
import { PodcastSearchService, loadFeedInfo } from './podcast-search.service';

const FEED_URL = 'https://feeds.test/show.xml';

const podcast: Podcast = {
  id: '42',
  title: 'Show',
  author: 'Host',
  feedUrl: FEED_URL,
  artworkUrl: 'https://img.test/show.jpg',
  genre: 'Tech',
  episodeCount: 2,
};

const RSS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd">
  <channel>
    <title>Show from feed</title>
    <itunes:author>Feed host</itunes:author>
    <itunes:image href="https://img.test/feed.jpg" />
    <itunes:category text="Science" />
    <item>
      <title>From the feed</title>
      <enclosure url="https://cdn.test/feed-1.mp3" />
      <itunes:duration>1:02:03</itunes:duration>
      <pubDate>Tue, 01 Dec 2026 10:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

const INDEXED = {
  episodes: [
    {
      guid: 'a',
      title: ' From the index ',
      description: 'About it',
      audioUrl: 'https://cdn.test/index-1.mp3',
      duration: 90,
      published: 1796119200,
      image: 'https://img.test/ep.jpg',
    },
    { guid: 'b', title: null, description: '', audioUrl: 'https://cdn.test/index-2.mp3', duration: 0, published: null, image: '' },
    { guid: 'c', title: 'No audio', description: '', audioUrl: '', duration: 0, published: null, image: '' },
  ],
};

describe('PodcastSearchService feed loading', () => {
  let service: PodcastSearchService;
  let requested: string[];
  let migrate: jasmine.Spy;

  /** Answers each fetch by URL; a missing entry is a network failure, as a CORS block is. */
  function answer(responses: Record<string, Response>) {
    requested = [];
    spyOn(window, 'fetch').and.callFake(async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      const res = responses[url];
      if (!res) throw new TypeError('Failed to fetch');
      return res;
    });
  }

  const indexUrl = (endpoint: string) => `/api/${endpoint}?url=${encodeURIComponent(FEED_URL)}`;

  beforeEach(() => {
    migrate = jasmine.createSpy('migrate').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        { provide: EpisodeMigrationService, useValue: { migrate } },
      ],
    });
    service = TestBed.inject(PodcastSearchService);
  });

  it('reads the feed itself when the browser may', async () => {
    answer({ [FEED_URL]: new Response(RSS) });

    const episodes = await service.fetchEpisodes(podcast);

    expect(requested).toEqual([FEED_URL]);
    expect(episodes.length).toBe(1);
    expect(episodes[0]).toEqual(jasmine.objectContaining({
      id: '42|u:https://cdn.test/feed-1.mp3',
      title: 'From the feed',
      audioUrl: 'https://cdn.test/feed-1.mp3',
      artworkUrl: 'https://img.test/show.jpg',
      duration: 3723,
    }));
  });

  describe('episode identity', () => {
    const item = (name: string, guid = '') => `<item><title>${name}</title>${guid}<enclosure url="https://cdn.test/${name}.mp3" /></item>`;
    const ids = async (items: string, id = podcast.id) => {
      (window.fetch as jasmine.Spy).and.resolveTo(new Response(`<rss><channel>${items}</channel></rss>`));
      return (await service.fetchEpisodes({ ...podcast, id })).map(e => e.id);
    };

    beforeEach(() => answer({}));

    it('uses the guid, or the audio url where there is none', async () => {
      expect(await ids(item('a', '<guid> one </guid>') + item('b') + item('c', '<guid> </guid>'))).toEqual([
        '42|g:one',
        '42|u:https://cdn.test/b.mp3',
        '42|u:https://cdn.test/c.mp3',
      ]);
    });

    it('uses the audio url for a guid the feed repeats', async () => {
      expect(await ids(item('a', '<guid>1</guid>') + item('b', '<guid>1</guid>'))).toEqual([
        '42|g:1',
        '42|u:https://cdn.test/b.mp3',
      ]);
    });

    it('keeps the same guid apart in two podcasts', async () => {
      expect(await ids(item('a', '<guid>1</guid>'), '7')).not.toEqual(await ids(item('a', '<guid>1</guid>'), '8'));
    });

    it('does not change when a new episode is published', async () => {
      const older = item('a', '<guid>1</guid>') + item('b');
      const before = await ids(older);
      expect((await ids(item('new', '<guid>2</guid>') + older)).slice(1)).toEqual(before);
    });

    it('hands over the original positions, counting items without audio', async () => {
      await ids('<item><title>text only</title></item>' + item('a', '<guid>1</guid>'));
      expect(migrate).toHaveBeenCalledOnceWith('42', [
        { id: '42|g:1', audioUrl: 'https://cdn.test/a.mp3', legacyIndex: 1 },
      ]);
    });
  });

  it('falls back to the index when the feed is blocked', async () => {
    answer({ [indexUrl('episodes')]: Response.json(INDEXED) });

    const episodes = await service.fetchEpisodes(podcast);

    expect(requested).toEqual([FEED_URL, indexUrl('episodes')]);
    expect(episodes.map(e => e.id)).toEqual(['42|g:a', '42|g:b']);
    expect(episodes[0]).toEqual(jasmine.objectContaining({
      title: 'From the index',
      description: 'About it',
      audioUrl: 'https://cdn.test/index-1.mp3',
      artworkUrl: 'https://img.test/ep.jpg',
      duration: 90,
      pubDate: new Date(1796119200 * 1000),
    }));
    expect(episodes[1]).toEqual(jasmine.objectContaining({
      title: 'Episode 2',
      artworkUrl: 'https://img.test/show.jpg',
    }));
  });

  it('falls back to the index when the feed url answers with something else', async () => {
    answer({
      [FEED_URL]: new Response('<html><body>Sign in</body></html>'),
      [indexUrl('episodes')]: Response.json(INDEXED),
    });

    const episodes = await service.fetchEpisodes(podcast);

    expect(episodes.length).toBe(2);
  });

  it('fails when the index does not know the feed either', async () => {
    answer({ [indexUrl('episodes')]: Response.json({ error: 'feed is not in the index' }, { status: 404 }) });

    await expectAsync(service.fetchEpisodes(podcast)).toBeRejectedWithError('could not load feed');
  });

  it('fails when the endpoint answers with the app shell instead of json', async () => {
    answer({ [indexUrl('episodes')]: new Response('<!doctype html><html></html>') });

    await expectAsync(service.fetchEpisodes(podcast)).toBeRejectedWithError('could not load feed');
  });

  it('describes a podcast from its feed, or from the index when blocked', async () => {
    answer({ [FEED_URL]: new Response(RSS) });
    expect(await loadFeedInfo(FEED_URL)).toEqual({
      title: 'Show from feed',
      author: 'Feed host',
      artworkUrl: 'https://img.test/feed.jpg',
      genre: 'Science',
      episodeCount: 1,
    });

    const indexed = { title: 'Indexed show', author: 'Host', artworkUrl: '', genre: 'News', episodeCount: 7 };
    (window.fetch as jasmine.Spy).and.callFake(async (input: RequestInfo | URL) => {
      if (String(input) === indexUrl('podcast')) return Response.json(indexed);
      throw new TypeError('Failed to fetch');
    });
    expect(await loadFeedInfo(FEED_URL)).toEqual(indexed);
  });
});
