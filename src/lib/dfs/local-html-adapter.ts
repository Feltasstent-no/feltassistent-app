import { parseDfsCalendar } from './calendar-parser';
import { parseDfsEntryList } from './entry-list-parser';
import type { DfsLocalHtmlInput, DfsSourceAdapter } from './types';

/** Reads HTML documents the admin has saved and uploaded. Never contacts DFS. */
export const localHtmlAdapter: DfsSourceAdapter<DfsLocalHtmlInput, { html: string }> = {
  id: 'dfs-local-html',
  kind: 'local_html',
  version: 'local-html/1.0',
  available: true,
  usesNetwork: false,
  load: async ({ html, sourceUrl }) => parseDfsEntryList(html, sourceUrl),
  loadCalendar: async ({ html }) => ({ result: parseDfsCalendar(html), failure: null }),
};

/** Placeholder for an authorised DFS interface. Not available: there is no agreement, endpoint or key. */
export const futureDfsApiAdapter: DfsSourceAdapter<never, never> = {
  id: 'dfs-official-api',
  kind: 'official_api',
  version: 'none',
  available: false,
  usesNetwork: true,
  load: async () => ({ list: null, issues: [{ code: 'empty_document', message: 'Offisielt DFS-grensesnitt finnes ikke ennå.', severity: 'error' }] }),
  loadCalendar: async () => ({ result: null, failure: 'not_available' }),
};
