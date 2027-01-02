import { useRef, useState } from 'react';

// Photo + name everywhere (2027-01-02): a person's photo is a small
// compressed JPEG data URL stored in profiles.permissions.avatar_url, so no
// schema or storage-policy change is needed. Initials circle is the fallback.

export const avatarOf = (profile) => {
  const url = profile?.permissions?.avatar_url || '';
  return typeof url === 'string' && (url.startsWith('data:image/') || /^https?:\/\//.test(url)) ? url : '';
};

export const initialsOf = (name) => String(name || '?').trim().split(/\s+/)
  .map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';

// Owner/assignee fields store a name (or email), so match against profiles.
export const profileByName = (profiles, name) => {
  if (!name) return null;
  const wanted = String(name).trim().toLowerCase();
  return (profiles || []).find((p) => (p.full_name || '').trim().toLowerCase() === wanted
    || (p.email || '').trim().toLowerCase() === wanted) || null;
};

export function PersonAvatar({ profile, profiles, name, size = 34 }) {
  const person = profile || profileByName(profiles, name);
  const label = name || person?.full_name || person?.email || '';
  const url = avatarOf(person);
  const style = { width: size, height: size, flex: `0 0 ${size}px`, fontSize: Math.max(10, Math.round(size * 0.36)) };
  return url
    ? <img className="person-avatar" style={style} src={url} alt={label ? `${label} photo` : 'Photo'} />
    : <span className="person-avatar person-initials" style={style} aria-hidden="true">{initialsOf(label)}</span>;
}

// Photo + name together, one line, never overflowing on mobile.
export function PersonName({ profile, profiles, name, size = 30, sub, bold = true }) {
  const person = profile || profileByName(profiles, name);
  const label = name || person?.full_name || person?.email || '—';
  return (
    <span className="person-name">
      <PersonAvatar profile={person} name={label} size={size} />
      <span className="person-name-text">
        <span style={{ fontWeight: bold ? 700 : 500 }}>{label}</span>
        {sub ? <small className="muted" style={{ display: 'block' }}>{sub}</small> : null}
      </span>
    </span>
  );
}

// Resize/compress the chosen photo in the browser: centre-crop square,
// max 256px JPEG, so the stored data URL stays small (roughly 10-30 KB).
export async function fileToAvatarDataUrl(file) {
  if (!file || !String(file.type || '').startsWith('image/')) throw new Error('Please choose a photo image file.');
  if (file.size > 15 * 1024 * 1024) throw new Error('Photo is too large. Please choose a smaller photo.');
  const bitmap = await createImageBitmap(file).catch(() => null);
  let source = bitmap;
  let objectUrl = '';
  if (!source) {
    objectUrl = URL.createObjectURL(file);
    source = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('This photo could not be read. Please try another photo.'));
      img.src = objectUrl;
    });
  }
  try {
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    if (!width || !height) throw new Error('This photo could not be read. Please try another photo.');
    const side = Math.min(width, height);
    const sx = Math.round((width - side) / 2);
    const sy = Math.round((height - side) / 2);
    for (const [px, quality] of [[256, 0.82], [224, 0.76], [192, 0.7], [160, 0.64]]) {
      const canvas = document.createElement('canvas');
      canvas.width = px; canvas.height = px;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, px, px);
      ctx.drawImage(source, sx, sy, side, side, 0, 0, px, px);
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length < 120000) return url;
    }
    throw new Error('This photo could not be made small enough. Please try another photo.');
  } finally {
    if (bitmap?.close) bitmap.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

// Upload / change / remove control used in Edit profile and Team edit.
export function AvatarPicker({ name, value, onChange, onError }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    try { onChange(await fileToAvatarDataUrl(file)); }
    catch (e) { if (onError) onError(e.message || 'Photo could not be added.'); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  };
  return (
    <div className="avatar-picker">
      {value
        ? <img className="person-avatar" style={{ width: 72, height: 72, flex: '0 0 72px' }} src={value} alt={name ? `${name} photo` : 'Photo'} />
        : <span className="person-avatar person-initials" style={{ width: 72, height: 72, flex: '0 0 72px', fontSize: 26 }}>{initialsOf(name)}</span>}
      <span style={{ minWidth: 0 }}>
        <b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name || 'Photo'}</b>
        <span className="row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn primary" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? 'Adding photo…' : value ? '📷 Change photo' : '📷 Add photo'}
          </button>
          {value && <button type="button" className="btn danger" disabled={busy} onClick={() => onChange('')}>Remove photo</button>}
        </span>
        <small className="muted" style={{ display: 'block', marginTop: 6 }}>Photo will show with the name everywhere in the app.</small>
      </span>
      <input ref={inputRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
