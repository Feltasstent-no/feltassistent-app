import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Timer, Trophy } from 'lucide-react';
import type { ShooterClassSetup } from '../../lib/dfs-class-config';
import {
  formatSeconds,
  innerText,
  type ClassificationInput,
  type ClassifiedScorecard,
  type ExtraCompetition,
  type Subtotal,
} from '../../lib/scorecard/program';
import { checkDates } from '../../lib/scorecard/read-details';
import type { ScorecardResult } from '../../lib/scorecard/types';
import type { ClassPreset } from '../../lib/scorecard/program-choice';
import { EVENT_TYPE_LABELS } from './labels';
import { ScorecardProgramPicker } from './ScorecardProgramPicker';

interface Props {
  result: ScorecardResult;
  classified: ClassifiedScorecard;
  classification: ClassificationInput;
  dfsClasses: ShooterClassSetup[] | null;
  onClassificationChange: (update: (c: ClassificationInput) => ClassificationInput) => void;
  /** Controlled by pages that gate saving on it; otherwise kept locally. */
  programConfirmed?: boolean;
  onProgramConfirmedChange?: (confirmed: boolean) => void;
  classPreset?: ClassPreset | null;
}

const dec = (n: number | null) => (n === null ? null : n.toFixed(1).replace('.', ','));

