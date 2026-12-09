# P3-A.4.2 – Sikringspakke før DFS Beta-migrering (Bolt DEV)

Gjelder kun Bolt DEV (den Bolt-interne databasen). Ekstern Supabase (PROD) berøres ikke.

## 1. Hva pakken er – og ikke er

- **Delvis sikring, ikke full backup.** Bolt DEV har ingen pg_dump, ingen tilkoblingsstreng og ingen dokumentert
  gjenoppretting uten Claim (se BACKUP-OG-SCHEDULER.md). Claim anbefales ikke (irreversibelt).
- Pakken består av:
  1. **Dataeksport** av alle 58 eksisterende tabeller: metode 1 samlet lesespørring (avsnitt 2.0), reserve manuell
     eksport per tabell (avsnitt 2.1–2.2). Tas av prosjekteier og lagres kun lokalt.
  2. **Skjemautskrift** `SKJEMAUTSKRIFT-DEV.sql` (ferdig, kun struktur, ingen data).
  3. **Grunnlinje og kontrollsummer** `KONTROLLSUMMER.md` (før og etter migrering).
  4. **Rollback-skriptet** `p3a4_dfs_beta_rollback.sql` (øvd fire ganger, RUN1A–RUN3).
- Hvorfor dette er forsvarlig for akkurat denne migreringen: den er **ren additiv**. Den endrer ingen eksisterende
  tabell, sletter ingen rader, rører ikke fillageret, auth-brukere eller utvidelser. Eksporten er en ekstra
  forsikring, ikke en forutsetning for tilbakerulling.
- Pakken skal **ikke** ligge i prosjektet. Eksportfilene inneholder personopplysninger (profiler, lisenser,
  betalingskunder) og oppbevares lokalt hos prosjekteier. Ingen hemmeligheter eller nøkler inngår.

## 2. Dataeksport

> **Oppdatering (melding 28–29):** Prosjekteier har bekreftet at Query ikke finnes i brukergrensesnittet, så metode 1
> er ikke tilgjengelig. Anbefalt metode er nå den midlertidige eksportknappen i Admin, se `DEV-EKSPORT.md`.
> Metode 2 (manuell eksport per tabell) er fortsatt reserve.

### 2.0 Metode 1 – samlet lesespørring (UTILGJENGELIG, se oppdatering over)

