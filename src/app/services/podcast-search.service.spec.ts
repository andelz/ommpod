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
      id: '42|u:https://cdn.test/feed-1.mp3',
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

  it('fails when the endpoint is not there, as under plain `ng serve`', async () => {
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

  describe('episode identity', () => {
    interface Item { guid?: string; url: string }

    const rss = (items: Item[]) => new Response(`<?xml version="1.0"?><rss version="2.0"><channel>${items
      .map(i => `<item><title>t</title>${i.guid === undefined ? '' : `<guid>${i.guid}</guid>`}<enclosure url="${i.url}" /></item>`)
      .join('')}</channel></rss>`);
    const index = (items: Item[]) => Response.json({
      episodes: items.map(i => ({
        guid: i.guid ?? '', title: 't', description: '', audioUrl: i.url, duration: 0, published: null, image: '',
      })),
    });

    async function idsFrom(res: Response, source: 'feed' | 'index' = 'feed', of = podcast): Promise<string[]> {
      const url = source === 'feed' ? FEED_URL : indexUrl('episodes');
      const fake = async (input: RequestInfo | URL) => {
        if (String(input) === url) return res;
        throw new TypeError('Failed to fetch');
      };
      if (jasmine.isSpy(window.fetch)) (window.fetch as jasmine.Spy).and.callFake(fake);
      else spyOn(window, 'fetch').and.callFake(fake);
      return (await service.fetchEpisodes(of)).map(e => e.id);
    }

    it('uses the trimmed guid', async () => {
      expect(await idsFrom(rss([{ guid: '  ep-1\n', url: 'https://c.test/1.mp3' }]))).toEqual(['42|g:ep-1']);
    });

    it('uses the audio url when the guid is missing or empty', async () => {
      expect(await idsFrom(rss([{ url: 'https://c.test/1.mp3' }, { guid: ' ', url: 'https://c.test/2.mp3' }])))
        .toEqual(['42|u:https://c.test/1.mp3', '42|u:https://c.test/2.mp3']);
    });

    it('uses the audio url for every item that shares a guid, in either order', async () => {
      const items = [
        { guid: 'x', url: 'https://c.test/1.mp3' },
        { guid: 'x', url: 'https://c.test/2.mp3' },
        { guid: 'y', url: 'https://c.test/3.mp3' },
      ];
      const forward = await idsFrom(rss(items));
      const backward = await idsFrom(rss([...items].reverse()));
      expect(forward).toEqual(['42|u:https://c.test/1.mp3', '42|u:https://c.test/2.mp3', '42|g:y']);
      expect(backward).toEqual([...forward].reverse());
    });

    it('lists the same item once', async () => {
      const item = { guid: 'x', url: 'https://c.test/1.mp3' };
      expect((await idsFrom(rss([item, item]))).length).toBe(1);
    });

    it('keeps the same guid in two podcasts apart', async () => {
      const items = [{ guid: '1', url: 'https://c.test/1.mp3' }];
      const first = await idsFrom(rss(items));
      const second = await idsFrom(rss(items), 'feed', { ...podcast, id: '43' });
      expect(first).not.toEqual(second);
    });

    it('gives the same ids from the feed and from the index in another order', async () => {
      const items = [
        { guid: 'a', url: 'https://c.test/1.mp3' },
        { guid: 'b', url: 'https://c.test/2.mp3' },
        { url: 'https://c.test/3.mp3' },
      ];
      const fromFeed = await idsFrom(rss(items));
      const fromIndex = await idsFrom(index([...items].reverse()), 'index');
      expect(fromIndex).toEqual([...fromFeed].reverse());
    });

    it('keeps older ids when a new item appears at the top', async () => {
      const items = [{ guid: 'a', url: 'https://c.test/1.mp3' }, { url: 'https://c.test/2.mp3' }];
      const before = await idsFrom(rss(items));
      const after = await idsFrom(rss([{ guid: 'new', url: 'https://c.test/0.mp3' }, ...items]));
      expect(after.slice(1)).toEqual(before);
    });
  });
});
