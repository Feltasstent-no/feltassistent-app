import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ScorecardMetadata, ScorecardVendor } from '../../lib/scorecard/types';
import { EVENT_TYPE_LABELS, POSITION_LABELS, VENDOR_LABELS, inputClass } from './labels';

interface Props {
  vendor: ScorecardVendor;
  metadata: ScorecardMetadata;
  onVendorChange: (vendor: ScorecardVendor) => void;
  onChange: (patch: Partial<ScorecardMetadata>) => void;
  title?: string;
  /** Collapsed in the import flow, where these read details are optional to check. */
  defaultOpen?: boolean;
}

export function ScorecardMetadataForm({ vendor, metadata, onVendorChange, onChange, title = 'Metadata', defaultOpen = true }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const summary = [VENDOR_LABELS[vendor], metadata.eventName, metadata.program].filter(Boolean).join(' · ');

  return (
    <section className="bg-white rounded-xl border border-slate-200">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full min-h-[48px] flex items-center justify-between gap-3 px-4 py-3 text-left"
        aria-expanded={open}
      >
        <div className="min-w-0">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {!open && <p className="text-sm text-slate-500 truncate">{summary}</p>}
        </div>
        <ChevronDown className={`w-5 h-5 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-4 pb-4">
          <Field label="Leverandør">
            <select value={vendor} onChange={(e) => onVendorChange(e.target.value as ScorecardVendor)} className={inputClass}>
              {Object.entries(VENDOR_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="Type">
            <select
              value={metadata.eventType}
              onChange={(e) => onChange({ eventType: e.target.value as ScorecardMetadata['eventType'] })}
              className={inputClass}
            >
              {Object.entries(EVENT_TYPE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
          <Field label="Skytter">
            <input value={metadata.shooterName} onChange={(e) => onChange({ shooterName: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Dato">
            <input type="date" value={metadata.date} onChange={(e) => onChange({ date: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Stevne / trening">
            <input value={metadata.eventName} onChange={(e) => onChange({ eventName: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Arrangør">
            <input value={metadata.organizer} onChange={(e) => onChange({ organizer: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Klasse">
            <input value={metadata.shooterClass} onChange={(e) => onChange({ shooterClass: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Program">
            <input value={metadata.program} onChange={(e) => onChange({ program: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Avstand (m)">
            <input
              type="number"
              inputMode="numeric"
              min={0}
              value={metadata.distanceMeters ?? ''}
              onChange={(e) => onChange({ distanceMeters: e.target.value === '' ? null : Math.max(0, Math.round(Number(e.target.value))) })}
              className={inputClass}
            />
          </Field>
          <Field label="Skytestilling">
            <select
              value={metadata.position}
              onChange={(e) => onChange({ position: e.target.value as ScorecardMetadata['position'] })}
              className={inputClass}
            >
              {Object.entries(POSITION_LABELS).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </Field>
        </div>
      )}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-600 mb-1.5">{label}</span>
      {children}
    </label>
  );
}
