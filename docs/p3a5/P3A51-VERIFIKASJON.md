# P3-A.5.1 – Verifikasjon av distribusjonsavvik og kontrollert reaktivering (Bolt DEV)

Kun ikke-destruktive kontroller. Ingen kodeendringer, migreringer, distribusjoner, AI-kall,
Stripe-operasjoner, brukersletting eller prøveperioder. PROD ikke berørt.

## A. Kontroll av de sju redistribuerte funksjonene

| Kontrollpunkt | Resultat | Grunnlag |
|---|---|---|
| Kildekode mot siste godkjente Git-versjon | NOT VERIFIED | Prosjektet er ikke et Git-repo i Bolt, og Git er ikke tilgjengelig her. Ingen Git-sammenligning mulig. |
| Identitet med tidligere distribuerte versjoner | NOT VERIFIED | Tidligere serverversjoner kan ikke hentes. Gjenværende usikkerhet. |
| Distribusjonsmetadata | PASS (begrenset) | Alle 9 funksjoner ACTIVE; innloggingskrav uendret (kun stripe-webhook og dfs-sync uten). Versjonshistorikk og tidspunkt per funksjon er ikke tilgjengelig. |
| Autentisering og autorisasjon | PASS | Kodegjennomgang, se `DISTRIBUSJONSAVVIK.md` §5. |
| Hemmeligheter (kun navn) | PASS med merknad | Alle hemmeligheter funksjonene krever finnes. Ikke satt, med trygg standard: godkjente returadresser (kun DEV), egen brukermodell, brukerkvote og kostnadstak for AI. |
| Importerte avhengigheter | NOT VERIFIED | admin-delete-user og scorecard-analyze bruker låst versjon (2.57.4). Fem funksjoner bruker åpne versjonsområder (`supabase-js@2`, `stripe@14`), så redistribusjonen kan ha hentet nyere underversjoner enn før. Kan ikke bekreftes. |
| Logger / nye feil etter distribusjon | NOT VERIFIED (ingen tegn på feil) | Funksjonslogger er ikke tilgjengelige med verktøyene her. Databasen viser ingen aktivitet etter 14:10 UTC: 0 nye betalingshendelser, lisensendringer, admin-revisjonslogger, AI-oppsummeringer eller AI-kvoterader. Funksjonene er altså ikke brukt etter distribusjonen. |
| Stripe-signaturverifisering | PASS | Signatur kreves og kontrolleres med Stripes eget verktøy mot webhook-hemmeligheten; mangler hemmelighet eller signatur avvises kallet. |
| Abonnements- og betalingslogikk uendret | NOT VERIFIED | Dagens kode er gjennomgått og fremstår som konsistent, men kan ikke sammenlignes med tidligere kjørende versjon. Ingen funksjonell test i Stripe testmodus utført i denne fasen. |

Kontrollsummer (SHA-256) for dagens lokale funksjonsfiler, registrert 2026-12-06 ca. 14:45 UTC som
referanse for fremtidige sammenligninger:

```
ea679c6b330076edc110b2f1c7ea9606d630f855ac8158fcce6e224be1aaab5a  admin-delete-user/index.ts
a3c100a9894ca8ceb3103ea43e41f8bfdb1bbfa4250c2ea65558e8a25d09a648  create-checkout-session/index.ts
ecb8e61bfe31e0f84a4efe57cb8f1c97a4ac2e3c5ad19342b1ac90696b5ce39b  create-checkout-session/return-origin.ts
c41247c364ad96f864f81cf331ee7b182731d34db0974c04127222681d823bd6  create-customer-portal-session/index.ts
ecb8e61bfe31e0f84a4efe57cb8f1c97a4ac2e3c5ad19342b1ac90696b5ce39b  create-customer-portal-session/return-origin.ts
ec7fbe30898589a1d44616eb4f5c4f838a334187915e02fb4c6a2d4d501ef2e5  dfs-sync/core.js
af1ee3f13771cea416f7605976913dca917967d2d956edfb7605ba4112f9a74d  dfs-sync/index.ts
804d45173210f32599946ab6becfc08f9d43f0d0e20e088942b4e39459937a57  dfs-sync/store.ts
baecea02ed6f05d0dacc43e3835f91a10eaccfc5ea698724012735470131d2a8  generate-competition-summary/index.ts
4b769cc43ed8200f7fb4a362c9aa9b0c6c7c880c9eb75070261393f8c7e2fba9  scorecard-analyze/handler.ts
3b86f2c6b067b3b516163fc2d770d9d25000e63f8b6acfe532924c3549ee11b5  scorecard-analyze/index.ts
e43e9df8024c6f3e92ec46d82b48f817a4a57571511a652134e01d6c7d0b7325  start-trial/index.ts
875bf542ec0e63f239d2e797a8fcd4f406ba737fda71953da1e10378d3dbd6bc  stripe-webhook/index.ts
```

## B. Bakgrunnssynk – forløp og avvik

Bakgrunnssynk var allerede på fra 14:23 UTC (godkjent i P3-A.5). Ingen innstillinger ble endret før avviket.

- Før (14:38 UTC): 5 jobber, 0 kjørende, ingen lås, 62 DFS-forespørsler, 2 påmeldinger, 2 bekreftelser,
  2 endringsvarsler, 0 brukerpreferanser, 0 duplikater.
