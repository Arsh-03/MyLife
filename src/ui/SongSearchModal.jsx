import React, { useEffect, useRef, useState } from 'react';
import { searchSongs } from '../lib/musicSearch';

/**
 * Admin-only modal to search songs online, listen to a live audio preview,
 * and add the streamable track to either the background playlist or a letter.
 */
export function SongSearchModal({
  isOpen,
  onClose,
  onSelect,
  mode = 'letter', // 'letter' | 'playlist'
  title = 'Search & Stream Music',
}) {
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState('IN');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playingId, setPlayingId] = useState(null);
  const [addedIds, setAddedIds] = useState(() => new Set());

  // Optional direct URL paste
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [customUrl, setCustomUrl] = useState('');
  const [customTitle, setCustomTitle] = useState('');

  const audioRef = useRef(null);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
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
      const tracks = await searchSongs(q, { country, limit: 15 });
      setResults(tracks);
      if (tracks.length === 0) {
        setError('No playable tracks found. Try another song name or artist.');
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
    const audio = new Audio(track.previewUrl);
    audio.volume = 0.85;
    audio.onended = () => setPlayingId(null);
    audio.onerror = () => {
      setPlayingId(null);
      setError('Could not play this preview.');
    };
    audioRef.current = audio;
    setPlayingId(track.id);
    audio.play().catch(() => {
      setPlayingId(null);
    });
  };

  const handlePick = (track) => {
    const item = {
      src: track.previewUrl,
      title: `${track.title} · ${track.artist}`,
    };
    onSelect?.(item);
    if (mode === 'playlist') {
      setAddedIds((prev) => new Set(prev).add(track.id));
    } else {
      stopPreview();
      onClose();
    }
  };

  const handleAddCustomUrl = (e) => {
    e.preventDefault();
    const url = customUrl.trim();
    if (!url) return;
    onSelect?.({
      src: url,
      title: customTitle.trim() || 'Custom audio stream',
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
            <span className="voice-head-eyebrow">🎵 Online Music Finder · Admin Only</span>
            <h3>{title}</h3>
            <p className="voice-head-desc">
              Search any song, listen to its preview, and add it directly without downloading files.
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
            placeholder="Search song or artist (e.g. Tum Hi Ho, Photograph, Coldplay)…"
            autoFocus
          />
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            title="Catalog region"
            aria-label="Catalog region"
          >
            <option value="IN">🇮🇳 India</option>
            <option value="US">🌐 Global</option>
          </select>
          <button type="submit" className="btn primary small" disabled={!query.trim() || loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        {error && <div className="voice-error-banner">{error}</div>}

        <div className="song-results-list">
          {results.length === 0 && !loading && !error && (
            <p className="song-empty-hint">
              Type a song name above and hit Search. You can preview 30-second high-quality streams right here.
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
                  title={isPlaying ? 'Pause preview' : 'Listen to preview'}
                >
                  {isPlaying ? '❚❚' : '▶'}
                </button>
                {track.artwork && <img className="song-art" src={track.artwork} alt="" />}
                <div className="song-meta">
                  <strong>{track.title}</strong>
                  <span>
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ''}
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
            {showUrlForm ? 'Hide direct URL input' : '🔗 Or paste a direct full-song URL (.mp3 / .m4a)'}
          </button>

          {showUrlForm && (
            <form className="song-url-form" onSubmit={handleAddCustomUrl}>
              <input
                type="url"
                placeholder="https://example.com/song.mp3"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                required
              />
              <input
                type="text"
                placeholder="Song title (optional)"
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
          <span className="song-footnote">Streams 30s Apple Music previews (loops/crossfades cleanly).</span>
          <button type="button" className="btn ghost" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
