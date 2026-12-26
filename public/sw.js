/**
 * POD service worker.
 *
 * Angular's generated `ngsw-worker.js` is imported at the bottom of this file
 * and owns the app shell. A client is controlled by exactly one worker, so ngsw
 * and a second custom worker cannot both be registered at scope `/` — the later
 * registration replaces the earlier one. This wrapper is therefore what
 * `provideServiceWorker()` points at, and it keeps only the three jobs ngsw has
 * no answer for:
 *
 *   - downloading an episode on demand, streamed into the cache with progress
 *   - serving those cached bytes back to <audio>
 *   - caching artwork, which ngsw declines because the responses are opaque
 *
 * The fetch listener is registered BEFORE the import so that it runs first, and
 * it calls stopImmediatePropagation() on the events it claims: ngsw must never
 * see them, because a second respondWith() on one event throws.
 */

const AUDIO_CACHE = 'pod-audio-v1';
const IMAGE_CACHE = 'pod-images-v1';

/** The shell cache this worker kept before ngsw took the job over. */
const LEGACY_APP_CACHE = 'pod-app-v1';

const AUDIO_EXT = /\.(mp3|m4a|m4b|aac|ogg|oga|opus|wav|flac)(\?|$)/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif)(\?|$)/i;

/**
 * Cross-origin media is ours; everything else belongs to ngsw. `destination` is
 * the honest signal, with the extension test as a fallback for the browsers
 * that leave it empty on media preloads.
 */
function claim(req) {
  if (req.method !== 'GET') return null;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) return null;

  const dest = req.destination;
  if (dest === 'audio' || dest === 'video' || AUDIO_EXT.test(url.pathname)) return serveAudio;
  if (dest === 'image' || IMAGE_EXT.test(url.pathname)) return serveImage;
  return null;
}

self.addEventListener('fetch', (event) => {
  const handler = claim(event.request);
  if (!handler) return; // ngsw's listener picks it up
  event.stopImmediatePropagation();
  event.respondWith(handler(event.request));
});

self.addEventListener('activate', (event) => {
  // Installs predating ngsw still carry the hand-rolled shell cache.
  event.waitUntil(caches.delete(LEGACY_APP_CACHE));
});

async function serveImage(req) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(req.url);
  if (cached) return cached;
  try {
    const fresh = await fetch(req, { mode: 'no-cors' });
    if (fresh.type === 'opaque' || fresh.ok) cache.put(req.url, fresh.clone());
    return fresh;
  } catch {
    return Response.error();
  }
}

async function serveAudio(req) {
  const cache = await caches.open(AUDIO_CACHE);
  const cached = await cache.match(req.url);
  if (!cached) return fetch(req);
  // The browser can only jump within audio that is served in ranges. It does
  // that by itself for opaque responses, whose original headers it can see;
  // for the ones this worker put together, it is up to us.
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') ?? '');
  return cached.type === 'opaque' || !range ? cached : serveRange(cached, range);
}

async function serveRange(cached, [, from, to]) {
  const body = await cached.blob();
  const start = Number(from);
  const end = to ? Math.min(Number(to), body.size - 1) : body.size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${body.size}` } });
  }
  return new Response(body.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg',
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${body.size}`,
    },
  });
}

// --- Message handling ---
self.addEventListener('message', (event) => {
  const { type } = event.data ?? {};
  const port = event.ports[0] ?? null;

  if (type === 'DOWNLOAD') {
    event.waitUntil(handleDownload(event.data, port));
  } else if (type === 'DELETE') {
    event.waitUntil(handleDelete(event.data.url, port));
  } else if (type === 'LIST_CACHED') {
    event.waitUntil(handleList(port));
  }
});

/** Shorter than the silence after which the app gives a download up. */
const SIGN_OF_LIFE_MS = 5000;

/**
 * Stores the audio at `data.url` and answers with `progress` messages, then
 * `done` or `error` with a reason. Whether the stored bytes are playable audio
 * is for the app to find out: only a page has an <audio> element.
 */
async function handleDownload({ url }, port) {
  const signOfLife = setInterval(() => port?.postMessage({ type: 'alive' }), SIGN_OF_LIFE_MS);
  try {
    const cache = await caches.open(AUDIO_CACHE);
    const response = await fetchAudio(url);
    // Resolves once the whole body is on disk, and stores nothing otherwise.
    await cache.put(url, response.type === 'opaque' ? response : counted(response, port));
    port?.postMessage({ type: 'done' });
  } catch (err) {
    port?.postMessage({ type: 'error', reason: failureReason(err) });
  } finally {
    clearInterval(signOfLife);
  }
}

class HttpError extends Error {}

async function fetchAudio(url) {
  let response;
  try {
    // CORS gives us a readable status, and a readable body to measure.
    response = await fetch(url, { mode: 'cors', cache: 'no-store' });
  } catch {
    // The host does not let us read it. An opaque response can still be stored
    // and played, but may just as well be an error page.
    return fetch(url, { mode: 'no-cors', cache: 'no-store' });
  }
  if (!response.ok) throw new HttpError(`HTTP ${response.status}`);
  return response;
}

function failureReason(err) {
  if (err?.name === 'QuotaExceededError') return 'storage';
  if (err instanceof HttpError) return 'unavailable';
  return self.navigator.onLine ? 'unknown' : 'offline';
}

/**
 * The same response, reporting progress as its bytes pass through. Streaming
 * keeps the episode out of memory: a long one is well over 100MB.
 */
function counted(response, port) {
  const contentLength = Number(response.headers.get('content-length') ?? '0');
  let received = 0;
  let reported = 0;
  const counter = new TransformStream({
    transform(chunk, controller) {
      received += chunk.byteLength;
      // A compressed response can be larger than its content-length.
      const pct = contentLength > 0 ? Math.min(99, Math.round((received / contentLength) * 99)) : 0;
      if (pct > reported) {
        reported = pct;
        port?.postMessage({ type: 'progress', pct });
      }
      controller.enqueue(chunk);
    },
  });
  return new Response(response.body.pipeThrough(counter), {
    status: 200,
    headers: { 'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg' },
  });
}

async function handleDelete(url, port) {
  try {
    const cache = await caches.open(AUDIO_CACHE);
    await cache.delete(url);
    port?.postMessage({ type: 'deleted' });
  } catch (err) {
    port?.postMessage({ type: 'error', reason: String(err) });
  }
}

async function handleList(port) {
  const cache = await caches.open(AUDIO_CACHE);
  const keys = await cache.keys();
  port?.postMessage({ type: 'cached_list', urls: keys.map(r => r.url) });
}

// Last: ngsw registers its own listeners here and handles everything above
// declined to claim.
importScripts('./ngsw-worker.js');
