# P4-B.0 – Verifisert baseline (Bolt DEV)

Gjelder kun Bolt DEV. Ekstern Supabase (PROD) er ikke berørt. Dokumentet inneholder ingen hemmelige verdier, ingen brukerdata og ingen bruker-ID-er.

Baseline-tag (anbefalt, opprettes av eier etter godkjent GitHub-tilkobling): `baseline-p4-b0-2026-12-07`.

## 1. Tre kategorier – holdes adskilt

| Kategori | Innhold | Hvor |
|---|---|---|
| **Faktisk backup** | Bolt versjonshistorikk (prosjektfiler). Lokal kopi av arbeidsfiler i `_privat/` (ikke versjonert). Revisjonspakken `Feltassistenten-P4-Audit-Complete.zip` (ikke versjonert). | Bolt / arbeidsområdet |
| **Dokumentert konfigurasjon** | Kontrollsummer, DB-fingeravtrykk, funksjonsliste, storage-oppsett, RLS-tall, testbaseline, build-manifest. Gjør det mulig å *verifisere*, ikke å *gjenopprette*. | `docs/p4-baseline/`, `scripts/ci/baseline/` |
| **Ikke eksporterbart her** | Brukerdata i tabeller, filer i storage, brukerkontoer (auth), hemmelige verdier, Stripe-data. Kan ikke tas ut uten verktøy som ikke finnes i arbeidsområdet (pg_dump/psql) eller uten å eksponere personopplysninger. | Kun i databasen / leverandørene |

**Viktig:** Det finnes i dag **ingen verifisert databasebackup** tatt av oss. Automatisk backup hos plattformleverandøren er ikke verifisert (se register DB-03).

## 2. Kildekode (B1–B2)

- `docs/p4-baseline/SOURCE-SHA256.txt`: SHA-256 for 674 versjonerte filer (ekskluderer `node_modules`, `dist`, `_privat`, `.env`, zip, midlertidige mapper og selve `docs/p4-baseline/`).
- Manifestets egen SHA-256: `c555e650fcf0aa5d25c83648873e4d9cd51cfad3fde51b90bdcdc1945f85e6ba`.
- Regenereres med `node scripts/ci/write-baseline-manifest.mjs`.
- `_privat/SHA256SUMS-ALL.txt`: kontrollsummer for 33 flyttede arbeidsfiler (ikke versjonert, ca. 28 MB).

## 3. Database (B3–B4, B7)

Fullt strukturfingeravtrykk: `docs/p4-baseline/db-fingerprint-dev.json` (kun struktur og md5-summer, ingen rader).

| Element | Verdi |
|---|---|
| PostgreSQL | 17.6 |
| Tabeller (public) | 68 – alle med RLS aktivert og minst én policy |
| Views | 0 |
| Policyer | public 201, storage 20 |
| Funksjoner | 64, hvorav 56 SECURITY DEFINER |
| Triggere | 20 |
| Indekser | 196 |
| Utvidelser | pg_stat_statements, pgcrypto, plpgsql, plpgsql_check, supabase_vault, uuid-ossp |

**Migreringshistorikk:** 134 registrert i databasen (første `20260315193337`, siste `20261205195849`, md5 av versjonslisten `d9bd3cba0dc7531a29278f9598337814`) mot 133 filer på disk. Kjent historisk avvik (drift) mellom database og migreringsfiler er **ikke reparert** (krever egen godkjenning, register DB-01).

## 4. Serverfunksjoner (B5)

| Funksjon | JWT-krav | Kilde i repo |
|---|---|---|
| scorecard-analyze | ja | ja |
| admin-delete-user | ja | ja |
| create-checkout-session | ja | ja |
| create-customer-portal-session | ja | ja |
| generate-competition-summary | ja | ja |
| start-trial | ja | ja |
| stripe-webhook | nei (signaturkontroll) | ja |
| dfs-sync | nei (egen hemmelighet) | ja |
| update-shot-count | ja | **nei – kun distribuert** |

