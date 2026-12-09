# P3-A.4.2 – Fullstendige kontrollsummer (Bolt DEV, målt 06.12.2026)

Gjelder kun Bolt DEV. Ekstern Supabase (PROD) er ikke målt og berøres ikke.
Alle verdier er hentet med skrivebeskyttede spørringer. Ingen tabellinnhold er hentet ut for å lage dette dokumentet.

## 1. Filer

- «Trimmet md5» = md5 av filinnholdet uten ledende/avsluttende linjeskift (`.replace(/^\n+|\n+$/g,'')`) – nøyaktig
  teksten som ble kjørt i RUN3 og som skal sendes til `apply_migration`.
- «Rå md5» = `md5sum` av filen slik den ligger i prosjektet (med avsluttende linjeskift).

| Fil (`docs/p3a4/`) | Innhold | Trimmet md5 | Rå md5 | Linjer | Byte (rå) |
| --- | --- | --- | --- | ---: | ---: |
| `p3a4_dfs_beta_migration.sql` | **Endelig migrering** | `5f694546a173733fb423024310e33e60` | `cfd235804a617d3615f587ef134f44c1` | 649 | 40694 |
| `p3a4_dfs_beta_rollback.sql` | **Endelig rollback** | `77c287f41532e162508af67a69ed957a` | `e133e483d3420407a736b41ea926ee9c` | 70 | 4239 |
| `p3a4_rls_rehearsal.sql` | Øvelse A–I (kun DEV, alltid tilbakerullet) | `c32dde906d0c78a2cf45093882d0eb48` | `aba87a3e34f47bcea5e9b837da599584` | 191 | 17153 |
| `SAMLET-EKSPORT.sql` | Samlet lesespørring, 58 tabeller med data | `3fd0324cbb60d5c1f876c13a62583601` | `eabb3b36e6b51cffee08d67e34df3bcf` | 123 | 13795 |
| `SAMLET-EKSPORT-KONTROLL.sql` | Samme spørring, kun radtall + md5 | `556294205b015345e9e0615103b84308` | `8d286f5d51de2774def834f16a4612f2` | 121 | 14511 |
| `SKJEMAUTSKRIFT-DEV.sql` | Skjemautskrift (kun struktur) | `f4a48e109bfd908e9561be666cb45a3e` | `a019d5234a85b171cfa8a48151eb15b6` | 1983 | 166345 |

Trimmet byte for migreringen er 40693 (rå 40694 = + avsluttende linjeskift); tilsvarende 4238/4239 og 17152/17153.

## 2. Databasen – struktur

| Kontroll | Før migrering (nå) | Forventet etter migrering | Etter full tilbakerulling |
| --- | ---: | ---: | ---: |
| Tabeller i public | 58 | 68 | 58 |
| Funksjoner i public | 42 | 64 | 42 |
| Policyer public / storage | 188 / 20 | 201 / 20 | 188 / 20 |
| Triggere (public, ikke interne) | 19 | 20 | 19 |
| Tabeller med RLS av | 0 | 0 | 0 |
| Funksjoner kjørbare for anon (nye dfs_) | – | 0 | – |
| Utvidelser | 6 | 6 (samme) | 6 |
| Skjema cron / net | 0 / 0 | 0 / 0 | 0 / 0 |
| dfs_-objekter (relasjoner + indekser) | 3 | 3 + 10 tabeller + 7 indekser + nøkler | 3 |
| Migreringsposter i databasen | 133 | 134 | 134 (posten blir stående) |
| Katalog-kontrollsum | `3e866e5ea948fd45709ebe8d34c8703b` | endret | lik før |
| Policy-kontrollsum | `2599bd7acfec164082915dcca4a4744b` | endret | lik før |
| Funksjons-kontrollsum | `b0fa0d29e2e97da64195455b7a241f3c` | endret | lik før |

Utvidelser: pg_stat_statements, pgcrypto, plpgsql, plpgsql_check, supabase_vault, uuid-ossp.

Beregning (samme spørringer som i RUN1A–RUN3):
- katalog = md5 av sortert liste `tabellnavn:relkind` i public;
- policy = md5 av sortert liste `tabell:policynavn:kommando:USING:CHECK` i public;
- funksjon = md5 av sortert liste `funksjonsnavn:md5(kildetekst)` i public.

## 3. Databasen – data som ikke skal endres

