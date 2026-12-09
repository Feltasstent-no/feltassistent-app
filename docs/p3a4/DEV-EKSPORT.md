# P3-A.4.2 – Midlertidig DEV-databaseeksport

Gjelder kun Bolt DEV (prosjektref `ooscqjytsigjxykujkwp`). Ekstern Supabase (PROD) berøres ikke.
Dokumentet inneholder ingen personopplysninger, bruker-ID-er eller nøkler.

## 1. Formål

Én samlet, skrivebeskyttet eksport av alle 58 public-tabeller til én lokal JSON-fil på prosjekteiers PC, som erstatning
for Query (ikke tilgjengelig) og manuell eksport av 51 tabeller. Midlertidig. Fjernes etter særskilt godkjenning.

## 2. Bestanddeler

| Del | Plassering | Merknad |
|---|---|---|
| Serverfunksjon | `supabase/functions/dev-db-export/` (`index.ts`, `handler.ts`) | Distribuert til DEV, `verify_jwt = true` |
| Konfigurasjon | `supabase/config.toml`, blokken `[functions.dev-db-export]` | |
| Admin-kort | `src/components/AdminDevExport.tsx`, brukt i `src/pages/Admin.tsx` | Vises kun for godkjent eier |
| Klientkontroll | `src/lib/dev-db-export.ts` | SHA-256 og strukturkontroll av mottatt fil |
| Tester | `src/lib/p3a42-export.test.ts`, oppført i `scripts/run-harness-tests.mjs` | 19 tester, syntetiske data |

Ingen nye databasefunksjoner, tabeller, policyer, grants, innstillinger eller migreringer. Ingen Storage. Ingen nye
hemmeligheter. Serverfunksjonen bruker den eksisterende hemmeligheten `SUPABASE_DB_URL`, som aldri forlater serveren.

## 3. Tilgangsmodell (kontrolleres på serveren, i denne rekkefølgen)

1. Kun `POST` (pluss `OPTIONS` for CORS). Gatewayen avviser kall uten gyldig JWT (`verify_jwt = true`).
2. Funksjonen kjører bare når `SUPABASE_URL` peker på DEV-prosjektet, ellers 503.
3. Gyldig brukertoken, kontrollert med `auth.getUser()`. Anon-nøkkel og ugyldig token gir 401.
4. Body må være nøyaktig `{"action":"status"}` eller `{"action":"export"}` (maks 200 byte). Tabellnavn, SQL,
   filtre, bruker-ID og alt annet gir 400.
5. Brukeren må stå i `app_admins` (lest i READ ONLY-transaksjon), ellers 403.
6. SHA-256 av brukerens ID må være lik `ownerUidSha256` i koden, ellers 403. Tom verdi stenger for alle.
7. `enabled` må være `true`, ellers 403.
8. Nåtid må være før `expiresAt`, ellers 410.

Konfigurasjon i `index.ts` ved første distribusjon: `enabled: true`, `ownerUidSha256: ""` (stengt for alle),
`expiresAt: "2026-12-08T23:00:00Z"`. Bare en hash lagres i koden, aldri selve bruker-ID-en.

Aktivert 05.12.2026 etter eiers godkjenning: hashen for kontrollkode `8dc147a1` er satt (nøyaktig én administrator
har denne koden), og bare `dev-db-export` er distribuert på nytt. Andre serverfunksjoner er verifisert uendret.

## 4. Innhold og format

Toppfelter: `format`, `format_version` (1), `environment` (`DEV`), `exported_at`, `status` (`ok` eller `avvik`),
`table_count`, `total_rows`, `snapshot`, `row_encoding`, `checksum_method`, `control`, `issues`, `table_summary`.
Deretter `tables`: per tabell `name`, `row_count`, `data_md5`, `data_sha256` og `rows`.

- Alle 58 tabeller er med, også tomme (`rows: []`). Rekkefølge: alfabetisk etter allowlisten.
- Radene er PostgreSQL sin egen `jsonb`-tekst, satt inn byte for byte. Ingen avrunding av tall, ingen avkorting,
  ingen paginering (hele tabellen leses i én spørring, ca. 1,2 MB totalt).
- `data_md5` bruker samme formel som `KONTROLLSUMMER.md` avsnitt 3.1:
  `md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]')::text)`.
- Hemmelighetssøk i alle 58 tabeller (kolonnenavn og innhold) ga 0 treff. Serveren søker på nytt ved hver eksport
  og melder `possible_secret_pattern` som avvik ved treff.
- **Filen inneholder personopplysninger** (profiler, lisenser, betalingskunder m.m.). Lagres kryptert eller på
  sikker lokal disk. Ikke i prosjektet, Git, e-post eller chat.

## 5. Konsistens

- Alle 58 tabeller leses i **én** transaksjon `REPEATABLE READ READ ONLY`. Det gir ett felles øyeblikksbilde:
  eksporten er atomisk med hensyn til innhold som var bekreftet (committed) da transaksjonen startet.
- Etterpå kjøres en **separat** kontrolltransaksjon (READ ONLY) som teller rader og beregner md5 per tabell på nytt.
  Forskjeller merkes som `row_count_changed_during_export` eller `data_changed_during_export`. Det betyr ikke at
  filen er feil, bare at databasen ble endret i løpet av eksporten. Filen vises da som «avvik», ikke vellykket.
- Begrensninger: auth-skjemaet, fillageret (Storage-objekter), skjemastruktur, funksjoner og policyer er ikke med
  (struktur finnes i `SKJEMAUTSKRIFT-DEV.sql`). Eksporten er en dataeksport, ikke full backup.

## 6. Prosedyre for prosjekteier

