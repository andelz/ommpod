import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Episode } from '../models/podcast.model';
import { clipUrl, fakeWorker, freshDbName, provideTesting, testEpisode, until } from '../testing';
import { DownloadFailure, DownloadService } from './download.service';
import { PersistenceService } from './persistence.service';
import { StorageService } from './storage.service';

function episode(id: string, audioUrl: string): Episode {
  return testEpisode(id, { audioUrl });
}

/** Lets the fire-and-forget `init()` chain settle before we assert on it. */
function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

describe('DownloadService reconciliation', () => {
  const kept = episode('kept', 'https://cdn.test/kept.mp3');
  const orphan = episode('orphan', 'https://cdn.test/orphan.mp3');

  let stored: Episode[];
  let deleted: string[];

  function setup(opts: { sw: boolean; cached: string[] | 'never-answers' }) {
    spyOn(DownloadService.prototype as unknown as { getSW(): Promise<unknown> }, 'getSW')
      .and.resolveTo(opts.sw ? ({} as ServiceWorker) : null);

    spyOn(DownloadService.prototype, 'listDownloadedUrls').and.callFake(() =>
      opts.cached === 'never-answers'
        ? new Promise<string[]>(() => {})
        : Promise.resolve(opts.cached),
    );

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: PersistenceService,
          useValue: {
            getDownloadedEpisodes: () => Promise.resolve(stored),
            deleteDownloadMeta: (id: string) => {
              deleted.push(id);
              return Promise.resolve();
            },
          },
        },
        { provide: StorageService, useValue: { claimPersistence: () => Promise.resolve(true) } },
      ],
    });
  }

  beforeEach(() => {
    stored = [kept, orphan];
    deleted = [];
  });

  it('drops metadata whose audio is no longer in the cache', async () => {
    setup({ sw: true, cached: [kept.audioUrl] });

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([orphan.id]);
    expect(service.downloadedEpisodes().map(e => e.id)).toEqual([kept.id]);
  });

  it('keeps everything when the cache still holds it all', async () => {
    setup({ sw: true, cached: [kept.audioUrl, orphan.audioUrl] });

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([]);
    expect(service.downloadedEpisodes().length).toBe(2);
  });

  // Without a service worker the cache listing comes back empty, which looks
  // exactly like "everything was evicted". Deleting on that would wipe the
  // user's whole download list on a browser that simply has no SW.
  it('deletes nothing when there is no service worker to ask', async () => {
    setup({ sw: false, cached: [] });

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([]);
    expect(service.downloadedEpisodes().length).toBe(2);
  });

  it('deletes nothing when the service worker never answers', async () => {
    setup({ sw: true, cached: 'never-answers' });

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([]);
    expect(service.downloadedEpisodes().length).toBe(2);
  });

  it('keeps a download that was added while the worker was starting', async () => {
    let answer!: (urls: string[]) => void;
    setup({ sw: true, cached: [] });
    (DownloadService.prototype.listDownloadedUrls as jasmine.Spy).and.returnValue(
      new Promise<string[]>(resolve => (answer = resolve)),
    );
    const service = TestBed.inject(DownloadService);
    await flush();
    const added = episode('added', 'https://cdn.test/added.mp3');
    service.downloadedEpisodes.update(list => [added, ...list]);

    answer([kept.audioUrl]);
    await flush();

    expect(service.downloadedEpisodes().map(e => e.id)).toEqual([added.id, kept.id]);
  });
});

