import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Podcast } from '../models/podcast.model';
import { LibraryService, feedKey } from './library.service';
import { PodcastSearchService, fetchRssFeed } from './podcast-search.service';

export interface OpmlEntry {
  title: string;
  feedUrl: string;
}

export interface ImportResult {
  added: number;
  skipped: number;
  failed: string[];
}

/** Parallel feed lookups; enough to be quick, few enough not to trip the CORS proxies. */
const CONCURRENCY = 4;

@Injectable({ providedIn: 'root' })
export class OpmlService {
  private library = inject(LibraryService);
  private search = inject(PodcastSearchService);

  exportOpml(): string {
    const outlines = this.library.subscriptions()
      .map(p => `    <outline text="${escapeXml(p.title)}" title="${escapeXml(p.title)}" type="rss" xmlUrl="${escapeXml(p.feedUrl)}" />`)
      .join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>podcasts</title>
    <dateCreated>${new Date().toUTCString()}</dateCreated>
  </head>
  <body>
${outlines}
  </body>
</opml>
`;
  }

  downloadOpml(): void {
    const blob = new Blob([this.exportOpml()], { type: 'text/x-opml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'podcasts.opml';
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Every outline with an `xmlUrl`, at any nesting depth (folders are flattened). */
  parseOpml(xml: string): OpmlEntry[] {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    if (doc.querySelector('parsererror') || !doc.querySelector('opml')) {
      throw new Error('invalid opml');
    }
    const seen = new Set<string>();
    const entries: OpmlEntry[] = [];
    for (const el of Array.from(doc.querySelectorAll('outline[xmlUrl]'))) {
      const feedUrl = el.getAttribute('xmlUrl')!.trim();
      if (!feedUrl || seen.has(feedUrl)) continue;
      seen.add(feedUrl);
      entries.push({
        feedUrl,
        title: (el.getAttribute('text') || el.getAttribute('title') || feedUrl).trim(),
      });
    }
    return entries;
  }

  async importOpml(xml: string, onProgress?: (done: number, total: number) => void): Promise<ImportResult> {
    const entries = this.parseOpml(xml);
    const todo = entries.filter(e => !this.library.isSubscribedToFeed(e.feedUrl));
    const result: ImportResult = { added: 0, skipped: entries.length - todo.length, failed: [] };

    let done = 0;
    onProgress?.(done, todo.length);
    const queue = [...todo];
    const worker = async () => {
      for (let entry = queue.shift(); entry; entry = queue.shift()) {
        try {
          await this.library.subscribe(await this.resolve(entry));
          result.added++;
        } catch {
          result.failed.push(entry.title);
        }
        onProgress?.(++done, todo.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));
    return result;
  }

  /**
   * Prefer the iTunes record: it keeps the podcast id identical to one
   * subscribed via search, and brings good artwork and genre. OPML has no
   * iTunes id, so match a title search on the feed URL; fall back to the feed.
   */
  private async resolve(entry: OpmlEntry): Promise<Podcast> {
    try {
      const hits = await firstValueFrom(this.search.search(entry.title));
      const match = hits.find(p => feedKey(p.feedUrl) === feedKey(entry.feedUrl));
      if (match) return { ...match, feedUrl: entry.feedUrl };
    } catch { /* fall back to the feed itself */ }
    return this.fromFeed(entry);
  }

  private async fromFeed(entry: OpmlEntry): Promise<Podcast> {
    const doc = new DOMParser().parseFromString(await fetchRssFeed(entry.feedUrl), 'text/xml');
    const channel = doc.querySelector('channel');
    if (doc.querySelector('parsererror') || !channel) throw new Error('invalid feed xml');
    const itunes = 'http://www.itunes.com/dtds/podcast-1.0.dtd';
    const direct = (name: string) =>
      Array.from(channel.children).find(c => c.localName === name && !c.namespaceURI?.includes('itunes'));
    return {
      id: `feed-${hash(entry.feedUrl)}`,
      title: direct('title')?.textContent?.trim() || entry.title,
      author: channel.getElementsByTagNameNS(itunes, 'author')[0]?.textContent?.trim() ?? '',
      feedUrl: entry.feedUrl,
      artworkUrl:
        channel.getElementsByTagNameNS(itunes, 'image')[0]?.getAttribute('href') ??
        direct('image')?.querySelector('url')?.textContent?.trim() ??
        '',
      genre: channel.getElementsByTagNameNS(itunes, 'category')[0]?.getAttribute('text') ?? '',
      episodeCount: channel.querySelectorAll('item').length,
    };
  }
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);
}

/** Stable, short id for podcasts not found in iTunes (FNV-1a). */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
