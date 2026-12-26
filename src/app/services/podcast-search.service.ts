import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { audioUrlId, Podcast, Episode } from '../models/podcast.model';
import { CarryOverService } from './carry-over.service';

interface ItunesResult {
  collectionId: number;
  collectionName: string;
  artistName: string;
  feedUrl: string;
  artworkUrl600: string;
  primaryGenreName: string;
  trackCount: number;
}

interface ItunesResponse {
  resultCount: number;
  results: ItunesResult[];
}

@Injectable({ providedIn: 'root' })
export class PodcastSearchService {
  private http = inject(HttpClient);
  private carryOver = inject(CarryOverService);

  search(term: string): Observable<Podcast[]> {
    const url = `https://itunes.apple.com/search?media=podcast&term=${encodeURIComponent(term)}&limit=20`;
    return this.http.get<ItunesResponse>(url).pipe(
      map(res => res.results
        .filter(r => r.feedUrl)
        .map(r => ({
          id: String(r.collectionId),
          title: r.collectionName,
          author: r.artistName,
          feedUrl: r.feedUrl,
          artworkUrl: r.artworkUrl600,
          genre: r.primaryGenreName,
          episodeCount: r.trackCount,
        }))
      )
    );
  }

  async fetchEpisodes(podcast: Podcast): Promise<Episode[]> {
    const items = await loadFeedItems(podcast.feedUrl);
    const identified = identifyEpisodes(podcast, items);
    await this.carryOver.run(
      podcast.id,
      identified.map(({ episode, legacyIndex }) => ({ id: episode.id, audioUrl: episode.audioUrl, legacyIndex })),
    );
    return identified.map(e => e.episode);
  }
}

/** An episode together with the place it had in the source that answered. */
interface IdentifiedEpisode {
  episode: Episode;
  /** Index among all items of the load, which is what episode IDs were built
   *  from before they became stable. Only the carry-over needs it. */
  legacyIndex: number;
}

/**
 * The only place that builds episode IDs. An ID comes from the item's own
 * `guid`, or from its audio URL when the `guid` is missing or not unique in
 * the load, so it depends neither on the position nor on the source. The `|`
 * keeps it apart from the old `<podcastId>-<index>` IDs.
 */
function identifyEpisodes(podcast: Podcast, items: FeedItem[]): IdentifiedEpisode[] {
  const playable = items
    .map((item, legacyIndex) => ({ item, legacyIndex }))
    .filter(({ item }) => item.audioUrl);

  const guidCount = new Map<string, number>();
  for (const { item } of playable) {
    guidCount.set(item.guid, (guidCount.get(item.guid) ?? 0) + 1);
  }

  const seen = new Set<string>();
  const result: IdentifiedEpisode[] = [];
  for (const { item, legacyIndex } of playable) {
    const id = item.guid && guidCount.get(item.guid) === 1
      ? `${podcast.id}|g:${item.guid}`
      : audioUrlId(podcast.id, item.audioUrl);
    if (seen.has(id)) continue; // the same audio listed twice
    seen.add(id);
    result.push({
      legacyIndex,
      episode: {
        id,
        podcastId: podcast.id,
        podcastTitle: podcast.title,
        title: item.title ?? `Episode ${legacyIndex + 1}`,
        description: item.description,
        audioUrl: item.audioUrl,
        artworkUrl: item.artworkUrl || podcast.artworkUrl,
        duration: item.duration,
        pubDate: item.pubDate ?? new Date(),
        downloaded: false,
      },
    });
  }
  return result;
}

const MAX_EPISODES = 50;
const DIRECT_TIMEOUT = 8000;
const INDEX_TIMEOUT = 10000;

/** One feed item, whichever source it came from. */
interface FeedItem {
  /** The item's own identifier, trimmed. Empty when it has none. */
  guid: string;
  /** Undefined when the item carries no title at all. */
  title: string | undefined;
  description: string;
  audioUrl: string;
  artworkUrl: string;
  duration: number;
  pubDate: Date | undefined;
}

/** What the feed says about itself, for podcasts no directory search turned up. */
export interface FeedInfo {
  title: string;
  author: string;
  artworkUrl: string;
  genre: string;
  episodeCount: number;
}

/**
 * The feed itself comes first: it is the freshest source and costs nothing.
 * Feeds the browser cannot read (no CORS headers, plain http on an https page)
 * are looked up in the Podcast Index through the app's own `/api` endpoints.
 */
