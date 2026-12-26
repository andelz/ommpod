export interface Podcast {
  id: string;
  title: string;
  author: string;
  feedUrl: string;
  artworkUrl: string;
  genre: string;
  episodeCount: number;
}

export interface Episode {
  id: string;
  podcastId: string;
  podcastTitle: string;
  title: string;
  description: string;
  audioUrl: string;
  artworkUrl: string;
  duration: number; // seconds
  pubDate: Date;
  downloaded: boolean;
}

/** The ID of an episode that has no usable `guid`. */
export function audioUrlId(podcastId: string, audioUrl: string): string {
  return `${podcastId}|u:${audioUrl}`;
}
