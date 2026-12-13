import React, { useEffect, useMemo, useState } from 'react';
import { MONTHS } from '../world/layout';
import { SCENE_NAMES } from '../world/Visits';
import { Stats, LanternsAdmin, GuestLettersAdmin } from './AdminInsights';
import { PhotoDrop } from './PhotoDrop';
import { useImageCropper, CropperContext } from './ImageCropper';
import { content } from '../content';
import { seal, unseal, sealFile, openFile, isPrivateFile } from '../lib/lock';
import { jumpTo } from '../store';
import { uploadSupabaseMemory } from '../lib/supabase';
import { InlineVoiceBar } from './InlineVoiceBar';
import { SongSearchModal } from './SongSearchModal';
import { isYouTubeSrc, extractYouTubeId } from '../lib/youtube';

/*
  DEVELOPER MODE
  Open with Ctrl + Shift + D (or add #dev to the address). Edits are saved into
  the project by the local save service (admin-server.js), which only exists
  while the site runs on your computer (npm run dev / npm run preview).
*/

const clone = (v) => JSON.parse(JSON.stringify(v));
const uid = () => Math.random().toString(36).slice(2, 9);
const getToken = () => {
  try {
    return sessionStorage.getItem('sb-admin') || '';
  } catch {
    return '';
  }
};
const setToken = (t) => {
  try {
    sessionStorage.setItem('sb-admin', t);
  } catch {
    /* private mode: stay signed in for this page only */
  }
};

async function api(route, body, token) {
  const r = await fetch(`/__admin/${route}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) window.dispatchEvent(new Event('sb-admin-expired'));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}

async function upload(file, kind, token) {
  // If uploading an image, upload directly to the Supabase Storage cloud bucket
  if (kind === 'image') {
    try {
      const cloudUrl = await uploadSupabaseMemory(file);
      if (cloudUrl) return cloudUrl;
    } catch (e) {
      console.warn('Direct cloud upload failed, attempting fallback:', e);
    }
  }

  const r = await fetch(`/__admin/upload?kind=${kind}&name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    headers: { 'x-admin-token': token },
    body: file,
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) window.dispatchEvent(new Event('sb-admin-expired'));
  if (!r.ok) throw new Error(data.error || 'Upload failed');
  return data.src;
}

/** Encrypt in the browser, then upload: the server only ever stores scrambled bytes. */
async function uploadPrivate(file, token) {
  const sealed = await sealFile(file);
  const r = await fetch('/__admin/upload?kind=sealed&name=file.bin', { method: 'POST', headers: { 'x-admin-token': token }, body: sealed.data });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) window.dispatchEvent(new Event('sb-admin-expired'));
  if (!r.ok) throw new Error(data.error || 'Upload failed');
  return { src: data.src, key: sealed.key, iv: sealed.iv, type: sealed.type };
}

/** Preview of a (possibly encrypted) letter file, decrypted only in this browser. */
function PrivatePreview({ item, kind = 'image' }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let alive = true;
    openFile(item)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setUrl(''));
    return () => {
      alive = false;
    };
  }, [item]);
  if (url === null) return <span className="ad-muted">…</span>;
  if (!url) return <span className="ad-muted">missing</span>;
  if (kind === 'audio' && isYouTubeSrc(url)) {
    const vid = extractYouTubeId(url);
    return (
      <span className="ad-muted" style={{ fontSize: 12 }}>
        🎵 Full stream ({vid})
      </span>
    );
  }
  return kind === 'audio' ? <audio controls src={url} /> : <img src={url} alt="" />;
}

function FileButton({ label, accept, onFile, onFiles, busy, multiple = false, crop = true }) {
  const cropFiles = React.useContext(CropperContext);
  return (
    <label className={`ad-btn file ${busy ? 'busy' : ''}`}>
      {busy ? 'Uploading…' : label}
      <input
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={async (e) => {
          const files = [...e.target.files];
          e.target.value = '';
          if (!files.length) return;
          const isImage = accept && accept.includes('image');
          let readyFiles = files;
          if (isImage && crop && cropFiles) {
            const cropped = await cropFiles(files);
            if (!cropped || !cropped.length) return; // user cancelled
            readyFiles = cropped;
          }
          if (onFiles) onFiles(readyFiles);
          else onFile(readyFiles[0]);
        }}
      />
    </label>
  );
}

// ------------------------------------------------------------------ sign in
function Gate({ onSignedIn, onClose }) {
  const [status, setStatus] = useState(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    api('status')
      .then(setStatus)
      .catch(() => setStatus({ enabled: false }));
  }, []);
  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      if (!status.hasPassword) {
        if (pw !== pw2) throw new Error('The two passwords don’t match.');
        const { token } = await api('setup', { password: pw });
        onSignedIn(token);
      } else {
        const { token } = await api('login', { password: pw });
        onSignedIn(token);
      }
    } catch (x) {
      setErr(x.message);
    }
  };
  return (
    <div className="ad-gate">
      <form className="ad-gate-card" onSubmit={submit}>
        <button type="button" className="ad-x" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <p className="eyebrow">Developer mode</p>
        {!status ? (
          <p>Checking…</p>
        ) : !status.enabled ? (
          <>
            <h3>Editing works on your computer</h3>
            <p className="ad-muted">
              Run the site with <code>npm run dev</code> (or <code>npm run preview</code>) in the project folder, open it there, and press
              Ctrl + Shift + D again.
            </p>
          </>
        ) : (
          <>
            <h3>{status.hasPassword ? 'Welcome back' : 'Create your developer password'}</h3>
            <input type="password" autoFocus placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
            {!status.hasPassword && <input type="password" placeholder="Repeat password" value={pw2} onChange={(e) => setPw2(e.target.value)} />}
            {err && <p className="ad-err">{err}</p>}
            <button className="btn primary" disabled={!pw}>
              {status.hasPassword ? 'Sign in' : 'Create & sign in'}
            </button>
          </>
        )}
      </form>
    </div>
  );
}

