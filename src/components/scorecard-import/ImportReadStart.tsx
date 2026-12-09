import { AlertCircle, FilePlus2, Loader2, Sparkles } from 'lucide-react';
import type { ImportServerStatus } from '../../lib/scorecard/ai-client';
import { checkImageForAi, type ImageFileInfo } from '../../lib/scorecard/image-file';

export type ImportStatusCheck = { state: 'loading' } | { state: 'failed'; error: string } | { state: 'done'; status: ImportServerStatus };

interface Props {
  info: ImageFileInfo;
  aiAllowedInApp: boolean;
  server: ImportStatusCheck;
  running: boolean;
  errors: string[] | null;
  onAnalyze: () => void;
  onStartManual: () => void;
}

/** Ordinary import: the server decides model and instruction, so there is nothing to choose here. */
export function ImportReadStart({ info, aiAllowedInApp, server, running, errors, onAnalyze, onStartManual }: Props) {
  const size = checkImageForAi(info);
  const blocker = !aiAllowedInApp
    ? 'Automatisk avlesning er ikke slått på i appen. Du kan registrere resultatet manuelt.'
    : server.state === 'failed'
      ? `Kunne ikke kontrollere tjenesten: ${server.error}`
      : server.state === 'done' && !server.status.enabled
        ? 'AI-Resultatimport er slått av akkurat nå.'
        : !size.ok
          ? size.message
          : null;
  const canAnalyze = aiAllowedInApp && server.state === 'done' && server.status.enabled && size.ok && !running;

  return (
    <section className="bg-white rounded-xl border border-emerald-200 overflow-hidden" aria-label="Les resultatbildet">
      <div className="px-4 py-3 bg-emerald-50 border-b border-emerald-200">
        <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
          <Sparkles className="w-4 h-4" />
          Les resultatbildet
        </p>
      </div>
      <div className="p-4 space-y-3">
        <p className="text-xs text-slate-600 leading-relaxed">
          Bildet leses automatisk, og du kontrollerer alle verdier før noe lagres.
          {server.state === 'done' && server.status.enabled && ` Inntil ${server.status.dailyLimit} avlesninger per døgn.`}
        </p>
        <button
          type="button"
          onClick={onAnalyze}
          disabled={!canAnalyze}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold py-3 hover:bg-emerald-700 active:scale-[0.99] transition disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
        >
          {running || server.state === 'loading' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {running ? 'Leser resultatbildet …' : server.state === 'loading' ? 'Kontrollerer …' : 'Les resultatbildet automatisk'}
        </button>
        {blocker && (
          <p className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            {blocker}
          </p>
        )}
        {errors && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            <p className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              Avlesningen feilet
            </p>
            <ul className="mt-1 list-disc pl-6 space-y-0.5">
              {errors.slice(0, 6).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="button"
          onClick={onStartManual}
          disabled={running}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-60"
        >
          <FilePlus2 className="w-4 h-4 text-emerald-600" />
          Registrer manuelt fra bildet
        </button>
      </div>
    </section>
  );
}