- 15:30:42 UTC: første forfalte heartbeat ga `no_active_beta_users`, uten jobb og uten DFS-trafikk. Det
  samme gjaldt alle heartbeats frem til 20:55. Samtykkesperren virket som forventet.
- 20:58:17 UTC: én aktivert betabruker lagret selv innstillinger med automatisk søk på fra betasiden i
  appen. Serveren leser bare disse innstillingene og skriver dem aldri.
- 21:00:55 UTC: heartbeat `run_due`, og en planlagt jobb startet. Den ble fullført på cirka 1,5 min med
  17 DFS-forespørsler (1 kalender og 16 påmeldingslister, alle OK), 10 arrangementer, 2 egne påmeldinger
  funnet og 0 endret, 0 feil.
- Etter (21:52 UTC): 6 jobber (+1), 79 forespørsler (+17), 2 påmeldinger, 2 bekreftelser og 2 endringsvarsler
  (alle uendret), 1 brukerpreferanse (+1, lagret av brukeren selv), 0 duplikater.
- Avvik fra forventet resultat: en ny jobb og nye DFS-forespørsler. Systemet oppførte seg i tråd med
  samtykkeregelen, men resultatet avvek fra det som var forventet. Derfor ble bakgrunnssynken slått av
  21:52:23 UTC, og arbeidet ble stoppet.
- Brukerpreferansen er ikke endret eller fjernet. Hovedbryter og øvrige innstillinger er uendret.

### Godkjenning (P3-A.5.2)

Eieren har bekreftet at det var eieren selv som slo på automatisk søk kl. 20:58 UTC, under en demonstrasjon
for en tester. Synken kl. 21:00 UTC var dermed forventet og autorisert.

| Kontroll | Status |
|---|---|
| Samtykkelogikk (ingen synk uten samtykke, synk etter samtykke) | PASS |
| 17 vellykkede DFS-forespørsler | PASS |
| Eksisterende påmeldinger korrekt gjenkjent | PASS |
| Ingen duplikater | PASS |
| Ingen unødvendige endringsvarsler | PASS |

Distribusjonsavviket og de gjenstående tekniske usikkerhetene i del A er fortsatt åpne.

### Kontrollert reaktivering (P3-A.5.2)

- Før (21:59 UTC): bakgrunnssynk av, hovedbryter på, ingen pause eller blokkering, ingen lås, 0 kjørende
  jobber, 6 jobber, 79 DFS-forespørsler (49 siste 24 t av 100 tillatt), 2 påmeldinger, 2 bekreftelser,
  2 endringsvarsler, 1 brukerpreferanse (automatisk søk på, uendret siden 20:58), 0 duplikater.
  Intervall 6 t, maks 25 per kjøring, minst 5 s mellom forespørsler.
- 22:01:24 UTC: kun bakgrunnssynk slått på. Alt annet uendret.
- Første heartbeat 22:05:21 UTC: `not_due` (forrige kjøring 21:00, intervall 6 t). Etter: 6 jobber, 0 kjørende,
  79 forespørsler, 2 påmeldinger, 2 endringsvarsler, brukerpreferanse uendret. Neste planlagte kjøring
  tidligst ca. 03:00 UTC, og bare for brukeren med samtykke.
- Fra nå er DFS-forespørsler fra brukere med eksplisitt samtykke forventet og ikke et avvik i seg selv.
  Stoppkriterier: synk uten samtykke, duplikater, feilaktige endringsvarsler, overskredet budsjett,
  uautoriserte endringer i brukerpreferanser eller andre uventede feil.

## C. Hvorfor verktøyet ikke kunne begrense distribusjonen

- Bolt-verktøyet tar ikke imot funksjonsnavn. Det distribuerer alle funksjoner det selv anser som
  endret, basert på en intern oversikt med egne kontrollsummer.
- Oversikten inneholdt bare dfs-sync, så de sju andre ble ansett som nye.
- Verktøyets kontrollsummer kan ikke gjenskapes lokalt. Ren SHA-256 av filene gir andre verdier, så
  metoden er intern. Det betyr at vi ikke kan forutsi på forhånd hvilke funksjoner verktøyet vil distribuere.
- Konklusjon: verktøyet er ikke deterministisk for enkeltfunksjoner og skal ikke brukes til PROD.

### Anbefalt deterministisk metode (ikke testet, skal ikke testes mot PROD)

1. Distribuer én navngitt funksjon med Supabase sitt kommandolinjeverktøy fra en kontrollert maskin
   eller CI-jobb: `supabase functions deploy <slug> --project-ref <prosjekt>`. Dette distribuerer kun
   den navngitte funksjonen. Alternativt Supabase Management API sin distribusjon per funksjon.
   Begge må prøves i en separat DEV/staging først.
2. Lås alle avhengighetsversjoner (f.eks. `npm:stripe@14.x.y`) før PROD, så en redistribusjon ikke
   henter nye underversjoner.
3. Registrer SHA-256 av funksjonsfilene før og etter, og arkiver sammen med releasen.
4. Etter distribusjon: list funksjonene og kontroller at kun den godkjente har ny versjon, at alle er
   ACTIVE og at innloggingskrav er uendret.
5. Stopp releasen hvis noe annet enn den godkjente funksjonen er endret.