- Kontrollsummer: `scripts/ci/baseline/functions.sha256` (13 filer, samsvarer).
- `dfs-sync/core.js` er verifisert identisk med kildekoden (`build-dfs-edge-core.mjs --check`).
- **Gap:** `update-shot-count` er distribuert uten kildekode i prosjektet. Kan ikke gjenskapes fra repo (register EF-02).

## 5. Storage (B6)

| Bøtte | Tilgang | Objekter | Snitt | Totalt | Grenser |
|---|---|---|---|---|---|
| scorecard-originals | privat (signerte lenker) | 28 | ca. 0,9 MB | ca. 24 MB | 25 MB/fil |
| monitor-photos | **offentlig lesbar** | 3 | ca. 116 kB | ca. 0,3 MB | ingen størrelse-/typegrense |
| target-images | offentlig lesbar | 0 | – | – | ingen |
| avatars | offentlig lesbar | 0 | – | – | 2 MB |
| field-figures | offentlig (tilsiktet, referansefigurer) | 71 | ca. 6 kB | ca. 0,4 MB | – |

Storage-policyer: 20. Filene i storage er **ikke** sikkerhetskopiert av oss.

## 6. Konfigurasjonsoversikt (B8) – kun navn, aldri verdier

- **Serverhemmeligheter (16 navn):** SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL, SUPABASE_PUBLISHABLE_KEYS, SUPABASE_SECRET_KEYS, SUPABASE_JWKS, ANTHROPIC_API_KEY, OPENAI_API_KEY, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SCORECARD_LAB_ENABLED, SCORECARD_MODEL_PRICING, SUMMARY_USER_DAILY_LIMIT, SCORECARD_GLOBAL_DAILY_LIMIT, DFS_SCHEDULER_SECRET.
- **Klientvariabler (lokalt):** VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (offentlig av natur), VITE_SCORECARD_AI_ENABLED, VITE_APP_ENV.
- `supabase/config.toml`: JWT-krav per funksjon som tabellen over.
- Hosting: Bolt Hosting DEV er privat (alle stier gir videresending til innlogging). DEV-bygget legger inn `robots.txt` med `Disallow: /`.

## 7. Testbaseline (B9)

| Kontroll | Resultat |
|---|---|
| Hovedtester | 652/652 (590/590 uten private testfiler; 3 suiter hoppes over) |
| Ballistikk | 13/17 (4 kjente avvik, navngitt i `scripts/ci/baseline/tests.json`) |
| Typefeil | 185, uendret per fil (`scripts/ci/baseline/typecheck.json`) |
| npm audit | 24 (2 low, 6 moderate, 15 high, 1 critical) – ingen nye (`audit.json`) |

## 8. Build-manifest (B10)

- `docs/p4-baseline/BUILD-SHA256.txt`: 26 filer, ca. 3,6 MB (før flytting ca. 27 MB).
- Manifestets SHA-256: `d7a0e1da1de13834bbb1200de2749cfb6341d2d5ca0a20685c2e5789a4960c16`.
- Kun godkjente app-ressurser; sensitiv skanning: 0 funn.
- Merk: bygget med lokale DEV-variabler. Et CI-bygg med plassholdere får andre summer for JS-filen.

## 9. Status eksisterende backup (B11)

| Backup | Status |
|---|---|
| Bolt versjonshistorikk | Finnes (prosjektfiler). Ikke database. |
| Plattformens automatiske databasebackup | **Ikke verifisert** |
| Egen databasedump | **Finnes ikke** (pg_dump ikke tilgjengelig i arbeidsområdet) |
| Storage-filer | **Ingen kopi** |
| GitHub | Ikke tilkoblet ennå (avventer godkjent filkontroll) |
| PROD (ekstern Supabase) | Ikke undersøkt – utenfor mandat |
