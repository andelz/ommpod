import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateLoader, provideTranslateService, TranslateNoOpLoader } from '@ngx-translate/core';
import { Episode } from '../models/podcast.model';
import { DownloadService } from './download.service';
import { LibraryService } from './library.service';
import { PlayerService } from './player.service';

describe('PlayerService rate and progress', () => {
  let player: PlayerService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService({ loader: provideTranslateLoader(TranslateNoOpLoader) }),
      ],
    });
    player = TestBed.inject(PlayerService);
  });

  it('exposes the rates the segmented control renders', () => {
    expect([...PlayerService.RATES]).toEqual([1, 1.25, 1.5, 1.75, 2]);
  });

  it('cycles through every rate and wraps back to the start', () => {
    const seen: number[] = [player.playbackRate()];
    for (let i = 0; i < PlayerService.RATES.length; i++) {
      player.cycleRate();
      seen.push(player.playbackRate());
    }
    // starts at 1, walks the list, returns to 1
    expect(seen).toEqual([1, 1.25, 1.5, 1.75, 2, 1]);
  });

  it('sets an arbitrary rate directly, as the segmented control does', () => {
    player.setPlaybackRate(1.75);
    expect(player.playbackRate()).toBe(1.75);

    // and cycling continues from there rather than resetting
    player.cycleRate();
    expect(player.playbackRate()).toBe(2);
  });

  it('reports progress as a percentage, and 0 when duration is unknown', () => {
    expect(player.progressPct()).toBe(0);

    player.duration.set(200);
    player.currentTime.set(50);
    expect(player.progressPct()).toBe(25);

    player.duration.set(0);
    expect(player.progressPct()).toBe(0);
  });
});

describe('PlayerService time left', () => {
  let player: PlayerService;
  let library: LibraryService;

  const episode = { id: 'time-left-test', duration: 1800 } as Episode;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService({ loader: provideTranslateLoader(TranslateNoOpLoader) }),
      ],
    });
    player = TestBed.inject(PlayerService);
    library = TestBed.inject(LibraryService);
  });

  it('is 0 for an episode that was not started or has no known length', () => {
    expect(player.timeLeft(episode)).toBe(0);
    library.progress.set({ [episode.id]: 600 });
    expect(player.timeLeft({ ...episode, duration: 0 })).toBe(0);
  });

  it('uses the saved position, and the live one for the loaded episode', () => {
    library.progress.set({ [episode.id]: 600 });
    expect(player.timeLeft(episode)).toBeCloseTo(1200);

    player.episode.set(episode);
    player.currentTime.set(900);
    expect(player.timeLeft(episode)).toBeCloseTo(900);
  });

  it('is 0 once the episode is completed', () => {
    library.progress.set({ [episode.id]: 600 });
    library.completedEpisodes.set(new Set([episode.id]));
    expect(player.timeLeft(episode)).toBe(0);
  });
});

describe('PlayerService switching episodes', () => {
  let player: PlayerService;
  let saveProgress: jasmine.Spy;
  let markCompleted: jasmine.Spy;
  let resolveUrl: (url: string) => void;
  const downloadedEpisodes = signal<Episode[]>([]);

  const episode = (id: string) => ({ id, title: id, audioUrl: `https://example.test/${id}.mp3` }) as Episode;

  beforeEach(() => {
    saveProgress = jasmine.createSpy('saveProgress');
    markCompleted = jasmine.createSpy('markCompleted');
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService({ loader: provideTranslateLoader(TranslateNoOpLoader) }),
        {
          provide: DownloadService,
          useValue: { downloadedEpisodes, getPlaybackUrl: () => new Promise<string>((r) => (resolveUrl = r)) },
        },
        {
          provide: LibraryService,
          useValue: { saveProgress, getProgress: () => Promise.resolve(0), markCompleted },
        },
      ],
    });
    player = TestBed.inject(PlayerService);
  });

  it('resets the position at once and ignores the old source while the new one loads', async () => {
    // the previous episode was at 10 minutes
    player.currentTime.set(600);
    player.duration.set(1800);

    const loading = player.play(episode('next'));
    expect(player.currentTime()).toBe(0);
    expect(player.duration()).toBe(0);

    // a late timeupdate from the old source must neither move the slider
    // nor be saved as the new episode's progress
    const audio = (player as unknown as { audio: HTMLAudioElement }).audio;
    audio.dispatchEvent(new Event('timeupdate'));
    audio.dispatchEvent(new Event('durationchange'));
    expect(saveProgress).not.toHaveBeenCalled();
    expect(player.duration()).toBe(0);

    resolveUrl('data:audio/mpeg;base64,');
    await loading;
    expect(player.episode()?.id).toBe('next');
  });

  it('follows the rename of a download that is already loaded', async () => {
    const old = { ...episode('p1-0'), podcastId: 'p1' };
    downloadedEpisodes.set([old]);
    const loading = player.play(old);
    resolveUrl('data:audio/mpeg;base64,');
    await loading;
    player.loading.set(false);

    downloadedEpisodes.set([{ ...old, id: 'p1|g:a' }]);
    TestBed.tick();
    expect(player.episode()?.id).toBe('p1|g:a');

    (player as unknown as { audio: HTMLAudioElement }).audio.dispatchEvent(new Event('ended'));
    expect(markCompleted).toHaveBeenCalledWith('p1|g:a');
  });
});
