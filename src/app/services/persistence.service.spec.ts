import { TestBed } from '@angular/core/testing';
import { openDB } from 'idb';
import { freshDbName, provideTesting, testEpisode } from '../testing';
import { PersistenceService } from './persistence.service';

/** A database as the app before stable episode identity left it. */
async function seedVersion2(name: string, records: Record<string, unknown[]>): Promise<void> {
  const db = await openDB(name, 2, {
    upgrade(d) {
      d.createObjectStore('subscriptions', { keyPath: 'id' });
      d.createObjectStore('progress', { keyPath: 'episodeId' });
      d.createObjectStore('completed', { keyPath: 'episodeId' });
      d.createObjectStore('downloads', { keyPath: 'id' });
      d.createObjectStore('feed-cache', { keyPath: 'id' });
    },
  });
  for (const [store, list] of Object.entries(records)) {
    for (const record of list) await db.put(store, record);
  }
  db.close();
}

async function rawAll(name: string, store: string): Promise<unknown[]> {
  const db = await openDB(name);
  const all = await db.getAll(store);
  db.close();
  return all;
}

function open(name: string): PersistenceService {
  TestBed.configureTestingModule({ providers: provideTesting(name) });
  return TestBed.inject(PersistenceService);
}

describe('PersistenceService upgrade', () => {
  it('adds the migrations store, clears the home list and keeps the rest', async () => {
    const name = freshDbName();
    await seedVersion2(name, {
      'feed-cache': [{ id: 'home', entries: [], cachedAt: '', subsKey: '1' }],
      progress: [{ episodeId: '1-0', currentTime: 5, updatedAt: 1 }],
    });

    const persistence = open(name);

    expect(await persistence.getFeedCache('home')).toBeUndefined();
    expect(await persistence.getProgress('1-0')).toBe(5);
    expect(await rawAll(name, 'migrations')).toEqual([]);
  });

  it('keeps downloads and the order they were listed in', async () => {
    const name = freshDbName();
    // Without an order they were listed by ID, whatever order they came in.
    const downloads = ['1-7', '1-10', '1-2'].map(id => testEpisode(id, { title: `title ${id}` }));
    await seedVersion2(name, { downloads });

    const stored = await open(name).getDownloadedEpisodes();

    expect(stored).toEqual(['1-10', '1-2', '1-7'].map(id => downloads.find(d => d.id === id)!));
  });

  it('has no last episode at first, and keeps the one that is stored', async () => {
    const name = freshDbName();
    await seedVersion2(name, {});
    const last = { episode: testEpisode('a'), duration: 12 };
    const persistence = open(name);
    expect(await persistence.getLastEpisode()).toBeUndefined();
    await persistence.putLastEpisode(last);
    TestBed.resetTestingModule();
    expect(await open(name).getLastEpisode()).toEqual(last);
  });

  it('keeps a home list stored after the upgrade', async () => {
    const name = freshDbName();
    const record = { id: 'home', entries: [], cachedAt: '', subsKey: '1' };
    await open(name).putFeedCache(record);
    TestBed.resetTestingModule();
    expect(await open(name).getFeedCache('home')).toEqual(record);
  });
});