describe('DownloadService as the play queue', () => {
  let dbName: string;
  let service: DownloadService;
  let onDownload: (port: MessagePort) => void;
  let messages: { type: string; url?: string }[];

  async function start(worker = true): Promise<void> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        ...provideTesting(dbName),
        { provide: StorageService, useValue: { claimPersistence: () => Promise.resolve(true) } },
      ],
    });
    const fake = fakeWorker((message, port) => {
      if (message.type === 'DOWNLOAD') onDownload(port);
      else port.postMessage({ type: 'deleted' });
    });
    messages = fake.messages;
    service = TestBed.inject(DownloadService);
    spyOn(service as unknown as { getSW(): Promise<unknown> }, 'getSW').and.resolveTo(worker ? fake.worker : null);
    // The fake worker has no cache to compare with.
    spyOn(service, 'listDownloadedUrls').and.callFake(async () => service.downloadedEpisodes().map(e => e.audioUrl));
    await service.loaded;
  }

  const ids = () => service.downloadedEpisodes().map(e => e.id);
  const playable = (id: string) => episode(id, clipUrl(0.1));

  async function expectFailure(e: Episode, reason: DownloadFailure): Promise<void> {
    await expectAsync(service.download(e)).toBeRejectedWith(jasmine.objectContaining({ reason }));
    expect(ids()).toEqual([]);
    expect(service.progress()).toEqual({});
    expect(await TestBed.inject(PersistenceService).getDownloadedEpisodes()).toEqual([]);
  }

  beforeEach(async () => {
    dbName = freshDbName();
    onDownload = port => port.postMessage({ type: 'done' });
    await start();
  });

  it('puts a new download on top and keeps the order after a reload', async () => {
    for (const id of ['b', 'a', 'c']) await service.download(playable(id));
    expect(ids()).toEqual(['c', 'a', 'b']);
    await start();
    expect(ids()).toEqual(['c', 'a', 'b']);
  });

  it('keeps a move after a reload, and still puts the next download on top', async () => {
    for (const id of ['b', 'a', 'c']) await service.download(playable(id));
    await service.move(0, 2);
    expect(ids()).toEqual(['a', 'b', 'c']);
    await start();
    expect(ids()).toEqual(['a', 'b', 'c']);
    await service.download(playable('d'));
    await start();
    expect(ids()).toEqual(['d', 'a', 'b', 'c']);
  });

  it('puts the old order back when a move cannot be stored', async () => {
    for (const id of ['b', 'a']) await service.download(playable(id));
    spyOn(TestBed.inject(PersistenceService), 'putDownloadOrder').and.rejectWith(new Error('no'));
    await expectAsync(service.move(0, 1)).toBeRejected();
    expect(ids()).toEqual(['a', 'b']);
  });

  it('knows what comes after an episode', async () => {
    const [a, b] = [playable('a'), playable('b')];
    await service.download(b);
    await service.download(a);
    expect(service.nextAfter(a)?.id).toBe('b');
    expect(service.nextAfter(b)).toBeNull();
    expect(service.nextAfter(playable('other'))).toBeNull();
  });

  it('shows progress until the audio has proved playable', async () => {
    const a = playable('a');
    let port!: MessagePort;
    onDownload = p => (port = p);
    const done = service.download(a);
    expect(service.progress()['a']).toBe(0);
    await until(() => port, 'the request');
    port.postMessage({ type: 'progress', pct: 40 });
    await until(() => service.progress()['a'] === 40, 'progress');
    expect(ids()).toEqual([]);
    port.postMessage({ type: 'done' });
    await done;
    expect(service.progress()['a']).toBe(100);
    expect(service.isDownloaded(a)).toBeTrue();
  });

  it('reports the reason the worker gives, and leaves nothing behind', async () => {
    onDownload = port => port.postMessage({ type: 'error', reason: 'unavailable' });
    await expectFailure(playable('a'), 'unavailable');
    expect(messages.at(-1)?.type).toBe('DELETE');
  });

  it('says when the storage is full, in the worker or in the database', async () => {
    onDownload = port => port.postMessage({ type: 'error', reason: 'storage' });
    await expectFailure(playable('a'), 'storage');

    onDownload = port => port.postMessage({ type: 'done' });
    spyOn(TestBed.inject(PersistenceService), 'putDownloadMeta').and
      .rejectWith(new DOMException('full', 'QuotaExceededError'));
    await expectFailure(playable('b'), 'storage');
    expect(messages.at(-1)?.type).toBe('DELETE');
  });

  it('deletes a stored response that is not audio', async () => {
    const page = URL.createObjectURL(new Blob(['<h1>Not found</h1>'], { type: 'text/html' }));
    await expectFailure(episode('a', page), 'unavailable');
    expect(messages.at(-1)).toEqual({ type: 'DELETE', url: page });
  });

  it('fails without a worker, and opens nothing', async () => {
    await start(false);
    const click = spyOn(HTMLAnchorElement.prototype, 'click');
    await expectFailure(playable('a'), 'no-worker');
    expect(click).not.toHaveBeenCalled();
  });

  it('gives up when the worker falls silent, but not while it shows signs of life', async () => {
    jasmine.clock().install();
    try {
      let port!: MessagePort;
      onDownload = p => (port = p);
      let failed = false;
      const done = service.download(playable('a')).catch(() => (failed = true));
      while (!port) await Promise.resolve();
      jasmine.clock().tick(30000);
      port.postMessage({ type: 'alive' });
      await new Promise<void>(resolve => {
        const channel = new MessageChannel(); // after the message above
        channel.port1.onmessage = () => resolve();
        channel.port2.postMessage(0);
      });
      jasmine.clock().tick(30000);
      await Promise.resolve();
      expect(failed).toBeFalse();
      jasmine.clock().tick(10000);
      await done;
      expect(failed).toBeTrue();
    } finally {
      jasmine.clock().uninstall();
    }
  });
});
