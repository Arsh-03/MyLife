import React, { useEffect, useMemo, useState } from 'react';
import { yearAt } from '../world/layout';

/*
  Developer mode: your private stats (anonymous) and the lanterns waiting for you.
*/
async function api(route, body, token) {
  const r = await fetch(`/__admin/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
    body: JSON.stringify(body || {}),
  });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && token) window.dispatchEvent(new Event('sb-admin-expired'));
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const mins = (s) => (s < 60 ? `${s}s` : `${Math.round(s / 60)} min`);
/** Where a visit got to, in words. */
const reached = (q) => (q > 0.9 ? 'the heartbeat' : q < 0.31 ? 'the prologue' : yearAt(q));

export function Stats({ token }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api('stats', {}, token).then(setData).catch((e) => setErr(e.message));
  }, [token]);
  const sum = useMemo(() => {
    if (!data) return null;
    const v = data.visits;
    const week = Date.now() - 7 * 864e5;
    const count = (f) => v.filter(f).length;
    const devices = {};
    v.forEach((x) => (devices[x.device || 'unknown'] = (devices[x.device || 'unknown'] || 0) + 1));
    // how far people got: the share still walking at each point of the journey
    const marks = [
      ['Began', 0],
      ['Were born', 0.32],
      ['2010', 0.42],
      ['2015', 0.545],
      ['2020', 0.67],
      ['2024', 0.765],
      ['Reached the heartbeat', 0.9],
    ];
    const funnel = marks.map(([label, q]) => ({ label, n: count((x) => x.maxQ >= q) }));
    const avg = v.length ? Math.round(v.reduce((a, x) => a + (x.seconds || 0), 0) / v.length) : 0;
    return { total: v.length, week: count((x) => x.at > week), finished: count((x) => x.finished), film: count((x) => x.film), letters: count((x) => x.letters > 0), lanterns: count((x) => x.lantern), devices, funnel, avg, recent: [...v].reverse().slice(0, 40) };
  }, [data]);
  if (err) return <p className="ad-err">{err}</p>;
  if (!sum) return <p className="ad-muted">Loading…</p>;
  if (!sum.total)
    return (
      <p className="ad-muted">
        No visits yet. Visits are counted when someone opens the site from this computer’s server (your own tests with ?debug and developer mode don’t
        count). Once the site is hosted, it will need a small online database for this page.
      </p>
    );
  const top = sum.funnel[0].n || 1;
  return (
    <div className="ad-list ad-stats">
      <section className="ad-card open">
        <div className="ad-card-body">
          <div className="ad-tiles">
            {[
              ['Visits', sum.total],
              ['This week', sum.week],
              ['Reached the end', sum.finished],
              ['Average time', mins(sum.avg)],
              ['Watched as a film', sum.film],
              ['Opened the letters', sum.letters],
              ['Left a lantern', sum.lanterns],
            ].map(([k, n]) => (
              <div key={k} className="ad-tile">
                <span className="ad-tile-n">{n}</span>
                <span className="ad-tile-k">{k}</span>
              </div>
            ))}
          </div>
          <h4>How far people got</h4>
          {sum.funnel.map((f) => (
            <div key={f.label} className="ad-bar">
              <span className="ad-bar-k">{f.label}</span>
              <span className="ad-bar-track">
                <span className="ad-bar-fill" style={{ width: `${(f.n / top) * 100}%` }} />
              </span>
              <span className="ad-bar-n">{f.n}</span>
            </div>
          ))}
          <h4>Devices</h4>
          <p className="ad-muted">
            {Object.entries(sum.devices)
              .map(([d, n]) => `${d}: ${n}`)
              .join(' · ')}
          </p>
          <h4>Recent visits</h4>
          <table className="ad-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Device</th>
                <th>Got to</th>
                <th>Time</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sum.recent.map((v) => (
                <tr key={v.id}>
                  <td>{when(v.at)}</td>
                  <td>
                    {v.device} · {v.browser}
                  </td>
                  <td>{reached(v.maxQ)}</td>
                  <td>{mins(v.seconds || 0)}</td>
                  <td>
                    {v.film ? '▶ ' : ''}
                    {v.letters ? '✉ ' : ''}
                    {v.lantern ? '🏮' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="ad-muted">
            Anonymous: no names, IP addresses or locations are kept. Time zones only tell roughly where in the world a visit came from (
            {[...new Set(data.visits.map((v) => v.tz).filter(Boolean))].slice(0, 6).join(', ') || 'none yet'}).
          </p>
        </div>
      </section>
    </div>
  );
}

export function LanternsAdmin({ token }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const load = () => api('lanterns', {}, token).then(setList).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  const update = async (id, status) => {
    if (status === 'delete' && !confirm('Delete this lantern for good?')) return;
    await api('lantern-update', { id, status }, token).catch((e) => setErr(e.message));
    load();
  };
  if (err) return <p className="ad-err">{err}</p>;
  if (!list) return <p className="ad-muted">Loading…</p>;
  const groups = [
    ['pending', 'Waiting for you'],
    ['approved', 'In the sky'],
    ['hidden', 'Hidden'],
  ];
  return (
    <div className="ad-list">
      <section className="ad-card open">
        <div className="ad-card-body">
          <p className="ad-muted">Lanterns visitors leave at the end. Nobody else sees one until you let it into the sky.</p>
          {!list.length && <p className="ad-muted">No lanterns yet.</p>}
          {groups.map(([status, title]) => {
            const items = [...list].reverse().filter((l) => l.status === status);
            if (!items.length) return null;
            return (
              <div key={status}>
                <h4>
                  {title} ({items.length})
                </h4>
                {items.map((l) => (
                  <div key={l.id} className="ad-lantern">
                    <p>{l.message}</p>
                    <span className="ad-muted">
                      {l.name || 'No name'} · {when(l.at)}
                    </span>
                    <div className="ad-row">
                      {status !== 'approved' && (
                        <button className="ad-btn" onClick={() => update(l.id, 'approved')}>
                          🏮 Let it into the sky
                        </button>
                      )}
                      {status === 'approved' && (
                        <button className="ad-btn" onClick={() => update(l.id, 'hidden')}>
                          Hide
                        </button>
                      )}
                      <button className="ad-btn danger" onClick={() => update(l.id, 'delete')}>
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function GuestLettersAdmin({ token }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const load = () => api('guest-letters', {}, token).then(setList).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [token]);

  const update = async (id, action) => {
    if (action === 'delete' && !confirm('Delete this letter permanently?')) return;
    await api('guest-letter-update', { id, action }, token).catch((e) => setErr(e.message));
    load();
  };

  if (err) return <p className="ad-err">{err}</p>;
  if (!list) return <p className="ad-muted">Loading letters…</p>;

  return (
    <div className="ad-list">
      <section className="ad-card open">
        <div className="ad-card-body">
          <p className="ad-muted">Letters left for you by visitors or replies to your letters. Kept privately on your computer.</p>
          {!list.length && <p className="ad-muted">No letters received from guests yet.</p>}
          <div className="ad-guest-letters">
            {[...list].reverse().map((l) => (
              <div key={l.id} className={`ad-guest-letter ${l.read ? 'read' : 'unread'}`}>
                <div className="ad-guest-letter-head">
                  <strong>{l.name || 'Anonymous'}</strong>
                  {l.email && <span className="ad-email">({l.email})</span>}
                  {l.replyToId && <span className="ad-reply-tag">In reply to letter #{l.replyToId}</span>}
                  <span className="ad-muted">{when(l.at)}</span>
                </div>
                <p className="ad-guest-msg">{l.message}</p>
                <div className="ad-row">
                  <button className="ad-btn" onClick={() => update(l.id, 'toggle-read')}>
                    {l.read ? 'Mark unread' : '✓ Mark read'}
                  </button>
                  <button className="ad-btn danger" onClick={() => update(l.id, 'delete')}>
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
