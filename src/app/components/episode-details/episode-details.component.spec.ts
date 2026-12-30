import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateLoader, provideTranslateService, TranslateNoOpLoader } from '@ngx-translate/core';
import { Episode } from '../../models/podcast.model';
import { DownloadService } from '../../services/download.service';
import { PlayerService } from '../../services/player.service';
import { EpisodeDetailsComponent } from './episode-details.component';

describe('EpisodeDetailsComponent', () => {
  const episode = {
    id: 'details-test',
    title: 'The episode',
    podcastTitle: 'The podcast',
    description: 'What it is about',
    audioUrl: 'https://example.test/a.mp3',
    duration: 1800,
    pubDate: new Date('2026-12-01'),
  } as Episode;

  let play: jasmine.Spy;
  let download: jasmine.Spy;
  const downloadedEpisodes = signal<Episode[]>([]);

  beforeEach(() => {
    play = jasmine.createSpy('play');
    download = jasmine.createSpy('download').and.resolveTo();
    downloadedEpisodes.set([]);
    TestBed.configureTestingModule({
      imports: [EpisodeDetailsComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideTranslateService({ loader: provideTranslateLoader(TranslateNoOpLoader) }),
        {
          provide: PlayerService,
          useValue: {
            episode: signal(null), isPlaying: signal(false), play,
            listenedRatio: () => 0, timeLeft: () => 0,
          },
        },
        { provide: DownloadService, useValue: { progress: signal({}), downloadedEpisodes, download } },
      ],
    });
  });

  afterEach(() => history.replaceState(null, ''));

  async function open(state: unknown): Promise<ComponentFixture<EpisodeDetailsComponent>> {
    history.replaceState(state, '');
    const fixture = TestBed.createComponent(EpisodeDetailsComponent);
    await fixture.whenStable();
    return fixture;
  }

  it('shows the episode and only plays it once play is pressed', async () => {
    const host: HTMLElement = (await open({ episode })).nativeElement;
    expect(host.textContent).toContain('The episode');
    expect(host.textContent).toContain('What it is about');
    expect(play).not.toHaveBeenCalled();

    host.querySelector<HTMLButtonElement>('button.primary')!.click();
    expect(play.calls.mostRecent().args[0].id).toBe(episode.id);
  });

  it('offers the download, and its removal once downloaded', async () => {
    const fixture = await open({ episode });
    const button = () => fixture.nativeElement.querySelector('.actions button:last-child') as HTMLButtonElement;
    button().click();
    expect(download).toHaveBeenCalled();

    downloadedEpisodes.set([episode]);
    await fixture.whenStable();
    expect(button().textContent).toContain('episode-list.delete-download');
  });

  it('links the podcast name when the podcast is known', async () => {
    const link = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).querySelector('.info a');
    expect(link(await open({ episode }))).toBeNull();
    expect(link(await open({ episode, podcast: { id: 'pod' } }))?.getAttribute('href')).toBe('/search/pod');
  });

  it('goes home when there is no episode to show', async () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    await open(null);
    expect(navigate).toHaveBeenCalledWith(['/home'], { replaceUrl: true });
  });
});
