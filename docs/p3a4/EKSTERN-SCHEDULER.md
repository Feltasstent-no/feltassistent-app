# P3-A.4.2 – Ekstern scheduler for DFS Beta (oppsettsveiledning)

Status: **Ikke aktivert.** Ingen konto er opprettet, ingen hemmelighet er satt og ingen scheduler sender kall.
Alle verdier under er plassholdere. Aktiveres først etter godkjent migrering (se MIGRERINGSPLAN.md, «Aktivering»).

## 1. Arkitektur

```
Ekstern scheduler ──(hvert 5. min, HTTPS POST + hemmelighet)──► serverfunksjonen dfs-sync
                                                                 │ 1. sjekk hemmelighet (før databasekontakt)
                                                                 │ 2. dfs_scheduler_heartbeat(): rydd + logg + fakta
                                                                 │ 3. bestem: idle eller kjør (due / continuation)
                                                                 └► DFS kun når en synk er forfalt
```

- **Heartbeat ≠ DFS-forespørsel.** De fleste heartbeats ender som `idle` med `dfsRequests: 0`.
- Ingen pg_cron, ingen pg_net, ingen tick-funksjon og ingen hemmelighet i databasen.
- Beslutningsrekkefølge: hovedbryter → bakgrunnsbryter → auto-pause → blokkering (Retry-After) → aktive
  beta-brukere med automatisk synk → aktiv lås → døgnbudsjett → fortsettelse av delvis jobb → forfalt (standard 6 t).
- Fartsgrenser håndheves i databasen for alle kjøringer samlet: 1 jobb om gangen (lås), minst 5 s mellom
  forespørsler, maks 100 forespørsler per rullerende 24 t, stopp ved 403/429 med respekt for Retry-After,
  auto-pause etter gjentatte alvorlige feil, global «Stopp alt».

## 2. Kallet

| Felt | Verdi |
| --- | --- |
| Metode | `POST` |
| Adresse | `https://<PROJECT_REF>.supabase.co/functions/v1/dfs-sync` |
| Header 1 | `x-dfs-scheduler-secret: <DFS_SCHEDULER_SECRET>` |
| Header 2 | `Content-Type: application/json` |
| Body | `{"trigger":"scheduled"}` |
| Intervall | hvert 5. minutt (`*/5 * * * *`) |
| HTTP-timeout hos scheduleren | 30 s (se avsnitt 5 – trygt selv om funksjonen kjører opptil 120 s) |
| Authorization / apikey | **Ikke** nødvendig og skal **ikke** sendes (funksjonen har `verify_jwt = false` og egen kontroll). |

`<PROJECT_REF>` er prosjekt-ID-en til Bolt DEV-databasen. Den oppgis av Bolt-assistenten ved aktivering.

## 3. Hemmeligheten `DFS_SCHEDULER_SECRET`

- Lagres **kun** som hemmelighet (miljøvariabel) for serverfunksjonen og hos scheduleren. Aldri i databasen,
  koden, prosjektfilene, chatten eller admin-monitoren.
- Krav (håndheves av funksjonen): minst 32 tegn, og den kan **ikke** være lik service_role- eller anon-nøkkelen.
  Er kravet ikke oppfylt, eller variabelen mangler, svarer funksjonen 503 på alle heartbeats (sikker standard).
- Lag den tilfeldig, f.eks. 48 tegn fra en passordgenerator (bokstaver og tall, ingen mellomrom).
- Sammenligningen skjer i konstant tid (SHA-256 av begge sider), før databasen kontaktes.

### Rotasjon

1. Lag ny verdi.
2. Sett ny `DFS_SCHEDULER_SECRET` på serverfunksjonen. Fra dette øyeblikket er den gamle ugyldig (403).
3. Oppdater headeren hos scheduleren umiddelbart. Heartbeats i mellomtiden får 403 – ufarlig, ingen DFS-trafikk.
4. Bekreft i admin-monitoren at «Siste heartbeat» oppdateres igjen.

Roter ved mistanke om lekkasje, ved bytte av scheduler-leverandør og ellers jevnlig (f.eks. hver 6. måned).

## 4. Forventede svar