async function loadFeedItems(feedUrl: string): Promise<FeedItem[]> {
  try {
    return parseRssItems(await fetchRssFeed(feedUrl));
  } catch {
    const { episodes } = await fetchFromIndex<{ episodes: IndexedEpisode[] }>('episodes', feedUrl);
    return episodes.slice(0, MAX_EPISODES).map(e => ({
      guid: e.guid?.trim() ?? '',
      title: e.title?.trim(),
      description: e.description.trim(),
      audioUrl: e.audioUrl,
      artworkUrl: e.image,
      duration: e.duration,
      pubDate: e.published ? new Date(e.published * 1000) : undefined,
    }));
  }
}

export async function loadFeedInfo(feedUrl: string): Promise<FeedInfo> {
  try {
    return parseRssChannel(await fetchRssFeed(feedUrl));
  } catch {
    return fetchFromIndex<FeedInfo>('podcast', feedUrl);
  }
}

/** Shape of `/api/episodes`, see netlify/functions/podcast-index.mjs. */
interface IndexedEpisode {
  /** Empty when the feed item has none. */
  guid?: string;
  title: string | null;
  description: string;
  audioUrl: string;
  duration: number;
  /** Unix seconds. */
  published: number | null;
  image: string;
}

async function fetchFromIndex<T>(endpoint: 'episodes' | 'podcast', feedUrl: string): Promise<T> {
  try {
    const res = await fetch(
      `/api/${endpoint}?url=${encodeURIComponent(feedUrl)}`,
      { signal: AbortSignal.timeout(INDEX_TIMEOUT) }
    );
    if (res.ok) return await res.json() as T;
  } catch { /* fall through */ }
  throw new Error('could not load feed');
}

/** Works only where the feed's server allows cross-origin reads. */
async function fetchRssFeed(feedUrl: string): Promise<string> {
  const res = await fetch(feedUrl, { signal: AbortSignal.timeout(DIRECT_TIMEOUT) });
  if (!res.ok) throw new Error('could not load feed');
  const text = await res.text();
  if (!text.includes('<rss') && !text.includes('<feed')) throw new Error('could not load feed');
  return text;
}

function parseXml(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('invalid feed xml');
  return doc;
}

const ITUNES_NS = 'http://www.itunes.com/dtds/podcast-1.0.dtd';
const MEDIA_NS = 'http://search.yahoo.com/mrss/';

function parseRssItems(xml: string): FeedItem[] {
  const items = Array.from(parseXml(xml).querySelectorAll('item'));
  return items.slice(0, MAX_EPISODES).map(item => {
    const pubDateStr = item.querySelector('pubDate')?.textContent ?? '';
    return {
      guid: item.querySelector('guid')?.textContent?.trim() ?? '',
      title: item.querySelector('title')?.textContent?.trim(),
      description: item.querySelector('description')?.textContent?.trim() ?? '',
      audioUrl: item.querySelector('enclosure')?.getAttribute('url') ?? '',
      artworkUrl:
        item.querySelector('image')?.getAttribute('href') ??
        item.querySelector('image href')?.textContent ??
        item.getElementsByTagNameNS(ITUNES_NS, 'image')[0]?.getAttribute('href') ??
        item.getElementsByTagNameNS(MEDIA_NS, 'content')[0]?.getAttribute('url') ??
        item.getElementsByTagNameNS(MEDIA_NS, 'thumbnail')[0]?.getAttribute('url') ??
        '',
      duration: parseDuration(item.querySelector('duration')?.textContent ?? '0'),
      pubDate: pubDateStr ? new Date(pubDateStr) : undefined,
    };
  });
}

function parseRssChannel(xml: string): FeedInfo {
  const channel = parseXml(xml).querySelector('channel');
  if (!channel) throw new Error('invalid feed xml');
  const direct = (name: string) =>
    Array.from(channel.children).find(c => c.localName === name && !c.namespaceURI?.includes('itunes'));
  return {
    title: direct('title')?.textContent?.trim() ?? '',
    author: channel.getElementsByTagNameNS(ITUNES_NS, 'author')[0]?.textContent?.trim() ?? '',
    artworkUrl:
      channel.getElementsByTagNameNS(ITUNES_NS, 'image')[0]?.getAttribute('href') ??
      direct('image')?.querySelector('url')?.textContent?.trim() ??
      '',
    genre: channel.getElementsByTagNameNS(ITUNES_NS, 'category')[0]?.getAttribute('text') ?? '',
    episodeCount: channel.querySelectorAll('item').length,
  };
}

function parseDuration(s: string): number {
  if (!s) return 0;
  const parts = s.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(s) || 0;
}
