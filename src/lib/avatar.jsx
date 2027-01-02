import { useRef, useState } from 'react';

// Photo + name everywhere (2027-01-02): a person's photo is a small
// compressed JPEG data URL stored in profiles.permissions.avatar_url, so no
// schema or storage-policy change is needed. Initials circle is the fallback.

export const avatarOf = (profile) => {
  const url = profile?.permissions?.avatar_url || '';
  return typeof url === 'string' && (/^data:image\/(jpeg|png|webp|gif);base64,/.test(url) || /^https:\/\//.test(url)) ? url : '';
};

export const initialsOf = (name) => String(name || '?').trim().split(/\s+/)
  .map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';

// He / she photo symbol (2027-01-02): when there is no real photo, the photo
// circle shows a male or female silhouette. Gender is set by the person or
// Admin in Profile/Team edit — never guessed from the name. Unset = neutral.
export const genderOf = (profile) => {
  const g = String(profile?.permissions?.gender || '').toLowerCase();
  return g === 'male' || g === 'female' ? g : '';
};

export function GenderSymbol({ gender, size = 34 }) {
  const label = gender === 'male' ? 'Male' : gender === 'female' ? 'Female' : 'Person';
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={label}
      style={{ display: 'block', borderRadius: '50%' }}>
      <circle cx="50" cy="50" r="50" fill={gender === 'female' ? '#8e2455' : gender === 'male' ? '#274b73' : '#5a5148'} />
      {gender === 'female' ? (<>
        <path d="M50 12c15 0 24 11 24 27 0 10-3 18-7 24l4 17c1 5-3 8-7 8H36c-4 0-8-3-7-8l4-17c-4-6-7-14-7-24 0-16 9-27 24-27z" fill="#2b1a12" />
        <ellipse cx="50" cy="40" rx="14" ry="16" fill="#f2c9a4" />
        <path d="M50 24c9 0 15 5 16 13-5-6-10-8-16-8s-11 2-16 8c1-8 7-13 16-13z" fill="#2b1a12" />
        <path d="M18 100c3-17 15-26 32-26s29 9 32 26z" fill="#e91e63" />
        <path d="M42 76l8 10 8-10-8-3z" fill="#f2c9a4" />
      </>) : gender === 'male' ? (<>
        <ellipse cx="50" cy="38" rx="15" ry="17" fill="#e8b98d" />
        <path d="M35 36c0-13 6-20 15-20s15 7 15 20c0 2-1 3-2 2-3-6-7-9-13-9s-10 3-13 9c-1 1-2 0-2-2z" fill="#241a12" />
        <path d="M14 100c3-18 16-28 36-28s33 10 36 28z" fill="#1e88e5" />
        <path d="M41 74l9 12 9-12-9-3z" fill="#e8b98d" />
        <path d="M41 74l9 12 9-12" fill="none" stroke="#1565c0" strokeWidth="3" />
      </>) : (<>
        <circle cx="50" cy="38" r="16" fill="#e8e2d9" />
        <path d="M16 100c3-18 16-28 34-28s31 10 34 28z" fill="#e8e2d9" />
      </>)}
    </svg>
  );
}

// Male / Female selector used beside the photo picker.
export function GenderPicker({ value, onChange }) {
  const btn = (g, label) => (
    <button key={g} type="button" aria-pressed={value === g}
      className={'btn' + (value === g ? ' primary' : '')}
      style={{ flex: 1, borderRadius: 12, padding: '10px 8px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
      onClick={() => onChange(value === g ? '' : g)}>
      <GenderSymbol gender={g} size={26} /> {label}{value === g ? ' ✓' : ''}
    </button>);
  return (
    <div style={{ marginTop: 12 }}>
      <label>Gender — he / she photo symbol</label>
      <div className="row" style={{ flexWrap: 'nowrap', marginTop: 6 }}>
        {btn('male', 'Male')}{btn('female', 'Female')}
      </div>
      <small className="muted" style={{ display: 'block', marginTop: 6 }}>
        {value ? `Without a photo, the ${value} symbol will show in the photo circle.`
          : 'Select Male or Female. Without a photo, that symbol will show in the photo circle.'}
      </small>
    </div>
  );
}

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
    : <span className="person-avatar" style={{ ...style, padding: 0, overflow: 'hidden', background: 'transparent' }}
        title={label || undefined}><GenderSymbol gender={genderOf(person)} size={size} /></span>;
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
export function AvatarPicker({ name, value, gender, onChange, onError }) {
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
        : <span className="person-avatar" style={{ width: 72, height: 72, flex: '0 0 72px', padding: 0, overflow: 'hidden', background: 'transparent' }}>
            <GenderSymbol gender={gender} size={72} /></span>}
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
