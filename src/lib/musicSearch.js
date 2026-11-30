// Free online song search & preview streaming using the public iTunes Search API
// No API key required; returns direct CORS-enabled .m4a audio preview URLs.

export async function searchSongs(query, { country = 'IN', limit = 15 } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];

  const params = new URLSearchParams({
    term: q,
    media: 'music',
    entity: 'song',
    country,
    limit: String(limit),
  });

  const res = await fetch(`https://itunes.apple.com/search?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`Song search failed (${res.status})`);
  }

  const data = await res.json();
  const list = Array.isArray(data.results) ? data.results : [];

  return list
    .filter((item) => item && item.previewUrl)
    .map((item) => ({
      id: String(item.trackId || item.previewUrl),
      title: item.trackName || 'Untitled',
      artist: item.artistName || 'Unknown artist',
      album: item.collectionName || '',
      artwork: item.artworkUrl100 || item.artworkUrl60 || '',
      previewUrl: item.previewUrl,
      durationMs: item.trackTimeMillis || 0,
    }));
}

export function formatTrackDuration(ms) {
  if (!ms || ms <= 0) return '';
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