| HTTP | Betydning | Body (eksempel) | Handling |
| --- | --- | --- | --- |
| 200 | Heartbeat mottatt, ingenting forfalt | `{"status":"idle","reason":"not_due","dfsRequests":0,"nextSyncAt":"…"}` | Ingen |
| 200 | Andre idle-grunner | `reason`: `integration_disabled`, `background_disabled`, `auto_paused`, `blocked_retry_after`, `no_active_beta_users`, `locked`, `budget_exhausted` | Ingen (`locked` = en jobb kjører allerede) |
| 200 | Synk kjørt | `{"status":"completed"/"partial","mode":"due"/"continuation","dfsRequests":N,"jobId":"…"}` | Ingen; `partial` fortsetter ved neste heartbeat |
| 200 | Jobb hoppet over pga. lås | `{"status":"skipped","stopReason":"locked"}` | Ingen |
| 400 | Feil body/trigger | `{"error":"Ugyldig trigger"}` | Rett body til `{"trigger":"scheduled"}` |
| 401 | Header mangler | `{"error":"Ingen autorisasjon"}` | Legg til `x-dfs-scheduler-secret` |
| 403 | Feil hemmelighet | `{"error":"Ingen tilgang"}` | Kontroller/roter hemmeligheten |
| 405 | Feil metode | `{"error":"Kun POST"}` | Bruk POST |
| 500 | Intern feil i jobben | `{"error":"Synk feilet","jobId":"…"}` | Se jobblisten i admin-monitoren |
| 503 | Hemmelighet ikke konfigurert/ugyldig oppsett | `{"error":"Scheduler er ikke konfigurert"}` | Sett gyldig `DFS_SCHEDULER_SECRET` |
| 503 | Database utilgjengelig / migrering ikke kjørt | `{"status":"unavailable","dfsRequests":0}` | Ingen DFS-trafikk; sjekk databasen |
| 504 / timeout | Scheduleren ga opp å vente | – | Ufarlig, se avsnitt 5 |

## 5. HTTP-timeout når funksjonen kan kjøre i opptil 120 s

Funksjonen stopper selv etter 120 s (`MAX_RUN_MS`), under plattformens grense (150 s veggklokke på gratisplan,
400 s på betalt; hvilken plan Bolt DEV bruker er en antakelse, derfor planlegges det med 150 s). Mange eksterne
schedulere har kortere timeout (cron-job.org: inntil 30 s). Konsekvensen er analysert for tre utfall:

| Utfall | Hva skjer | Tap av fremdrift? | Parallell jobb? | Ekstra DFS-trafikk? |
| --- | --- | --- | --- | --- |
| A. Scheduleren bryter forbindelsen etter 30 s, funksjonen kjører videre | Jobben fullfører eller stopper selv ved 120 s; status lagres. Scheduleren logger «timeout». | Nei – hver observasjon lagres straks | Nei – låsen (300 s, forlenges til minst nå + 120 s per forespørsel) holdes av jobben; nye heartbeats får `locked` | Nei – heartbeats som får `locked` gjør 0 forespørsler |
| B. Plattformen avslutter funksjonen når forbindelsen brytes (ikke dokumentert, behandlet som mulig) | Jobben blir stående som `running` uten å frigi låsen | Nei – lagret arbeid beholdes; dager som er ferdige hoppes over | Nei – låsen utløper av seg selv (≤ 300 s); før det får alle heartbeats `locked` | Nei |
| C. Funksjonen krasjer / når veggklokkegrensen | Som B | Nei | Nei | Nei |

Etter B/C: neste heartbeat etter 15 minutter markerer jobben som `failed / abandoned` (bare hvis den ikke lenger
holder en aktiv lås). `abandoned` er en fortsettbar stoppgrunn, så heartbeaten deretter starter en
`continuation` med `resumeSince = last_cycle_started_at`: dager som allerede er sjekket i samme syklus hentes
**ikke** på nytt. Forespørsler som ble reservert før avbruddet telles i døgnbudsjettet (konservativt – budsjettet
kan aldri overskrides av en avbrutt jobb).

Verifisert: logikktester mot simulert database (`p3a42-scheduler.test.ts`, ikke ekte database) for timeout,
uventet avbrudd og utløpt lås på tvers av separate serverkall; ekte databaseøvelse med tilbakerulling (RUN3, F-delen)
for lås, overtakelse etter utløp, forlatt-markering, at låseier ikke markeres som forlatt, budsjett på tvers av
jobber og at gammel jobb ikke kan frigi eller bruke ny jobbs lås. Utfall B er ikke testet live (ingen distribusjon).

