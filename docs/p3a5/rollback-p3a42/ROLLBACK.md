# Rollback: dfs-sync P3-A.5 -> P3-A.4.2

Denne mappen inneholder den tidligere operative serverpakken for dfs-sync (P3-A.4.2),
hentet fra eierens lokale ZIP-backup og verifisert 2026-12-06.

Mappen ligger utenfor `supabase/functions/` og blir derfor aldri distribuert automatisk,
og den inngår ikke i frontend-bygget (bygget leser kun `src/`, `public/` og `index.html`).

## Kontrollsummer (SHA-256)

| Fil | Byte | SHA-256 |
|---|---|---|
| core.js | 456925 | 85a98d087fa9ef8bf946ae653e68a1a3566006729e1c19c4c67d23bae69461fb |
| index.ts | 3923 | af1ee3f13771cea416f7605976913dca917967d2d956edfb7605ba4112f9a74d |
| store.ts | 15283 | b89af578fc2df4a513bd837e743b5c55114e1639c02d5dd0e92b69d218408547 |
| coverage.ts | 7077 | ad6d9a02155d2d4b86ea2fe1585741c231c158586782759ec976adf1e1b78c13 |

ZIP-kilde: `2026-12-06-P3-A42-DFS-Rollback-Verified.zip`, 125843 byte,
SHA-256 `B1041B7AEEAFB74D220ECC5E9688631DB669AD22A49B5AE78291F3471840179A` (verifisert av eier).

`SHA256SUMS.txt` bruker opprinnelige stier; filene ligger her flatt og matches på filnavn.

## Avhengigheter

- `index.ts` importerer kun `./core.js`, `./store.ts`, `npm:@supabase/supabase-js@2.57.4`
  og `jsr:@supabase/functions-js/edge-runtime.d.ts`.
- Ingen avhengigheter utenfor dfs-sync-mappen.
- `coverage.ts` er kildefil for frontend (`src/lib/dfs/coverage.ts`) og er identisk med gjeldende fil;
  den inngår ikke i serverpakken.
- `supabase/config.toml` (`verify_jwt = false` for dfs-sync) er uendret mellom versjonene.

## Prosedyre (kun etter eierens godkjenning)

1. Slå av bakgrunnssynk i Admin (eller `dfs_integration_settings.background_sync_enabled = false`).
   Kontroller at ingen jobb har status `running` og ingen aktiv jobblås finnes.
2. Kopier `core.js`, `index.ts` og `store.ts` fra denne mappen til `supabase/functions/dfs-sync/`
   (overskriv de tre filene der).
3. Verifiser SHA-256 for de tre kopierte filene mot tabellen over. Stopp ved avvik.
4. Distribuer edge functions. Kontroller at kun dfs-sync er endret og at alle funksjoner er ACTIVE.
5. Gjenopprett tidligere verdi for bakgrunnssynk.
6. Kontroller neste heartbeat (`dfs_scheduler_heartbeats`) og at påmeldinger/bekreftelser er bevart.

## Distribusjonslogg 2026-12-06

- 14:10:16 UTC: innstillinger registrert: integrasjon på, bakgrunnssynk på, ingen pause/blokkering/lås.
- 14:10:21 UTC: bakgrunnssynk midlertidig slått av (kun denne innstillingen).
- ca. 14:11 UTC: distribusjon. AVVIK: verktøyet distribuerte 8 funksjoner med uendret lokal kildekode
  (admin-delete-user, create-checkout-session, create-customer-portal-session, dfs-sync,
  generate-competition-summary, scorecard-analyze, start-trial, stripe-webhook), ikke kun dfs-sync.
  update-shot-count ble ikke berørt. Alle 9 funksjoner ACTIVE.
- 14:15:30 UTC: første heartbeat etter distribusjon: `background_disabled`, ingen jobb, 0 nye DFS-forespørsler.
- Bakgrunnssynk forblir AV inntil eier har avklart avviket.

## Viktig

- Rollback gjeninnfører den gamle samtykkeregelen: en betabruker uten preferanserad regnes som
  samtykkende, og automatisk søk mot DFS kan da starte igjen for denne brukeren.
- Ingen databaseendring kreves for rollback; P3-A.5 innførte ingen migrering.
- Etter rollback vil en senere `node scripts/build-dfs-edge-core.mjs` overskrive core.js med ny kode;
  ikke kjør den før rollback er avsluttet.
