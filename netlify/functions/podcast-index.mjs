/**
 * Feed lookups through the Podcast Index (https://podcastindex.org), for feeds
 * the browser cannot read itself: no CORS headers, or plain http on an https page.
 *
 *   GET /api/episodes?url=<feed url>   newest episodes of a feed
 *   GET /api/podcast?url=<feed url>    the feed's own title, author, artwork
 *
 * The index signs every request with a secret, which is why this runs here and
 * not in the app. Credentials come from the environment (Netlify UI, or a local
 * `.env` under `netlify dev`): PODCASTINDEX_KEY and PODCASTINDEX_SECRET.
 */
import { createHash } from 'node:crypto';

const API = 'https://api.podcastindex.org/api/1.0';
const USER_AGENT = 'pod/1.0';
const MAX_EPISODES = 50;
const UPSTREAM_TIMEOUT = 8000;

/** The index crawls on its own schedule; a few minutes at the CDN costs no freshness. */
const CACHE_FOUND = 'public, max-age=600, stale-while-revalidate=3600';
/** Short, so a feed that has just been added to the index shows up soon. */
const CACHE_NOT_FOUND = 'public, max-age=60';

export const config = { path: ['/api/episodes', '/api/podcast'] };

export default async function handler(req) {
  if (req.method !== 'GET') return json(405, { error: 'method not allowed' });

  const key = process.env.PODCASTINDEX_KEY;
  const secret = process.env.PODCASTINDEX_SECRET;
  if (!key || !secret) return json(503, { error: 'podcast index credentials are not configured' });

  const { pathname, searchParams } = new URL(req.url);
  const feedUrl = (searchParams.get('url') ?? '').trim();
  if (!isHttpUrl(feedUrl)) return json(400, { error: 'url must be an http(s) feed url' });

  const lookup = pathname.endsWith('/podcast') ? lookupPodcast : lookupEpisodes;
  try {
    // Directories disagree on the scheme of the same feed, so try both.
    const body =
      (await lookup(feedUrl, key, secret)) ?? (await lookup(swapScheme(feedUrl), key, secret));
    if (!body) return json(404, { error: 'feed is not in the index' }, CACHE_NOT_FOUND);
    return json(200, body, CACHE_FOUND);
  } catch {
    return json(502, { error: 'podcast index request failed' });
  }
}

async function lookupEpisodes(feedUrl, key, secret) {
  const params = new URLSearchParams({ url: feedUrl, max: String(MAX_EPISODES), fulltext: '' });
  const data = await callIndex('/episodes/byfeedurl', params, key, secret);
  if (!data?.items?.length) return null;
  return {
    episodes: data.items.map((item) => ({
      guid: item.guid ?? '',
      title: item.title ?? null,
      description: item.description ?? '',
      audioUrl: item.enclosureUrl ?? '',
      duration: item.duration ?? 0,
      /** Unix seconds. */
      published: item.datePublished ?? null,
      image: item.image ?? '',
    })),
  };
}

async function lookupPodcast(feedUrl, key, secret) {
  const data = await callIndex('/podcasts/byfeedurl', new URLSearchParams({ url: feedUrl }), key, secret);
  const feed = data?.feed;
  // An unknown feed comes back as an empty list instead of an object.
  if (!feed || Array.isArray(feed) || !feed.title) return null;
  return {
    title: feed.title,
    author: feed.author ?? '',
    artworkUrl: feed.artwork || feed.image || '',
    genre: firstCategory(feed.categories),
    episodeCount: feed.episodeCount ?? 0,
  };
}

/** Resolves to the parsed answer, or null where the index does not know the feed. */
async function callIndex(path, params, key, secret) {
  const date = String(Math.floor(Date.now() / 1000));
  const res = await fetch(`${API}${path}?${params}`, {
    headers: {
      'User-Agent': USER_AGENT,
      'X-Auth-Key': key,
      'X-Auth-Date': date,
      Authorization: createHash('sha1').update(key + secret + date).digest('hex'),
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
  });
  if (res.status === 400) return null;
  if (!res.ok) throw new Error(`podcast index answered ${res.status}`);
  const data = await res.json();
  return String(data.status) === 'false' ? null : data;
}

/** Categories arrive as `{ "<id>": "<name>" }`; tolerate a list of `{ id, name }` too. */
function firstCategory(categories) {
  const first = Object.values(categories ?? {})[0];
  return (typeof first === 'string' ? first : first?.name) ?? '';
}

function isHttpUrl(value) {
  if (!value || value.length > 2048) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function swapScheme(url) {
  return url.startsWith('https://') ? `http://${url.slice(8)}` : `https://${url.slice(7)}`;
}

function json(status, body, cdnCache) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8' };
  if (cdnCache) {
    // Cached at the CDN only; the browser always revalidates, and the app keeps
    // its own short-lived cache for the home screen.
    headers['Cache-Control'] = 'public, max-age=0, must-revalidate';
    headers['Netlify-CDN-Cache-Control'] = cdnCache;
    headers['Netlify-Vary'] = 'query=url';
  } else {
    headers['Cache-Control'] = 'no-store';
  }
  return new Response(JSON.stringify(body), { status, headers });
}
