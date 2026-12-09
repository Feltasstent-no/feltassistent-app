# P3-A.4 – DFS Beta: migreringsplan (oppdatert P3-A.4.2, 06.12.2026)

Status: **Utført permanent i Bolt DEV 05.12.2026** via apply_migration `p3a4_dfs_beta`
(migreringsversjon 20261205195849), etter godkjent databasesikring (SIKRINGSPAKKE.md). Kjørt tekst er byte-identisk
med `p3a4_dfs_beta_migration.sql` (trimmet md5 `5f694546a173733fb423024310e33e60`). Etterkontroll bestått, se
KONTROLLSUMMER.md §5. Verktøyet lagret også en kopi i `supabase/migrations/20261205195849_p3a4_dfs_beta.sql`.
dfs-sync er ikke distribuert; integrasjon, bakgrunnssynk og beta-tilgang er av.

## 1. Filer og kontrollsummer

md5 er beregnet av filinnholdet uten ledende/avsluttende linjeskift – nøyaktig den teksten som ble kjørt i RUN3.

| Fil | Innhold | md5 | Linjer | Byte |
| --- | --- | --- | ---: | ---: |
| `p3a4_dfs_beta_migration.sql` | Migreringen (additiv, idempotent, ingen sperre) | `5f694546a173733fb423024310e33e60` | 649 | 40693 |
| `p3a4_rls_rehearsal.sql` | Øvelse A–I (admin + 2 brukere + anon + serverrolle), avsluttes alltid med feil | `c32dde906d0c78a2cf45093882d0eb48` | 191 | 17152 |
| `p3a4_dfs_beta_rollback.sql` | Full tilbakerulling, eksplisitte navn | `77c287f41532e162508af67a69ed957a` | 70 | 4238 |
| `SIKRINGSPAKKE.md` | Samlet eksport (metode 1), manuell eksport (reserve), sjekkliste | se KONTROLLSUMMER.md | – | – |
| `SAMLET-EKSPORT.sql` / `SAMLET-EKSPORT-KONTROLL.sql` | Lesespørring med data / kun radtall + md5 | se KONTROLLSUMMER.md | 123 / 121 | – |
| `SKJEMAUTSKRIFT-DEV.sql` | Skjemautskrift, kun struktur | se KONTROLLSUMMER.md | 1983 | – |
| `KONTROLLSUMMER.md` | Alle fil-, katalog-, auth-, storage- og data-kontrollsummer | – | – | – |
| `EKSTERN-SCHEDULER.md` | Oppsett, timeout, statuskoder, rotasjon, stopp | – | – | – |
| `BACKUP-OG-SCHEDULER.md` | Claim/backup-kartlegging og valg av scheduler | – | – | – |

## 2. Berørte objekter

- **Nye tabeller (10):** dfs_integration_settings, dfs_beta_users, dfs_user_preferences, dfs_events, dfs_event_days,
  dfs_registrations, dfs_registration_changes, dfs_sync_jobs (med run_mode), dfs_request_log, dfs_scheduler_heartbeats.
- **Nye funksjoner (22):**
  - hjelpere: dfs_is_admin, dfs_is_active_beta, dfs_assert_admin;
  - admin: dfs_admin_set_beta, dfs_admin_update_settings, dfs_admin_stop_all, dfs_admin_resume,
    dfs_admin_set_background(boolean), dfs_admin_overview;
  - bruker: dfs_my_beta, dfs_my_status, dfs_set_registration_status, dfs_mark_changes_seen;
  - serverjobb: dfs_try_lock, dfs_release_lock, dfs_reserve_request, dfs_record_serious_error, dfs_set_blocked,
    dfs_scheduler_facts (intern), dfs_scheduler_heartbeat, dfs_scheduler_record;
  - trigger-funksjon: dfs_registrations_guard.
- **Nye policyer (13), ny trigger (1), nye indekser (7).**
- **Eksisterende objekter:** ingen endres. `dfs_class_configs` berøres ikke. `admin_audit_logs` får nye rader når
  admin bruker funksjonene. Ingen utvidelser, ingen planlagte jobber, ingen hemmeligheter i databasen.
