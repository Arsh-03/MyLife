import React, { useState, useContext } from 'react';
import { CropperContext } from './ImageCropper';

/*
  Drop a pile of photos and they find their own place: each photo's
  "date taken" is read from inside the file (EXIF), and it goes to that
  year and month. A month that already has a photo gets it as an extra
  print in its deck. Photos without a date are listed, to be placed by hand.
*/

/** The date a JPEG was taken, from its EXIF data (or null). */
async function dateTaken(file) {
  if (!/jpe?g$/i.test(file.type) && !/\.jpe?g$/i.test(file.name)) return null;
  const buf = await file.slice(0, 256 * 1024).arrayBuffer();
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let off = 2;
  while (off + 4 < v.byteLength) {
    const marker = v.getUint16(off);
    const size = v.getUint16(off + 2);
    if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return readExif(v, off + 10);
    if ((marker & 0xff00) !== 0xff00) break;
    off += 2 + size;
  }
  return null;
}

function readExif(v, tiff) {
  const little = v.getUint16(tiff) === 0x4949;
  const u16 = (o) => v.getUint16(o, little);
  const u32 = (o) => v.getUint32(o, little);
  const ascii = (o, n) => {
    let s = '';
    for (let i = 0; i < n - 1 && o + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(o + i));
    return s;
  };
  const entries = (ifd) => {
    const out = {};
    if (tiff + ifd + 2 > v.byteLength) return out;
    const n = u16(tiff + ifd);
    for (let i = 0; i < n; i++) {
      const e = tiff + ifd + 2 + i * 12;
      if (e + 12 > v.byteLength) break;
      out[u16(e)] = { count: u32(e + 4), value: u32(e + 8) };
    }
    return out;
  };
  const ifd0 = entries(u32(tiff + 4));
  let text = null;
  if (ifd0[0x8769]) {
    const exif = entries(ifd0[0x8769].value);
    const d = exif[0x9003] || exif[0x9004];
    if (d) text = ascii(tiff + d.value, d.count);
  }
  if (!text && ifd0[0x0132]) text = ascii(tiff + ifd0[0x0132].value, ifd0[0x0132].count);
  const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(text || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EMPTY = { src: null, title: '', caption: '' };

/** The drop zone at the top of "Chapters & photos". */
export function PhotoDrop({ story, setStory, upload, token }) {
  const cropFiles = useContext(CropperContext);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState('');
  const [report, setReport] = useState(null);

  const take = async (files) => {
    const rawImgs = [...files].filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name));
    if (!rawImgs.length) return;
    let imgs = rawImgs;
    if (cropFiles) {
      const cropped = await cropFiles(rawImgs);
      if (!cropped || !cropped.length) return; // user cancelled
      imgs = cropped;
    }
    const placed = [];
    const undated = [];
    const outside = [];
    let years = story.years.map((y) => ({ ...y, photos: Array.from({ length: 12 }, (_, k) => y.photos[k] || EMPTY) }));
    for (let i = 0; i < imgs.length; i++) {
      const f = imgs[i];
      const orig = rawImgs[i] || f;
      setBusy(`Reading and uploading ${i + 1} of ${imgs.length}…`);
      const when = (await dateTaken(orig).catch(() => null)) || (await dateTaken(f).catch(() => null)) || null;
      if (!when) {
        undated.push(f.name);
        continue;
      }
      const yi = years.findIndex((y) => y.year === when.getFullYear());
      if (yi < 0) {
        outside.push(`${f.name} (${when.getFullYear()})`);
        continue;
      }
      let src;
      try {
        src = await upload(f, 'image', token);
      } catch (e) {
        undated.push(`${f.name} (upload failed: ${e.message})`);
        continue;
      }
      const m = when.getMonth();
      years = years.map((y, k) => {
        if (k !== yi) return y;
        const photos = [...y.photos];
        const slot = photos[m];
        // an empty month takes it as its photo; a full one adds it to the deck
        photos[m] = slot.src ? { ...slot, more: [...(slot.more || []), { src, caption: '' }] } : { ...slot, src };
        return { ...y, photos };
      });
      placed.push(`${f.name} → ${MONTH[m]} ${when.getFullYear()}`);
    }
    setStory({ ...story, years });
    setBusy('');
    setReport({ placed, undated, outside });
  };

  return (
    <section className={`ad-card open ad-drop ${over ? 'over' : ''}`}>
      <div
        className="ad-card-body"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
      >
        <h4>Drop photos here</h4>
        <p className="ad-muted">
          Drag in as many photos as you like (JPEG, straight from a phone or camera). Each one is read for the date it was taken and goes to that year
          and month; a month that already has a photo gets it as an extra print. Then click “Save changes”.
        </p>
        <label className="ad-btn file">
          Or choose photos…
          <input type="file" accept="image/*" multiple hidden onChange={(e) => (take(e.target.files), (e.target.value = ''))} />
        </label>
        {busy && <p className="ad-muted">{busy}</p>}
        {report && (
          <div className="ad-drop-report">
            {report.placed.length > 0 && <p>✓ {report.placed.length} placed: {report.placed.slice(0, 8).join(' · ')}{report.placed.length > 8 ? ' …' : ''}</p>}
            {report.undated.length > 0 && <p>No date found, place these by hand: {report.undated.join(', ')}</p>}
            {report.outside.length > 0 && <p>From a year that isn’t in the story: {report.outside.join(', ')}</p>}
          </div>
        )}
      </div>
    </section>
  );
}
