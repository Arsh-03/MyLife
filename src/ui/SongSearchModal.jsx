import React, { useEffect, useState } from 'react';
import { searchSongs } from '../lib/musicSearch';
import { extractYouTubeId, playYt, stopYt } from '../lib/youtube';

/**
 * Admin-only modal to search full-length songs online, listen to them right inside
 * Developer Mode, and add them to either the background playlist or a letter.
 */
export function SongSearchModal({
  isOpen,
  onClose,
  onSelect,
  token = '',
  mode = 'letter', // 'letter' | 'playlist'
  title = 'Search & Stream Full Songs',
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playingId, setPlayingId] = useState(null);
  const [addedIds, setAddedIds] = useState(() => new Set());

  // Optional direct URL paste (YouTube URL or direct .mp3/.m4a URL)
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');

  const stopPreview = () => {
    stopYt('preview');
    setPlayingId(null);
  };

  useEffect(() => {
    if (!isOpen) {
      stopPreview();
      setAddedIds(new Set());
      setError('');
    }
  }, [isOpen]);

  useEffect(() => () => stopPreview(), []);

  const handleSearch = async (e) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q || loading) return;
    stopPreview();
    setLoading(true);
    setError('');
    try {
      const tracks = await searchSongs(q, { token });
      setResults(tracks);
      if (tracks.length === 0) {
        setError('No full tracks found. Try another song name or artist.');
      }
    } catch (err) {
      setError(err.message || 'Could not search songs right now.');
    } finally {
      setLoading(false);
    }
  };

  const togglePreview = (track) => {
    if (playingId === track.id) {
      stopPreview();
      return;
    }
    stopPreview();
    setPlayingId(track.id);
    playYt('preview', track.src, {
      volume: 0.85,
      onEnded: () => setPlayingId(null),
      onError: () => {
        setPlayingId(null);
        setError('This upload has embedding disabled by the uploader. Try another result (usually "Audio" or "Lyrics" uploads work great!).');
      },
    });
  };

  const handlePick = (track) => {
    const cleanTitle = track.artist && !track.title.toLowerCase().includes(track.artist.toLowerCase())
      ? `${track.title} · ${track.artist}`
      : track.title;
    onSelect?.({
      src: track.src,
      title: cleanTitle,
    });
    if (mode === 'playlist') {
      setAddedIds((prev) => new Set(prev).add(track.id));
    } else {
      stopPreview();
      onClose();
    }
  };

  const handleAddCustomUrl = (e) => {
    e.preventDefault();
    const raw = customUrl.trim();
    if (!raw) return;
    const ytId = extractYouTubeId(raw);
    const src = ytId ? `yt:${ytId}` : raw;
    onSelect?.({
      src,
      title: customTitle.trim() || (ytId ? 'YouTube track' : 'Custom audio stream'),
    });
    setCustomUrl('');
    setCustomTitle('');
    setShowUrlForm(false);
    if (mode !== 'playlist') {
      stopPreview();
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="voice-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="voice-modal-card song-search-card" role="dialog" aria-modal="true">
        <header className="voice-modal-head">
          <div className="voice-head-info">
            <span className="voice-head-eyebrow">🎵 Full-Length Music Finder · Admin Only</span>
            <h3>{title}</h3>
            <p className="voice-head-desc">
              Search any full song, listen to it right here, and add it to your journey or letters without downloading.
            </p>
          </div>
          <div className="voice-head-actions">
            <button type="button" className="voice-modal-close" onClick={onClose} aria-label="Close">
              ✕
            </button>
          </div>
        </header>

        <form className="song-search-bar" onSubmit={handleSearch}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search full song (e.g. Alag Aasmaan Anuv Jain, Photograph audio)…"
            autoFocus
          />
          <button type="submit" className="btn primary small" disabled={!query.trim() || loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        {error && <div className="voice-error-banner">{error}</div>}

        <div className="song-results-list">
          {results.length === 0 && !loading && !error && (
            <p className="song-empty-hint">
              Type any song name above and hit Search. You can listen to the full song before adding it.
            </p>
          )}

          {results.map((track) => {
            const isPlaying = playingId === track.id;
            const isAdded = addedIds.has(track.id);
            return (
              <div key={track.id} className={`song-result-row ${isPlaying ? 'playing' : ''}`}>
                <button
                  type="button"
                  className={`song-play-btn ${isPlaying ? 'playing' : ''}`}
                  onClick={() => togglePreview(track)}
                  title={isPlaying ? 'Stop preview' : 'Listen to full song'}
                >
                  {isPlaying ? '❚❚' : '▶'}
                </button>
                {track.artwork && <img className="song-art" src={track.artwork} alt="" />}
                <div className="song-meta">
                  <strong>{track.title}</strong>
                  <span>
                    {track.artist}
                    {track.duration ? ` · ${track.duration}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className={`btn small ${isAdded ? 'ghost' : 'primary'}`}
                  onClick={() => handlePick(track)}
                >
                  {isAdded ? '✓ Added' : mode === 'playlist' ? '+ Add' : 'Use Song'}
                </button>
              </div>
            );
          })}
        </div>

        <div className="song-url-fallback">
          <button
            type="button"
            className="voice-sample-btn"
            onClick={() => setShowUrlForm((v) => !v)}
          >
            {showUrlForm ? 'Hide URL input' : '🔗 Or paste a YouTube link or direct .mp3 URL'}
          </button>

          {showUrlForm && (
            <form className="song-url-form" onSubmit={handleAddCustomUrl}>
              <input
                type="url"
                placeholder="https://youtube.com/watch?v=... or https://.../song.mp3"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                required
              />
              <input
                type="text"
                placeholder="Song title (shown in corner)"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
              />
              <button type="submit" className="btn primary small">
                Add URL
              </button>
            </form>
          )}
        </div>

        <div className="voice-modal-foot">
          <span className="song-footnote">Tip: Preview first to ensure embedding is enabled for that upload.</span>
          <button type="button" className="btn ghost" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
