import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { ArrowLeft, CalendarClock, CalendarDays, ChevronRight, ExternalLink, FlaskConical, Radio, Trophy, UserRound, type LucideIcon } from 'lucide-react';
import { Layout } from '../components/Layout';
import { LiveProviderDialog } from '../components/stevneportal/LiveProviderDialog';
import { useAuth } from '../contexts/AuthContext';
import { useDfsBeta } from '../lib/dfs/use-dfs-beta';
import { useAppBack } from '../lib/use-app-back';
import { EXTERNAL_LINK_PROPS, LIVE_PROVIDERS, MITT_DFS, RESULTATER, STEVNEINFO, type ExternalLink as Link } from '../lib/stevneportal-links';

export function Stevneportal() {
  const goBack = useAppBack('/match');
  const [liveOpen, setLiveOpen] = useState(false);
  const { isAdmin } = useAuth();
  const { beta } = useDfsBeta();

  return (
    <Layout>
      <div className="max-w-2xl mx-auto pb-24 md:pb-8">
        <button type="button" onClick={goBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4 transition">
          <ArrowLeft className="w-4 h-4" />
          Tilbake
        </button>
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center">
            <CalendarDays className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">Stevneportal</h1>
            <p className="text-slate-600 text-sm">Påmelding, livevisning og resultater</p>
          </div>
        </div>

        <div className="space-y-3">
          {beta && (
            <RouterLink
              to="/stevneportal/mine"
              state={{ from: '/stevneportal' }}
              className="flex items-center gap-3 rounded-xl border-2 border-blue-200 bg-white p-4 hover:border-blue-500 hover:shadow-sm transition group"
            >
              <IconBox icon={CalendarClock} />
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-2 font-semibold text-slate-900">
                  Mine stevner
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">Beta</span>
                </span>
                <span className="block text-sm text-slate-600">Mine påmeldinger, Finn stevner og preferanser</span>
              </span>
              <ChevronRight className="w-4 h-4 text-blue-700 group-hover:translate-x-0.5 transition" />
            </RouterLink>
          )}
          {isAdmin && (
            <RouterLink
              to="/admin/dfs-integration-lab"
              state={{ from: '/stevneportal' }}
              className="flex items-center gap-3 rounded-xl border border-dashed border-blue-300 bg-blue-50/60 p-4 hover:border-blue-500 transition group"
            >
              <FlaskConical className="w-5 h-5 text-blue-700 shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-slate-900">Mine påmeldinger – under utprøving</span>
                <span className="block text-xs text-slate-600">Bare synlig for administratorer. Test med lokale dokumenter i DFS-laben.</span>
              </span>
              <ChevronRight className="w-4 h-4 text-blue-700 group-hover:translate-x-0.5 transition" />
            </RouterLink>
          )}
          <LinkCard link={STEVNEINFO} icon={CalendarDays} />
          <LinkCard link={RESULTATER} icon={Trophy} />
          <LinkCard link={MITT_DFS} icon={UserRound} />
          <section className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <IconBox icon={Radio} />
              <div className="flex-1 min-w-0">
                <h2 className="font-semibold text-slate-900">Livevisning</h2>
                <p className="text-sm text-slate-600">Følg skytingen direkte. {LIVE_PROVIDERS.length} skivesystemer.</p>
              </div>
              <button type="button" onClick={() => setLiveOpen(true)} className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition">
                Velg
              </button>
            </div>
          </section>
        </div>

        <p className="mt-6 text-xs text-slate-500 leading-relaxed">
          Sidene tilhører DFS og skivesystemleverandørene og åpnes i nettleseren. Feltassistenten logger ikke inn, lagrer ikke
          innlogging og henter ikke resultater fra disse sidene.
        </p>
      </div>
      {liveOpen && <LiveProviderDialog onClose={() => setLiveOpen(false)} />}
    </Layout>
  );
}

function IconBox({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center shrink-0">
      <Icon className="w-5 h-5 text-blue-700" />
    </div>
  );
}

function LinkCard({ link, icon }: { link: Link; icon: LucideIcon }) {
  return (
    <a href={link.url} {...EXTERNAL_LINK_PROPS} className="flex items-center gap-3 bg-white border border-slate-200 rounded-xl p-4 hover:border-blue-500 hover:shadow-sm transition group">
      <IconBox icon={icon} />
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-slate-900">{link.title}</span>
        <span className="block text-sm text-slate-600">{link.description}</span>
      </span>
      <ExternalLink className="w-4 h-4 text-slate-500 group-hover:text-blue-700 transition shrink-0" />
    </a>
  );
}
