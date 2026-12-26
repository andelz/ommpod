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
}
