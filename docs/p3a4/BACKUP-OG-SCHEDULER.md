# P3-A.4 – Backup, Claim og scheduler (kartlegging 05.12.2026, oppdatert P3-A.4.2 06.12.2026)

Gjelder kun Bolt DEV. Ekstern Supabase (PROD) er ikke berørt eller undersøkt.
«Verifisert» = dokumentert i kilde eller målt i DEV. «Antakelse» = ikke bekreftet for akkurat dette prosjektet.

## 1. Claim your Bolt Database

| Spørsmål | Svar | Grunnlag |
| --- | --- | --- |
| Endres eierskap? | Ja – databasen flyttes til eiers Supabase-organisasjon. Krever eierrolle der. | Verifisert (Bolt Help Center) |
| Endres adresse/prosjekt-ID? | Sannsynligvis ikke (Supabase-overføring beholder ref, URL, nøkler, JWT). | Antakelse: Bolt-claim = Supabase-overføring |
| Endres autentisering/brukere? | Sannsynligvis ikke; følger med prosjektet. Lekkede passord-vern krever Pro. | Delvis verifisert |
| Endres API-nøkler/miljøvariabler? | Sannsynligvis ikke. | Antakelse |
| Storage / Edge Functions? | Følger prosjektet ved overføring. | Antakelse |
| Bolt sin tilgang videre? | Bolt jobber mot den tilkoblede Supabase-databasen. | Delvis verifisert |
| Pause? | Gratisplan pauser etter en uke med lav aktivitet. | Verifisert |
| Reversibel? | **Nei.** Bolt kan ikke flytte databasen tilbake til Bolt Database. | Verifisert |
| Kostnad? | Avhenger av Supabase-plan. Backup/pg_dump og ikke-pausing forutsetter i praksis betalt plan. | Delvis verifisert |
| Full backup uten Claim? | **Nei**, ingen dokumentert vei. | Verifisert (ingen funksjon dokumentert) |
| Gir Claim mulighet til å begrense pg_net? | **Nei.** Supabase støtter ikke endring av pg_net-rettigheter per prosjekt. | Verifisert (Supabase KB) |

Kilder: https://support.bolt.new/integrations/supabase#claim-your-bolt-database-in-supabase ,
https://supabase.com/docs/guides/platform/project-transfer/what-changes ,
https://supabase.com/kb/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16

## 2. Backupmuligheter for DEV

| Mulighet | Tilgjengelig? | Dekker | Full backup? |
| --- | --- | --- | --- |
| Full logisk eksport (pg_dump) | Nei (ingen tilkoblingsstreng; krever Claim) | – | – |
| Skjemaeksport | Delvis: Bolt kan lese ut definisjoner via spørringer | tabeller, funksjoner, triggere, RLS, grants som SQL-tekst | Nei |
| Dataeksport | Ja: database-ikonet → tabell → velg alle → Export → JSON/CSV (manuelt) | raddata per tabell | Nei |
| auth.users | Ikke eksportérbar med passord-hasher via Bolt | – | Nei |
| Storage | Bolt viser bare bøttene, ikke enkeltfiler | – | Nei |
| Snapshots / restore points | Ikke dokumentert for Bolt Database | – | – |
| Version history / ZIP | Ja | kun kode; databasen endres ikke ved gjenoppretting | Nei |
| Rollback-øvelse + rollback-skript | Ja | beviser at migreringen er additiv og kan fjernes | **Ikke backup** |

**Valgt backupstrategi (P3-A.4.2):** dokumentert delvis sikring for en ren additiv migrering – eier eksporterer JSON
av alle 58 eksisterende tabeller, Bolt lager skjemautskrift og grunnlinje, rollback-skriptet er øvd (RUN1A–RUN3).
Fremgangsmåte og eksakt tabelliste: **SIKRINGSPAKKE.md**. Eier kan i tillegg be Bolt support bekrefte om plattformen
tar egne backuper av Bolt Database. Claim anbefales ikke (irreversibelt, endrer DEV/PROD-strukturen).

## 3. Serverfunksjonens kjøretid

Verifisert (Supabase-dokumentasjon): veggklokke 150 s (gratis) / 400 s (betalt), 150 s tomgangsgrense før 504, 2 s CPU.
Hvilken plan Bolt DEV kjører under er en antakelse → vi planlegger med 150 s.