**Steg A – aktivering (én gang):**
1. Logg inn i appen som administrator og åpne **Admin**.
2. Kortet «Midlertidig DEV-databaseeksport» viser **din kontrollkode** (8 tegn).
3. Send koden i chatten. Koden er de første 8 tegnene av en enveis-hash og avslører ikke bruker-ID-en.
4. Bolt-assistenten setter full hash for nøyaktig den kontoen og distribuerer bare eksportfunksjonen på nytt.

**Steg B – eksport:**
1. Last Admin-siden på nytt. Kortet viser nå knappen **Eksporter DEV-database** og utløpstidspunktet.
2. Klikk knappen, les varselet og velg **Eksporter og last ned**.
3. Filen `ÅÅÅÅ-MM-DD-P3-A42-DEV-Database-Export.json` lastes ned (datoen er dagens dato).
4. Kortet viser filnavn, antall tabeller (skal være 58), antall rader, filstørrelse og SHA-256.
   Grønt «Eksport fullført og kontrollert» betyr at alle kontroller er bestått. Rødt betyr avvik; listen viser
   hvilke. En fil med avvik skal ikke brukes som sikring. Ta da en ny eksport.
5. Noter SHA-256 fra kortet.

## 7. Lokal SHA-256-kontroll

Kjør på PC-en der filen ligger, og sammenlign med SHA-256 fra Admin-kortet (alle 64 tegn skal være like):

- Windows (PowerShell): `Get-FileHash .\<filnavn>.json -Algorithm SHA256`
- Windows (ledetekst): `certutil -hashfile <filnavn>.json SHA256`
- macOS: `shasum -a 256 <filnavn>.json`
- Linux: `sha256sum <filnavn>.json`

Store/små bokstaver spiller ingen rolle. Ulik verdi betyr at filen er endret eller ufullstendig nedlastet.

Valgfritt: sammenlign `table_summary` (radtall og `data_md5` per tabell) med `KONTROLLSUMMER.md` avsnitt 3.1.
Tabeller som er endret siden 06.12.2026 vil naturlig ha andre verdier.

## 8. Tester (før distribusjon, syntetiske data)

19 tester i `p3a42-export.test.ts`. Kategorier: logikk, serverfunksjon med simulert database (ingen ekte database)
og statisk kontroll av kildekoden. Bekreftet: anon, ugyldig token, vanlig bruker, annen administrator, eier som ikke
lenger er admin, tom eierhash, utløpt og deaktivert funksjon og feil prosjekt avvises. Eier får komplett fil.
Ingen vilkårlige tabeller eller filtre, ingen avkorting, ingen persondata i logger, ingen hemmeligheter i frontend,
korrekt kontrollsum, avvik vises aldri som vellykket.

Kontroll mot distribuert funksjon (kun avvisning, ingen data lest):

| Kall | Resultat |
|---|---|
| Uten token | 401 (gateway) |
| Anon-nøkkel som token, `status` og `export` | 401 `unauthorized` (funksjonen), `no-store` |
| Ugyldig JWT | 401 (gateway) |
| OPTIONS | 200 |

Godkjenning av eier kan ikke testes mot den distribuerte funksjonen før eierhashen er satt.

## 9. Fjerning (krever egen godkjenning)

1. Sett `enabled: false` i `index.ts` og distribuer kun eksportfunksjonen (isolert). Endepunktet gir da 403 for alle,
   også eier. Alternativt slettes den distribuerte funksjonen med Bolts verktøy for sletting av serverfunksjoner,
   som også fjerner mappen.
2. Slett fra prosjektet: mappen `supabase/functions/dev-db-export/`, blokken `[functions.dev-db-export]` i
   `config.toml`, `src/components/AdminDevExport.tsx`, `src/lib/dev-db-export.ts`,
   `src/lib/p3a42-export.test.ts`, linjen i `scripts/run-harness-tests.mjs`, og import og bruk i `src/pages/Admin.tsx`.
3. Verifiser: listen over distribuerte funksjoner inneholder ikke `dev-db-export`, og kall mot endepunktet gir
   404 (slettet) eller 403/410 (deaktivert/utløpt). Kjør tester, typekontroll og build.
4. Ingen hemmeligheter eller databaseinnstillinger er lagt til, så ingenting annet skal fjernes.
5. Dette dokumentet beholdes.

Selv uten fjerning stenger funksjonen seg selv ved `expiresAt` (410).

## 10. Resultat og fjerning (utført P3-A.4.2, 05.12.2026)

Eksport (verifisert av prosjekteier):

| Kontroll | Verdi |
|---|---|
| Fil | `2026-12-05-P3-A42-DEV-Database-Export.json` (lagret kun lokalt hos prosjekteier) |
| Tabeller / rader | 58 / 2906 |
| Størrelse | 1246485 byte |
| SHA-256 (lik i appen og PowerShell) | `ecc8bb19bd0db1ed3e7f86e9534aadf8d328206e3b9b245dcda5d3659e21186d` |
| Status i appen | «Fullført og kontrollert» |

Delvis sikring akseptert av prosjekteier: Auth (innloggingsbrukere) og Storage (filer) inngår ikke.

Fjerning (punkt 9 utført i sin helhet):
- Distribuert funksjon slettet med Bolts verktøy (mappen fjernet samtidig). Listen over distribuerte funksjoner
  inneholder ikke lenger `dev-db-export`.
- OPTIONS, GET og POST mot endepunktet gir 404 «Requested function was not found».
- Admin-kort, klientkontroll, testfil, testlinje og konfigurasjonsblokk er fjernet. Tester 622/622, typefeil 185,
  build OK, ballistikk 13/17.
- Plattformfilen `supabase/functions-deploy-state.json` inneholder fortsatt en gammel post for `dev-db-export`.
  Filen styres av Bolt og er ikke redigert; den forklarer Bolts visuelle indikator, ikke faktisk distribusjon.
