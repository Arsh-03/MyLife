// Full-length online song search via Admin server (/__admin/search-music)
// Returns full-length YouTube tracks (src: "yt:<videoId>") playable via YouTube IFrame API.

export async function searchSongs(query, { token = '' } = {}) {
  const q = String(query || '').trim();
  if (!q) return [];

  const res = await fetch('/__admin/search-music', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'x-admin-token': token } : {}),
    },
    body: JSON.stringify({ query: q }),
  });

  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) {
    window.dispatchEvent(new Event('sb-admin-expired'));
  }
  if (!res.ok) {
    throw new Error(data.error || `Song search failed (${res.status})`);
  }

  return Array.isArray(data.results) ? data.results : [];
}
