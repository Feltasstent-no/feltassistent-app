import type { DfsEntryList, DfsMatchKind, DfsProfile, DfsRegistration } from './types';
import { nameTokensKey, normalizeClub, normalizeName } from './normalize';

/*
 * Finds the profile owner's own entries. Priority: verified external shooter id, then full name plus club,
 * otherwise an ambiguous candidate the user must confirm. Class is never an identity requirement
 * (shooters change class), different people are never merged, and the profile is only read.
 */

export interface MatchCandidate {
  shooterName: string | null;
  club: string | null;
  externalShooterId?: string | null;
}

export function matchKind(profile: DfsProfile, candidate: MatchCandidate): DfsMatchKind | null {
  const profileName = nameTokensKey(profile.fullName);
  const sameName = !!profileName && nameTokensKey(candidate.shooterName) === profileName;
  const profileId = profile.dfsShooterId?.trim() || null;
  const candidateId = candidate.externalShooterId?.trim() || null;
  if (profileId && candidateId) {
    if (profileId === candidateId) return 'verified_id';
    return sameName ? 'conflicting' : null;
  }
  if (!sameName) return null;
  const pc = normalizeClub(profile.club);
  const cc = normalizeClub(candidate.club);
  return pc && cc && pc === cc ? 'name_club' : 'ambiguous';
}

export function matchReason(profile: DfsProfile, candidate: MatchCandidate, kind: DfsMatchKind, duplicates = false): string {
  if (kind === 'verified_id') return 'DFS-skytter-ID er lik profilens.';
  if (kind === 'conflicting') return 'Navnet er likt, men DFS-skytter-ID i dokumentet er en annen enn profilens.';
  if (kind === 'name_club') return 'Navn og skytterlag er like profilens. DFS-ID finnes ikke i dokumentet.';
  if (duplicates) return 'Samme navn og skytterlag finnes flere ganger i listen. Det kan være to personer.';
  if (!normalizeClub(profile.club)) return 'Navnet er likt, men profilen mangler skytterlag.';
  if (!normalizeClub(candidate.club)) return 'Navnet er likt, men dokumentet oppgir ikke skytterlag.';
  return `Navnet er likt, men skytterlaget er ulikt (${candidate.club}).`;
}

export function eventKeyOf(list: Pick<DfsEntryList, 'externalEventId' | 'eventName'>): string {
  return list.externalEventId ? `dfs:${list.externalEventId}` : `navn:${normalizeName(list.eventName) || 'ukjent'}`;
}

/** Event + exercise + date covered by one entry list; matches the first three parts of a registration key. */
export function listScope(list: DfsEntryList): string {
  return [eventKeyOf(list), list.selectedDay?.exerciseId ?? '', list.selectedDay?.date ?? ''].join('|');
}

export function registrationKey(list: DfsEntryList, shooterName: string, club: string | null): string {
  return [listScope(list), nameTokensKey(shooterName), normalizeClub(club)].join('|');
}

/** Own registrations in one entry list, observed at `observedAt`. Other shooters are never returned. */
export function findOwnRegistrations(list: DfsEntryList, profile: DfsProfile, observedAt: string): DfsRegistration[] {
  const found: DfsRegistration[] = [];
  for (const relay of list.relays) {
    for (const slot of relay.slots) {
      if (!slot.shooterName) continue;
      const match = matchKind(profile, slot);
      if (!match) continue;
      found.push({
        key: registrationKey(list, slot.shooterName, slot.club),
        externalEventId: list.externalEventId,
        eventName: list.eventName,
        organizer: list.organizer,
        eventInfoUrl: list.eventInfoUrl,
        sourceUrl: list.sourceUrl,
        exerciseId: list.selectedDay?.exerciseId ?? null,
        exercise: list.selectedDay?.exercise ?? null,
        date: list.selectedDay?.date ?? null,
        time: relay.time,
        relayOrder: relay.order,
        relayOfficialNumber: relay.officialNumber,
        targetNumber: slot.targetNumber,
        className: slot.className,
        club: slot.club,
        shooterName: slot.shooterName,
        match,
        matchReason: matchReason(profile, slot, match),
        classMismatch: !!profile.className && !!slot.className && profile.className.trim().toUpperCase() !== slot.className.toUpperCase(),
        status: 'unconfirmed',
        lastObservedAt: observedAt,
        lastConfirmedAt: null,
        missingFromLatest: false,
        supersededBy: null,
      });
    }
  }
  // Identical name + club twice in one list may be two people: both stay separate candidates and the user decides.
  const perKey = new Map<string, number>();
  found.forEach((r) => perKey.set(r.key, (perKey.get(r.key) ?? 0) + 1));
  const seen = new Map<string, number>();
  const separated = found.map((r) => {
    if ((perKey.get(r.key) ?? 0) < 2) return r;
    const n = (seen.get(r.key) ?? 0) + 1;
    seen.set(r.key, n);
    return { ...r, key: `${r.key}|${n}` };
  });
  if (separated.filter((r) => r.match === 'name_club').length > 1) {
    return separated.map((r) => (r.match === 'name_club' ? { ...r, match: 'ambiguous', matchReason: matchReason(profile, r, 'ambiguous', true) } : r));
  }
  return separated;
}