- **Fjernet siden P3-A.4.1:** dfs_integration_secrets, dfs_cron_tick, dfs_unschedule, pg_cron, pg_net,
  dfs_admin_set_background(boolean, text, text), sperren.

## 3. RLS- og rettighetsplan

| Tabell | Vanlig bruker | Aktiv beta-bruker | Admin | Serverjobb (service_role) |
| --- | --- | --- | --- | --- |
| integration_settings | – | – | lese | lese/skrive |
| scheduler_heartbeats | – | – | lese | kun via definer-funksjoner |
| beta_users | egen rad | egen rad | alle (skriv kun via funksjon) | lese |
| user_preferences | lese/slette egen | lese/skrive egen | – | lese |
| events / event_days | – | lese | lese | lese/skrive |
| registrations / changes | lese egne | lese egne (status via funksjon) | – | lese/skrive |
| sync_jobs / request_log | – | – | lese | lese/skrive/slette |

- Alle 10 tabeller har RLS. anon har ingen tabell- eller funksjonsrettigheter (anon_exec = 0).
- Tjenestefunksjonene (lås, reservasjon, heartbeat, record, fakta) er ikke kallbare for authenticated.

## 4. Øvelser i DEV (ekte database, alltid tilbakerullet)

Teknikk: filteksten legges inn som tekstliteral i én `DO`-blokk, md5 av literalen sammenlignes med md5 av filen,
migreringen kjøres **to ganger** (idempotens), øvelsen kjøres i en underblokk, så rollback-skriptet, og til slutt
sammenlignes alt med grunnlinjen. Blokken avsluttes med `RAISE EXCEPTION`, som ruller tilbake alt.

| Kjøring | Fil | Resultat |
| --- | --- | --- |
| RUN1A | Fil med sperre / sperre utskåret | Sperren stoppet kjøringen; utskåret fil kjørte |
| RUN1B | Utskåret fil + hele øvelsen | Alle kontroller OK, 0 FAIL |
| RUN2 | Eksakt endelig fil (sperre fjernet) + rollback | OK; grunnlinjen gjenopprettet |
| **RUN3** | **Eksakt endelig fil + hele øvelsen + rollback, md5 bekreftet for alle tre** | **Alle kontroller OK, 0 FAIL; grunnlinjen identisk etterpå** |

RUN3 i detalj (06.12.2026):
- md5 migrering/øvelse/rollback = true; ingen sperretekst i filen.
- Etter migrering (kjørt to ganger): 68 tabeller, 64 funksjoner, 201 policyer, RLS av = 0, anon-kjørbare = 0.
- **A** 6 uendrede utvidelser; ingen cron/net-skjema, ingen secrets-tabell, tick-, unschedule- eller gammel
  bakgrunnsfunksjon; 0 referanser til vault/net/cron i dfs-funksjonene.
- **B** standard: integrasjon av, bakgrunn av, 6 t, 100/døgn, 5000 ms.
- **C** vanlig bruker: 9 av 9 forsøk avvist (selvaktivering, beta-innsetting, oversikt, bakgrunn, heartbeat,
  record, fakta, heartbeat-innsetting, preferanser uten beta).
- **D** admin: ukjent innstilling, budsjett > 100, intervall 5 t og bakgrunn uten integrasjon avvist; bakgrunn
  på/av virker; oversikten inneholder ikke hemmelighet/nøkkel; 4 revisjonsrader.
- **E** RLS: bruker 1 ser kun egne funn/endringer; bruker 2 ser ikke andres preferanser eller stevner uten beta;
  6 + 3 + 3 (anon) avvisninger OK.
- **F** serverrolle: heartbeat gir 0 DFS-forespørsler og logges; delvis jobb oppdages; syklusstart = due-jobb;
  forlatt jobb markeres `failed/abandoned`; overlappende lås avvist; låseier markeres ikke som forlatt;
  for tidlig forespørsel → `interval`; fremmed jobb → `lock_lost`; overtakelse etter utløpt lås; gammel jobb kan
  ikke frigi eller bruke ny lås; budsjett felles på tvers av jobber; auto-pause etter 3 alvorlige feil.
