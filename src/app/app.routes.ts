import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  {
    path: 'home',
    loadComponent: () =>
      import('./components/home/home.component').then(m => m.HomeComponent),
  },
  {
    path: 'home/:episodeId',
    loadComponent: () =>
      import('./components/episode-details/episode-details.component').then(
        m => m.EpisodeDetailsComponent,
      ),
  },
  {
    path: 'library',
    loadComponent: () =>
      import('./components/library/library.component').then(m => m.LibraryComponent),
  },
  {
    path: 'library/:podcastId',
    loadComponent: () =>
      import('./components/episode-list/episode-list.component').then(
        m => m.EpisodeListComponent,
      ),
  },
  {
    path: 'library/:podcastId/:episodeId',
    loadComponent: () =>
      import('./components/episode-details/episode-details.component').then(
        m => m.EpisodeDetailsComponent,
      ),
  },
  {
    path: 'search',
    loadComponent: () =>
      import('./components/search/search.component').then(m => m.SearchComponent),
  },
  {
    path: 'search/:podcastId',
    loadComponent: () =>
      import('./components/episode-list/episode-list.component').then(
        m => m.EpisodeListComponent,
      ),
  },
  {
    path: 'search/:podcastId/:episodeId',
    loadComponent: () =>
      import('./components/episode-details/episode-details.component').then(
        m => m.EpisodeDetailsComponent,
      ),
  },
  {
    path: 'downloads',
    loadComponent: () =>
      import('./components/downloads/downloads.component').then(m => m.DownloadsComponent),
  },
  {
    path: 'downloads/:episodeId',
    loadComponent: () =>
      import('./components/episode-details/episode-details.component').then(
        m => m.EpisodeDetailsComponent,
      ),
  },
  {
    path: 'now-playing',
    loadComponent: () =>
      import('./components/now-playing/now-playing.component').then(m => m.NowPlayingComponent),
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./components/settings/settings.component').then(m => m.SettingsComponent),
  },
  { path: '**', redirectTo: 'home' },
];
