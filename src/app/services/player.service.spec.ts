import { TestBed } from '@angular/core/testing';
import { ToastService } from 'omm-ui';
import { Episode } from '../models/podcast.model';
import { clipUrl, fakeWorker, freshDbName, provideTesting, testEpisode, until } from '../testing';
import { DownloadService } from './download.service';
import { LibraryService } from './library.service';
import { PersistenceService } from './persistence.service';
import { PlayerService } from './player.service';
import { UpdateService } from './update.service';

const LONG = 60;
const SHORT = 0.3;

describe('PlayerService', () => {
  let dbName: string;
  let player: PlayerService;
  let library: LibraryService;
  let downloads: DownloadService;
  let persistence: PersistenceService;
  let mediaActions: Record<string, () => void>;

  const audio = () => (player as unknown as { audio: HTMLAudioElement }).audio;
  const episode = (id: string, seconds = LONG) => testEpisode(id, { audioUrl: clipUrl(seconds), duration: seconds });
  const toasts = () => TestBed.inject(ToastService).toasts().map(t => t.message);
  const currentId = () => player.episode()?.id;

  /** Starts the app: at first, and again to simulate a reload. */
  async function start(): Promise<void> {
    if (player) audio().pause();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: provideTesting(dbName) });
    player = TestBed.inject(PlayerService);
    audio().muted = true; // the browser lets only muted audio start without a click
    library = TestBed.inject(LibraryService);
    downloads = TestBed.inject(DownloadService);
    persistence = TestBed.inject(PersistenceService);
    await downloads.loaded;
    await until(() => player.ready(), 'the player');
  }

  /** Fills the queue, top to bottom. */
  async function queue(...episodes: Episode[]): Promise<void> {
    for (const e of [...episodes].reverse()) await persistence.putDownloadMeta(e);
    downloads.downloadedEpisodes.set(episodes);
  }

  async function playing(e: Episode): Promise<void> {
    await player.play(e);
    await until(() => player.isPlaying() && !audio().paused && audio().currentTime > 0, `${e.id} to play`);
  }

  beforeEach(async () => {
    localStorage.removeItem('playback-rate');
    mediaActions = {};
    spyOn(navigator.mediaSession, 'setActionHandler').and.callFake((action, handler) => {
      mediaActions[action] = handler as () => void;
    });
    dbName = freshDbName();
    player = undefined!;
    await start();
  });

  afterEach(() => {
    audio().pause();
    localStorage.removeItem('playback-rate');
  });

  describe('playing state', () => {
    it('shows a pause that came from outside the app', async () => {
      await playing(episode('a'));
      audio().pause(); // what a phone call or lost headphones do
      await until(() => !player.isPlaying(), 'the paused state');
      expect(currentId()).toBe('a');
    });

    it('loads another episode paused, and one press starts it', async () => {
      await playing(episode('a'));
      await player.loadEpisode(episode('b'));
      expect(player.isPlaying()).toBeFalse();
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(player.isPlaying()).toBeFalse();
      expect(audio().paused).toBeTrue();

      await player.togglePlay();
      await until(() => player.isPlaying(), 'the second episode');
      expect(currentId()).toBe('b');
    });

    it('starts the new episode at its own position, untouched by the old one', async () => {
      await playing(episode('a'));
      player.seek(40);
      await player.loadEpisode(episode('b'));
      expect(player.currentTime()).toBe(0);
      await until(() => !player.loading(), 'the source');
      expect(player.currentTime()).toBe(0);
      expect(library.position('b')).toBe(0);
      expect(library.position('a')).toBeCloseTo(40, 0);
    });

    it('pauses and plays from the system controls without ever toggling', async () => {
      await player.loadEpisode(episode('a'));
      mediaActions['pause']();
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(audio().paused).toBeTrue();

      mediaActions['play']();
      await until(() => player.isPlaying(), 'playback');
      mediaActions['play']();
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(player.isPlaying()).toBeTrue();

      mediaActions['pause']();
      await until(() => !player.isPlaying(), 'the pause');
    });

    it('skips from the system controls, within the episode', async () => {
      await player.loadEpisode(episode('a'));
      mediaActions['seekforward']();
      expect(player.currentTime()).toBe(30);
      mediaActions['seekbackward']();
      expect(player.currentTime()).toBe(15);
      player.seek(50);
      mediaActions['seekforward']();
      expect(player.currentTime()).toBe(LONG);
    });

    it('reports progress as a percentage, and 0 when the duration is unknown', () => {
      expect(player.progressPct()).toBe(0);
      player.duration.set(200);
      player.currentTime.set(50);
      expect(player.progressPct()).toBe(25);
    });
  });

  describe('queue', () => {
    it('plays the one directly below, from its saved position, and removes the finished one', async () => {
      const [a, b, c] = [episode('a'), episode('b', SHORT), episode('c')];
      await queue(a, b, c);
      await library.saveProgress('c', 20);

      await playing(b);
      await until(() => currentId() === 'c' && player.isPlaying(), 'c');

      expect(player.currentTime()).toBeGreaterThanOrEqual(20);
      await until(() => downloads.downloadedEpisodes().length === 2, 'the removal');
      expect(downloads.downloadedEpisodes().map(e => e.id)).toEqual(['a', 'c']);
      await until(async () => (await persistence.getDownloadedEpisodes()).length === 2, 'the stored removal');
      expect(library.isCompleted('b')).toBeTrue();
      expect(library.isCompleted('c')).toBeFalse();
      expect(library.position('b')).toBe(0);
    });

    it('keeps showing playback, and holds the update banner, while it moves on', async () => {
      await queue(episode('a', SHORT), episode('b'));
      const update = TestBed.inject(UpdateService);
      await playing(downloads.downloadedEpisodes()[0]);
      update.updateAvailable.set(true);

      const seen: boolean[] = [];
      for (const type of ['pause', 'ended', 'emptied', 'loadstart', 'canplay', 'play', 'playing', 'timeupdate']) {
        audio().addEventListener(type, () => seen.push(update.showPrompt()));
      }
      await until(() => currentId() === 'b' && audio().currentTime > 0, 'b');
      expect(seen.length).toBeGreaterThan(3);
      expect(seen).not.toContain(true);

      audio().pause();
      await until(() => update.showPrompt(), 'the banner after a pause');
    });

    it('stops after the last entry, even with others above it', async () => {
      await queue(episode('a'), episode('b', SHORT));
      await playing(downloads.downloadedEpisodes()[1]);
      await until(() => player.episode() === null, 'the player to close');
      expect(player.isPlaying()).toBeFalse();
      expect(audio().paused).toBeTrue();
    });

    it('stops after a streamed episode', async () => {
      await queue(episode('a'));
      await playing(episode('streamed', SHORT));
      await until(() => player.episode() === null, 'the player to close');
      expect(library.isCompleted('streamed')).toBeTrue();
      expect(downloads.downloadedEpisodes().length).toBe(1);
    });

    it('keeps the next episode current and paused when it cannot play', async () => {
      const broken = testEpisode('broken', { audioUrl: 'data:audio/mpeg;base64,AAAA', duration: LONG });
      await queue(episode('a', SHORT), broken, episode('c'));
      await library.saveProgress('broken', 12);
      await playing(downloads.downloadedEpisodes()[0]);

      await until(() => toasts().includes('player.error'), 'the error message');
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(currentId()).toBe('broken');
      expect(player.isPlaying()).toBeFalse();
      expect(player.loading()).toBeFalse();
      expect(library.position('broken')).toBe(12);
      expect(toasts().filter(t => t === 'player.error').length).toBe(1);
    });

    it('never moves on because of a pause', async () => {
      await queue(episode('a'), episode('b'));
      await playing(downloads.downloadedEpisodes()[0]);
      player.seek(LONG - 1);
      audio().pause();
      await new Promise(resolve => setTimeout(resolve, 200));
      expect(currentId()).toBe('a');
      expect(downloads.downloadedEpisodes().length).toBe(2);
    });

    it('says so when a finished download could not be removed', async () => {
      await queue(episode('a', SHORT));
      spyOn(downloads, 'deleteDownload').and.rejectWith(new Error('no answer'));
      await playing(downloads.downloadedEpisodes()[0]);
      await until(() => toasts().includes('player.finish.failed'), 'the message');
    });
  });

  describe('marked as played by hand', () => {
    it('closes the current episode, removes its download and starts nothing', async () => {
      await queue(episode('a'), episode('b'));
      await playing(downloads.downloadedEpisodes()[0]);
      await player.markPlayed(player.episode()!);

      expect(player.episode()).toBeNull();
      expect(audio().paused).toBeTrue();
      expect(library.isCompleted('a')).toBeTrue();
      expect(await persistence.getProgress('a')).toBe(0);
      expect(downloads.downloadedEpisodes().map(e => e.id)).toEqual(['b']);
    });

    it('leaves another episode playing', async () => {
      await playing(episode('a'));
      await player.markPlayed(episode('b'));
      expect(currentId()).toBe('a');
      expect(player.isPlaying()).toBeTrue();
    });
  });

  describe('speed', () => {
    it('applies to the next episode, by hand and from the queue', async () => {
      player.setPlaybackRate(1.5);
      await playing(episode('x'));
      expect(audio().playbackRate).toBe(1.5);

      await queue(episode('a', SHORT), episode('b'));
      await playing(downloads.downloadedEpisodes()[0]);
      await until(() => currentId() === 'b' && player.isPlaying(), 'b');
      expect(audio().playbackRate).toBe(1.5);
      expect(player.playbackRate()).toBe(1.5);
    });

    it('is kept after a reload', async () => {
      player.setPlaybackRate(1.75);
      await start();
      expect(player.playbackRate()).toBe(1.75);
      await playing(episode('a'));
      expect(audio().playbackRate).toBe(1.75);
    });

    it('is 1x without a choice, or with one the control does not show', async () => {
      expect(player.playbackRate()).toBe(1);
      localStorage.setItem('playback-rate', '7');
      await start();
      expect(player.playbackRate()).toBe(1);
    });
  });

  describe('position', () => {
    const stored = (id: string) => persistence.getProgress(id);

    it('is saved on pause', async () => {
      await playing(episode('a'));
      audio().currentTime = 12;
      audio().pause();
      await until(async () => (await stored('a')) >= 12, 'the position');
    });

    it('is saved after a seek in either direction', async () => {
      await player.loadEpisode(episode('a'));
      player.seek(40);
      await until(async () => (await stored('a')) === 40, 'the seek forward');
      player.seek(5);
      await until(async () => (await stored('a')) === 5, 'the seek back');
    });

    it('is saved when another episode is loaded', async () => {
      await playing(episode('a'));
      audio().currentTime = 33;
      await player.loadEpisode(episode('b'));
      await until(async () => (await stored('a')) >= 33, 'the position');
    });

    it('is saved when the app goes to the background', async () => {
      await playing(episode('a'));
      audio().currentTime = 21;
      spyOnProperty(document, 'visibilityState').and.returnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      await until(async () => (await stored('a')) >= 21, 'the position');
    });
  });

  describe('restore', () => {
    it('brings the last episode back paused at its position, and plays on from there', async () => {
      await playing(episode('a'));
      player.seek(34);
      audio().pause();
      await until(async () => (await persistence.getProgress('a')) >= 34, 'the position');

      await start();
      expect(currentId()).toBe('a');
      expect(player.currentTime()).toBeGreaterThanOrEqual(34);
      expect(player.duration()).toBeCloseTo(LONG, 0);
      await new Promise(resolve => setTimeout(resolve, 100));
      expect(player.isPlaying()).toBeFalse();
      expect(audio().paused).toBeTrue();
      expect(audio().getAttribute('src')).withContext('loads nothing by itself').toBeNull();

      await player.togglePlay();
      await until(() => player.isPlaying(), 'playback');
      expect(audio().currentTime).toBeGreaterThanOrEqual(34);
    });

    it('lets the user seek before the audio is loaded', async () => {
      await player.loadEpisode(episode('a'));
      await until(() => !player.loading(), 'the source');
      await start();
      player.seek(25);
      await player.togglePlay();
      await until(() => player.isPlaying(), 'playback');
      expect(audio().currentTime).toBeGreaterThanOrEqual(25);
    });

    it('brings nothing back after the queue ended', async () => {
      await queue(episode('a', SHORT));
      await playing(downloads.downloadedEpisodes()[0]);
      await until(() => player.episode() === null, 'the end');
      await until(async () => !(await persistence.getLastEpisode()), 'the stored episode to go');
      await start();
      expect(player.episode()).toBeNull();
    });
  });

  it('still plays when nothing can be stored', async () => {
    audio().pause();
    TestBed.resetTestingModule();
    spyOn(console, 'warn');
    const refuse = () => Promise.reject(new Error('no storage'));
    TestBed.configureTestingModule({
      providers: [...provideTesting(), {
        provide: PersistenceService,
        useValue: new Proxy({}, { get: (_, name) => (name === 'ngOnDestroy' ? undefined : refuse) }),
      }],
    });
    player = TestBed.inject(PlayerService);
    audio().muted = true;
    await until(() => player.ready(), 'the player');
    await playing(episode('a'));
    audio().pause();
    await until(() => !player.isPlaying(), 'the pause');
  });

  it('keeps playing and saving under the new id after the carry-over', async () => {
    await playing(episode('p1-0'));
    player.applyIdMap(new Map([['p1-0', 'p1|g:x']]));
    expect(player.isPlaying()).toBeTrue();
    await until(async () => (await persistence.getLastEpisode())?.episode.id === 'p1|g:x', 'the stored episode');
    player.seek(9);
    expect(library.position('p1|g:x')).toBe(9);
  });

  it('asks the worker to delete the audio of a finished download only', async () => {
    const { worker, messages } = fakeWorker((_, port) => port.postMessage({ type: 'deleted' }));
    spyOn(downloads as unknown as { getSW(): Promise<ServiceWorker> }, 'getSW').and.resolveTo(worker);
    const a = episode('a', SHORT);
    await queue(a, episode('b'));
    await playing(a);
    await until(() => messages.length > 0, 'the deletion');
    expect(messages).toEqual([{ type: 'DELETE', url: a.audioUrl }]);
  });
});