- **G** eldre observasjon overskriver ikke nyere; eier kan ikke endres.
- **H** «Stopp alt» slår av alt og frigir lås; tilbaketrukket beta skjuler stevner men beholder funn.
- **I** fortsatt 6 utvidelser, ingen cron/net.
- Etter rollback: 58 / 42 / 188 / 20 / 19, samme utvidelser, cron/net 0, dfs-objekter 3, admins 2, brukere 11,
  revisjonsrader 6, katalog-, policy- og funksjonskontrollsum identiske med grunnlinjen.
- Etterkontroll uten transaksjon: DEV er uendret (58/42/188, funksjonskontrollsum b0fa0d29…).

Logikktestene for fortsettelse ved timeout, avbrudd og utløpt lås kjører mot en **simulert** database
(`p3a42-scheduler.test.ts`) og er ikke databasetester.

## 5. Historikk: pg_net-funnet (P3-A.4.1, avsluttet)

pg_net eies av supabase_admin og gir PUBLIC bruk av skjemaet net, kjøring av net.http_* og full tilgang til
forespørselskøen (inkludert headere i klartekst). REVOKE som postgres har ingen effekt, og Supabase støtter ikke
endring per prosjekt (Supabase KB «Revoking access to pg_net objects has no effect»). Derfor ble pg_cron/pg_net
med hemmelighet i databasen forkastet, og ekstern scheduler valgt (BACKUP-OG-SCHEDULER.md, alternativ D).
pg_net er ikke installert i DEV.

## 6. Krav før utførelse

1. Sikringspakken er gjennomført og sjekklisten i SIKRINGSPAKKE.md er krysset av, inkludert skriftlig aksept av
   delvis sikring.
2. Grunnlinje «før» målt rett før kjøring og lik SIKRINGSPAKKE.md avsnitt 4.
3. Filens md5 er fortsatt `5f694546a173733fb423024310e33e60` (ingen endring etter RUN3).
4. Skriftlig godkjenning fra prosjekteier: «Utfør P3-A.4-migrering i Bolt DEV», med bekreftelse på at målet er
   Bolt DEV og ikke ekstern Supabase (PROD).

## 7. Aktiveringsprosedyre (komplett)

Hvert steg krever at forrige er bekreftet. Stopp ved første avvik.

**Fase 1 – Migrering (database)**
1. Bolt-assistenten måler grunnlinjen (KONTROLLSUMMER.md avsnitt 2–3, inkludert data-md5 for alle 58 tabeller,
   auth- og storage-md5) og kontrollerer at trimmet md5 av filen er `5f694546a173733fb423024310e33e60`.
   Avvik i struktur → stopp. Avvik i data-md5 mot 06.12-øyeblikksbildet er normalt ved bruk; det nye
   øyeblikksbildet rett før kjøring blir referansen.
2. `list_migrations` kontrolleres: ingen post `p3a4_dfs_beta` finnes fra før.
3. Kjør `apply_migration` med filnavn `p3a4_dfs_beta` og **eksakt** trimmet filinnhold (ingen BEGIN/COMMIT – Bolt
   pakker selv kjøringen i én transaksjon; feiler noe, rulles alt tilbake). Ved tidsavbrudd: kjør `list_migrations`
   og strukturkontrollen før eventuell ny kjøring med **samme** filnavn (filen er idempotent).
4. Etterkontroll (kun lesing), alt må stemme:
   - 68 tabeller, 64 funksjoner, 201 policyer public, 20 storage-policyer, 20 triggere;
   - RLS av = 0, nye dfs_-funksjoner kjørbare for anon = 0;
   - ingen cron/net-skjema, samme 6 utvidelser;
   - `SAMLET-EKSPORT-KONTROLL.sql`: radtall og md5 **identiske med målingen i steg 1 for alle 58 tabeller**;
   - auth.users 11 og samme ID-md5; storage.objects 102 og samme storage-md5;
   - de 3 dfs_class_configs-objektene uendret (20 rader, samme md5);
   - `dfs_integration_settings` har 1 rad med alt av (integrasjon av, bakgrunn av, 6 t, 100/døgn, 5000 ms);
   - de 9 andre nye dfs_-tabellene er tomme; admin_audit_logs fortsatt 6 rader;
   - migreringsposter 134, siste = p3a4_dfs_beta.