| Kontroll | Verdi nå | Etter migrering |
| --- | --- | --- |
| Innloggingsbrukere (auth.users) | 11 | 11 |
| md5 av sorterte bruker-ID-er | `729d1330528a2b4e795f90febb259b62` | uendret |
| Filer i fillageret (storage.objects) | 102 | 102 |
| md5 av bøtte/filnavn/størrelse/eTag | `2acf4761f0ffaa930e8952a8c6a29f5c` | uendret |
| app_admins / admin_audit_logs | 2 / 6 | 2 / 6 (nye revisjonsrader først når admin bruker DFS-funksjonene) |

### 3.1 Radtall og data-md5 per tabell (58)

Beregnet som `md5(coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text), '[]')::text)` – nøyaktig det
`SAMLET-EKSPORT-KONTROLL.sql` returnerer. Tom tabell = `d751713988987e9331980363e24189ce`.

**Viktig:** Verdiene endrer seg ved vanlig bruk av appen (nye økter, AI-Resultatimport, kvoteforbruk). Sammenligningen
som teller, er målingen **rett før** migreringen mot målingen **rett etter**. Tabellen under er øyeblikksbildet
06.12.2026.

| Tabell | Rader | md5 |
| --- | ---: | --- |
| admin_audit_logs | 6 | 34ff5d2ef4e1f504c6a419b37f8f0264 |
| ammo_inventory | 15 | d700c44cff28691aabe35b8cbe33bb88 |
| ammo_inventory_logs | 109 | 82edc44b5b2d4ed5ec11915a841527ee |
| ammo_profiles | 16 | bde0a0d694046ab954471d0aa99d0baa |
| ammunition_batches | 2 | a2d73f7bdbc08abd29e363a0579fa2fa |
| app_admins | 2 | c33997f21eac6b1a83a1e60d5efa9ed5 |
| app_feature_flags | 2 | 613c6bde4cc553dceada47e346e37b03 |
| ballistic_click_table | 486 | bb9f0e5dac1f676cf04b4b09533c855c |
| ballistic_distance_table | 207 | aba13162f9ebc44116e0f9e793e0dfb5 |
| ballistic_profiles | 11 | 9487238971475d72651b92eecf407665 |
| ballistic_wind_table | 828 | 64cd672ee0aa47930f51e4ad57a2996e |
| billing_events | 1 | 6f557aee6747e0b035c6bcc222d52575 |
| click_table_rows | 204 | 54ff14dfaba62e01f6fc57f72d367d03 |
| click_tables | 13 | 96cf8c8ec2816eb3f2bafc4e0e5048a9 |
| competition_ai_summaries | 0 | d751713988987e9331980363e24189ce |
| competition_entries | 5 | d9452bcd5a61008fd310c49532fab4ec |
| competition_stage_images | 3 | 7e9466dc62416610afddc15e66b90b1f |
| competition_stage_logs | 0 | d751713988987e9331980363e24189ce |
| competition_stages | 8 | defba77329c5753f4ac539ac4dd8bd53 |
| competition_templates | 13 | 4fd2a2ecb3977db31ee992e409193d20 |
| competitions | 3 | 5519302b34ce0d7307deb3928beeaee2 |
| dfs_class_configs | 20 | 6696b57ddc2ed424c2b50d0cc6bf8dae |
| disciplines | 5 | 981f9216ac7a9214c6145cb2f3b2ce82 |
| field_clock_presets | 10 | 0fc3a855182dfee9e958f1653ccd4a79 |
| field_figure_categories | 4 | 8fc0fab2f08108884b0b20bdf184f862 |
| field_figures | 46 | c0dfad4a45e4cae6a9c3650f225720f2 |
| focus_points | 7 | 83facba908d3c573be486309aae4951d |
| licenses | 1 | de1b59726b6a4ac973741dbd985da783 |
| match_holds | 99 | e010d445d582c484613645f446a1345b |
| match_sessions | 40 | 28af711926c1fdc70e5e799f2dc2b278 |
| match_sub_hold_images | 2 | 5f1bc3299388749b24c6311a02e8a653 |
| match_sub_holds | 10 | 1d85833a5147c8ac075785a130ce25e6 |
| plans | 1 | 829407807cb76e18847ac5d42d37fbae |
| products | 1 | bd37691a13ebc80d44a9febdff276c3b |
| profiles | 11 | f24288a1e3a2e743e18733a00f5eb198 |
| rifles | 0 | d751713988987e9331980363e24189ce |
| scorecard_analysis_usage | 40 | 642dbaed15027154c8457e0304d4493b |
| scorecard_import_settings | 1 | a0128230c99714d70932235ee68a87b8 |
| scorecard_import_testers | 2 | 5a0982de4fe031ec05152370c2820059 |
| scorecard_imports | 11 | 9ce36e4e366b9c136bf014d30f01352f |
| scorecard_original_cleanup | 21 | 8d801cc9a4dee78bfe7956125643555b |
| scorecard_panel_candidates | 0 | d751713988987e9331980363e24189ce |
| scorecard_source_images | 29 | 682d429975dc88bce170ba2310952b78 |
| scorecard_source_observations | 29 | 1236456609a5d8783ba7b017bbf7f70b |
| shooter_classes | 20 | 517de94f339b6c94f28df8b15757909a |
| shot_logs | 3 | 0c42f058041e3f98d34d0750facc47b3 |
| stripe_customers | 1 | a12f281f7f6781dd3736a109acc0b6c7 |
| training_entries | 4 | 11f8f3d787b6fff5b29d0ac4128352b6 |
| training_entry_images | 0 | d751713988987e9331980363e24189ce |
| training_programs | 0 | d751713988987e9331980363e24189ce |
| training_series | 124 | 198596cdde0c43e0cbde04f0ba64fff6 |
| training_series_images | 0 | d751713988987e9331980363e24189ce |
| training_sessions | 40 | 4532922d86ee49c7d42ce3524fe5175a |
| training_shots | 280 | a94a0877a9b74b5be84beddd87cb3bd5 |
| user_active_setup | 11 | 3b621815f2b32d9e3429f44a188efeed |
| weapon_barrels | 18 | a21bc5d71e22de47c7532019d781f684 |
| weapon_shot_logs | 65 | 1e0e386181c62cbb4442ef319854197d |
| weapons | 16 | c6b79b4f0411300faefc412b5f11f852 |

