export type LabAccess = 'loading' | 'denied' | 'allowed';

/** UI gate only. The lab reads no server data, so this protects nothing beyond visibility. */
export function resolveLabAccess(auth: { loading: boolean; hasUser: boolean; isAdmin: boolean }): LabAccess {
  if (auth.loading) return 'loading';
  return auth.hasUser && auth.isAdmin ? 'allowed' : 'denied';
}
