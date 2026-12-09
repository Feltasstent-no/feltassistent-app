import { useEffect, useRef, useState } from 'react';
import { Crop, Minus, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { CropRect, ViewImage } from '../../lib/scorecard/lab-session';

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const MIN_SIZE = 0.01;

/** Shows a part of the original image. Pure CSS, the image is never re-encoded. */
export function CropThumb({ image, rect, className = '' }: { image: ViewImage; rect: CropRect; className?: string }) {
  const ratio = (rect.w * image.info.width) / Math.max(1, rect.h * image.info.height);
  return (
    <div className={`relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${className}`} style={{ aspectRatio: String(ratio) }}>
      <img
        src={image.url}
        alt="Utsnitt av gravlappen"
        draggable={false}
        className="absolute max-w-none select-none"
        style={{
          width: `${100 / rect.w}%`,
          height: `${100 / rect.h}%`,
          left: `${(-rect.x / rect.w) * 100}%`,
          top: `${(-rect.y / rect.h) * 100}%`,
        }}
      />
    </div>
  );
}

interface DialogProps {
  image: ViewImage;
  seriesName: string;
  initial: CropRect | null;
  /** The reader's original suggestion; offered for restoring after the user changed or removed it. */
  suggestion?: CropRect | null;
  onSave: (rect: CropRect | null) => void;
  onRestore?: () => void;
  onClose: () => void;
}

export function ScorecardCropDialog({ image, seriesName, initial, suggestion = null, onSave, onRestore, onClose }: DialogProps) {
  const canRestore = !!suggestion && !!onRestore && initial?.source !== 'ai';
  const [rect, setRect] = useState<CropRect | null>(initial);
  const [zoom, setZoom] = useState(1);
  const surface = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const point = (e: React.PointerEvent) => {
    const b = surface.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) };
  };

  const onDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = point(e);
    setRect(null);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!start.current) return;
    const p = point(e);
    const s = start.current;
    setRect({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y) });
  };
  const onUp = () => {
    start.current = null;
    setRect((r) => (r && r.w >= MIN_SIZE && r.h >= MIN_SIZE ? r : null));
  };

  const pct = (n: number) => `${n * 100}%`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Velg skiveutsnitt">
      <div className="bg-white rounded-xl w-full max-w-5xl max-h-full flex flex-col overflow-hidden shadow-xl">
        <header className="flex items-center gap-2 px-4 py-3 border-b border-slate-200">
          <Crop className="w-4 h-4 text-sky-700" />
          <h2 className="text-sm font-semibold text-slate-900 flex-1 truncate">Skiveutsnitt – {seriesName}</h2>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Zoom ut" className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition">
              <Minus className="w-4 h-4" />
            </button>
            <span className="text-xs tabular-nums text-slate-600 w-10 text-center">{Math.round(zoom * 100)} %</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(5, z + 0.5))} disabled={zoom >= 5} aria-label="Zoom inn" className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition">
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <button type="button" onClick={onClose} aria-label="Lukk" className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition">
            <X className="w-4 h-4" />
          </button>
        </header>

        <p className="px-4 py-2 text-xs text-slate-600 border-b border-slate-100">
          {initial?.source === 'ai' && <span className="font-medium text-sky-800">Rammen er et AI-forslag{initial.uncertain ? ' (usikkert)' : ''}. </span>}
          {canRestore && <span className="font-medium text-sky-800">{initial ? 'Utsnittet er justert av deg. ' : 'AI-forslaget er fjernet. '}</span>}
          Dra et rektangel rundt skivegrafikken for denne serien. Utsnittet er bare en visning av originalbildet – ingen treff tolkes.
        </p>

        <div className="flex-1 min-h-0 overflow-auto bg-slate-100 p-2">
          <div
            ref={surface}
            className="relative mx-auto touch-none cursor-crosshair select-none"
            style={{ width: `${zoom * 100}%` }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            <img src={image.url} alt="Gravlapp" draggable={false} className="block w-full h-auto pointer-events-none" />
            {rect && (
              <div
                className="absolute border-2 border-sky-500 bg-sky-500/10 pointer-events-none"
                style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h), boxShadow: '0 0 0 9999px rgba(15,23,42,0.35)' }}
              />
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-slate-200">
          {rect && <CropThumb image={image} rect={rect} className="h-16 max-w-[8rem]" />}
          <div className="flex-1" />
          {canRestore && (
            <button type="button" onClick={onRestore} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-sky-800 hover:bg-sky-50 transition">
              <RotateCcw className="w-4 h-4" /> Gjenopprett AI-forslag
            </button>
          )}
          {initial && (
            <button type="button" onClick={() => onSave(null)} className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 transition">
              <Trash2 className="w-4 h-4" /> Fjern utsnitt
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">
            Avbryt
          </button>
          <button
            type="button"
            onClick={() => onSave(rect)}
            disabled={!rect}
            className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Bruk utsnitt
          </button>
        </footer>
      </div>
    </div>
  );
}
