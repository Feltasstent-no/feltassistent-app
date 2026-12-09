/**
 * Every external competition link in one place. Public pages only: opened in the browser, never embedded,
 * no tokens, no login and no reading of the pages' content.
 */
export interface ExternalLink {
  id: string;
  title: string;
  description: string;
  url: string;
}

export const MITT_DFS: ExternalLink = {
  id: 'mitt-dfs',
  title: 'Mitt DFS',
  description: 'Din side hos Det frivillige Skyttervesen.',
  url: 'https://mittdfs.no/',
};

export const STEVNEINFO: ExternalLink = {
  id: 'stevneinfo',
  title: 'Stevneinfo og påmelding',
  description: 'Finn stevner og meld deg på.',
  url: 'https://mittdfs.no/pamelding/',
};

export const RESULTATER: ExternalLink = {
  id: 'resultater',
  title: 'Stevneresultater',
  description: 'Resultatlister fra stevner.',
  url: 'https://mittdfs.no/resultater/',
};

export const LIVE_PROVIDERS: ExternalLink[] = [
  {
    id: 'kongsberg',
    title: 'Kongsberg Live – W5 WinGPS Cloud',
    description: 'For baner med Kongsberg-skiver.',
    url: 'https://live.kongsbergtargets.com/',
  },
  {
    id: 'megalink',
    title: 'Megalink Live – LiveArena',
    description: 'For baner med Megalink-skiver.',
    url: 'https://live.megalink.no/',
  },
];

export const EXTERNAL_LINK_PROPS = { target: '_blank', rel: 'noopener noreferrer' } as const;