describe('PersistenceService carry-over', () => {
  const episodes = [
    { id: '12|g:a', audioUrl: 'https://c.test/a.mp3', legacyIndex: 0 },
    // index 1 had no audio
    { id: '12|g:c', audioUrl: 'https://c.test/c.mp3', legacyIndex: 2 },
  ];
  const progress = (episodeId: string, currentTime: number) => ({ episodeId, currentTime, updatedAt: 1 });
  const completed = (episodeId: string) => ({ episodeId, completedAt: 1 });

  it('moves positions and completion marks to the episode at their position', async () => {
    const name = freshDbName();
    await seedVersion2(name, { progress: [progress('12-2', 30)], completed: [completed('12-0')] });
    const persistence = open(name);

    const maps = await persistence.carryOver('12', episodes);

    expect(await persistence.getAllProgress()).toEqual({ '12|g:c': 30 });
    expect(await persistence.getCompletedIds()).toEqual(['12|g:a']);
    expect([...maps!.positions]).toEqual(jasmine.arrayWithExactContents([['12-2', '12|g:c'], ['12-0', '12|g:a']]));
  });

  it('drops records with no episode at their position', async () => {
    const name = freshDbName();
    await seedVersion2(name, { progress: [progress('12-1', 30), progress('12-49', 9)], completed: [completed('12-7')] });
    const persistence = open(name);

    await persistence.carryOver('12', episodes);

    expect(await persistence.getAllProgress()).toEqual({});
    expect(await persistence.getCompletedIds()).toEqual([]);
  });

  it('leaves other podcasts alone, also when one id starts like the other', async () => {
    const name = freshDbName();
    const others = [progress('123-0', 1), progress('feed-12-0', 2), progress('12-3-0', 3), progress('1-2', 4)];
    await seedVersion2(name, {
      progress: others,
      downloads: [testEpisode('123-0', { podcastId: '123' })],
    });
    const persistence = open(name);

    await persistence.carryOver('12', episodes);

    expect(await persistence.getAllProgress()).toEqual({ '123-0': 1, 'feed-12-0': 2, '12-3-0': 3, '1-2': 4 });
    expect((await persistence.getDownloadedEpisodes()).map(e => e.id)).toEqual(['123-0']);
  });

  it('moves downloads by audio url, or to an id made from it', async () => {
    const name = freshDbName();
    await seedVersion2(name, {
      downloads: [
        // stored when this episode was still the newest
        testEpisode('12-0', { podcastId: '12', audioUrl: 'https://c.test/c.mp3' }),
        testEpisode('12-5', { podcastId: '12', audioUrl: 'https://c.test/gone.mp3', title: 'Gone' }),
      ],
    });
    const persistence = open(name);

    const maps = await persistence.carryOver('12', episodes);

    const stored = await persistence.getDownloadedEpisodes();
    expect(stored.map(e => e.id)).toEqual(['12|g:c', '12|u:https://c.test/gone.mp3']);
    expect(stored[1].title).toBe('Gone');
    expect(maps!.downloads.get('12-0')).toBe('12|g:c');
  });

  it('keeps the queue order', async () => {
    const name = freshDbName();
    const persistence = open(name);
    for (const url of ['a', 'gone', 'c']) {
      await persistence.putDownloadMeta(
        testEpisode(`12-${url.length}${url === 'a' ? 1 : 2}`, { podcastId: '12', audioUrl: `https://c.test/${url}.mp3` }));
    }
    await persistence.carryOver('12', episodes);
    expect((await persistence.getDownloadedEpisodes()).map(e => e.id))
      .toEqual(['12|g:c', '12|u:https://c.test/gone.mp3', '12|g:a']);
  });

  it('does nothing the second time', async () => {
    const name = freshDbName();
    await seedVersion2(name, { progress: [progress('12-0', 30)] });
    const persistence = open(name);
    await persistence.carryOver('12', episodes);

    const shifted = [{ id: '12|g:new', audioUrl: 'https://c.test/new.mp3', legacyIndex: 0 },
      ...episodes.map(e => ({ ...e, legacyIndex: e.legacyIndex + 1 }))];
    expect(await persistence.carryOver('12', shifted)).toBeNull();
    expect(await persistence.getAllProgress()).toEqual({ '12|g:a': 30 });
  });

  it('keeps a newer record that already has the new id', async () => {
    const name = freshDbName();
    await seedVersion2(name, { progress: [progress('12-0', 30), progress('12|g:a', 99)] });
    const persistence = open(name);

    await persistence.carryOver('12', episodes);

    expect(await persistence.getAllProgress()).toEqual({ '12|g:a': 99 });
  });

  it('changes nothing and leaves no marker when it fails', async () => {
    const name = freshDbName();
    await seedVersion2(name, { progress: [progress('12-0', 30)] });
    const persistence = open(name);

    // an id IndexedDB refuses as a key, after the first record was deleted
    const broken = [{ ...episodes[0], id: {} as string }];
    await expectAsync(persistence.carryOver('12', broken)).toBeRejected();

    expect(await persistence.getAllProgress()).toEqual({ '12-0': 30 });
    expect(await rawAll(name, 'migrations')).toEqual([]);
    await persistence.carryOver('12', episodes);
    expect(await persistence.getAllProgress()).toEqual({ '12|g:a': 30 });
  });
});