**Konklusjon:** en scheduler-timeout på 30 s er trygg. Den gir bare en «feilet»-logglinje hos scheduleren for de
få heartbeats som faktisk starter en synk (normalt én per 6. time, pluss eventuelle fortsettelser). «Fire-and-forget»
eller timeout ≥ 130 s er **ikke** nødvendig.

## 6. Oppsett i cron-job.org (mulig løsning, ikke opprettet)

cron-job.org er en gratis, frivillig drevet tjeneste. Pris, oppetid, grenser og sikkerhet hos leverandøren er
**ikke verifisert** i denne fasen og må kontrolleres av prosjekteier. Tredjeparten lagrer hemmeligheten og ser
adressen. Feltnavnene under kan avvike litt i deres grensesnitt.

1. Opprett konto på cron-job.org (prosjekteier, egen e-post, sterkt passord og tofaktor hvis tilgjengelig).
2. **Create cronjob**.
3. **Title:** `DFS Beta heartbeat (DEV)`.
4. **URL:** `https://<PROJECT_REF>.supabase.co/functions/v1/dfs-sync`.
5. **Execution schedule:** hvert 5. minutt (`Every 5 minutes` / egendefinert `*/5 * * * *`).
6. Fanen **Advanced**:
   - **Request method:** `POST`
   - **Headers:** `x-dfs-scheduler-secret` = `<DFS_SCHEDULER_SECRET>` og `Content-Type` = `application/json`
   - **Request body:** `{"trigger":"scheduled"}`
   - **Timeout:** høyeste tilgjengelige verdi (normalt 30 s). Kortere er også trygt (avsnitt 5).
   - **Treat redirects as success:** av (ingen omdirigering forventes).
7. **Notifications:** varsel ved feil – helst først etter flere påfølgende feil, slik at enkeltstående timeouts
   under en synk ikke gir støy.
8. Hvis tjenesten har automatisk deaktivering etter mange påfølgende feil: en synk med fortsettelser gir normalt
   bare noen få timeouts på rad (budsjettet er maks ca. 25 forespørsler per kjøring, 100 per døgn), så det skal ikke
   utløses. Kontroller likevel i monitoren at heartbeats fortsetter.
9. Lagre som **deaktivert** først. Aktiver bare etter steg 8 i aktiveringsprosedyren (MIGRERINGSPLAN.md).
10. Bruk **Test run / Execute now** én gang med integrasjonen AV: forventet svar 200 `integration_disabled` (eller
    `background_disabled`) og `dfsRequests: 0`.

Andre alternativer (samme kall, samme krav): GitHub Actions schedule (krever GitHub-tilgang – ikke godkjent nå),
Azure Functions Timer Trigger (krever Azure-konto), andre cron-tjenester med støtte for POST, egne headere og body.

## 7. Overvåking

Admin → DFS Beta-monitoren viser (uten hemmeligheten):
- Siste heartbeat (tidspunkt og beslutning) og antall heartbeats siste 24 t (forventet ca. 288).
- Neste planlagte synk, siste synk, forespørsler og gjenværende budsjett siste 24 t, låsstatus, pause og blokkering.
- Varsel hvis ingen heartbeat er mottatt på 15 minutter (scheduleren er stoppet eller får feil).

## 8. Stoppe

Velg nivå etter behov – alle er umiddelbare og uten datatap:
1. **Midlertidig:** admin slår av «Bakgrunnssynk». Heartbeats fortsetter, men svarer `background_disabled`, 0 forespørsler.
2. **Alt av:** admin → «Stopp alt» (`dfs_admin_stop_all`): integrasjon og bakgrunn av, lås frigis.
3. **Stopp scheduleren:** deaktiver eller slett jobben hos cron-job.org.
4. **Gjør hemmeligheten ugyldig:** fjern `DFS_SCHEDULER_SECRET` fra serverfunksjonen → alle heartbeats får 503.

Ved full tilbakerulling av migreringen: stopp scheduleren (3) før rollback-skriptet kjøres.
