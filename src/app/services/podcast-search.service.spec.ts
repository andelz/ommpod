import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Podcast } from '../models/podcast.model';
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
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient()],
    });
    service = TestBed.inject(PodcastSearchService);
  });

  it('reads the feed itself when the browser may', async () => {
    answer({ [FEED_URL]: new Response(RSS) });

    const episodes = await service.fetchEpisodes(podcast);

    expect(requested).toEqual([FEED_URL]);
    expect(episodes.length).toBe(1);
    expect(episodes[0]).toEqual(jasmine.objectContaining({
      id: '42-0',
      title: 'From the feed',
      audioUrl: 'https://cdn.test/feed-1.mp3',
      artworkUrl: 'https://img.test/show.jpg',
      duration: 3723,
    }));
  });

  it('falls back to the index when the feed is blocked', async () => {
    answer({ [indexUrl('episodes')]: Response.json(INDEXED) });

    const episodes = await service.fetchEpisodes(podcast);

    expect(requested).toEqual([FEED_URL, indexUrl('episodes')]);
    expect(episodes.map(e => e.id)).toEqual(['42-0', '42-1']);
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
