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
const IMAGE_CACHE = 'pod-images-v2';

/** Could hold error responses stored as artwork, which never recovered. */
const LEGACY_IMAGE_CACHE = 'pod-images-v1';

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
  event.respondWith(handler(event.request, event));
});

self.addEventListener('activate', (event) => {
  // Installs predating ngsw still carry the hand-rolled shell cache.
  event.waitUntil(Promise.all([caches.delete(LEGACY_APP_CACHE), caches.delete(LEGACY_IMAGE_CACHE)]));
});

async function serveImage(req, event) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(req.url);
  if (!cached) return fetchImage(req.url, cache, event).catch(() => Response.error());
  // An opaque copy may be an error page: its status is hidden. Show it, but
  // refresh it so that a bad one is gone the next time.
  if (cached.type === 'opaque') {
    event.waitUntil(fetchImage(req.url, cache, event).catch(() => {}));
  }
  return cached;
}

/** Asks for a readable response first, to keep errors out of the cache. */
async function fetchImage(url, cache, event) {
  const readable = await fetch(url, { mode: 'cors', credentials: 'omit' }).catch(() => null);
  const fresh = readable?.ok ? readable : await fetch(url, { mode: 'no-cors' });
  // A readable error means the opaque answer is probably one too.
  if (!readable || readable.ok) {
    event.waitUntil(cache.put(url, fresh.clone()).catch(() => {}));
  }
  return fresh;
}

async function serveAudio(req) {
  const cache = await caches.open(AUDIO_CACHE);
  const cached = await cache.match(req.url);
  if (!cached) return fetch(req);
  // Opaque copies can only be passed on as they are.
  return cached.type === 'opaque' ? cached : withRange(req, cached);
}

/**
 * <audio> needs the size to know an episode's length, and byte ranges to seek
 * in it. The stored copy was streamed into the cache and carries neither.
 */
async function withRange(req, cached) {
  const blob = await cached.blob();
  const headers = {
    'Content-Type': cached.headers.get('Content-Type') || 'audio/mpeg',
    'Accept-Ranges': 'bytes',
  };
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '') ?? [];
  if (!from && !to) {
    return new Response(blob, { headers: { ...headers, 'Content-Length': String(blob.size) } });
  }

  // "bytes=-500" asks for the last 500 bytes.
  const start = from ? Number(from) : Math.max(0, blob.size - Number(to));
  const end = from && to ? Math.min(Number(to), blob.size - 1) : blob.size - 1;
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      ...headers,
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${blob.size}`,
    },
  });
}

// --- Message handling ---
// The app now deletes and lists through Cache Storage itself; DELETE and
// LIST_CACHED stay for tabs still running an older version.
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

async function handleDownload(data, port) {
  const { id, url } = data;
  try {
    let response = null;
    let opaque = false;

    // Try CORS — gives us a readable body for progress tracking
    try {
      response = await fetch(url, { mode: 'cors', cache: 'no-store' });
    } catch {
      response = null;
    }
    // A readable error is a failed download, not something to store as audio.
    if (response && !response.ok) throw new Error(`audio server answered ${response.status}`);

    if (!response) {
      // no-cors: opaque response — body unreadable, but the browser can cache and
      // serve it to <audio> elements just fine
      response = await fetch(url, { mode: 'no-cors', cache: 'no-store' });
      opaque = true;
    }

    if (opaque) {
      const cache = await caches.open(AUDIO_CACHE);
      await cache.put(url, response);
      port?.postMessage({ type: 'progress', id, pct: 100 });
      port?.postMessage({ type: 'done', id });
      return;
    }

    // Stream straight into the cache, counting bytes as they pass through so we
    // can report progress without ever holding the whole episode in memory —
    // a long episode is well over 100MB, and buffering it used to cost that in RAM.
    const contentLength = Number(response.headers.get('content-length') ?? '0');
    let received = 0;

    const counter = new TransformStream({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (contentLength > 0 && port) {
          port.postMessage({ type: 'progress', id, pct: Math.round((received / contentLength) * 99) });
        }
        controller.enqueue(chunk);
      },
    });

    const stored = new Response(response.body.pipeThrough(counter), {
      status: 200,
      headers: { 'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg' },
    });
    const cache = await caches.open(AUDIO_CACHE);
    // Resolves once the stream has been drained to disk.
    await cache.put(url, stored);

    port?.postMessage({ type: 'progress', id, pct: 100 });
    port?.postMessage({ type: 'done', id });
  } catch (err) {
    port?.postMessage({ type: 'error', id, message: String(err) });
  }
}

async function handleDelete(url, port) {
  const cache = await caches.open(AUDIO_CACHE);
  await cache.delete(url);
  port?.postMessage({ type: 'deleted' });
}

async function handleList(port) {
  const cache = await caches.open(AUDIO_CACHE);
  const keys = await cache.keys();
  port?.postMessage({ type: 'cached_list', urls: keys.map(r => r.url) });
}

// The dev server has no ngsw build, and caching the app shell would hide code
// changes. `main.ts` registers this file as `sw.js?dev` there, which leaves
// downloads and artwork only; taking over at once is ngsw's job otherwise.
if (new URL(self.location.href).searchParams.has('dev')) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
} else {
  // Last: ngsw registers its own listeners here and handles everything above
  // declined to claim.
  importScripts('./ngsw-worker.js');
}
