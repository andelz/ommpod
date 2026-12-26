import { provideZonelessChangeDetection, Provider, EnvironmentProviders } from '@angular/core';
import { provideTranslateLoader, provideTranslateService, TranslateNoOpLoader } from '@ngx-translate/core';
import { Episode } from './models/podcast.model';
import { DB_NAME } from './services/persistence.service';

/** Helpers for specs. Not part of the app. */

let dbCount = 0;

export function freshDbName(): string {
  return `pod-test-${Date.now()}-${dbCount++}`;
}

/** What nearly every service spec needs, with a database of its own. */
export function provideTesting(dbName = freshDbName()): (Provider | EnvironmentProviders)[] {
  return [
    provideZonelessChangeDetection(),
    provideTranslateService({ loader: provideTranslateLoader(TranslateNoOpLoader) }),
    { provide: DB_NAME, useValue: dbName },
  ];
}

export function testEpisode(id: string, overrides: Partial<Episode> = {}): Episode {
  return {
    id,
    podcastId: 'p1',
    podcastTitle: 'Show',
    title: id,
    description: '',
    audioUrl: `https://cdn.test/${encodeURIComponent(id)}.mp3`,
    artworkUrl: '',
    duration: 0,
    pubDate: new Date(0),
    downloaded: false,
    ...overrides,
  };
}

/** Waits until `check` holds; fails with `what` when it never does. */
export async function until(check: () => unknown, what = 'condition', ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  expect().nothing(); // having got here is what the spec checks
}

/** A real, silent clip, so that specs see the events a browser really sends. */
export function clipUrl(seconds: number): string {
  const rate = 8000;
  const samples = Math.round(seconds * rate);
  const view = new DataView(new ArrayBuffer(44 + samples));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  new Uint8Array(view.buffer, 44).fill(128);
  return URL.createObjectURL(new Blob([view.buffer], { type: 'audio/wav' }));
}

type WorkerMessage = { type: string; url?: string };

/** Stands in for the service worker: answers each message through its port. */
export function fakeWorker(answer: (message: WorkerMessage, port: MessagePort) => void) {
  const messages: WorkerMessage[] = [];
  const worker = {
    postMessage(message: WorkerMessage, [port]: MessagePort[]) {
      messages.push(message);
      answer(message, port);
    },
  } as unknown as ServiceWorker;
  return { worker, messages };
}
