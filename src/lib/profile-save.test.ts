import { buildProfileChanges, saveOwnProfile } from './profile-save';
import profilePageSource from '../pages/Profile.tsx?raw';

/*
 * REG-PROFILE-01: shooter class could not be saved in DEV. The fake client mirrors the DEV rules:
 * UPDATE is granted on profile columns but not on `id` or the privileged columns, and RLS only matches own row.
 */

const tests: [string, () => void | Promise<void>][] = [];
const test = (name: string, fn: () => void | Promise<void>) => tests.push([name, fn]);
function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const ME = '00000000-0000-4000-8000-00000000000a';
const OTHER = '00000000-0000-4000-8000-00000000000b';
const PRIVILEGED = ['id', 'is_demo', 'is_disabled', 'disabled_at', 'disabled_by'];
const CLASSES = [
  { id: 'c-2', code: '2' },
  { id: 'c-3', code: '3' },
];
type Row = Record<string, unknown>;

function fakeDb(authUid: string) {
  const rows: Record<string, Row> = {
    [ME]: { id: ME, full_name: 'Testar Profil', shooter_class_id: 'c-2', shooter_class: '2', is_demo: false, is_disabled: false },
    [OTHER]: { id: OTHER, full_name: 'Annan Testar', shooter_class_id: 'c-3', shooter_class: '3', is_demo: false, is_disabled: false },
  };
  const denied = (cols: string[]) => cols.find((c) => PRIVILEGED.includes(c));
  const client = {
    from(table: string) {
      assert(table === 'profiles', table);
      return {
        upsert(values: Row) {
          const bad = denied(Object.keys(values));
          return Promise.resolve({ data: null, error: bad ? { message: 'permission denied for table profiles', code: '42501' } : null });
        },
        insert(values: Row) {
          if (values.id !== authUid) return Promise.resolve({ error: { message: 'row-level security' } });
          rows[authUid] = { ...values };
          return Promise.resolve({ error: null });
        },
        update(values: Row) {
          return {
            eq(_col: string, id: string) {
              return {
                select() {
                  const bad = denied(Object.keys(values));
                  if (bad) return Promise.resolve({ data: null, error: { message: 'permission denied', code: '42501' } });
                  if (id !== authUid || !rows[id]) return Promise.resolve({ data: [], error: null });
                  rows[id] = { ...rows[id], ...values };
                  return Promise.resolve({ data: [{ id }], error: null });
                },
              };
            },
          };
        },
      };
    },
  };
  return { rows, client: client as never };
}

const form = (o: Partial<Record<string, string>> = {}) => ({
  full_name: 'Testar Profil', phone: '', dfs_shooter_id: '', club_name: 'Testbygd Skyttarlag', shooter_class_id: 'c-3', birth_year: '1980', ...o,
});

test('gammel lagring (upsert med id) avvises av DEV-reglene – reproduserer feilen', async () => {
  const { client } = fakeDb(ME);
  const res = await (client as { from: (t: string) => { upsert: (v: Row) => Promise<{ error: unknown }> } }).from('profiles').upsert({ id: ME, ...buildProfileChanges(form(), CLASSES) });
  assert(res.error, 'upsert skulle feilet');
});

test('bruker kan endre egen skytterklasse; id og kode lagres sammen', async () => {
  const { rows, client } = fakeDb(ME);
  const res = await saveOwnProfile(client, ME, buildProfileChanges(form(), CLASSES), true);
  assert(res.error === null, String(res.error));
  assert(rows[ME].shooter_class_id === 'c-3' && rows[ME].shooter_class === '3', JSON.stringify(rows[ME]));
});

test('lagringen sender aldri id eller privilegerte felt (demo, deaktivering)', () => {
  const keys = Object.keys(buildProfileChanges(form(), CLASSES));
  assert(!keys.some((k) => PRIVILEGED.includes(k)), keys.join(','));
});

test('andre brukeres profil kan ikke endres', async () => {
  const { rows, client } = fakeDb(ME);
  const res = await saveOwnProfile(client, OTHER, buildProfileChanges(form({ shooter_class_id: 'c-2' }), CLASSES), true);
  assert(res.error !== null, 'skulle feilet');
  assert(rows[OTHER].shooter_class === '3', 'annen profil endret');
});

test('klasse beholdes når klasselisten ikke er lastet ennå', async () => {
  const { rows, client } = fakeDb(ME);
  const changes = buildProfileChanges(form({ shooter_class_id: 'c-2', full_name: 'Nytt Navn' }), []);
  assert(!('shooter_class' in changes) && !('shooter_class_id' in changes), JSON.stringify(changes));
  await saveOwnProfile(client, ME, changes, true);
  assert(rows[ME].shooter_class === '2' && rows[ME].full_name === 'Nytt Navn', JSON.stringify(rows[ME]));
});

test('tom klasse fjerner klassen; ugyldig fødselsår blir tomt', () => {
  const c = buildProfileChanges(form({ shooter_class_id: '', birth_year: 'abc' }), CLASSES);
  assert(c.shooter_class_id === null && c.shooter_class === null && c.birth_year === null, JSON.stringify(c));
});

test('ny profil uten rad opprettes med egen id', async () => {
  const { rows, client } = fakeDb(ME);
  delete rows[ME];
  const res = await saveOwnProfile(client, ME, buildProfileChanges(form(), CLASSES), false);
  assert(res.error === null && rows[ME]?.shooter_class === '3', JSON.stringify(rows[ME]));
});

test('profilsiden bruker ikke upsert mot profiles', () => {
  assert(!/from\('profiles'\)\s*\.upsert/.test(profilePageSource), 'upsert funnet i Profile.tsx');
  assert(profilePageSource.includes('saveOwnProfile('), 'saveOwnProfile brukes ikke');
});

void (async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`PASS  ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL  ${name}\n      ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log(`\n${tests.length - failed}/${tests.length} bestått`);
  if (failed) process.exit(1);
})();