5. Nettleser (prosjekteier): appen fungerer som før for vanlig bruker (trening, banestevne, felt, AI-Resultatimport);
   konsollen viser ikke lenger 404 for `dfs_my_beta`, og DFS Beta vises ikke for brukere uten beta.
   Admin: DFS-oversikten åpnes og viser alt av. Ingen DFS-forespørsler skjer.
6. Stopp og rapporter. Fase 2 starter først etter ny godkjenning.

**Fase 2 – Manuell drift (ingen scheduler, egen godkjenning)**
7. Admin slår på integrasjonen og aktiverer 1 beta-bruker. Én manuell synk med overvåking av forespørsler og budsjett.

**Fase 3 – Ekstern scheduler (egen godkjenning)**
8. Lag `DFS_SCHEDULER_SECRET` (≥ 32 tegn, tilfeldig) og sett den som hemmelighet for serverfunksjonen.
9. Opprett scheduler-jobben **deaktivert** (EKSTERN-SCHEDULER.md, avsnitt 6). Én testkjøring med bakgrunn AV:
   forventet 200 `background_disabled`, `dfsRequests: 0`. Kontroller at feil hemmelighet gir 403 og manglende 401.
10. Aktiver scheduler-jobben (hvert 5. minutt). Etter 15 minutter: monitoren viser ca. 3 heartbeats, alle idle.
11. Admin slår på «Bakgrunnssynk». Første heartbeat starter en synk (`run_due`). Følg med på forespørsler
    (≤ 25 per kjøring, ≥ 5 s mellomrom), budsjett og eventuelle fortsettelser.
12. Overvåk første døgn: ca. 288 heartbeats, 4 ordinære synker (hver 6. time), ≤ 100 forespørsler, ingen 403/429.

## 8. Tilbakerulling

1. **Mykt (anbefalt først, ingen datatap):** admin «Stopp alt» → stopp scheduler-jobben → fjern `DFS_SCHEDULER_SECRET`.
2. **Fullt:** stopp scheduleren, kjør `p3a4_dfs_beta_rollback.sql`, og kjør etterkontrollen nederst i filen (0/0/0)
   samt grunnlinjen (58/42/188/20/19, kontrollsummer som før). dfs-data går tapt; revisjonslogg beholdes.
3. Appen tåler at tabellene/funksjonene mangler (lukker DFS Beta); vanlige brukere ser ingen endring.
4. Migreringsposten `p3a4_dfs_beta` blir stående etter full tilbakerulling (134 poster). Ved ny kjøring senere brukes
   samme filnavn; filen er idempotent.

## 9. De tre eksisterende DFS-objektene (verifisert i DEV etter rollback)

| Objekt | Type | Innhold |
| --- | --- | --- |
| `dfs_class_configs` | tabell, 20 rader | eldre klasseoppsett: id, class_key, class_name, sort_order, field_type, bane_distances, field_distance_min_m/max_m, default_caliber, is_active, description, created_at, updated_at |
| `dfs_class_configs_pkey` | indeks (primærnøkkel) | id |
| `dfs_class_configs_class_key_key` | unik indeks | class_key |

- Laget av tidligere migreringer 20260708174853, 20260709103659 og 20260709122408 – ikke av P3-A.4.
- Tabellen har 4 policyer uten dfs_-prefiks (authenticated_select_, admin_insert_, admin_update_, admin_delete_dfs_class_configs).
- Ingen konflikt: migreringen nevner `dfs_class` 0 ganger; rollback dropper bare eksplisitte navn og nevner tabellen
  kun i kommenterte etterkontroller som utelater den. Ingen navnekollisjon for tabeller, indekser, funksjoner,
  policyer eller triggere. Avhengigheter (pg_depend) er kun tabellens egne.

## 10. Historisk avvik mellom databasen og migreringsfilene (rettes ikke nå)

- Databasen har 133 migreringsposter, prosjektet 132 filer. Kun i databasen: `20260324192210_add_muzzle_velocity_ms_to_ammo_profiles`.
  `20260316114852_fix_competition_templates_values` står i avvikende rekkefølge.
