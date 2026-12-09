import { BookOpen, ChevronDown, Info, ShieldAlert } from 'lucide-react';
import type { ShooterClassSetup } from '../../lib/dfs-class-config';
import { LEVEL_LABELS } from '../../lib/scorecard/program-catalog';
import { formatSeconds, suggestionLabel, suggestSetups, type ClassificationInput, type ClassifiedScorecard } from '../../lib/scorecard/program';
import { choiceNotes } from '../../lib/scorecard/program-choice';
import type { ScorecardResult } from '../../lib/scorecard/types';
import { Badge, VerificationBadge } from './ScorecardProgramPicker';

interface Props {
  result: ScorecardResult;
  classified: ClassifiedScorecard;
  classification: ClassificationInput;
  dfsClasses: ShooterClassSetup[] | null;
  /** How the images were put together; informational only. Conflicts are never shown here. */
  readingNotes?: string[];
}

/** Closed by default. Background for the result; nothing here needs action. */
export function ReviewDetails({ result, classified, classification, dfsClasses, readingNotes = [] }: Props) {
  const { program, variant, selectedExtras } = classified;
  const original = suggestSetups(result, dfsClasses ?? [])[0] ?? null;
  const notes = choiceNotes(classified, classification.classKey ?? null);
  const sources = [...program.sources, ...selectedExtras.flatMap((x) => x.definition?.sources ?? [])].filter(
    (s, i, all) => all.findIndex((o) => o.title === s.title && o.section === s.section) === i,
  );
  const showProgram = program.level !== 'training' || selectedExtras.length > 0;

  return (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-slate-800 hover:text-slate-950">
        <BookOpen className="w-4 h-4 text-slate-500" />
        Avlesnings- og programdetaljer
        <ChevronDown className="ml-auto w-4 h-4 transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-200 px-4 py-4 space-y-4 text-xs text-slate-700">
        <Block title="Opprinnelig programforslag fra avlesningen">
          {original ? (
            <>
              <p className="font-medium text-slate-900">{suggestionLabel(original)}</p>
              {original.reasons.length > 0 && <p>Grunnlag: {original.reasons.join(', ')}.</p>}
              {original.warnings.map((w, i) => (
                <p key={i} className="text-slate-600">{w}</p>
              ))}
            </>
          ) : (
            <p>Avlesningen ga ikke noe programforslag.</p>
          )}
        </Block>

        {readingNotes.length > 0 && (
          <Block title="Sammenstilling av bildene">
            <ul className="space-y-1">
              {readingNotes.map((n, i) => (
                <li key={i} className="flex gap-2">
                  <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                  {n}
                </li>
              ))}
            </ul>
          </Block>
        )}

        {showProgram && (
          <Block title="Program">
            <div className="flex flex-wrap gap-1.5">
              {program.table && <Badge tone="slate">Skytterboka 2027 rev. {program.table.revision}</Badge>}
              <Badge tone="slate">{LEVEL_LABELS[program.level]}</Badge>
              {program.level !== 'training' && <VerificationBadge v={program.verification} prefix="Oppsett" />}
              {program.table && <VerificationBadge v={program.timeVerification} prefix="Tider" />}
            </div>
            <p>{program.description}</p>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-1">
              <Def label="Program-id">{program.id}</Def>
              <Def label="Regelversjon">{program.ruleVersion ?? 'Ingen'}</Def>
              {program.table && (
                <Def label="Kilde">
                  Tabell {program.table.tableId}, s. {program.table.printedPage} (PDF s. {program.table.pdfPage}), rev. {program.table.revision}
                </Def>
              )}
              <Def label="Gyldig">{program.validFrom ? `${program.validFrom} – ${program.validTo ?? 'videre'}` : 'Ikke tidsavgrenset'}</Def>
              <Def label="Delresultater">{program.milestones.map((m) => m.label).join(', ') || 'Ingen'}</Def>
              <Def label="Omgang">
                {program.omgang ? `${program.omgang.shots} skudd${program.omgang.fixedTimeSeconds ? `, ${formatSeconds(program.omgang.fixedTimeSeconds)}` : ''}` : 'Ingen'}
              </Def>
            </dl>
            {variant?.series && (
              <p>
                <span className="font-medium">Serier og tider ({variant.label}):</span>{' '}
                {variant.series.map((s) => `${s.position}${s.timeSeconds ? ` (${formatSeconds(s.timeSeconds)})` : ''}`).join(' · ')}
                {variant.finalNotation !== undefined && ` · finale: ${variant.finalNotation ?? 'ingen'}`}
              </p>
            )}
            {notes.length > 0 && (
              <ul className="space-y-1 text-amber-900">
                {notes.map((u, i) => (
                  <li key={i} className="flex gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                    {u}
                  </li>
                ))}
              </ul>
            )}
            {sources.length > 0 && (
              <ul className="space-y-0.5">
                {sources.map((s, i) => (
                  <li key={i}>
                    {s.url ? (
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline-offset-2 hover:underline">
                        {s.title}
                      </a>
                    ) : (
                      s.title
                    )}
                    {s.section && <span className="text-slate-500"> – kap. {s.section}</span>}
                  </li>
                ))}
              </ul>
            )}
          </Block>
        )}
      </div>
    </details>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      {children}
    </section>
  );
}

function Def({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-800 break-words">{children}</dd>
    </div>
  );
}