- `dfs-sync` stopper selv etter 120 s (`MAX_RUN_MS`), godt under 150 s. Ventetid per pause er maks 60 s.
- Med ≥ 5 s mellomrom gir én kjøring maks ca. 20–24 forespørsler. Større synk fortsetter i neste kjøring.
- **Ingen tap av fremdrift:** hver observasjon lagres straks; avbrutt jobb får `partial`, og neste kjøring prioriterer
  udekkede dager og eldste kontroller.
- **Ingen overlapp:** persistent lås (TTL 300 s, forlenges til minst nå + 120 s per forespørsel) i databasen;
  heartbeat under aktiv lås → `idle/locked`. Dør funksjonen, utløper låsen; jobben markeres `abandoned` etter 15 min
  og fortsettes uten å hente ferdige dager på nytt.
- **Schedulerens HTTP-timeout:** 30 s er trygt – se EKSTERN-SCHEDULER.md, avsnitt 5.
- **Budsjett:** `dfs_reserve_request` håndhever døgnbudsjett, intervall og låseier i databasen for alle kjøringer samlet.
- **Uavhengig av nettleser:** jobben startes på serveren; ingen frontend-timere.

## 4. Scheduler-alternativer

| Alternativ | Gjennomførbart | Sikkerhet | Kostnad / drift |
| --- | --- | --- | --- |
| A. Innebygd scheduler i Bolt | **Finnes ikke** (søk i Help Center: ingen planleggertjeneste) | – | – |
| B. pg_cron + pg_net | Teknisk ja | **Ikke akseptabelt**: pg_net kan ikke låses ned; kø lesbar for PUBLIC. Ville kreve hemmelighetsfri vekking. | Gratis |
| B2. pg_cron uten pg_net | Nei: pg_cron kjører bare SQL og kan ikke kalle serverfunksjonen | – | – |
| C. Supabase Cron (dashboard) | Bruker pg_cron + pg_net internt → samme funn | Som B | Gratis |
| **D. Ekstern scheduler → dfs-sync (VALGT)** | Ja – implementert i koden, ikke aktivert | God: hemmelighet ligger kun i serverfunksjonens hemmeligheter og hos scheduleren | Se under |
| E. Kun manuell admin-synk | Ja, allerede bygget | Best (ingen ny angrepsflate) | Ingen |

Alternativ D – leverandører (ingenting opprettet):
- **GitHub Actions (schedule):** gratis kvote; minst 5 min mellom kjøringer, kan forsinkes; planlagte jobber stoppes
  etter 60 dager uten aktivitet i offentlige repoer. Hemmelighet i repo-secrets. Krever GitHub-tilgang (ikke godkjent nå).
- **Azure Functions Timer Trigger:** forbruksplan med gratis kvote; krever Azure-konto og kortregistrering.
- **Vercel Cron (separat DEV-prosjekt):** Hobby-plan kun én gang per døgn med upresis tid; må ikke blandes med PROD-oppsettet.
- **Ekstern cron-tjeneste (f.eks. cron-job.org):** gratis, enklest; tredjepart får hemmeligheten og ser at endepunktet finnes.
- Felles krav: HTTPS POST `{"trigger":"scheduled"}` hvert 5. minutt med header `x-dfs-scheduler-secret`;
  timeout 30 s er tilstrekkelig (fire-and-forget eller ≥ 130 s er ikke nødvendig).
- Kostnad/plan-tall for eksterne tjenester er antakelser og må bekreftes av eier før valg.

**Gjennomført i P3-A.4.2 (kode, ikke aktivert):** `dfs-sync` leser hemmeligheten fra miljøvariabelen
`DFS_SCHEDULER_SECRET` (≥ 32 tegn, ikke lik plattformnøklene, konstant-tid-sammenligning før databasekontakt) og
avgjør selv om en kjøring er forfalt eller skal fortsette. pg_cron/pg_net, `dfs_integration_secrets` og
`dfs_cron_tick` er fjernet fra migreringen. Oppsett, statuskoder, rotasjon og stopp: **EKSTERN-SCHEDULER.md**.

**Plan:** Fase 1 = manuell admin-synk etter migrering. Fase 2 = alternativ D (f.eks. cron-job.org) etter eiers
valg og godkjenning. pg_net installeres ikke.
