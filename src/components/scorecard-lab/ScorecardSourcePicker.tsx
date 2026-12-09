import { useId, useState } from 'react';
import { ChevronDown, FilePlus2, FlaskConical, Info } from 'lucide-react';
import { SYNTHETIC_FIXTURES } from '../../lib/scorecard/synthetic-fixtures';

interface Props {
  activeKey: string | null;
  imageLoaded: boolean;
  onLoadFixture: (key: string) => void;
  onLoadEmpty: () => void;
}

export function ScorecardSourcePicker({ activeKey, imageLoaded, onLoadFixture, onLoadEmpty }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const activeFixture = SYNTHETIC_FIXTURES.find((f) => f.key === activeKey) ?? null;

  return (
    <section className="bg-white rounded-xl border border-slate-200">
      <div className="flex flex-wrap items-center gap-2 p-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={panelId}
          className="flex-1 min-w-0 flex items-center gap-2 text-left rounded-lg px-2 py-1.5 hover:bg-slate-50 transition"
        >
          <ChevronDown className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">
              Syntetiske testsett <span className="font-normal text-slate-500">({SYNTHETIC_FIXTURES.length})</span>
            </span>
            {activeFixture && !open && (
              <span className="block text-xs text-emerald-700 truncate">Aktivt: {activeFixture.title}</span>
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={onLoadEmpty}
          className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
            activeKey === 'manual'
              ? 'border-emerald-600 bg-emerald-50 text-slate-900'
              : 'border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-slate-50'
          }`}
        >
          <FilePlus2 className="w-4 h-4 text-slate-500" />
          {imageLoaded ? 'Registrer manuelt' : 'Tomt skjema'}
        </button>
      </div>

      {open && (
        <div id={panelId} className="border-t border-slate-200 p-3 space-y-3">
          <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
            <FlaskConical className="w-3.5 h-3.5" />
            Testdata er syntetiske
          </p>

          {imageLoaded && (
            <p className="flex items-start gap-2 text-xs text-slate-600">
              <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              Et testsett hører ikke til den opplastede gravlappen. Bildet fjernes fra visningen hvis du velger et testsett.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {SYNTHETIC_FIXTURES.map((f) => {
              const active = activeKey === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => onLoadFixture(f.key)}
                  className={`text-left rounded-lg border px-3 py-2.5 transition ${
                    active ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 hover:border-emerald-300 hover:bg-slate-50'
                  }`}
                >
                  <p className="text-sm font-medium text-slate-900">{f.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{f.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