- P3-A.4.2 påvirkes ikke. Migreringen avhenger kun av `auth.users(id)`, `auth.uid()`, `public.app_admins(user_id)` og
  `public.admin_audit_logs(admin_user_id, target_user_id, action, details, created_at)` – alle verifisert i DEV med
  riktig type. Den rører ikke ammo_profiles eller competition_templates. RUN3 ble kjørt mot dette faktiske skjemaet.
- Konsekvens som gjelder uavhengig av P3-A.4: en ny database bygget kun fra filene vil mangle kolonnen
  `muzzle_velocity_ms` i ammo_profiles. Det er dokumentert og skal behandles i en egen fase.

## 11. Brukerdata, innlogging og fillager

- Det eneste som skrives direkte ved migrering: `INSERT INTO public.dfs_integration_settings (id) VALUES (1) ON CONFLICT DO NOTHING`.
- Alle andre INSERT/UPDATE/DELETE ligger i funksjoner og gjelder bare de nye dfs_-tabellene. Unntak: 5 admin-funksjoner
  legger til rader i `admin_audit_logs` når de brukes (kun innsetting, aldri endring/sletting).
- DROP brukes bare som `DROP POLICY/TRIGGER IF EXISTS` på egne dfs_-objekter. REVOKE/GRANT gjelder kun nye dfs_-objekter.
- 0 referanser til storage, profiles, training- eller scorecard-tabeller. Ett lesende oppslag i auth.users (`dfs_admin_set_beta`).
- 4 nye tabeller har fremmednøkkel til `auth.users(id) ON DELETE CASCADE` (dfs_beta_users, dfs_user_preferences,
  dfs_registrations, dfs_registration_changes). Det endrer ingen brukere; det betyr bare at brukerens DFS-rader
  fjernes hvis brukeren selv slettes senere.
- Kontroll etter migrering: data-md5 for alle 58 tabeller, auth-ID-md5 og storage-md5 skal være identiske (avsnitt 7, steg 4).

## 12. Hvor dokumentene ligger

Alle filer ligger i `docs/p3a4/` i prosjektet og kan åpnes i Bolts kodevisning eller lastes ned med prosjektet som ZIP.
De inneholder ingen personopplysninger, auth-data eller hemmeligheter. Resultatet av `SAMLET-EKSPORT.sql`
inneholder personopplysninger og skal **aldri** lagres i prosjektet – kun lokalt hos prosjekteier.

## Distribusjon av dfs-sync (P3-A.4.2, 05.12.2026)

- Kun `dfs-sync` distribuert til Bolt DEV (øvrige funksjonsmapper lagt midlertidig til side under distribusjonen,
  deretter tilbakeført; kildene kontrollert byte-identiske). Ny funksjons-ID 52466f98, `verify_jwt = false`
  (funksjonen autentiserer selv). Øvrige 8 funksjoner, inkludert `update-shot-count`, har uendret ID og status.
- Endepunkt: `https://ooscqjytsigjxykujkwp.supabase.co/functions/v1/dfs-sync` (kun POST).
- Kontroller mot distribuert funksjon: OPTIONS 200, GET 405, ugyldig trigger 400, manuell uten innlogging 401,
  anon-nøkkel / ugyldig JWT 401, `scheduled` 503 «Scheduler er ikke konfigurert» så lenge `DFS_SCHEDULER_SECRET`
  mangler. Ingen svar inneholdt nøkler. Ingen jobber, forespørsler eller heartbeats ble opprettet.
- Simulert med nøyaktig distribuert kode og ekte DEV-fakta: hovedbryter av, bakgrunn av og 0 betabrukere gir
  alle 0 DFS-kall. Hemmelighetssjekk: mangler → 401, feil → 403, for kort eller lik plattformnøkkel → avvist.
- Ikke testet mot distribuert funksjon: innlogget vanlig bruker (403) – krever ekte innlogging; dekket av tester.
- `DFS_SCHEDULER_SECRET` er ikke satt. Ekstern scheduler er ikke konfigurert.
