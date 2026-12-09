# P3-A.5 – Distribusjonsavvik 2026-12-06 (Bolt DEV)

Status: akseptert av prosjekteier som dokumentert avvik. Aksept gjelder ikke funksjonell godkjenning
eller identitet med tidligere distribuerte versjoner. Ingen rollback. Distribusjonsloggen ligger i
`rollback-p3a42/ROLLBACK.md` og er uendret.

## 1. Hva skjedde

- Planlagt: distribusjon av kun `dfs-sync`.
- Faktisk: distribusjonsverktøyet distribuerte 8 funksjoner med uendret lokal kildekode:
  admin-delete-user, create-checkout-session, create-customer-portal-session, dfs-sync,
  generate-competition-summary, scorecard-analyze, start-trial, stripe-webhook.
- Ikke berørt: update-shot-count (har ingen lokal kildemappe).

## 2. Årsak

Verktøyet velger selv hvilke funksjoner som distribueres, ved å sammenligne lokal kildekode med sin
egen distribusjonsoversikt i prosjektet. Før distribusjonen inneholdt oversikten kun dfs-sync (de
øvrige var distribuert tidligere utenom denne oversikten). De sju andre ble derfor oppfattet som nye
og distribuert sammen med dfs-sync. Verktøyet har ingen mulighet til å velge enkeltfunksjoner.
Oversikten inneholder nå alle 8, så tilsvarende vil ikke skje i DEV så lenge lokal kode er uendret.

## 3. Begrensning i sammenligning

Tidligere distribuerte serverversjoner er ikke tilgjengelige for nedlasting eller innsyn. Det er derfor
ikke mulig å bekrefte byte for byte at de redistribuerte versjonene er identiske med det som kjørte før.
Det eneste som kan bekreftes er at det som nå kjører er bygget fra dagens lokale kildekode, og at
innloggingskrav (verify_jwt) er uendret: stripe-webhook og dfs-sync uten, øvrige med.

## 4. Tiltak før fremtidig PROD-release

1. Før distribusjon: list opp alle funksjoner som verktøyet vil anse som endret, ved å sammenligne
   lokal kildekode mot distribusjonsoversikten. Distribuer ikke hvis listen inneholder mer enn det
   som er godkjent.
2. PROD skal ha egen, komplett distribusjonsoversikt som er etablert og kontrollert før første
   release, slik at ingen funksjon oppfattes som ny ved en feil.
3. Kontrollsummer (SHA-256) for alle funksjonsfiler registreres før og etter hver distribusjon og
   arkiveres sammen med releasen, slik at fremtidige versjoner kan sammenlignes byte for byte.
4. Distribusjon til PROD gjøres funksjon for funksjon med en metode som støtter enkeltfunksjoner,
   eller med alle øvrige funksjoner bevisst låst/uendret og kontrollert.
5. Etter distribusjon: kontroller at alle funksjoner er aktive og at innloggingskrav er uendret.

## 5. Skrivebeskyttet kontroll av de sju redistribuerte funksjonene

Gjennomgått kildekode og tilgjengelig distribusjonsmetadata. Ingen kall utført, ingen kode endret.

