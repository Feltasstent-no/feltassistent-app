import { useRef, useState } from 'react';
import { Expand, FileImage, Fingerprint, Loader2, Minus, Plus, RotateCcw, Upload, X } from 'lucide-react';
import { ImageLightbox } from '../ImageLightbox';
import { ACCEPTED_IMAGE_TYPES, formatBytes, type ImageFileInfo } from '../../lib/scorecard/image-file';

interface Props {
  image: { url: string; info: ImageFileInfo } | null;
  busy: boolean;
  error: string | null;
  onSelectFile: (file: File) => void;
  onClear: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 5;
const STEP = 0.5;

export function ScorecardImagePanel({ image, busy, error, onSelectFile, onClear }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const pick = (file: File | undefined) => {
    if (!file) return;
    setZoom(1);
    onSelectFile(file);
  };

  const fileInput = (
    <input
      ref={inputRef}
      type="file"
      accept={ACCEPTED_IMAGE_TYPES.join(',')}
      className="hidden"
      onChange={(e) => {
        pick(e.target.files?.[0]);
        e.target.value = '';
      }}
    />
  );

  if (!image) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6">
        {fileInput}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          disabled={busy}
          className={`w-full flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-16 text-center transition ${
            dragging ? 'border-emerald-600 bg-emerald-50' : 'border-slate-300 hover:border-emerald-300 hover:bg-slate-50'
          }`}
        >
          <div className="w-14 h-14 rounded-full bg-emerald-50 flex items-center justify-center">
            {busy ? <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" /> : <Upload className="w-6 h-6 text-emerald-600" />}
          </div>
          <div>
            <p className="font-semibold text-slate-900">{busy ? 'Leser bildet …' : 'Last opp gravlapp'}</p>
            <p className="text-sm text-slate-500 mt-1">JPEG, PNG eller WEBP. Bildet blir kun i nettleseren.</p>
          </div>
        </button>
        {error && <p className="mt-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      </div>
    );
  }

  const { info, url } = image;

  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      {fileInput}
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <FileImage className="w-4 h-4 text-slate-500 shrink-0" />
          <span className="text-sm font-medium text-slate-900 truncate" title={info.name}>
            {info.name}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <IconButton label="Zoom ut" onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - STEP))} disabled={zoom <= MIN_ZOOM}>
            <Minus className="w-4 h-4" />
          </IconButton>
          <span className="w-12 text-center text-xs font-medium text-slate-600 tabular-nums">{Math.round(zoom * 100)} %</span>
          <IconButton label="Zoom inn" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + STEP))} disabled={zoom >= MAX_ZOOM}>
            <Plus className="w-4 h-4" />
          </IconButton>
          <IconButton label="Tilpass" onClick={() => setZoom(1)} disabled={zoom === 1}>
            <RotateCcw className="w-4 h-4" />
          </IconButton>
          <IconButton label="Fullskjerm" onClick={() => setFullscreen(true)}>
            <Expand className="w-4 h-4" />
          </IconButton>
          <IconButton label="Fjern bilde" onClick={onClear}>
            <X className="w-4 h-4" />
          </IconButton>
        </div>
      </div>

      <div className="bg-slate-900 overflow-auto max-h-[70vh] overscroll-contain">
        <img
          src={url}
          alt="Opplastet gravlapp"
          className="block max-w-none transition-[width] duration-200 ease-out mx-auto"
          style={{ width: `${zoom * 100}%` }}
          draggable={false}
        />
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 px-4 py-4 text-sm">
        <Fact label="Filstørrelse" value={formatBytes(info.sizeBytes)} />
        <Fact label="Oppløsning" value={`${info.width} × ${info.height} px`} />
        <Fact label="Format" value={info.type.replace('image/', '').toUpperCase()} />
        <div className="col-span-2 sm:col-span-3">
          <dt className="flex items-center gap-1 text-xs text-slate-500">
            <Fingerprint className="w-3.5 h-3.5" /> SHA-256
          </dt>
          <dd className="mt-1 font-mono text-xs text-slate-700 break-all select-all">{info.sha256}</dd>
        </div>
      </dl>

      <div className="px-4 pb-4">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="text-sm font-medium text-emerald-700 hover:text-emerald-800 transition"
        >
          Bytt bilde
        </button>
        {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      </div>

      <ImageLightbox url={fullscreen ? url : null} alt="Gravlapp" onClose={() => setFullscreen(false)} />
    </div>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 disabled:hover:bg-transparent transition"
    >
      {children}
    </button>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-slate-900 tabular-nums">{value}</dd>
    </div>
  );
}
