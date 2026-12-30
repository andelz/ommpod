import { provideHttpClient } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { deleteDB, IDBPDatabase, openDB } from 'idb';
import { Episode, Podcast } from '../models/podcast.model';
import { DownloadService } from './download.service';
import { EpisodeMigrationService } from './episode-migration.service';
import { LibraryService } from './library.service';
import { DB_NAME, FeedPosition, PersistenceService } from './persistence.service';
import { PodcastSearchService } from './podcast-search.service';

const url = (name: string) => `https://cdn.test/${name}.mp3`;
const position = (name: string, legacyIndex: number, podcastId = '12'): FeedPosition =>
  ({ id: `${podcastId}|g:${name}`, audioUrl: url(name), legacyIndex });
const record = (id: string, name: string, podcastId = '12') =>
  ({ id, podcastId, title: name, audioUrl: url(name) }) as Episode;

describe('Episode id migration', () => {
  let name: string;
  let persistence: PersistenceService;

  beforeEach(() => {
    name = `pod-test-${crypto.randomUUID()}`;
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideHttpClient(), { provide: DB_NAME, useValue: name }],
    });
    // Downloads without stored audio are dropped at startup; keep these.
    spyOn(DownloadService.prototype as unknown as { reconcile(): Promise<void> }, 'reconcile').and.resolveTo();
  });

  afterEach(async () => {
    (await database()).close();
    await deleteDB(name);
  });

  function database(): Promise<IDBPDatabase> {
    return (TestBed.inject(PersistenceService) as unknown as { db: Promise<IDBPDatabase> }).db;
  }

  it('upgrades a version 2 database and discards its home list', async () => {
    const old = await openDB(name, 2, {
      upgrade(db) {
        for (const store of ['progress', 'completed']) db.createObjectStore(store, { keyPath: 'episodeId' });
        for (const store of ['subscriptions', 'downloads', 'feed-cache']) db.createObjectStore(store, { keyPath: 'id' });
      },
    });
    await old.put('feed-cache', { id: 'home', entries: [] });
    await old.put('progress', { episodeId: '12-0', currentTime: 5 });
    old.close();

    const db = await database();
    expect(db.objectStoreNames.contains('migrations')).toBeTrue();
    expect(await db.count('feed-cache')).toBe(0);
    expect(await db.count('progress')).toBe(1);
  });

  describe('carry-over', () => {
    beforeEach(() => (persistence = TestBed.inject(PersistenceService)));

    it('moves progress and completion by position and drops what matches none', async () => {
      await persistence.putProgress('12-0', 10);
      await persistence.putProgress('12-9', 90);
      await persistence.putCompleted('12-1');
      await persistence.putCompleted('12-8');

      const { state } = await persistence.migrateEpisodeIds('12', [position('a', 0), position('b', 1)]);

      expect(await persistence.getAllProgress()).toEqual({ '12|g:a': 10 });
      expect(await persistence.getCompletedIds()).toEqual(['12|g:b']);
      expect([...state]).toEqual([['12-0', '12|g:a'], ['12-1', '12|g:b']]);
    });

    it('leaves other podcasts alone, even with a similar id', async () => {
      await persistence.putProgress('123-0', 1);
      await persistence.putProgress('12-3-0', 2);
      await persistence.putDownloadMeta(record('123-0', 'a', '123'));

      await persistence.migrateEpisodeIds('12', [position('a', 0)]);

      expect(await persistence.getAllProgress()).toEqual({ '123-0': 1, '12-3-0': 2 });
      expect((await persistence.getDownloadedEpisodes()).map(e => e.id)).toEqual(['123-0']);
    });

    // "12-0" is where "b" was when it was downloaded; "a" is there now.
    it('moves downloads by audio url, not by position', async () => {
      await persistence.putDownloadMeta(record('12-0', 'b'));
      await persistence.putDownloadMeta(record('12-7', 'gone'));
      await persistence.putDownloadMeta(record(`12|u:${url('a')}`, 'a'));

      const { downloads } = await persistence.migrateEpisodeIds('12', [position('a', 0), position('b', 1)]);

      const stored = await persistence.getDownloadedEpisodes();
      expect(Object.fromEntries(stored.map(e => [e.title, e.id]))).toEqual({
        a: '12|g:a',
        b: '12|g:b',
        gone: `12|u:${url('gone')}`,
      });
      expect(downloads.get('12-0')).toBe('12|g:b');
    });

    it('happens only once', async () => {
      await persistence.migrateEpisodeIds('12', [position('a', 0)]);
      await persistence.putProgress('12-0', 10);

      const { state } = await persistence.migrateEpisodeIds('12', [position('new', 0), position('a', 1)]);

      expect(state.size).toBe(0);
      expect(await persistence.getAllProgress()).toEqual({ '12-0': 10 });
    });

    it('changes nothing when it fails part-way', async () => {
      await persistence.putProgress('12-0', 10);
      await persistence.putDownloadMeta(record('12-0', 'a'));
      const put = IDBObjectStore.prototype.put;
      const spy = spyOn(IDBObjectStore.prototype, 'put').and.callFake(function (this: IDBObjectStore, value: unknown) {
        if (this.name === 'migrations') throw new DOMException('full', 'QuotaExceededError');
        return put.call(this, value);
      });

      await expectAsync(persistence.migrateEpisodeIds('12', [position('a', 0)])).toBeRejected();
      expect(await persistence.getAllProgress()).toEqual({ '12-0': 10 });
      expect((await persistence.getDownloadedEpisodes()).map(e => e.id)).toEqual(['12-0']);

      spy.and.callThrough();
      await persistence.migrateEpisodeIds('12', [position('a', 0)]);
      expect(await persistence.getAllProgress()).toEqual({ '12|g:a': 10 });
    });

    it('runs once for concurrent loads and waits for a feed with episodes', async () => {
      const run = spyOn(persistence, 'migrateEpisodeIds').and.callThrough();
      const migration = TestBed.inject(EpisodeMigrationService);

      await migration.migrate('12', []);
      expect(run).not.toHaveBeenCalled();

      await Promise.all([migration.migrate('12', [position('a', 0)]), migration.migrate('12', [position('a', 0)])]);
      expect(run).toHaveBeenCalledTimes(1);
    });

    it('retries after a failure', async () => {
      const run = spyOn(persistence, 'migrateEpisodeIds').and.rejectWith(new Error('no storage'));
      const migration = TestBed.inject(EpisodeMigrationService);
      await migration.migrate('12', [position('a', 0)]);
      await migration.migrate('12', [position('a', 0)]);
      expect(run).toHaveBeenCalledTimes(2);
    });

    it('renames the loaded state before the episodes are returned', async () => {
      await persistence.putProgress('12-0', 10);
      await persistence.putCompleted('12-1');
      await persistence.putDownloadMeta(record('12-0', 'b'));
      const item = (n: string) => `<item><guid>${n}</guid><enclosure url="${url(n)}" /></item>`;
      spyOn(window, 'fetch').and.resolveTo(new Response(`<rss><channel>${item('a')}${item('b')}</channel></rss>`));

      const library = TestBed.inject(LibraryService);
      const downloads = TestBed.inject(DownloadService);
      const podcast = { id: '12', feedUrl: 'https://feeds.test/x' } as Podcast;
      const [a, b] = await TestBed.inject(PodcastSearchService).fetchEpisodes(podcast);

      expect(library.progress()).toEqual({ [a.id]: 10 });
      expect(library.isCompleted(b.id)).toBeTrue();
      expect(downloads.downloadedEpisodes().map(e => e.id)).toEqual([b.id]);
    });
  });
});
