import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, FilePlus2, Loader2, Lock, RotateCcw, Sparkles } from 'lucide-react';
import type { ScorecardAiUsage } from '../../lib/scorecard/ai-contract';
import { fetchScorecardServerStatus, type AiClientConfig, type ServerStatus } from '../../lib/scorecard/ai-client';
import { checkImageForAi, type ImageFileInfo } from '../../lib/scorecard/image-file';
import { inputClass } from './labels';
import { AiUsageSummary } from './ScorecardResultOrigin';

interface Props {
  info: ImageFileInfo;
  ai: AiClientConfig;
  running: boolean;
  error: { errors: string[]; usage: ScorecardAiUsage | null } | null;
  /** Number of results already read from this image in the session. */
  analysisCount: number;
  onStartManual: () => void;
  onAnalyze: (model: string, promptVersion: string) => void;
}

type ServerCheck =
  | { state: 'skipped' }
  | { state: 'loading' }
  | { state: 'failed'; error: string }
  | { state: 'done'; status: ServerStatus };

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 });

export function ScorecardAnalysisStart({ info, ai, running, error, analysisCount, onStartManual, onAnalyze }: Props) {
  const [model, setModel] = useState('');
  const [promptVersion, setPromptVersion] = useState('');
  const [server, setServer] = useState<ServerCheck>(ai.enabled ? { state: 'loading' } : { state: 'skipped' });
  const sizeCheck = checkImageForAi(info);

  useEffect(() => {
    if (!ai.enabled) return;
    let cancelled = false;
    fetchScorecardServerStatus().then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setModel(r.status.models[0]?.model ?? '');
        setPromptVersion(r.status.defaultPromptVersion);
      }
      setServer(r.ok ? { state: 'done', status: r.status } : { state: 'failed', error: r.error });
    });
    return () => {
      cancelled = true;
    };
  }, [ai.enabled]);

  const status = server.state === 'done' ? server.status : null;
  const serverModel = status?.models.find((m) => m.model === model) ?? null;

  const blocker: string | null = !ai.enabled
    ? 'AI-avlesning er slått av i appen.'
    : server.state === 'loading'
      ? null
      : server.state === 'failed'
        ? `Kunne ikke kontrollere tjenesten: ${server.error}`
        : status && !status.enabled
          ? 'AI-avlesning er slått av på serveren.'
          : status && !status.hasApiKey
            ? 'Serveren mangler AI-nøkkel.'
            : status && status.models.length === 0
              ? 'Ingen modeller er godkjent på serveren.'
              : !sizeCheck.ok
                ? sizeCheck.message
                : null;

  const available = !!status && blocker === null && !!serverModel;
  const canAnalyze = available && !running && !!promptVersion;
  const again = analysisCount > 0;

  const badge = !ai.enabled
    ? { label: 'Deaktivert', className: 'bg-slate-100 border-slate-200 text-slate-700', icon: Lock }
    : server.state === 'loading'
      ? { label: 'Kontrollerer …', className: 'bg-slate-100 border-slate-200 text-slate-700', icon: Loader2 }
      : available
        ? { label: 'Tilgjengelig', className: 'bg-emerald-50 border-emerald-200 text-emerald-800', icon: CheckCircle2 }
        : { label: 'Ikke tilgjengelig', className: 'bg-amber-50 border-amber-200 text-amber-800', icon: AlertCircle };
  const BadgeIcon = badge.icon;

  return (
    <section className="bg-white rounded-xl border border-sky-300 overflow-hidden" aria-label="Analyser gravlappen">
      <div className="px-4 py-3 bg-sky-50 border-b border-sky-300 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-sky-800">
          <Sparkles className="w-4 h-4" />
          {again ? 'Les på nytt med AI' : 'Les med AI'}
        </p>
        <span className={`inline-flex items-center gap-1.5 text-xs font-medium border rounded-full px-2.5 py-1 ${badge.className}`}>
          <BadgeIcon className={`w-3.5 h-3.5 ${server.state === 'loading' && ai.enabled ? 'animate-spin' : ''}`} />
          {badge.label}
        </span>
      </div>

      <div className="p-4 space-y-3">
        <p className="text-xs text-slate-600">
          {again
            ? `${analysisCount} avlesning${analysisCount === 1 ? '' : 'er'} av dette bildet i økten. En ny avlesning legges til for sammenligning – ingenting overskrives.`
            : 'Gravlapp lastet opp – ikke analysert. Ett kall per klikk, og bildet lagres ikke.'}
        </p>

        {status && status.models.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Modell</span>
              <select value={model} onChange={(e) => setModel(e.target.value)} disabled={running} className={`${inputClass} mt-1`}>
                {status.models.map((m, i) => (
                  <option key={m.model} value={m.model}>
                    {m.model}
                    {i === 0 ? ' (standard)' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-600">Instruksjon</span>
              <select
                value={promptVersion}
                onChange={(e) => setPromptVersion(e.target.value)}
                disabled={running}
                className={`${inputClass} mt-1`}
              >
                {status.promptVersions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}

        {serverModel && (
          <p className="text-xs text-slate-500">
            Standardpris per million tokens: inn {usd.format(serverModel.input)} · bufret {usd.format(serverModel.cachedInput)} · ut{' '}
            {usd.format(serverModel.output)}
          </p>
        )}

        <button
          type="button"
          onClick={() => onAnalyze(model, promptVersion)}
          disabled={!canAnalyze}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-sky-700 text-white text-sm font-semibold py-3 hover:bg-sky-800 active:scale-[0.99] transition disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100"
        >
          {running ? <Loader2 className="w-4 h-4 animate-spin" /> : again ? <RotateCcw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
          {running ? 'Leser gravlappen …' : again ? 'Ny AI-avlesning' : 'Start AI-avlesning'}
        </button>

        {blocker && (
          <p className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            {blocker}
          </p>
        )}

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
            <p className="flex items-center gap-2 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              AI-avlesningen feilet
            </p>
            <ul className="mt-1 list-disc pl-6 space-y-0.5">
              {error.errors.slice(0, 8).map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
            {error.usage && <AiUsageSummary usage={error.usage} className="mt-2" />}
          </div>
        )}

        <button
          type="button"
          onClick={onStartManual}
          disabled={running}
          className="w-full flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <FilePlus2 className="w-4 h-4 text-emerald-600" />
          {again ? 'Nytt manuelt skjema' : 'Registrer manuelt i stedet'}
        </button>
      </div>
    </section>
  );
}