// ------------------------------------------------------------------ chapters
function MonthSelect({ value, onChange, empty = 'Anywhere in the year' }) {
  return (
    <select value={Number.isInteger(value) ? value : ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}>
      <option value="">{empty}</option>
      {MONTHS.map((m, k) => (
        <option key={m} value={k}>
          {m}
        </option>
      ))}
    </select>
  );
}

function LineEditor({ line, onChange, onRemove }) {
  const L = typeof line === 'string' ? { text: line } : line;
  const tribute = L.kind === 'tribute';
  // plain lines stay plain strings in the file; extras turn them into objects
  const set = (patch) => {
    const n = { ...L, ...patch };
    Object.keys(n).forEach((k) => (n[k] === undefined || n[k] === '') && k !== 'text' && delete n[k]);
    onChange(Object.keys(n).length === 1 ? n.text : n);
  };
  return (
    <div className="ad-line">
      <div className="ad-line-fields">
        {tribute ? (
          <input value={L.text} onChange={(e) => set({ text: e.target.value })} placeholder="Large line" />
        ) : (
          <textarea rows={2} value={L.text} onChange={(e) => set({ text: e.target.value })} />
        )}
        <input value={L.sub || ''} onChange={(e) => set({ sub: e.target.value })} placeholder={tribute ? 'Small line under it' : 'Small line under it (optional)'} />
        <MonthSelect value={L.month} onChange={(month) => set({ month })} />
      </div>
      <button className="ad-icon" onClick={onRemove} title="Remove line">
        ✕
      </button>
    </div>
  );
}

const EMPTY_PHOTO = { src: null, title: '', caption: '' };