export function ScorecardSummary({ result, classified, classification, dfsClasses, onClassificationChange, programConfirmed, onProgramConfirmedChange, classPreset = null }: Props) {
  const [localConfirmed, setLocalConfirmed] = useState(false);
  const confirmed = programConfirmed ?? localConfirmed;
  const setConfirmed = onProgramConfirmedChange ?? setLocalConfirmed;
  const { metadata, details } = result;
  const dates = checkDates(details, metadata.date);
  const suggestedType = details?.suggestedEventType ?? null;
  const { main, milestones, omgang, extras, sighters, card, issues } = classified;
  const classText = details?.classField || metadata.shooterClass || null;
  const allIssues = [...dates.conflicts, ...issues];

  return (
    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden" aria-label="Sammendrag">
      <div className="p-4 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <Trophy className="w-3.5 h-3.5 text-emerald-600" />
            {main.label}
          </p>
          {confirmed ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
              <CheckCircle2 className="w-3 h-3" /> Program bekreftet
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              Foreløpig – program ikke bekreftet
            </span>
          )}
        </div>
        <p className="text-4xl font-bold tabular-nums text-slate-900 leading-tight">
          {main.sum}
          <span className="text-2xl text-slate-500">/{innerText(main)}</span>
        </p>
        <p className="text-xs text-slate-500 tabular-nums">
          <ShotsText s={main} />{dec(main.decimalSum) && ` · ${dec(main.decimalSum)} desimal`}
          {main.complete && !main.innerTensKnown && <span> · innertiere ukjent for serier uten enkeltskudd</span>}
          {!main.complete && <span className="text-amber-700"> · ufullstendig</span>}
        </p>
      </div>

      <ScorecardProgramPicker
        result={result}
        classified={classified}
        classification={classification}
        dfsClasses={dfsClasses}
        onChange={onClassificationChange}
        confirmed={confirmed}
        onConfirmedChange={setConfirmed}
        classPreset={classPreset}
      />

      <div className="p-4 space-y-4">
        {(milestones.length > 0 || omgang) && (
          <div className="flex flex-wrap gap-2">
            {milestones.map((m) => (
              <SubtotalChip key={m.key} s={m} />
            ))}
            {omgang && <SubtotalChip s={omgang} time={classified.series.find((s) => s.role === 'omgang')?.fixedTimeSeconds ?? null} />}
          </div>
        )}

        {extras.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-600 mb-1.5">Tilleggskonkurranser (utenfor hovedresultatet)</p>
            <div className="flex flex-wrap gap-2">
              {extras.map((x) => (
                <ExtraChip key={x.key} x={x} />
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <p className="text-xs text-slate-500">Prøveskudd (telles ikke)</p>
            <p className="tabular-nums text-slate-900">
              {sighters.shots > 0 ? `${sighters.shots} skudd · ${sighters.sum}/${sighters.innerTens}` : 'Ingen'}
            </p>
          </div>
          <div
            className={`rounded-lg border px-3 py-2 ${
              card.totalMatches === false || card.innerMatches === false ? 'border-red-200 bg-red-50' : card.totalMatches ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <p className="text-xs text-slate-500">Akkumulert i kilden (kontroll)</p>
            <p className="flex items-center gap-1.5 tabular-nums text-slate-900">
              {card.totalMatches && card.innerMatches !== false ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              ) : card.totalMatches === false || card.innerMatches === false ? (
                <AlertTriangle className="w-4 h-4 text-red-700" />
              ) : null}
              Beregnet {card.computed.sum}/{innerText(card.computed)}
              <span className="text-slate-500">
                · lapp {card.reportedTotal ?? '–'}/{card.reportedInnerTens ?? '–'}
              </span>
            </p>
          </div>
        </div>

        {allIssues.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <p className="font-semibold mb-1">Avvik som bør sjekkes</p>
            <ul className="space-y-1">
              {allIssues.map((m, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  {m}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 border-t border-slate-100 pt-3">
          <Field label="Type">
            {metadata.eventType !== 'unknown' ? EVENT_TYPE_LABELS[metadata.eventType] : 'Ikke lest'}
            {suggestedType && suggestedType !== 'unknown' && suggestedType !== metadata.eventType && (
              <Suggestion title={details?.suggestionReason ?? undefined}>{EVENT_TYPE_LABELS[suggestedType]}</Suggestion>
            )}
          </Field>
          <Field label="Dato">
            {dates.eventDay ?? 'Ikke lest'}
            {dates.printedDay && dates.printedDay !== dates.eventDay && (
              <span className="block text-xs font-normal text-slate-500">Utskrevet {details?.printedAt}</span>
            )}
          </Field>
          <Field label="Klasse (lest)">{classText ?? 'Ikke lest'}</Field>
          <Field label="Skive / program (lest)">{details?.targetDefinition || metadata.program || 'Ikke lest'}</Field>
          {metadata.eventName && (
            <div className="col-span-2 sm:col-span-4 text-sm text-slate-700">
              {metadata.eventName}
              {metadata.organizer && <span className="text-slate-500"> · {metadata.organizer}</span>}
              {details?.relayOrLane && <span className="text-slate-500"> · {details.relayOrLane}</span>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-sm font-medium text-slate-900 break-words">{children}</p>
    </div>
  );
}

function Suggestion({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <span title={title} className="ml-1.5 inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
      forslag: {children}
    </span>
  );
}

function SubtotalChip({ s, time = null }: { s: Subtotal; time?: number | null }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${s.complete ? 'border-slate-200 bg-white' : 'border-amber-300 bg-amber-50'}`}>
      <p className="text-xs text-slate-500">{s.label}</p>
      <p className="text-lg font-semibold tabular-nums text-slate-900 leading-tight">
        {s.sum}
        <span className="text-sm text-slate-500">/{innerText(s)}</span>
      </p>
      <p className="text-[11px] text-slate-500 tabular-nums flex items-center gap-1">
        <ShotsText s={s} />
        {time !== null && (
          <>
            <Clock className="w-3 h-3" /> {formatSeconds(time)} fast tid
          </>
        )}
      </p>
    </div>
  );
}

function ShotsText({ s }: { s: Subtotal }) {
  if (s.documentedShots === s.shots) return <>{s.shots} skudd</>;
  return (
    <>
      {s.shots} skudd · {s.documentedShots} dokumentert enkeltvis
    </>
  );
}

function ExtraChip({ x }: { x: ExtraCompetition }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${x.complete ? 'border-sky-200 bg-sky-50/60' : 'border-amber-300 bg-amber-50'}`}>
      <p className="text-xs font-medium text-sky-900">{x.name}</p>
      <p className="text-lg font-semibold tabular-nums text-slate-900 leading-tight">
        {x.sum}
        <span className="text-sm text-slate-500">/{innerText(x)}</span>
      </p>
      <p className="text-[11px] text-slate-600 tabular-nums">
        {x.shots}
        {x.maxShots !== null && ` av maks ${x.maxShots}`} skudd
        {x.fixedTimeSeconds !== null && ` · ${formatSeconds(x.fixedTimeSeconds)} fast tid`}
      </p>
      {(x.maxTimeSeconds !== null || x.actualTimeSeconds !== null) && (
        <p className="text-[11px] text-slate-600 tabular-nums flex items-center gap-1">
          <Timer className="w-3 h-3" />
          {x.actualTimeSeconds !== null ? `brukt ${formatSeconds(x.actualTimeSeconds)}` : 'brukt tid ikke oppgitt'}
          {x.maxTimeSeconds !== null && ` · maks ${formatSeconds(x.maxTimeSeconds)}`}
        </p>
      )}
      {x.adjustment?.note && <p className="text-[11px] text-slate-500">Lokal: {x.adjustment.note}</p>}
    </div>
  );
}
