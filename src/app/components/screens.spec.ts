import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ConfirmService, ToastService } from 'omm-ui';
import { Podcast } from '../models/podcast.model';
import { DownloadError, DownloadService } from '../services/download.service';
import { EpisodeActionsService } from '../services/episode-actions.service';
import { LibraryService } from '../services/library.service';
import { PlayerService } from '../services/player.service';
import { PodcastSearchService } from '../services/podcast-search.service';
import { clipUrl, provideTesting, testEpisode, until } from '../testing';
import { DownloadsComponent } from './downloads/downloads.component';
import { EpisodeListComponent } from './episode-list/episode-list.component';
import { NowPlayingComponent } from './now-playing/now-playing.component';
import { PlayerBarComponent } from './player-bar/player-bar.component';

const labels = (host: HTMLElement) =>
  [...host.querySelectorAll('button')].map(b => b.getAttribute('aria-label') ?? b.textContent!.trim());

describe('screens', () => {
  let player: PlayerService;
  let library: LibraryService;
  let downloads: DownloadService;
  const a = testEpisode('a', { audioUrl: clipUrl(60), duration: 60 });
  const b = testEpisode('b', { audioUrl: clipUrl(60), duration: 60 });

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [...provideTesting(), provideRouter([]), provideHttpClient()] });
    player = TestBed.inject(PlayerService);
    library = TestBed.inject(LibraryService);
    downloads = TestBed.inject(DownloadService);
    await Promise.all([library.loaded, downloads.loaded]);
    await until(() => player.ready(), 'the player');
  });

  it('mini player: title, play/pause and seek bar only', async () => {
    await player.loadEpisode(a);
    const fixture = TestBed.createComponent(PlayerBarComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('app-wake-slider')).toBeTruthy();
    expect(host.querySelector('.ep-title')?.textContent).toContain('a');
    expect(host.querySelectorAll('button').length).toBe(2);
    expect(labels(host)).toContain('player.play');
  });

  it('full player: no skip buttons, and all speeds', async () => {
    await player.loadEpisode(a);
    const fixture = TestBed.createComponent(NowPlayingComponent);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const text = labels(host);
    expect(text).toContain('now-playing.play');
    expect(text.filter(l => /skip|^[-+]\d/.test(l))).toEqual([]);
    for (const rate of PlayerService.RATES) expect(host.textContent).toContain(`${rate}x`);
  });

  it('full player closes when playback runs out', async () => {
    await player.loadEpisode(a);
    const location = TestBed.inject(Location);
    spyOn(location, 'getState').and.returnValue({ navigationId: 3 });
    const back = spyOn(location, 'back');
    const fixture = TestBed.createComponent(NowPlayingComponent);
    await fixture.whenStable();
    expect(back).not.toHaveBeenCalled();
    await player.markPlayed(a);
    await fixture.whenStable();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('full player goes home when it was opened directly with nothing to restore', async () => {
    spyOn(TestBed.inject(Location), 'getState').and.returnValue({ navigationId: 1 });
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    const fixture = TestBed.createComponent(NowPlayingComponent);
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/home'], { replaceUrl: true });
  });

  describe('episode list', () => {
    let host: HTMLElement;
    let confirm: jasmine.Spy;

    beforeEach(async () => {
      spyOn(TestBed.inject(PodcastSearchService), 'fetchEpisodes').and.resolveTo([a, b]);
      confirm = spyOn(TestBed.inject(ConfirmService), 'confirmDestructive').and.resolveTo(true);
      const fixture = TestBed.createComponent(EpisodeListComponent);
      fixture.componentInstance.podcast.set({ id: 'p1', title: 'Show' } as Podcast);
      await fixture.whenStable();
      host = fixture.nativeElement;
      await until(() => host.querySelectorAll('app-episode-row').length === 2, 'the rows');
    });

    const toggle = (row: number) => host.querySelectorAll('app-episode-row')[row]
      .querySelector<HTMLButtonElement>('[aria-label^="episode-list.mark-"]')!;

    it('marks as played and back, without asking', async () => {
      await library.saveProgress('a', 30);
      toggle(0).click();
      await until(() => toggle(0).ariaLabel === 'episode-list.mark-unplayed', 'the played mark');
      expect(library.isCompleted('a')).toBeTrue();
      expect(library.position('a')).toBe(0);

      toggle(0).click();
      await until(() => toggle(0).ariaLabel === 'episode-list.mark-played', 'the mark to go');
      expect(library.isCompleted('a')).toBeFalse();
      expect(confirm).not.toHaveBeenCalled();
    });

    it('asks before it removes a download, and changes nothing when cancelled', async () => {
      downloads.downloadedEpisodes.set([a]);
      confirm.and.resolveTo(false);
      toggle(0).click();
      await until(() => confirm.calls.count() === 1, 'the question');
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(library.isCompleted('a')).toBeFalse();
      expect(downloads.isDownloaded(a)).toBeTrue();

      confirm.and.resolveTo(true);
      toggle(0).click();
      await until(() => !downloads.isDownloaded(a), 'the removal');
      expect(library.isCompleted('a')).toBeTrue();
    });

    it('stops the current episode when it is marked as played', async () => {
      downloads.downloadedEpisodes.set([b]);
      await player.loadEpisode(a);
      toggle(0).click();
      await until(() => player.episode() === null, 'the player to close');
      expect(downloads.isDownloaded(b)).toBeTrue();
    });
  });

  describe('downloads', () => {
    it('moves an entry with the arrow keys and keeps the focus on it', async () => {
      const c = testEpisode('c');
      downloads.downloadedEpisodes.set([a, b, c]);
      const fixture = TestBed.createComponent(DownloadsComponent);
      document.body.appendChild(fixture.nativeElement);
      await fixture.whenStable();
      const host = fixture.nativeElement as HTMLElement;
      const titles = () => [...host.querySelectorAll('.pod-row-title')].map(t => t.textContent!.trim());
      const press = async (key: string) => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await fixture.whenStable();
      };

      host.querySelector<HTMLElement>('.handle')!.focus();
      await press('ArrowDown');
      expect(titles()).toEqual(['b', 'a', 'c']);
      await press('ArrowDown');
      expect(titles()).toEqual(['b', 'c', 'a']);
      await press('ArrowDown'); // already last
      expect(titles()).toEqual(['b', 'c', 'a']);
      await press('ArrowUp');
      expect(titles()).toEqual(['b', 'a', 'c']);
    });

    it('names the reason when a download fails', async () => {
      const reasons = {
        offline: 'downloads.failed.offline',
        storage: 'downloads.failed.storage',
        unavailable: 'downloads.failed.unavailable',
        'no-worker': 'downloads.failed.no-worker',
        unknown: 'downloads.failed',
      } as const;
      const download = spyOn(downloads, 'download');
      for (const [reason, message] of Object.entries(reasons)) {
        download.and.rejectWith(new DownloadError(reason as keyof typeof reasons));
        await TestBed.inject(EpisodeActionsService).download(a);
        expect(TestBed.inject(ToastService).toasts()[0].message).toBe(message);
      }
    });
  });
});