Sum: 2906 rader i 51 tabeller med innhold, 7 tomme tabeller.

## 4. Kontroll av en lokal eksport

En lokal eksportfil fra `SAMLET-EKSPORT.sql` er komplett når hver tabell har samme radtall som `SAMLET-EKSPORT-KONTROLL.sql`
gir på samme tidspunkt. md5 kan bare sammenlignes direkte når cellen `data` er kopiert uendret (ett tegn forskjell gir
ny md5); radtall er derfor hovedkontrollen for selve eksportfilen.

## 5. Etter permanent migrering (05.12.2026, versjon 20261205195849)

Fersk grunnlinje rett før: alle 58 tabell-md5 identiske med §3.1 (2906 rader). Måling rett etter:

| Kontroll | Før | Etter |
| --- | ---: | ---: |
| Tabeller i public | 58 | 68 |
| Funksjoner i public | 42 | 64 (22 nye dfs_) |
| Policyer public / storage | 188 / 20 | 201 / 20 |
| Triggere | 19 | 20 |
| Tabeller med RLS av | 0 | 0 |
| Utvidelser | 6 | 6 (samme) |
| Skjema cron / net | 0 / 0 | 0 / 0 |
| Migreringsposter | 133 | 134 |
| Katalog-kontrollsum | `3e866e5ea948fd45709ebe8d34c8703b` | `3de77d826ab44c6cde1323175ca40a6b` |
| auth.users (antall / md5) | 11 / `729d1330…` | uendret |
| storage.objects (antall / md5) | 102 / `2acf4761…` | uendret |
| storage.buckets md5 | `a9a8a316…` | uendret |
| dfs_class_configs | 20 / `6696b57d…` | uendret |
| Data-md5 for alle 58 opprinnelige tabeller | §3.1 | identisk |

Formler brukt for Auth og Storage:
- Auth: `md5(string_agg(id::text,'|' ORDER BY id))` fra auth.users.
- Storage: `md5(string_agg(bucket_id||'/'||name||'/'||coalesce(metadata->>'size','')||'/'||coalesce(metadata->>'eTag',''),'|' ORDER BY bucket_id,name))`.
- Katalog: `md5(string_agg(relname||':'||relkind::text, ',' ORDER BY relname))` over pg_class i public.

Merknad: nøyaktig formel for policy- og funksjons-kontrollsummene i §2 kunne ikke gjenskapes. De er ikke brukt i
etterkontrollen; antall, katalogsum og rettighetsoppslag dekker samme kontroll.

Nye DFS-tabeller etter migrering: dfs_integration_settings 1 rad (alt av, 6 t, 100/24 t, 25/kjøring, 5000 ms,
maks 3 alvorlige feil, ingen lås/pause/blokkering); øvrige 9 tabeller 0 rader; dfs_request_log 0 (ingen DFS-forespørsler).
