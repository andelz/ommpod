import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Episode } from '../models/podcast.model';
import { DownloadService } from './download.service';
import { PersistenceService } from './persistence.service';
import { StorageService } from './storage.service';

function episode(id: string, audioUrl: string): Episode {
  return {
    id,
    podcastId: 'p1',
    podcastTitle: 'Show',
    title: id,
    description: '',
    audioUrl,
    artworkUrl: '',
    duration: 0,
    pubDate: new Date(0),
    downloaded: true,
  };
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

  function setup(cached: string[] | 'unreadable') {
    spyOn(DownloadService.prototype as unknown as { readCachedUrls(): Promise<string[]> }, 'readCachedUrls')
      .and.callFake(() => (cached === 'unreadable' ? Promise.reject(new Error()) : Promise.resolve(cached)));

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
    setup([kept.audioUrl]);

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([orphan.id]);
    expect(service.downloadedEpisodes().map(e => e.id)).toEqual([kept.id]);
  });

  it('keeps audio whose feed URL is not normalized', async () => {
    stored = [episode('spaced', 'https://CDN.test/my show.mp3')];
    setup(['https://cdn.test/my%20show.mp3']);

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([]);
    expect(service.downloadedEpisodes().length).toBe(1);
  });

  it('keeps everything when the cache still holds it all', async () => {
    setup([kept.audioUrl, orphan.audioUrl]);

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([]);
    expect(service.downloadedEpisodes().length).toBe(2);
  });

  // Deleting on "can't tell" would wipe the user's whole download list.
  it('deletes nothing when the cache cannot be read', async () => {
    setup('unreadable');

    const service = TestBed.inject(DownloadService);
    await flush();

    expect(deleted).toEqual([]);
    expect(service.downloadedEpisodes().length).toBe(2);
  });
});

describe('DownloadService without a service worker', () => {
  const target = episode('target', 'https://cdn.test/target.mp3');
  let service: DownloadService;
  let putDownloadMeta: jasmine.Spy;

  beforeEach(async () => {
    putDownloadMeta = jasmine.createSpy('putDownloadMeta').and.resolveTo();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: PersistenceService,
          useValue: {
            getDownloadedEpisodes: () => Promise.resolve([]),
            deleteDownloadMeta: () => Promise.resolve(),
            putDownloadMeta,
          },
        },
        { provide: StorageService, useValue: { claimPersistence: () => Promise.resolve(true) } },
      ],
    });
    service = TestBed.inject(DownloadService);
    await flush();
  });

  afterEach(() => service.deleteDownload(target));

  it('stores the audio, reports progress and plays the stored copy', async () => {
    let finish!: () => void;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(50));
        finish = () => {
          controller.enqueue(new Uint8Array(50));
          controller.close();
        };
      },
    });
    spyOn(window, 'fetch').and.resolveTo(new Response(body, { headers: { 'content-length': '100' } }));

    const done = service.download(target);
    expect(service.progress()[target.id]).toBe(0);
    while (!service.progress()[target.id]) await flush();
    expect(service.progress()[target.id]).toBe(50);
    expect(service.downloadedEpisodes()).toEqual([]);

    finish();
    await done;
    expect(service.progress()[target.id]).toBe(100);
    expect(service.downloadedEpisodes()).toEqual([target]);
    expect(await service.listDownloadedUrls()).toContain(target.audioUrl);

    const url = await service.getPlaybackUrl(target);
    expect(url).toMatch(/^blob:/);
    URL.revokeObjectURL(url);

    await service.deleteDownload(target);
    expect(await service.getPlaybackUrl(target)).toBe(target.audioUrl);
  });

  // Ids are feed positions: after a new release, the newest episode gets the
  // id an older download was stored under.
  it('lists and removes episodes that share an id separately', async () => {
    const newer = { ...target, title: 'newer', audioUrl: 'https://cdn.test/newer.mp3' };
    spyOn(window, 'fetch').and.callFake(async () => new Response('audio'));

    await service.download(target);
    await service.download(newer);
    const listed = service.downloadedEpisodes();
    expect(listed.map(e => e.audioUrl)).toEqual([newer.audioUrl, target.audioUrl]);
    expect(listed[0].id).not.toBe(listed[1].id);
    expect(putDownloadMeta).toHaveBeenCalledTimes(2);

    await service.deleteDownload(newer);
    expect(service.downloadedEpisodes()).toEqual([target]);
  });

  it('does not mark a failed download as downloaded', async () => {
    spyOn(window, 'fetch').and.resolveTo(new Response('gone', { status: 404 }));

    await expectAsync(service.download(target)).toBeRejected();
    expect(service.progress()[target.id]).toBeUndefined();
    expect(service.downloadedEpisodes()).toEqual([]);
    expect(putDownloadMeta).not.toHaveBeenCalled();
    expect(await service.listDownloadedUrls()).not.toContain(target.audioUrl);
  });
});