Bolt har ingen dokumentert knapp for eksport av hele databasen. Men Bolt har en **Query**-funksjon som kjører SQL
direkte mot databasen (https://support.bolt.new/bolt-cloud/database/tables). `SAMLET-EKSPORT.sql` er én ren
lesespørring (kun SELECT) som gir **58 rader – én per tabell** med kolonnene `tabell`, `rader` og `data` (alle radene
som JSON-liste). 58 rader er under visningsgrensen på 100 rader. Ingen databasefunksjoner opprettes, ingenting endres.

Verifisert av Bolt-assistenten: filen har nøyaktig 58 tabellsegmenter med samme mal, og malen er kjørt mot DEV med
md5 rundt dataene (kun kontrollsummer tilbake) – resultatet var identisk med `KONTROLLSUMMER.md`. Selve spørringen med
data er **ikke** kjørt av assistenten, slik at ingen personopplysninger har gått gjennom chatten.

1. Åpne `docs/p3a4/SAMLET-EKSPORT.sql` i Bolts kodevisning og kopier hele innholdet.
2. Klikk **database-ikonet** øverst på midten → **Tables** → velg en hvilken som helst tabell → **Query**.
3. Lim inn og klikk **Run Query**. Spørringen er kun lesing, men **lim ikke inn noe annet** – Query kjører også
   endrende SQL.
4. Forsøk å lagre resultatet: kryss av i overskriftsraden og velg **Export → Export as JSON**, eller kopier
   resultatet/cellene. Lagre som `DEV_samlet_<ÅÅÅÅMMDD>.json` i den lokale mappen `DFS-sikring-<dato>`.
5. Kjør så `SAMLET-EKSPORT-KONTROLL.sql` på samme måte. Den gir bare radtall og md5 (ingen persondata) og skal ha
   samme radtall per tabell som eksportfilen.

**Usikkert (ikke dokumentert av Bolt, ikke testet av assistenten):** om Export/Copy er tilgjengelig for
Query-resultater (dokumentasjonen beskriver det bare for tabellvisningen), og om store celler (`data` for f.eks.
field_figures ca. 142 kB) vises og kopieres uavkortet. Samlet størrelse er ca. 1,22 MB. Hvis eksport ikke finnes,
resultatet blir avkortet, eller radtallene ikke stemmer: bruk metode 2 for alle eller de berørte tabellene.

### 2.1 Metode 2 – manuell eksport per tabell (reserve)

Hvor i Bolt:

Kilde: https://support.bolt.new/bolt-cloud/database/tables

1. Åpne prosjektet i Bolt.
2. Klikk **database-ikonet** øverst på midten av skjermen.
3. Velg **Tables** og klikk tabellen.
4. Kryss av i **avkrysningsboksen i overskriftsraden** (velger alle rader).
5. Klikk **Export** (over tabellens øvre høyre hjørne) → **Export as JSON** (anbefalt) eller **Export as CSV**.
6. Kontroller at antall rader i filen stemmer med «Rader» i tabellen under. Viser tabellen rader over flere sider,
   og filen får færre rader enn forventet, eksporteres resten side for side (eller be Bolt-assistenten lage en
   skrivebeskyttet utskrift av akkurat den tabellen).

**Format:** JSON anbefales (beholder tall, sannhetsverdier, null, lister og JSON-felt uten tolkning).
CSV er greit for lesing i regneark, men skiller dårlig mellom tom tekst og null.

**Filnavn:** `DEV_<tabellnavn>_<ÅÅÅÅMMDD>.json`, f.eks. `DEV_training_shots_20261206.json`.
Legg alle filene i én lokal mappe `DFS-sikring-<dato>`, og legg ved `SKJEMAUTSKRIFT-DEV.sql` og `KONTROLLSUMMER.md`.

### 2.2 Tabeller som skal eksporteres (58, eksakte radtall 06.12.2026)

Prioritet A = brukerdata som ikke kan gjenskapes. B = oppsett/referansedata. C = tom eller logg.

| # | Tabell | Rader | Prioritet | Innhold |
| --- | --- | ---: | :---: | --- |
| 1 | profiles | 11 | A | brukerprofiler |
| 2 | app_admins | 2 | A | hvem som er admin |
| 3 | admin_audit_logs | 6 | A | revisjonslogg |
| 4 | training_sessions | 40 | A | treningsøkter |
| 5 | training_series | 124 | A | serier |
| 6 | training_shots | 280 | A | skudd |
| 7 | training_entries | 4 | A | treningsposter |
| 8 | match_sessions | 40 | A | stevner/banestevner |
| 9 | match_holds | 99 | A | hold |
| 10 | match_sub_holds | 10 | A | delhold |
| 11 | match_sub_hold_images | 2 | A | bildereferanser |
| 12 | competitions | 3 | A | konkurranser |
| 13 | competition_entries | 5 | A | påmeldinger |
| 14 | competition_stages | 8 | A | stasjoner |
| 15 | competition_stage_images | 3 | A | bildereferanser |
| 16 | scorecard_imports | 11 | A | AI-Resultatimport |
| 17 | scorecard_source_images | 29 | A | kildebilder (referanser) |
| 18 | scorecard_source_observations | 29 | A | avlesninger |
| 19 | scorecard_analysis_usage | 40 | A | kvoteforbruk |
| 20 | scorecard_original_cleanup | 21 | A | oppryddingskø |
| 21 | scorecard_import_settings | 1 | B | innstillinger |
| 22 | scorecard_import_testers | 2 | B | testere |
| 23 | weapons | 16 | A | våpen |
| 24 | weapon_barrels | 18 | A | løp |
| 25 | weapon_shot_logs | 65 | A | skuddlogg per våpen |
| 26 | shot_logs | 3 | A | skuddlogg |
| 27 | user_active_setup | 11 | A | aktivt oppsett |
| 28 | click_tables | 13 | A | knepptabeller |
| 29 | click_table_rows | 204 | A | knepprader |
| 30 | ballistic_profiles | 11 | A | ballistikkprofiler |
| 31 | ballistic_click_table | 486 | A | beregnede knepp |
| 32 | ballistic_distance_table | 207 | A | avstandstabell |
| 33 | ballistic_wind_table | 828 | A | vindtabell |
| 34 | ammo_profiles | 16 | A | ammunisjonsprofiler |
| 35 | ammo_inventory | 15 | A | beholdning |
| 36 | ammo_inventory_logs | 109 | A | beholdningslogg |
| 37 | ammunition_batches | 2 | A | partier |
| 38 | focus_points | 7 | A | fokuspunkter |
| 39 | licenses | 1 | A | lisenser |
| 40 | stripe_customers | 1 | A | betalingskunde (kun referanse) |
| 41 | billing_events | 1 | A | betalingshendelser |
| 42 | dfs_class_configs | 20 | B | eldre klasseoppsett (berøres IKKE av migreringen) |
| 43 | shooter_classes | 20 | B | skytterklasser |
| 44 | disciplines | 5 | B | øvelser |
| 45 | competition_templates | 13 | B | maler |
| 46 | field_figures | 46 | B | feltfigurer |
| 47 | field_figure_categories | 4 | B | kategorier |
| 48 | field_clock_presets | 10 | B | klokkeoppsett |
| 49 | app_feature_flags | 2 | B | funksjonsbrytere |
| 50 | plans | 1 | B | abonnementsplaner |
| 51 | products | 1 | B | produkter |
| 52 | competition_ai_summaries | 0 | C | tom |
| 53 | competition_stage_logs | 0 | C | tom |
| 54 | rifles | 0 | C | tom |
| 55 | scorecard_panel_candidates | 0 | C | tom (midlertidige panelvalg) |
| 56 | training_entry_images | 0 | C | tom |
| 57 | training_programs | 0 | C | tom |
| 58 | training_series_images | 0 | C | tom |

Sum: 2906 rader i 51 tabeller med innhold; 7 tomme tabeller (trenger ikke eksporteres, men noter at de var tomme).

### 2.3 Det som IKKE kan eksporteres fra Bolt

| Del | Status | Hva prosjekteier gjør |
| --- | --- | --- |
| Innloggingsbrukere (11) | Kan ses under database-ikonet → **Users**, men ikke eksporteres med passord. | Noter antall og e-postadresser. Brukere beholdes uansett: migreringen rører ikke innlogging. |
| Fillager (5 bøtter, 102 filer) | Bolt viser bare bøttene, ikke enkeltfiler (https://support.bolt.new/bolt-cloud/database/file-storage). | Se tabellen under. Migreringen rører ikke fillageret. |
| Serverfunksjoner og hemmeligheter | Koden ligger i prosjektet (Version History / ZIP). Hemmeligheter vises ikke. | Ingen handling; hemmeligheter skal ikke kopieres. |

| Bøtte | Tilgang | Filer | Størrelse |
| --- | --- | ---: | ---: |
| avatars | offentlig | 0 | 0 |
| field-figures | offentlig | 71 | ca. 0,45 MB |
| monitor-photos | offentlig | 3 | ca. 0,36 MB |
| scorecard-originals | privat | 28 | ca. 25,4 MB |
| target-images | offentlig | 0 | 0 |

Valgfritt for fillageret: be Bolt-assistenten lage en skrivebeskyttet **filliste** (bøtte, filnavn, størrelse, dato)
som legges i sikringsmappen. Selve filene kan bare hentes enkeltvis via appen (originaler i AI-Resultatimport)
eller via offentlige lenker (feltfigurer). Det er ikke nødvendig for denne migreringen.

## 3. Skjemautskrift (ferdig: `docs/p3a4/SKJEMAUTSKRIFT-DEV.sql`)

Laget med skrivebeskyttede katalogspørringer 06.12.2026. Kontrollert før lagring: ingen e-postadresser, faste
bruker-ID-er eller nøkler i funksjoner, policyer, standardverdier, CHECK-krav eller kommentarer. Innhold:

1. Kolonner for 58 tabeller (773) – navn, type, null tillatt, standardverdi.
2. Constraints (481) – primær-, fremmed-, unike og CHECK-krav.
3. Indekser (175).
4. RLS-status per tabell (58).
5. Policyer i public (188) med roller og uttrykk.
6. Triggere (19).
7. Funksjoner i public (42) – signatur, språk, sikkerhetsmodus, search_path, md5 av kildetekst, EXECUTE-roller.
   Full kildetekst finnes i migreringsfilene i prosjektet.
8. Tabellrettigheter for anon/authenticated/service_role (164).
9. Utvidelser (6), storage-policyer (20) og bøtter (5).

Skjemautskriften gir **ikke** en fullstendig gjenoppretting alene (eier, sekvensverdier og plattformobjekter mangler),
men dokumenterer nøyaktig hvordan databasen så ut før migreringen.

## 4. Grunnlinje – kontroll før og etter

Kjøres av Bolt-assistenten (kun lesing) rett før migreringen og igjen etter. Verdier målt 06.12.2026:

| Kontroll | Før migrering | Etter migrering | Etter full tilbakerulling |
| --- | ---: | ---: | ---: |
| Tabeller i public | 58 | 68 | 58 |
| Funksjoner i public | 42 | 64 | 42 |
| Policyer public / storage | 188 / 20 | 201 / 20 | 188 / 20 |
| Triggere (public, ikke interne) | 19 | 20 | 19 |
| Utvidelser | 6 (pg_stat_statements, pgcrypto, plpgsql, plpgsql_check, supabase_vault, uuid-ossp) | samme 6 | samme 6 |
| Skjema cron / net | 0 | 0 | 0 |
| dfs_*-objekter | 3 (dfs_class_configs med nøkkel/indeks) | flere | 3 |
| app_admins / auth.users / admin_audit_logs | 2 / 11 / 6 | 2 / 11 / 6 (+ nye revisjonsrader ved bruk) | 2 / 11 / ≥ 6 |
| Katalog-kontrollsum | 3e866e5ea948fd45709ebe8d34c8703b | endret | lik før |
| Policy-kontrollsum | 2599bd7acfec164082915dcca4a4744b | endret | lik før |
| Funksjons-kontrollsum | b0fa0d29e2e97da64195455b7a241f3c | endret | lik før |
| Radtall i de 58 tabellene | som avsnitt 2.2 | **uendret** | uendret |

Kontrollsummene er md5 av henholdsvis tabellnavn+type, policynavn+tabell+uttrykk og funksjonsnavn+md5(kildetekst),
sortert. De samme spørringene ble brukt i RUN1A–RUN3 (se MIGRERINGSPLAN.md).

## 5. Sjekkliste for prosjekteier

- [ ] Samlet eksport (metode 1) lagret og radtall kontrollert med `SAMLET-EKSPORT-KONTROLL.sql`, **eller** alle 51
      tabeller med innhold eksportert enkeltvis (metode 2); radtall kontrollert.
- [ ] Antall innloggingsbrukere notert (11).
- [ ] `SKJEMAUTSKRIFT-DEV.sql` og `KONTROLLSUMMER.md` lastet ned og lagt i sikringsmappen.
- [ ] Grunnlinje «før» mottatt og lik avsnitt 4 (avvik → stopp og avklar).
- [ ] Mappen `DFS-sikring-<dato>` ligger lokalt, utenfor prosjektet.
- [ ] Skriftlig aksept: «Jeg aksepterer delvis sikring for en additiv migrering i Bolt DEV.»

## Utført sikring (P3-A.4.2, 05.12.2026)

- Dataeksport tatt med den midlertidige eksportfunksjonen: 58/58 tabeller, 2906 rader, 1246485 byte,
  SHA-256 `ecc8bb19bd0db1ed3e7f86e9534aadf8d328206e3b9b245dcda5d3659e21186d` (kontrollert i appen og i PowerShell).
  Lagret lokalt hos prosjekteier sammen med kodebackup (622 tester). Ingen kopi i prosjektet.
- Prosjekteier aksepterte delvis sikring: Auth og Storage inngår ikke. Begge er målt med kontrollsum før og etter
  migreringen og er uendret (se KONTROLLSUMMER.md §5).
- Fersk grunnlinje rett før migrering: alle 58 tabell-md5 identiske med eksporttidspunktet.
- Eksportfunksjonen er deretter slettet (se DEV-EKSPORT.md §10).
