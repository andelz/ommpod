/**
 * An episode is identified by its podcast and the feed item's own guid, or its
 * audio URL where the item has none. The `|` never occurs in the ids used
 * before, which were the podcast id and the item's position in the feed.
 */
export function guidEpisodeId(podcastId: string, guid: string): string {
  return `${podcastId}|g:${guid}`;
}

export function urlEpisodeId(podcastId: string, audioUrl: string): string {
  return `${podcastId}|u:${audioUrl}`;
}

/** Whether `id` is a former position-based id of exactly this podcast. */
export function isPositionId(podcastId: string, id: string): boolean {
  return id.startsWith(`${podcastId}-`) && /^\d+$/.test(id.slice(podcastId.length + 1));
}
