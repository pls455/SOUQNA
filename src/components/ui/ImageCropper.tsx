import React, { useEffect, useRef, useState } from 'react';

interface ImageCropperProps {
  file: File;
  /** width / height of the final image, e.g. 4/3 */
  aspect: number;
  title?: string;
  onConfirm: (cropped: File) => void;
  /** upload the original file untouched */
  onSkip: () => void;
  onCancel: () => void;
}

const OUTPUT_LONG_SIDE = 1600;

/**
 * Small drag + zoom cropper (no dependencies, works with touch).
 * The frame shows exactly what customers will see, so images are not stretched or cut badly.
 */
export function ImageCropper({ file, aspect, title, onConfirm, onSkip, onCancel }: ImageCropperProps) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let alive = true;
    const reader = new FileReader();
    reader.onload = () => alive && setUrl(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => alive && setFailed(true);
    reader.readAsDataURL(file);
    return () => {
      alive = false;
    };
  }, [file]);

  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);

  const vw = Math.min(320, (typeof window !== 'undefined' ? window.innerWidth : 360) - 64);
  const vh = vw / aspect;

  useEffect(() => {
    if (!url) return;
    const el = new Image();
    el.onload = () => setImg(el);
    el.onerror = () => setFailed(true);
    el.src = url;
  }, [url]);

  const base = img ? Math.max(vw / img.naturalWidth, vh / img.naturalHeight) : 1;
  const scale = base * zoom;

  const clamp = (o: { x: number; y: number }, z = zoom) => {
    if (!img) return o;
    const s = base * z;
    const maxX = Math.max(0, (img.naturalWidth * s - vw) / 2);
    const maxY = Math.max(0, (img.naturalHeight * s - vh) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, o.x)), y: Math.min(maxY, Math.max(-maxY, o.y)) };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, ox: off.x, oy: off.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setOff(clamp({ x: drag.current.ox + e.clientX - drag.current.px, y: drag.current.oy + e.clientY - drag.current.py }));
  };
  const onPointerUp = () => {
    drag.current = null;
  };

  const changeZoom = (z: number) => {
    setZoom(z);
    setOff((o) => clamp(o, z));
  };

  const confirm = () => {
    if (!img) return;
    const left = vw / 2 - (img.naturalWidth * scale) / 2 + off.x;
    const top = vh / 2 - (img.naturalHeight * scale) / 2 + off.y;
    const sx = -left / scale;
    const sy = -top / scale;
    const sw = vw / scale;
    const sh = vh / scale;
    const outW = aspect >= 1 ? OUTPUT_LONG_SIDE : Math.round(OUTPUT_LONG_SIDE * aspect);
    const outH = Math.round(outW / aspect);
    const canvas = document.createElement('canvas');
    // Never upscale beyond the source pixels
    const k = Math.min(1, sw / outW);
    canvas.width = Math.max(1, Math.round(outW * k));
    canvas.height = Math.max(1, Math.round(outH * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onSkip();
      return;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          onSkip();
          return;
        }
        const base = file.name.replace(/\.[^.]+$/, '') || 'image';
        onConfirm(new File([blob], `${base}-crop.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/60 p-3"
      role="dialog"
      aria-label="قص وتعديل الصورة"
      dir="rtl"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-4 space-y-3">
        <div className="text-sm font-extrabold text-[#153D35]">{title || 'اضبط الصورة'}</div>
        <p className="text-[11px] text-[#78827D]">
          حرّك الصورة بإصبعك وكبّرها لتظهر بالشكل الذي تريده. الإطار هو ما سيراه الزبون.
        </p>
        {failed ? (
          <div className="text-xs text-[#B54747]">تعذر عرض الصورة للتعديل. يمكنك رفعها كما هي.</div>
        ) : (
          <div
            className="relative mx-auto overflow-hidden rounded-xl bg-[#E4E7E2] touch-none select-none"
            style={{ width: vw, height: vh }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={(e) => changeZoom(Math.min(4, Math.max(1, zoom - e.deltaY * 0.002)))}
          >
            {img && (
              <img
                src={url}
                alt="معاينة القص"
                draggable={false}
                className="absolute max-w-none pointer-events-none"
                style={{
                  width: img.naturalWidth * scale,
                  height: img.naturalHeight * scale,
                  left: vw / 2 - (img.naturalWidth * scale) / 2 + off.x,
                  top: vh / 2 - (img.naturalHeight * scale) / 2 + off.y,
                }}
              />
            )}
          </div>
        )}
        {!failed && (
          <label className="flex items-center gap-2 text-xs text-[#252A28]">
            <span>تكبير</span>
            <input
              type="range"
              min={1}
              max={4}
              step={0.01}
              value={zoom}
              onChange={(e) => changeZoom(Number(e.target.value))}
              className="flex-1"
              aria-label="تكبير الصورة"
            />
          </label>
        )}
        <div className="flex flex-col gap-2">
          {!failed && (
            <button type="button" onClick={confirm} disabled={!img} className="w-full rounded-xl bg-[#153D35] py-2.5 text-sm font-bold text-white disabled:opacity-50">
              تأكيد ورفع الصورة
            </button>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={onSkip} className="flex-1 rounded-xl border border-[#E4E7E2] py-2 text-xs font-semibold">
              رفع كما هي
            </button>
            <button type="button" onClick={onCancel} className="flex-1 rounded-xl border border-[#E4E7E2] py-2 text-xs font-semibold text-[#B54747]">
              إلغاء
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