function PhotoEditor({ photo, month, token, onChange, onRemove, onMove }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="ad-photo">
      <div className="ad-thumb">{photo.src ? <img src={photo.src} alt="" /> : <span>{month.slice(0, 3)}</span>}</div>
      <div className="ad-photo-fields">
        <strong className="ad-month">{month}</strong>
        <input value={photo.title || ''} onChange={(e) => onChange({ ...photo, title: e.target.value })} placeholder="Title (handwritten on the print)" />
        <textarea rows={2} value={photo.caption || ''} onChange={(e) => onChange({ ...photo, caption: e.target.value })} placeholder="The story behind it" />
        <input value={photo.place || ''} onChange={(e) => onChange({ ...photo, place: e.target.value })} placeholder="Place (optional, e.g. Jaipur)" />
        {photo.voice ? (
          <div className="ad-row">
            <audio controls preload="none" src={photo.voice} />
            <button className="ad-icon danger" title="Remove the voice note" onClick={() => onChange({ ...photo, voice: null })}>
              ✕
            </button>
          </div>
        ) : null}
        {(photo.more || []).length > 0 && (
          <div className="ad-more">
            {photo.more.map((m, j) => {
              const setMore = (more) => onChange({ ...photo, more });
              const list = photo.more;
              return (
                <div className="ad-more-item" key={m.src + j}>
                  <img src={m.src} alt="" />
                  <input value={m.caption || ''} onChange={(e) => setMore(list.map((o, q) => (q === j ? { ...o, caption: e.target.value } : o)))} placeholder="Caption (optional)" />
                  <div className="ad-more-tools">
                    <button className="ad-icon" title="Earlier" onClick={() => j > 0 && setMore(list.map((o, q) => (q === j - 1 ? list[j] : q === j ? list[j - 1] : o)))}>
                      ←
                    </button>
                    <button className="ad-icon" title="Later" onClick={() => j < list.length - 1 && setMore(list.map((o, q) => (q === j + 1 ? list[j] : q === j ? list[j + 1] : o)))}>
                      →
                    </button>
                    <button
                      className="ad-icon"
                      title="Make this the cover (shown on the print in the world)"
                      onClick={() =>
                        onChange({
                          ...photo,
                          src: m.src,
                          caption: m.caption || '',
                          more: list.map((o, q) => (q === j ? { src: photo.src, caption: photo.caption || '' } : o)).filter((o) => o.src),
                        })
                      }
                    >
                      ★
                    </button>
                    <button className="ad-icon danger" title="Remove" onClick={() => setMore(list.filter((_, q) => q !== j))}>
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div className="ad-row">
          <FileButton
            label={photo.src ? 'Replace photo' : 'Upload photo'}
            accept="image/*"
            busy={busy}
            onFile={async (f) => {
              setBusy(true);
              try {
                onChange({ ...photo, src: await upload(f, 'image', token) });
              } catch (e) {
                alert(e.message);
              }
              setBusy(false);
            }}
          />
          <FileButton
            label={photo.voice ? 'Replace voice note' : '+ Voice note'}
            accept="audio/*"
            busy={busy}
            onFile={async (f) => {
              setBusy(true);
              try {
                onChange({ ...photo, voice: await upload(f, 'audio', token) });
              } catch (e) {
                alert(e.message);
              }
              setBusy(false);
            }}
          />
          <FileButton
            label="+ More photos"
            accept="image/*"
            multiple
            busy={busy}
            onFiles={async (files) => {
              setBusy(true);
              try {
                const added = [];
                for (const f of files) added.push({ src: await upload(f, 'image', token), caption: '' });
                // the first photo of an empty month becomes its cover
                const all = photo.src ? [...(photo.more || []), ...added] : [...(photo.more || []), ...added.slice(1)];
                onChange({ ...photo, src: photo.src || added[0].src, more: all });
              } catch (e) {
                alert(e.message);
              }
              setBusy(false);
            }}
          />
          <button className="ad-icon" onClick={() => onMove(-1)} title="Swap with the month before">
            ↑
          </button>
          <button className="ad-icon" onClick={() => onMove(1)} title="Swap with the month after">
            ↓
          </button>
          <button className="ad-icon danger" onClick={onRemove} title="Clear this month">
            🗑
          </button>
        </div>
      </div>
    </div>
  );
}

function VisitsEditor({ visits = [], onChange }) {
  return (
    <>
      {visits.map((v, k) => (
        <div className="ad-row" key={k}>
          <MonthSelect value={v.month} empty="Month…" onChange={(month) => onChange(visits.map((o, j) => (j === k ? { ...o, month: month ?? 0 } : o)))} />
          <select value={v.scene} onChange={(e) => onChange(visits.map((o, j) => (j === k ? { ...o, scene: e.target.value } : o)))}>
            {Object.entries(SCENE_NAMES).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <button className="ad-icon danger" onClick={() => onChange(visits.filter((_, j) => j !== k))} title="Remove">
            ✕
          </button>
        </div>
      ))}
      <button className="ad-btn" onClick={() => onChange([...visits, { month: 0, scene: Object.keys(SCENE_NAMES)[0] }])}>
        + Place visited
      </button>
    </>
  );
}

function Chapters({ story, setStory, token, onJump }) {
  const [open, setOpen] = useState(null);
  const setYear = (i, y) => setStory({ ...story, years: story.years.map((o, k) => (k === i ? y : o)) });
  return (
    <div className="ad-list">
      <PhotoDrop story={story} setStory={setStory} upload={upload} token={token} />
      {story.years.map((y, i) => (
        <section key={y.year} className={`ad-card ${open === i ? 'open' : ''}`}>
          <button className="ad-card-head" onClick={() => setOpen(open === i ? null : i)}>
            <span className="ad-year">{y.year}</span>
            <span className="ad-title">{y.title}</span>
            <span className="ad-count">
              {y.photos.filter((p) => p && p.src).length} / 12 months · {y.photos.reduce((n, p) => n + (p?.src ? 1 : 0) + (p?.more?.length || 0), 0)} photos
            </span>
          </button>
          {open === i && (
            <div className="ad-card-body">
              <div className="ad-row">
                <label className="ad-field grow">
                  Chapter title
                  <input value={y.title} onChange={(e) => setYear(i, { ...y, title: e.target.value })} />
                </label>
                <button className="ad-btn" onClick={() => onJump(i)}>
                  View in site ↗
                </button>
              </div>
              <h4>Lines (shown one after another; pin one to a month to show it beside that photo)</h4>
              {y.lines.map((l, k) => (
                <LineEditor
                  key={k}
                  line={l}
                  onChange={(v) => setYear(i, { ...y, lines: y.lines.map((o, j) => (j === k ? v : o)) })}
                  onRemove={() => setYear(i, { ...y, lines: y.lines.filter((_, j) => j !== k) })}
                />
              ))}
              <div className="ad-row">
                <button className="ad-btn" onClick={() => setYear(i, { ...y, lines: [...y.lines, ''] })}>
                  + Line
                </button>
                <button className="ad-btn" onClick={() => setYear(i, { ...y, lines: [...y.lines, { kind: 'tribute', text: '', sub: '' }] })}>
                  + Big centred line
                </button>
              </div>
              <h4>Places visited (a scene appears beside that month’s photo)</h4>
              <VisitsEditor visits={y.visits} onChange={(visits) => setYear(i, { ...y, visits })} />
              <h4>Twelve photographs, one for each month</h4>
              {MONTHS.map((m, k) => {
                const all = () => MONTHS.map((_, j) => y.photos[j] || EMPTY_PHOTO);
                return (
                  <PhotoEditor
                    key={k}
                    month={m}
                    photo={y.photos[k] || EMPTY_PHOTO}
                    token={token}
                    onChange={(v) => {
                      const ph = all();
                      ph[k] = v;
                      setYear(i, { ...y, photos: ph });
                    }}
                    onRemove={() => {
                      const ph = all();
                      ph[k] = EMPTY_PHOTO;
                      setYear(i, { ...y, photos: ph });
                    }}
                    onMove={(d) => {
                      const ph = all();
                      const j = k + d;
                      if (j < 0 || j >= ph.length) return;
                      [ph[k], ph[j]] = [ph[j], ph[k]];
                      setYear(i, { ...y, photos: ph });
                    }}
                  />
                );
              })}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ letters
const CONTENT_KEYS = ['greeting', 'body', 'signoff', 'photos', 'song', 'voice'];
const blankLetter = () => ({
  id: uid(),
  to: 'Someone',
  relation: '',
  color: '#c4243c',
  locked: false,
  greeting: 'Dear …,',
  body: [''],
  signoff: 'With love',
  photos: [],
  song: null,
});

function RecordVoiceButton({ onRecorded, busy }) {
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const recRef = React.useRef(null);
  const streamRef = React.useRef(null);
  const timerRef = React.useRef(null);
  const cancelRef = React.useRef(false);

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      if (recRef.current && recRef.current.state !== 'inactive') {
        cancelRef.current = true;
        recRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks = [];
      cancelRef.current = false;

      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };

      rec.onstop = () => {
        clearInterval(timerRef.current);
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setSecs(0);
        if (cancelRef.current) return;
        const type = rec.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type });
        const ext = type.includes('mp4') ? 'm4a' : 'webm';
        const file = new File([blob], `voice-reading.${ext}`, { type });
        onRecorded?.(file);
      };

      recRef.current = rec;
      rec.start(250);
      setRecording(true);
      setSecs(0);
      timerRef.current = setInterval(() => setSecs((s) => s + 1), 1000);
    } catch (e) {
      alert(e.message || 'Could not access microphone.');
    }
  };

  const stop = (cancel = false) => {
    cancelRef.current = cancel;
    if (recRef.current && recRef.current.state !== 'inactive') {
      recRef.current.stop();
    }
  };

  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  if (recording) {
    return (
      <div className="ad-row">
        <button type="button" className="inline-mic-btn listening" onClick={() => stop(false)}>
          ⏹ Stop & Attach ({fmt(secs)})
        </button>
        <button type="button" className="ad-btn" onClick={() => stop(true)}>
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button type="button" className="ad-voice-btn" style={{ marginLeft: 0 }} disabled={busy} onClick={start}>
      {busy ? 'Encrypting & saving…' : '🎙️ Record my voice'}
    </button>
  );
}

/** In the editor, every letter keeps its words in `_plain` (decrypted when needed). */
const toDraft = (l) =>
  l.locked
    ? { ...l, _plain: null, _answer: '' }
    : { ...l, _plain: Object.fromEntries(CONTENT_KEYS.map((k) => [k, clone(l[k] ?? (k === 'body' || k === 'photos' ? [] : null))])), _answer: '' };

function LetterEditor({ d, setD, token, onDelete }) {
  const [unlockAns, setUnlockAns] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [showSongSearch, setShowSongSearch] = useState(false);
  const P = d._plain;
  const setP = (patch) =>
    setD((prev) => ({
      ...prev,
      _plain: {
        ...prev._plain,
        ...(typeof patch === 'function' ? patch(prev._plain) : patch),
      },
    }));

  if (d.locked && !P) {
    return (
      <div className="ad-letter">
        <div className="ad-locked-note">
          <p>
            🔒 This letter is locked with the question <b>“{d.question}”</b>. Enter the answer to edit what it says.
          </p>
          <form
            className="ad-row"
            onSubmit={async (e) => {
              e.preventDefault();
              const v = await unseal(d.cipher, unlockAns);
              if (!v) return setErr('That answer doesn’t open it.');
              setD({ ...d, _plain: { photos: [], body: [], song: null, voice: null, ...v }, _answer: unlockAns });
            }}
          >
            <input value={unlockAns} onChange={(e) => setUnlockAns(e.target.value)} placeholder="Answer" />
            <button className="ad-btn">Unlock to edit</button>
          </form>
          {err && <p className="ad-err">{err}</p>}
        </div>
        <LetterMeta d={d} setD={setD} onDelete={onDelete} />
      </div>
    );
  }

  return (
    <div className="ad-letter">
      <LetterMeta d={d} setD={setD} onDelete={onDelete} />
      <InlineVoiceBar
        key={d.id}
        letterId={d.id}
        recipient={d.to || ''}
        greeting={P.greeting || ''}
        letterBodyText={(P.body || []).join('\n\n')}
        signoff={P.signoff || ''}
        onAppendText={(chunk) => {
          setP((prevP) => {
            const cur = (prevP?.body || []).join('\n\n');
            const next = cur.trim() ? `${cur.trimEnd()} ${chunk}` : chunk;
            return { body: next.split(/\n\s*\n/) };
          });
        }}
        onApplyPolished={({ greeting, body, signoff }) => {
          setP((prevP) => ({
            greeting: greeting || prevP?.greeting || '',
            body: body && body.length ? body : prevP?.body || [],
            signoff: signoff || prevP?.signoff || '',
          }));
        }}
        onUndoPolished={({ greeting, bodyText, signoff }) => {
          setP({
            greeting,
            body: bodyText.split(/\n\s*\n/),
            signoff,
          });
        }}
      />
      <label className="ad-field">
        Greeting
        <input value={P.greeting} onChange={(e) => setP({ greeting: e.target.value })} />
      </label>
      <label className="ad-field">
        Letter (leave a blank line between paragraphs)
        <textarea rows={9} value={(P.body || []).join('\n\n')} onChange={(e) => setP({ body: e.target.value.split(/\n\s*\n/) })} />
      </label>
      <label className="ad-field">
        Sign-off
        <input value={P.signoff} onChange={(e) => setP({ signoff: e.target.value })} />
      </label>

      <h4>Photos in this letter</h4>
      <p className="ad-muted">
        Photos and songs are encrypted on this computer before upload. In a locked letter they can only be seen or heard with the answer.
      </p>
      <div className="ad-thumbs">
        {(P.photos || []).map((p, k) => (
          <div key={k} className="ad-thumb small">
            <PrivatePreview item={p} />
            <span className={`ad-badge ${isPrivateFile(p) ? 'ok' : 'warn'}`} title={isPrivateFile(p) ? 'Encrypted' : 'Not encrypted: re-upload it'}>
              {isPrivateFile(p) ? '🔒' : '!'}
            </span>
            <button className="ad-icon danger" onClick={() => setP({ photos: P.photos.filter((_, j) => j !== k) })} title="Remove">
              ✕
            </button>
          </div>
        ))}
        <FileButton
          label="+ Add photo"
          accept="image/*"
          busy={busy === 'photo'}
          onFile={async (f) => {
            setBusy('photo');
            try {
              setP({ photos: [...(P.photos || []), await uploadPrivate(f, token)] });
            } catch (e) {
              alert(e.message);
            }
            setBusy('');
          }}
        />
      </div>

      <h4>Personal link</h4>
      <div className="ad-row">
        <code className="ad-link">{`${location.origin}/#for=${d.id}`}</code>
        <button
          className="ad-btn"
          onClick={() => {
            navigator.clipboard?.writeText(`${location.origin}/#for=${d.id}`);
          }}
        >
          Copy link
        </button>
      </div>
      <p className="ad-muted">Send this to {d.to || 'them'}: it opens straight to this letter. Save first if the letter is new. Once the site is online, the start of the link will be your site’s address instead of this computer’s.</p>

      <h4>Song for this letter</h4>
      {P.song?.src ? (
        <div className="ad-row">
          <PrivatePreview item={P.song} kind="audio" />
          <input value={P.song.title || ''} onChange={(e) => setP({ song: { ...P.song, title: e.target.value } })} placeholder="Song name" />
          <button className="ad-icon danger" onClick={() => setP({ song: null })} title="Remove song">
            ✕
          </button>
        </div>
      ) : (
        <div className="ad-row wrap">
          <button type="button" className="ad-voice-btn" style={{ marginLeft: 0 }} onClick={() => setShowSongSearch(true)}>
            🔍 Search song online
          </button>
          <FileButton
            label="Upload a song (mp3, m4a…)"
            accept="audio/*"
            busy={busy === 'song'}
            onFile={async (f) => {
              setBusy('song');
              try {
                setP({ song: { ...(await uploadPrivate(f, token)), title: f.name.replace(/\.[^.]+$/, '') } });
              } catch (e) {
                alert(e.message);
              }
              setBusy('');
            }}
          />
          <span className="ad-muted">No song: the background music keeps playing.</span>
        </div>
      )}

      <SongSearchModal
        isOpen={showSongSearch}
        onClose={() => setShowSongSearch(false)}
        token={token}
        mode="letter"
        title={`Song for ${d.to || 'this letter'}`}
        onSelect={(song) => setP({ song })}
      />

      <h4>Voice reading (hear me read this letter)</h4>
      {P.voice?.src ? (
        <div className="ad-row">
          <PrivatePreview item={P.voice} kind="audio" />
          <button className="ad-icon danger" onClick={() => setP({ voice: null })} title="Remove the voice reading">
            ✕
          </button>
        </div>
      ) : (
        <div className="ad-row wrap">
          <RecordVoiceButton
            busy={busy === 'voice'}
            onRecorded={async (f) => {
              setBusy('voice');
              try {
                setP({ voice: await uploadPrivate(f, token) });
              } catch (e) {
                alert(e.message);
              }
              setBusy('');
            }}
          />
          <FileButton
            label="Or upload audio (m4a, mp3…)"
            accept="audio/*"
            busy={busy === 'voice'}
            onFile={async (f) => {
              setBusy('voice');
              try {
                setP({ voice: await uploadPrivate(f, token) });
              } catch (e) {
                alert(e.message);
              }
              setBusy('');
            }}
          />
          <span className="ad-muted">Visitors get a ▶ play button inside the letter to hear your voice. Encrypted like the photos.</span>
        </div>
      )}

      <h4>Lock</h4>
      <label className="ad-check">
        <input type="checkbox" checked={!!d.locked} onChange={(e) => setD({ ...d, locked: e.target.checked })} />
        Lock this letter with a personal question
      </label>
      {d.locked && (
        <div className="ad-lockbox">
          <label className="ad-field">
            Question (only they would know)
            <input value={d.question || ''} onChange={(e) => setD({ ...d, question: e.target.value })} placeholder="e.g. What did we always eat after school?" />
          </label>
          <label className="ad-field">
            Answer {d.cipher && d._answer ? '(change it, or keep the current one)' : ''}
            <input value={d._answer || ''} onChange={(e) => setD({ ...d, _answer: e.target.value })} placeholder="Not case-sensitive" />
          </label>
          <label className="ad-field">
            Hint (optional)
            <input value={d.hint || ''} onChange={(e) => setD({ ...d, hint: e.target.value })} />
          </label>
        </div>
      )}
    </div>
  );
}

function LetterMeta({ d, setD, onDelete }) {
  return (
    <div className="ad-row wrap">
      <label className="ad-field grow">
        To (the name people search for)
        <input value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })} />
      </label>
      <label className="ad-field grow">
        Who they are
        <input value={d.relation || ''} onChange={(e) => setD({ ...d, relation: e.target.value })} />
      </label>
      <label className="ad-field">
        Seal colour
        <input type="color" value={d.color || '#c4243c'} onChange={(e) => setD({ ...d, color: e.target.value })} />
      </label>
      <button className="ad-btn danger" onClick={onDelete}>
        Delete letter
      </button>
    </div>
  );
}

function Letters({ drafts, setDrafts, token }) {
  const [sel, setSel] = useState(drafts[0]?.id);
  const [q, setQ] = useState('');
  const cur = drafts.find((x) => x.id === sel);
  const shown = drafts.filter((x) => !q || x.to.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="ad-letters">
      <aside className="ad-letter-list">
        <input placeholder="Find a letter…" value={q} onChange={(e) => setQ(e.target.value)} />
        {shown.map((x) => (
          <button key={x.id} className={x.id === sel ? 'on' : ''} onClick={() => setSel(x.id)}>
            <span className="dot" style={{ background: x.color }} />
            {x.to}
            {x.locked && ' 🔒'}
          </button>
        ))}
        <button
          className="ad-btn"
          onClick={() => {
            const l = toDraft(blankLetter());
            setDrafts([...drafts, l]);
            setSel(l.id);
          }}
        >
          + New letter
        </button>
        {cur && (
          <button
            className="ad-btn"
            title="Letters with the same 'To' name become pages of one letter, in this order"
            onClick={() => {
              // a new page for the same person: same name, colour, relation and question
              const base = toDraft(blankLetter());
              const l = { ...base, to: cur.to, relation: cur.relation, color: cur.color, locked: cur.locked, question: cur.question, hint: cur.hint, _answer: cur._answer || '' };
              const at = drafts.findIndex((x) => x.id === cur.id);
              const next = [...drafts];
              next.splice(at + 1, 0, l);
              setDrafts(next);
              setSel(l.id);
            }}
          >
            + Another page for {cur.to || 'this person'}
          </button>
        )}
        <p className="ad-note">Letters with the same “To” name are shown as pages of one letter, in this order.</p>
      </aside>
      <div className="ad-letter-main">
        {cur ? (
          <LetterEditor
            key={cur.id}
            d={cur}
            token={token}
            setD={(v) =>
              setDrafts((prev) =>
                prev.map((x) => (x.id === cur.id ? (typeof v === 'function' ? v(x) : v) : x))
              )
            }
            onDelete={() => {
              if (!confirm(`Delete the letter to ${cur.to}?`)) return;
              const rest = drafts.filter((x) => x.id !== cur.id);
              setDrafts(rest);
              setSel(rest[0]?.id);
            }}
          />
        ) : (
          <p className="ad-muted">Pick a letter, or write a new one.</p>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ ending & words
// ------------------------------------------------------------------ music
function Music({ story, setStory, token }) {
  const [busy, setBusy] = useState(false);
  const [showSongSearch, setShowSongSearch] = useState(false);
  const m = story.music || null;
  const vol = typeof m?.volume === 'number' ? m.volume : 0.85;
  // an older single song becomes the first track of the playlist
  const tracks = m?.tracks?.length ? m.tracks : m?.src ? [{ src: m.src, title: m.title || '' }] : [];
  const save = (list, patch = {}) => setStory({ ...story, music: list.length ? { tracks: list, volume: vol, ...patch } : null });
  const move = (k, d) => {
    const j = k + d;
    if (j < 0 || j >= tracks.length) return;
    const list = [...tracks];
    [list[k], list[j]] = [list[j], list[k]];
    save(list);
  };
  return (
    <div className="ad-list">
      <section className="ad-card open">
        <div className="ad-card-body ad-music">
          <h4>Background playlist</h4>
          <p className="ad-muted">
            The songs play one after another under the whole journey, from the clouds to the heartbeat, and start again from the first when the last
            one ends. Each one fades into the next. Visitors can skip to the next song from the top corner. A letter with its own song fades the
            playlist out while that letter is open.
          </p>
          {tracks.length === 0 && <p className="ad-muted">No songs yet.</p>}
          {tracks.map((t, k) => (
            <div className="ad-track" key={t.src + k}>
              <span className="ad-track-n">{k + 1}</span>
              <div className="ad-track-main">
                <input value={t.title || ''} onChange={(e) => save(tracks.map((o, j) => (j === k ? { ...o, title: e.target.value } : o)))} placeholder="Song name (shown in the top corner)" />
                {isYouTubeSrc(t.src) ? (
                  <span className="ad-muted" style={{ fontSize: 12 }}>
                    🎵 Full-length online stream ({extractYouTubeId(t.src)})
                  </span>
                ) : (
                  <audio controls preload="none" src={t.src} />
                )}
              </div>
              <div className="ad-track-tools">
                <button className="ad-icon" title="Play earlier" onClick={() => move(k, -1)}>
                  ↑
                </button>
                <button className="ad-icon" title="Play later" onClick={() => move(k, 1)}>
                  ↓
                </button>
                <button className="ad-icon danger" title="Remove from the playlist" onClick={() => save(tracks.filter((_, j) => j !== k))}>
                  ✕
                </button>
              </div>
            </div>
          ))}
          {tracks.length > 0 && (
            <label className="ad-field">
              Volume: {Math.round(vol * 100)}%
              <input type="range" min="0.1" max="1" step="0.05" value={vol} onChange={(e) => save(tracks, { volume: Number(e.target.value) })} />
            </label>
          )}
          <div className="ad-row wrap">
            <button type="button" className="ad-voice-btn" style={{ marginLeft: 0 }} onClick={() => setShowSongSearch(true)}>
              🔍 Search & stream song
            </button>
            <FileButton
              label={tracks.length ? '+ Upload more songs' : 'Upload songs (MP3)'}
              accept="audio/*"
              multiple
              busy={busy}
              onFiles={async (files) => {
                setBusy(true);
                try {
                  const added = [];
                  for (const f of files) added.push({ src: await upload(f, 'audio', token), title: f.name.replace(/\.[^.]+$/, '') });
                  save([...tracks, ...added]);
                } catch (e) {
                  alert(e.message);
                }
                setBusy(false);
              }}
            />
          </div>
          <p className="ad-muted">Click “Save changes” at the top when you’re done. Visitors hear it after pressing “Begin with sound”.</p>
        </div>
      </section>

      <SongSearchModal
        isOpen={showSongSearch}
        onClose={() => setShowSongSearch(false)}
        token={token}
        mode="playlist"
        title="Add Full-Length Song to Background Playlist"
        onSelect={(song) => save([...tracks, song])}
      />
    </div>
  );
}

function Words({ story, setStory }) {
  const list = (key, label, rows = 2) => (
    <>
      <h4>{label}</h4>
      {(story[key] || []).map((t, i) => (
        <div key={i} className="ad-line">
          <textarea rows={rows} value={t} onChange={(e) => setStory({ ...story, [key]: story[key].map((o, j) => (j === i ? e.target.value : o)) })} />
          {key === 'dedication' && (
            <button className="ad-icon" onClick={() => setStory({ ...story, [key]: story[key].filter((_, j) => j !== i) })}>
              ✕
            </button>
          )}
        </div>
      ))}
      {key === 'dedication' && (
        <button className="ad-btn" onClick={() => setStory({ ...story, dedication: [...story.dedication, ''] })}>
          + Line
        </button>
      )}
    </>
  );
  return (
    <div className="ad-list">
      <div className="ad-row wrap">
        <label className="ad-field">
          Birthday
          <input type="date" value={story.birth} onChange={(e) => setStory({ ...story, birth: e.target.value })} />
        </label>
        <label className="ad-field grow">
          Hometown
          <input value={story.hometown} onChange={(e) => setStory({ ...story, hometown: e.target.value })} />
        </label>
        <label className="ad-field grow">
          Words at birth
          <input value={story.hello} onChange={(e) => setStory({ ...story, hello: e.target.value })} />
        </label>
      </div>
      {list('dedication', 'Dedication beside the heart')}
      {list('intro', 'Prologue (heaven → birth), in order', 1)}
      {list('outro', 'Before the heart', 1)}
    </div>
  );
}

// ------------------------------------------------------------------ the panel
const ADMIN_BACKUP_KEY = 'sb_admin_unsaved_backup';
const AUTOSAVE_PREF_KEY = 'sb_admin_autosave';

export function Admin({ open, onClose }) {
  const { cropFiles, CropperElement } = useImageCropper();
  const [token, setTok] = useState(getToken);
  const [tab, setTab] = useState('chapters');
  const [story, setStoryRaw] = useState(() => clone(content.story));
  const [drafts, setDraftsRaw] = useState(() => content.letters.map(toDraft));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState('');

  const setStory = React.useCallback((next) => {
    setStoryRaw(next);
    setDirty(true);
  }, []);

  const setDrafts = React.useCallback((next) => {
    setDraftsRaw(next);
    setDirty(true);
  }, []);

  const [autoSave, setAutoSave] = useState(() => {
    try {
      return localStorage.getItem(AUTOSAVE_PREF_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [autoStatus, setAutoStatus] = useState('');
  const [needsReload, setNeedsReload] = useState(false);
  const [pendingBackup, setPendingBackup] = useState(() => {
    try {
      const raw = localStorage.getItem(ADMIN_BACKUP_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // a sign-in that has expired: back to the password screen; edits in progress are kept
  useEffect(() => {
    const expired = () => {
      setToken('');
      setTok('');
    };
    window.addEventListener('sb-admin-expired', expired);
    return () => window.removeEventListener('sb-admin-expired', expired);
  }, []);

  // Debounced localStorage backup (never blocks typing)
  useEffect(() => {
    if (!open || !dirty) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(ADMIN_BACKUP_KEY, JSON.stringify({ story, drafts, at: Date.now() }));
      } catch {
        /* storage quota full */
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [open, dirty, story, drafts]);

  const buildPayload = async (curStory, curDrafts) => {
    const letters = [];
    for (const d of curDrafts) {
      const meta = { id: d.id, to: d.to, relation: d.relation, color: d.color };
      if (d.locked) {
        if (!d.question) throw new Error(`The letter to ${d.to || 'someone'} needs a question to be locked.`);
        let cipher = d.cipher;
        if (d._plain) {
          if (!d._answer) throw new Error(`Give the letter to ${d.to || 'someone'} an answer for its lock.`);
          cipher = await seal(d._plain, d._answer);
        }
        if (!cipher) throw new Error(`The letter to ${d.to || 'someone'} has no content to lock.`);
        letters.push({ ...meta, locked: true, question: d.question, hint: d.hint || '', cipher });
      } else {
        if (!d._plain) throw new Error(`Unlock the letter to ${d.to || 'someone'} first (enter its answer) to make it public.`);
        letters.push({ ...meta, locked: false, ...d._plain });
      }
    }
    return { story: curStory, letters };
  };

  // Debounced silent auto-save (2.5s after last edit/upload)
  useEffect(() => {
    if (!open || !token || !autoSave || !dirty || saving) return;
    setAutoStatus('Waiting to auto-save…');
    const timer = setTimeout(async () => {
      setSaving('Auto-saving…');
      try {
        const payload = await buildPayload(story, drafts);
        await api('save', payload, token);
        setDirty(false);
        setNeedsReload(true);
        setPendingBackup(null);
        try {
          localStorage.removeItem(ADMIN_BACKUP_KEY);
        } catch {
          /* ignore */
        }
        const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setAutoStatus(`Auto-saved at ${timeStr}`);
      } catch (e) {
        if (/sign in/i.test(e.message)) {
          setToken('');
          setTok('');
        } else {
          // Don't interrupt user with alert during auto-save (e.g. mid-typing a locked letter)
          setAutoStatus(`Auto-save paused: ${e.message}`);
        }
      } finally {
        setSaving('');
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [open, token, autoSave, dirty, story, drafts]); // eslint-disable-line react-hooks/exhaustive-deps

  const leaving = React.useRef(false);
  useEffect(() => {
    if (!open) return;
    const onBefore = (e) => {
      if (dirty && !leaving.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, [open, dirty]);

  if (!open) return null;
  if (!token) {
    return (
      <Gate
        onClose={onClose}
        onSignedIn={(t) => {
          setToken(t);
          setTok(t);
        }}
      />
    );
  }

  const save = async () => {
    setSaving('Saving…');
    try {
      const payload = await buildPayload(story, drafts);
      await api('save', payload, token);
      setDirty(false);
      setPendingBackup(null);
      try {
        localStorage.removeItem(ADMIN_BACKUP_KEY);
      } catch {
        /* ignore */
      }
      setSaving('Saved ✓ Reloading…');
      leaving.current = true; // saved, so no "unsaved changes" warning
      setTimeout(() => location.reload(), 700);
    } catch (e) {
      if (/sign in/i.test(e.message)) {
        setToken('');
        setTok('');
      }
      setSaving('');
      alert(e.message);
    }
  };

  const toggleAutoSave = () => {
    const next = !autoSave;
    setAutoSave(next);
    try {
      localStorage.setItem(AUTOSAVE_PREF_KEY, String(next));
    } catch {
      /* ignore */
    }
  };

  return (
    <CropperContext.Provider value={cropFiles}>
      <div className="admin" role="dialog" aria-label="Developer mode">
        <header className="ad-head">
          <div>
            <p className="eyebrow">Developer mode</p>
            <h2>Edit your story</h2>
          </div>
          <nav className="ad-tabs">
            {[
              ['chapters', 'Chapters & photos'],
              ['letters', 'Letters'],
              ['inbox', 'Guest letters'],
              ['music', 'Music'],
              ['words', 'Ending & words'],
              ['lanterns', 'Lanterns'],
              ['stats', 'Stats'],
            ].map(([k, label]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {label}
              </button>
            ))}
          </nav>
          <div className="ad-actions">
            <button
              type="button"
              className={`ad-autosave-pill ${autoSave ? 'on' : ''}`}
              onClick={toggleAutoSave}
              title="Automatically save changes 2.5s after you upload or edit"
            >
              <span className="dot" />
              Auto-save: {autoSave ? 'ON' : 'OFF'}
            </button>
            {autoStatus && !dirty && <span className="ad-muted" style={{ fontSize: 12 }}>{autoStatus}</span>}
            {dirty && autoStatus && <span className="ad-muted" style={{ fontSize: 12, color: '#ffc048' }}>{autoStatus}</span>}
            <button className="btn primary" onClick={save} disabled={!dirty || !!saving}>
              {saving || (dirty ? 'Save changes' : 'All saved ✓')}
            </button>
            <button
              className="ad-btn"
              onClick={() => {
                if (dirty && !confirm('Close without saving your changes?')) return;
                if (needsReload && !dirty) {
                  leaving.current = true;
                  location.reload();
                  return;
                }
                onClose();
              }}
            >
              {needsReload && !dirty ? 'Done & Apply' : 'Close'}
            </button>
          </div>
        </header>
        {pendingBackup && (
          <div className="ad-backup-banner">
            <span>
              🛟 Unsaved edits from a previous session ({new Date(pendingBackup.at).toLocaleString()}) were recovered.
            </span>
            <div className="ad-row">
              <button
                type="button"
                className="btn primary small"
                onClick={() => {
                  if (pendingBackup.story) setStory(pendingBackup.story);
                  if (pendingBackup.drafts) setDrafts(pendingBackup.drafts);
                  setPendingBackup(null);
                }}
              >
                Restore edits
              </button>
              <button
                type="button"
                className="ad-btn"
                onClick={() => {
                  setPendingBackup(null);
                  try {
                    localStorage.removeItem(ADMIN_BACKUP_KEY);
                  } catch {
                    /* ignore */
                  }
                }}
              >
                Discard
              </button>
            </div>
          </div>
        )}
        <main className="ad-body">
          {tab === 'chapters' && (
            <Chapters
              story={story}
              setStory={setStory}
              token={token}
              onJump={(i) => {
                onClose();
                const q = 0.32 + ((i + 0.3) / story.years.length) * 0.52;
                setTimeout(() => jumpTo(q), 100);
              }}
            />
          )}
          {tab === 'letters' && <Letters drafts={drafts} setDrafts={setDrafts} token={token} />}
          {tab === 'inbox' && <GuestLettersAdmin token={token} />}
          {tab === 'music' && <Music story={story} setStory={setStory} token={token} />}
          {tab === 'lanterns' && <LanternsAdmin token={token} />}
          {tab === 'stats' && <Stats token={token} />}
          {tab === 'words' && <Words story={story} setStory={setStory} />}
        </main>
      </div>
      {CropperElement}
    </CropperContext.Provider>
  );
}