| Funksjon | Sikkerhetsmekanismer funnet i koden | Merknad |
|---|---|---|
| admin-delete-user | Innlogging kreves, admin-sjekk på server, kan ikke slette seg selv, kan ikke slette siste admin, bekreftelsestekst `SLETT <e-post>` kreves, revisjonslogg før og etter, generisk feilmelding | Slettelisten dekker ikke DFS- og importtabeller; disse avhenger av databasens automatiske sletting ved brukersletting. Uendret fra før, ikke ny feil. |
| create-checkout-session | Innlogging kreves, returadresse kun fra godkjent liste (standard kun DEV-adressen), Stripe-kunde knyttes til innlogget bruker, generisk feilmelding | Liste over godkjente returadresser er ikke satt som hemmelighet; derfor gjelder kun DEV-adressen. Må settes før PROD. |
| create-customer-portal-session | Som over; portal kun for egen kunde | Returadresse-koden er byte-identisk mellom de to betalingsfunksjonene. |
| generate-competition-summary | Innlogging kreves, data hentes kun for egen bruker, døgngrense per bruker (standard 20, kan settes 1–200), generisk feilmelding | Bruker Claude-modell `claude-3-5-sonnet-20241022`; faller tilbake til ikke-AI-oppsummering hvis nøkkel mangler. |
| start-trial | Innlogging kreves, oppretter aldri ny prøveperiode når lisens finnes, 90 dager, hendelseslogg | – |
| stripe-webhook | Stripe-signatur kontrolleres, avviser kall når Stripe-nøkler mangler, uten innloggingskrav (påkrevd for Stripe) | Ingen sperre mot at samme Stripe-hendelse behandles to ganger: lisensen blir lik, men hendelsesloggen kan få dobbel rad. Uendret fra før. Feilmelding ved ugyldig signatur returnerer teknisk tekst. |
| scorecard-analyze | Se eget avsnitt | – |

### scorecard-analyze (AI-Resultatimport)

- AI-tjeneste: OpenAI, lagring hos leverandør slått av, ingen automatiske nye forsøk, tidsgrense 120 s.
- AI-modell: vanlige brukere kan ikke velge modell; serveren bruker standardmodell `gpt-6.1-terra`
  (egen modellinnstilling er ikke satt). Modellen må finnes i serverens godkjente prisliste, ellers avvises kallet.
  Admin-laben kan kun velge modeller fra samme godkjente liste.
- Promptversjon: vanlige brukere kan ikke velge; v3 brukes når appen sender resultatkontrakt 3, ellers v2
  for eldre publiserte versjoner. Admin-laben kan velge v1, v2 eller v3 (standard v1).
- AI-kontrakter: v1, v2 og v3, alle med streng struktur (ingen ekstra felter). v3 dekker gravlapp,
  monitor og livevisning med paneler, delresultater og originale skuddnummer. v4 finnes ikke i serveren.
- Bildebehandling: kun JPEG, PNG og WEBP; maks 8 MB; filinnhold kontrolleres mot oppgitt format;
  størrelsen begrenses også mens forespørselen leses. Bilder og AI-svar lagres eller logges ikke av funksjonen.
- Kvotebegrensninger: reserveres i databasen før hvert AI-kall: per bruker 20 per døgn (standard),
  samlet 60 per døgn (standard, egen innstilling satt), samlet estimert kostnad 5 USD per døgn (standard).
- Tilgangskontroll: innlogging kreves; vanlig import krever at funksjonsbryteren er på og at brukeren
  er på testerlisten (begge på i DEV); admin-laben krever admin og egen serverbryter.

### Distribusjonsmetadata

Alle 9 funksjoner ACTIVE. Innloggingskrav: kun stripe-webhook og dfs-sync uten, øvrige med – uendret.

## 6. Gjenoppretting av bakgrunnssynk

- 14:23:00 UTC: bakgrunnssynk slått på igjen etter eiers godkjenning. Hovedbryter, pause, blokkering,
  budsjett, cron-job.org og scheduler-hemmelighet uendret. Ingen lås, ingen kjørende jobb før endring.
- 14:25:22 UTC: første ordinære heartbeat: `not_due` (neste planlagte synk ca. 15:25 UTC), ingen jobb.
  Serveren vurderer «ikke forfalt» før samtykkesjekken; `no_active_beta_users` vil derfor først vises
  ved første forfalte heartbeat. Samtykkeregelen gir da 0 brukere (0 lagrede preferanser).
- Etterkontroll 14:26 UTC: 5 jobber (ingen nye), 0 kjørende, 62 DFS-forespørsler (ingen nye),
  2 påmeldinger, 2 bekreftelser, 2 endringsvarsler (ingen nye), 0 preferanser, 0 duplikater.

### Konklusjon

Alle tidligere implementerte sikkerhetsmekanismer finnes i dagens kildekode. Ingen blokkerende
sikkerhetsproblemer. Merknadene i tabellen er eksisterende forhold, ikke følger av redistribusjonen.
