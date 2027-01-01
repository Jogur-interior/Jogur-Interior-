import { useEffect, useState } from 'react';

// One delete-warning popup for the whole app, like the reference image:
// dark card, "Delete X" title, message, Cancel + pink Delete button.
export function askDelete({ title = 'Delete', message = 'This cannot be undone.', confirmLabel = 'Delete', cancelLabel = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    window.dispatchEvent(new CustomEvent('ji-delete-confirm', {
      detail: { title, message, confirmLabel, cancelLabel, resolve },
    }));
  });
}

export function DeleteConfirmHost() {
  const [req, setReq] = useState(null);
  useEffect(() => {
    const queue = []; window.__jiDeleteQueue = queue;
    const on = (e) => { queue.push(e.detail); setReq((cur) => cur || queue.shift()); };
    const onKey = (e) => { if (e.key === 'Escape') setReq((cur) => { cur?.resolve(false); return queue.shift() || null; }); };
    window.addEventListener('ji-delete-confirm', on);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('ji-delete-confirm', on); window.removeEventListener('keydown', onKey); };
  }, []);
  if (!req) return null;
  const close = (value) => { req.resolve(value); setReq(window.__jiDeleteQueue?.shift() || null); };
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.72)', backdropFilter: 'blur(3px)', zIndex: 300, display: 'grid', placeItems: 'center', padding: 16 }}
      onClick={() => close(false)}>
      <div role="alertdialog" aria-modal="true" aria-label={req.title} onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(560px,100%)', background: '#242424', color: '#fff', border: '1px solid rgba(255,255,255,.18)', borderRadius: 18, padding: '30px 34px', boxShadow: '0 30px 80px rgba(0,0,0,.6)' }}>
        <h2 style={{ margin: '0 0 14px', fontSize: 26 }}>{req.title}</h2>
        <p style={{ margin: 0, color: '#bdbdbd', fontSize: 16, lineHeight: 1.5, whiteSpace: 'pre-line' }}>{req.message}</p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 14, marginTop: 28, flexWrap: 'wrap' }}>
          <button className="btn" style={{ borderRadius: 99, padding: '13px 30px', background: 'transparent', color: '#fff', border: '1px solid rgba(255,255,255,.55)' }}
            onClick={() => close(false)}>{req.cancelLabel}</button>
          <button className="btn" style={{ borderRadius: 99, padding: '13px 30px', background: '#e91e63', color: '#fff', border: 'none', fontWeight: 800 }}
            onClick={() => close(true)}>{req.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
