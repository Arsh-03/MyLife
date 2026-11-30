const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://vztsmgovpxhduqewxdfc.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ6dHNtZ292cHhoZHVxZXd4ZGZjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NDMyODUsImV4cCI6MjExMTUxOTI4NX0.Ot-OJNKFTfFh0M3t4UtKRzbrJF04nYCF1paXo_pkA5g';

export const isSupabaseConfigured = !!(SUPABASE_URL && SUPABASE_KEY);

/** Insert a guest letter into Supabase. Returns true on success. */
export async function insertSupabaseLetter({ name, message, email, replyToId }) {
  if (!isSupabaseConfigured) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/guest_letters`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        name: name || 'Someone who walked with you',
        message,
        email: email || null,
        reply_to_id: replyToId || null,
      }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Supabase letter submission error:', err);
    return false;
  }
}

/** Insert a lantern into Supabase. Returns true on success. */
export async function insertSupabaseLantern({ name, message }) {
  if (!isSupabaseConfigured) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/lanterns`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        name: name || null,
        message,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Fetch approved lanterns from Supabase. Returns array or null. */
export async function fetchSupabaseLanterns() {
  if (!isSupabaseConfigured) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/lanterns?status=eq.approved&select=name,message,created_at&order=created_at.desc&limit=40`,
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
      }
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.map((d) => ({ name: d.name, message: d.message, at: new Date(d.created_at).getTime() }));
  } catch {
    return null;
  }
}

/**
 * Upload an image file directly to the Supabase Storage 'memories' bucket.
 * Returns the public CDN URL on success, or null on failure.
 */
export async function uploadSupabaseMemory(file) {
  if (!isSupabaseConfigured) return null;
  try {
    const name = file.name || 'image.jpg';
    const ext = name.substring(name.lastIndexOf('.')) || '.jpg';
    const cleanExt = (ext && ext.length <= 5) ? ext.toLowerCase() : '.jpg';
    const rand = Math.random().toString(36).slice(2, 10);
    const filename = `mx-${Date.now().toString(36)}-${rand}${cleanExt}`;

    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/memories/${filename}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': file.type || 'image/jpeg',
        'x-upsert': 'true',
      },
      body: file,
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.warn('Supabase storage upload error:', err);
      return null;
    }

    return `${SUPABASE_URL}/storage/v1/object/public/memories/${filename}`;
  } catch (err) {
    console.warn('Supabase storage upload exception:', err);
    return null;
  }
}
