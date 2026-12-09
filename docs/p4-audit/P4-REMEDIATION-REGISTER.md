# P4 – Samlet utbedringsregister (remediation register)

Kilde: P4-A.1 teknisk audit (godkjent), P4-B.0.0 personvernkontroll. Opprettet 2026-12-07.
Klassifisering: **NO-GO** for produksjon. Feature Freeze gjelder.

**Regler for registeret:**
- Ingen rad skal fjernes.
- Status kan bare settes til **Lukket** når akseptansekriteriet er verifisert med metoden som er oppgitt, og bevis (testrapport, skjermbilde eller utdrag) er lagt ved i fasens rapport.
- Lovlige statuser: Åpen, Under arbeid, Klar for verifikasjon, Lukket, Akseptert risiko. Akseptert risiko krever skriftlig godkjenning fra eier.

Forkortelser:
- **Fase:**
  - B.0 = sikker grunnmur.
  - B.1 = personvern.
  - B.2 = Stripe.
  - B.3 = rettigheter og sletting.
  - B.4 = stabilitet.
  - B.5 = drift.
  - B.6 = kvalitet.
  - C = production readiness.
- **DB** = databaseendring.
- **Srv** = serverdistribusjon (Edge Function).
- **RB** = rollback-behov:
  - L = lavt (kun kode, reverseres via tag);
  - M = middels (additiv DB eller hemmelighet);
  - H = høyt (data, betaling eller tilgang; krever testet tilbakeføringsplan).
- **Blokker:**
  - JA = produksjonsblokker.
  - JA* = del av en sammenslått blokker.
  - BET = betinget blokker.

---

## 1. Avstemming av tall

| Kontroll | Forventet | Funnet i registeret | OK |
|---|---|---|---|
| Graderte funn | 76 | 76 (rad 1–76 under) | Ja |
| HIGH | 17 | 17 | Ja |
| MEDIUM | 35 | 35 | Ja |
| LOW | 24 | 24 | Ja |
| NOT VERIFIED-områder (ugradert) | 2 | 2: FE-08, FE-09 | Ja |
| Produksjonsblokkere | 27 | 27 blokkerenheter (se kap. 3) | Ja |

Merknader:
- **ID-er i auditen:** 79. **DB-06** er kun en kryssreferanse til PAY-03, PAY-04 og DFS-06. Den er ikke et eget funn og telles ikke, men er tatt med nederst for sporbarhet.
- **Status-begrep kontra gradering:** Enkelte graderte funn har status NOT VERIFIED i auditen (PAY-11, PAY-13, DB-03, DB-04, SEC-07, DFS-09). De er gradert og telles blant de 76. «De to ikke-verifiserte områdene» er FE-08 og FE-09, som ikke er gradert.
- **Blokkere:** De 27 er blokkerenheter.
  - Par som er slått sammen teller én: EF-01/REL-06 (med EF-07 inkludert) og EF-05/REL-03.
  - PAY-06 er med som betinget blokker.
  - Antall ID-er med blokkerflagg er derfor 30: de 27 enhetene + REL-06, REL-03 og EF-07.
- **Rettelse av tidligere oppsummering:** De 27 forutsetter at PAY-06 er med. Uten PAY-06 er tallet 26.
- **Ny informasjon fra P4-B.0.0:** Tre kontrollpunkter er lagt til (NV-B00-1..3), og tre UX-unntak (UX-01..03). Disse ligger utenfor de 76 og endrer ikke tellingen.

---

## 2. Register – 76 graderte funn

### 2.1 Personvern (PRIV)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | PRIV-01 | Offentlige bildebøtter (anonym lesing påvist i B.0.0) | HIGH | JA | B.1 | REL-01, B.0-baseline | Bøttene monitor-photos/target-images/avatars, HoldImageUpload, match-service, CompetitionSummary, training-session-service, TrainingDetail, deletion-service, upload-queue | Anonym henting av kjent adresse gir 400/401; eier ser egne bilder via tidsbegrenset adresse; størrelse- og typegrense satt | Anonym forespørsel (statuskode), manuell test som eier og som annen bruker, regresjonstest av bildevisning | JA | NEI | M | Åpen – re-verifisert P4-B.0: monitor-photos fortsatt anonymt lesbar (3 objekter, eiers egne bilder). Skadebegrensning foreslått, avventer godkjenning (DB + kode) |
| 2 | PRIV-02 | Arbeidsfiler med tredjeparters navn i publisert bygg | HIGH | JA | B.0.0/B.1 | NV-B00-1/2 | public/ (3 startlister, 11 PDF, 5 PNG) | Bygget inneholder kun app-ressurser (ikoner, logo, lyd, manifest, favicon); CI stopper nye filer av typen html/txt/pdf i public/ | Liste over byggefiler mot godkjent liste, CI-sjekk, HEAD mot publisert adresse gir 404 | NEI | NEI | L | Klar for verifikasjon – arbeidsfiler flyttet til ikke-versjonert område, nytt DEV-bygg rent (26 filer, 0 funn), CI-sjekk klar. Gjenstår: ny publisering av DEV (ikke godkjent) og NV-B00-1 (PROD) |
| 3 | PRIV-03 | Ingen personvernerklæring, selvbetjent sletting eller eksport | HIGH | JA | B.3 | PRIV-04, PAY-07, PRIV-07 | Ny side, ny serverfunksjon, profilside | Erklæring tilgjengelig uten innlogging; bruker kan slette konto (alt fjernes) og laste ned egne data som JSON | E2E-test med testbruker, databasekontroll etter sletting, gjennomlesning av erklæring | Muligens | JA | H | Åpen |
| 4 | PRIV-04 | Admin-sletting ufullstendig | HIGH | JA | B.3 | PAY-07, EF-01 | admin-delete-user, ny DB-funksjon | Etter sletting: 0 rader og 0 filer knyttet til brukeren, Stripe-abonnement avsluttet, feil gir feilstatus | Automatisk test mot testbruker med data i alle tabeller og bøtter, tellespørring | JA | JA | H | Åpen |
| 5 | PRIV-05 | EXIF/GPS beholdes og sendes til AI | MEDIUM | NEI | B.1 (beslutning) | Produktbeslutning («originaler endres aldri») | import-service, collection-service, image-compression | Beslutning dokumentert; ved fjerning: opplastet fil uten GPS-felter | Test med bilde som har GPS-data | NEI | NEI | L | Åpen – bekreftet i OPT-IMG-01: originaler lagres og sendes uendret; monitor- og treningsbilder mister metadata ved komprimering |
| 6 | PRIV-06 | Google Fonts fra Google | MEDIUM | NEI (anbefalt) | B.1 | – | index.html, font-filer | Ingen forespørsler til Google-domener ved lasting | Nettverkslogg i nettleser | NEI | NEI | L | Åpen |
| 7 | PRIV-07 | Ingen oversikt over databehandlere | MEDIUM | JA | B.3 | – | Dokumentasjon | Oversikt over alle 8 tredjeparter med formål, data, land og avtale | Dokumentgjennomgang | NEI | NEI | L | Åpen |
| 8 | PRIV-08 | Lokal lagring tømmes ikke ved utlogging | LOW | NEI | B.1 | – | AuthContext, profilcache, offline-kø | Etter utlogging finnes ingen profildata i lokal lagring (ulagret kø håndteres bevisst) | Manuell test i nettleser + enhetstest | NEI | NEI | L | Åpen |
| 9 | PRIV-09 | Revisjonslogg uten sletteregel | MEDIUM | NEI | B.3 | DB-05 | admin_audit_logs | Dokumentert lagringstid; data eldre enn grensen er pseudonymisert | Spørring etter rydding | JA | NEI | M | Åpen |

### 2.2 Betaling (PAY)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 10 | PAY-01 | Webhook ignorerer DB-feil, svarer 200 | HIGH | JA | B.2 | EF-01 (Scope Gate) | stripe-webhook | Enhver DB-feil gir 500, og Stripe prøver på nytt | Enhetstest med feilende DB-klient, Stripe CLI-test i testmodus | NEI | JA | M | Åpen |
| 11 | PAY-02 | Doble abonnement mulig | HIGH | JA | B.2 | PAY-03 | create-checkout-session | Checkout avvises ved aktivt abonnement (henviser til portal); idempotensnøkkel brukes | Testmodus: to kjøp etter hverandre gir ett abonnement | NEI | JA | M | Åpen |
| 12 | PAY-03 | Ingen unik lisens per bruker/produkt | HIGH | JA | B.2 | Duplikatkontroll av eksisterende rader | licenses, start-trial, webhook | Unik regel finnes; parallelle start-trial-kall gir én lisens | Duplikatspørring (0), parallelltest | JA | JA | M | Åpen |
| 13 | PAY-04 | Ingen vern mot dobbel/forsinket hendelse | MEDIUM | JA | B.2 | PAY-01 | stripe-webhook, ny hendelseslogg | Samme hendelse to ganger gir én endring; eldre hendelse overstyrer ikke nyere | Gjentatt sending via Stripe CLI | JA | JA | M | Åpen |
| 14 | PAY-05 | Godkjente returadresser ikke satt | MEDIUM | JA | C | PROD-adresse avklart | Hemmelighet STRIPE_ALLOWED_RETURN_ORIGINS | Checkout og portal fungerer fra PROD-adressen; fremmed adresse avvises | Testmodus i PROD-miljø, negativ test | NEI | NEI (hemmelighet) | L | Åpen |
| 15 | PAY-06 | Lisens håndheves ikke på serversiden | HIGH | BET | B.2 (beslutning) | Forretningsbeslutning | RLS, serverfunksjoner | Beslutning dokumentert; hvis betalt: bruker uten lisens får avslag fra server | Test med bruker uten lisens direkte mot API | JA hvis betalt | JA hvis betalt | H | Åpen |
| 16 | PAY-07 | Sletting kansellerer ikke Stripe | HIGH | JA | B.3 | PRIV-04 | admin-delete-user, ny slettefunksjon | Slettet bruker har ikke aktivt abonnement i Stripe | Testmodus: slett bruker med abonnement | NEI | JA | H | Åpen |
| 17 | PAY-08 | Ufullstendig versjonslåsing | MEDIUM | JA | B.0 | REL-01 | 4 serverfunksjoner (stripe, supabase-js) | Alle import-versjoner er eksakte; API-versjon og bibliotek samsvarer | CI-sjekk av importer, testmodus-regresjon | NEI | JA | M | Åpen |
| 18 | PAY-09 | Parallell checkout kan gi doble kunder | MEDIUM | NEI | B.2 | PAY-02 | create-checkout-session | Én kunde per bruker; feil ved lagring stopper flyten | Parallelltest i testmodus | Muligens | JA | M | Åpen |
| 19 | PAY-10 | Webhook returnerer signaturfeilens tekst | LOW | NEI | B.2 | PAY-01 | stripe-webhook | Generisk feilmelding | Test med ugyldig signatur | NEI | JA | L | Åpen |
| 20 | PAY-11 | Automatisk mva krever Stripe Tax i live | MEDIUM | JA | C | Stripe-konto | Stripe-oppsett | Stripe Tax aktivert og registrert, eller automatic_tax slått av etter beslutning | Kontroll i Stripe-dashbord, testkjøp | NEI | Muligens | M | Åpen |
| 21 | PAY-12 | Mislykket betaling stenger tilgang umiddelbart | LOW | NEI | B.2 (beslutning) | Forretningsbeslutning | has_active_license, webhook | Beslutning dokumentert (eventuell frist) | Testmodus: mislykket fornyelse | Muligens | Muligens | M | Åpen |
| 22 | PAY-13 | Betalingsflyt ikke testet etter redistribusjon | MEDIUM | JA | B.2 | PAY-01..04 | Alle 4 betalingsfunksjoner | Prøveperiode, kjøp, portal, fornyelse, oppsigelse, mislykket betaling bestått i testmodus | Signert testprotokoll | NEI | NEI | L | Åpen |

### 2.3 Sikkerhet (SEC)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 23 | SEC-01 | Bruker kan endre e-post, opprettelsesdato og modus | MEDIUM | JA | B.1 | – | profiles (kolonnetillatelser), profilside | Oppdatering av disse kolonnene som bruker avvises (42501); e-post synkes fra innlogging | Direkte API-test som innlogget bruker | JA | NEI | M | Åpen |
| 24 | SEC-02 | SVG fra databasen uten rensing | MEDIUM | NEI | B.1 | – | FieldFigure, FieldFigureSvg, FieldClockDisplay | SVG med skript/hendelsesattributter vises uten å kjøre kode | Enhetstest med ondsinnet SVG | NEI | NEI | L | Åpen |
| 25 | SEC-03 | Kjente sårbarheter i produksjonsavhengigheter | HIGH | JA | B.4 | REL-01 (CI) | react-router, react-router-dom, ws | 0 high/critical i produksjonspakker, eller hver gjenværende dokumentert som ikke utnyttbar | npm audit i CI, regresjonstester | NEI | NEI | M | Åpen |
| 26 | SEC-04 | Ingen sikkerhetshoder | MEDIUM | NEI (anbefalt) | C | Hosting-valg | Hosting-konfigurasjon | CSP, frame-ancestors, HSTS, Referrer-Policy settes på PROD | Kontroll av svarhoder | NEI | NEI | L | Åpen |
| 27 | SEC-05 | Deaktivert bruker slipper inn ved nettverksfeil | MEDIUM | NEI | B.4 | – | AuthContext, RLS | Deaktivering håndheves i databasen; klient feiler lukket | API-test som deaktivert bruker | Muligens | NEI | M | Åpen |
| 28 | SEC-06 | Triggerfunksjoner kan kalles av anonyme | LOW | NEI | B.1 | – | handle_new_user, handle_new_user_setup | EXECUTE fjernet fra anon/authenticated; advisor viser 0 for disse | Sikkerhetsadvisor | JA | NEI | L | Åpen |
| 29 | SEC-07 | 35 SECURITY DEFINER-funksjoner kan kalles av innloggede | LOW | NEI | B.4 | – | Databasefunksjoner | Hver funksjon gjennomgått og dokumentert med eier-/admin-sjekk | Gjennomgangsliste + negative tester for utvalgte | Muligens | NEI | M | Åpen |
| 30 | SEC-08 | Adminsider beskyttes kun i grensesnittet | LOW | NEI | B.6 | – | Ruter | Bekreftet at alle admin-data håndheves i databasen | Test som vanlig bruker mot admin-RPC | NEI | NEI | L | Åpen |
| 31 | SEC-09 | CORS «*» på alle serverfunksjoner | LOW | NEI | B.6 | – | Alle serverfunksjoner | Beslutning dokumentert (akseptert risiko eller begrenset liste) | Dokumentgjennomgang | NEI | Muligens | L | Åpen |

### 2.4 Database (DB)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 32 | DB-01 | Avvik mellom database og migreringsfiler | HIGH | JA | B.0 | REL-01 | supabase/migrations, migreringshistorikk | Én fil per registrert migrering; ny database bygget fra filene gir samme skjema som DEV (0 diff) | Skjemadiff mot ny testdatabase (se plan D) | Kun registreringsmessig | NEI | M | Åpen – P4-B.0.4: 134 registrert, 133 filer; mangler fil for `20260324192210_add_muzzle_velocity_ms_to_ammo_profiles`; `20260316114852` kjørt utenfor rekkefølge |
| 33 | DB-02 | Ytelsesadvarsler (RLS-initplan, indekser) | MEDIUM | NEI | B.6 | DB-01 | Policyer, indekser | Ytelsesadvisor: 0 initplan, 0 FK uten indeks (eller begrunnet) | Ytelsesadvisor | JA | NEI | M | Åpen |
| 34 | DB-03 | Backup og gjenoppretting ikke verifisert | HIGH | JA | B.5 | B.0 (plan B) | Supabase-prosjekt (DEV og PROD) | Gjennomført gjenopprettingstest til separat prosjekt med dokumentert tid og resultat | Testrapport | NEI | NEI | L | Åpen |
| 35 | DB-04 | DEV vs PROD-forskjeller | HIGH | JA | C | DB-01, godkjenning for lesing i PROD | Begge databaser | Skjemadiff DEV mot PROD = 0 eller dokumentert | Skjemadiff (kun lesing) | Muligens | NEI | H | Åpen |
| 36 | DB-05 | Ingen planlagte jobber i databasen | MEDIUM | NEI | B.5 | – | pg_cron eller ekstern planlegger | Opprydding kjører automatisk uten at brukeren åpner appen | Logg over kjøringer i 7 døgn | JA | Muligens | M | Åpen |


### 2.5 Serverfunksjoner (EF)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 37 | EF-01 | Distribusjon er ikke deterministisk | HIGH | JA (med REL-06, EF-07) | B.0 | REL-01 | Alle 9 funksjoner, distribusjonsprosedyre | Én navngitt funksjon distribueres; kun dens versjon endres; alle ACTIVE; JWT uendret; hash logget | Før/etter-liste over funksjoner (plan C) | NEI | JA (prøve i DEV) | M | Åpen |
| 38 | EF-02 | update-shot-count uten kildekode | MEDIUM | NEI | B.4 | EF-01 | update-shot-count | Kilde hentet og versjonert, eller funksjonen avviklet etter bekreftet null bruk | Kildesøk + funksjonsliste | NEI | JA | M | Åpen – bekreftet i P4-B.0-baseline: distribuert, ingen kilde |
| 39 | EF-03 | generate-competition-summary: kvote, statuskode, logging, modell | MEDIUM | NEI | B.4 | EF-01 | generate-competition-summary | Atomisk kvote; 401 ved manglende innlogging; ingen hele feilobjekter i logg; gyldig modell | Enhetstest + manuell test | Muligens | JA | M | Åpen |
| 40 | EF-04 | scorecard-analyze bruker standardverdier for modell/kvote | MEDIUM | JA (beslutning) | C | – | Hemmeligheter SCORECARD_USER_MODEL/DAILY_LIMIT | Verdier bevisst satt i PROD og dokumentert; modellnavn verifisert | Liste over hemmeligheter (kun navn) + ett godkjent testkall | NEI | NEI | L | Åpen |
| 41 | EF-05 | Ingen funksjonslogger/overvåking | MEDIUM | JA (med REL-03) | B.5 | REL-03 | Alle funksjoner | Varsling ved 5xx i betaling og DFS innen 15 min | Utløst testfeil gir varsel | NEI | Muligens | L | Åpen |
| 42 | EF-06 | Ingen rate limiting på start-trial/checkout/portal/admin-sletting | LOW | NEI | B.2 | – | 4 funksjoner | Grense per bruker per tidsrom | Gjentatte kall gir 429 | Muligens | JA | L | Åpen |
| 43 | EF-07 | Rollback finnes kun for dfs-sync | MEDIUM | JA* (del av EF-01) | B.0 | EF-01 | Alle funksjoner | Dokumentert og prøvd rollback per funksjon (gjenutrulling fra tag) | Rollback-øvelse i DEV | NEI | JA (prøve) | M | Åpen |

### 2.6 DFS

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 44 | DFS-01 | Tilbaketrekking av samtykke sletter ikke DFS-data | HIGH | JA | B.3 | – | dfs_*-tabeller, BetaActivation/Personvern-seksjon | Ved tilbaketrekking slettes brukerens DFS-data (eller brukeren kan slette selv), dokumentert i samtykketekst | Test med testbruker, tellespørring | JA | Muligens | H | Åpen |
| 45 | DFS-02 | core.js uten kontroll mot kilde | MEDIUM | JA | B.0 | REL-01 | supabase/functions/dfs-sync/core.js, byggeskript | CI bygger core.js fra kilde og sammenligner hash; avvik stopper bygg | CI-jobb | NEI | NEI | L | Klar for verifikasjon – `--check` lagt til og lokalt bestått; lukkes ved første grønne CI-kjøring |
| 46 | DFS-03 | Manuelle kjøringer ignorerer valg om automatisk søk | MEDIUM | NEI | B.3 | – | sync-job | Manuell kjøring respekterer brukerens valg, eller teksten forklarer forskjellen | Enhetstest | NEI | JA | M | Åpen |
| 47 | DFS-04 | Ingen sletteregel for DFS-logger | MEDIUM | NEI | B.5 | DB-05 | Heartbeat-, forespørsels- og jobblogg | Logger eldre enn fastsatt grense ryddes automatisk | Tellespørring over tid | JA | Muligens | M | Åpen |
| 48 | DFS-05 | Tre feil stopper kjøring og kan bidra til auto-pause | MEDIUM | NEI | B.4 | – | sync-job | Dokumentert og testet oppførsel | Enhetstest | NEI | JA | M | Åpen |
| 49 | DFS-06 | Endringsvarsler kan dupliseres | LOW | NEI | B.4 | – | sync-job, varseltabell | Samme endring gir ett varsel ved ny kjøring | Enhetstest | Muligens | JA | M | Åpen |
| 50 | DFS-07 | Ny-prøving uten ventetid | LOW | NEI | B.4 | – | sync-job | Ventetid mellom forsøk | Enhetstest | NEI | JA | L | Åpen |
| 51 | DFS-08 | Låsen fornyes ikke | LOW | NEI | B.4 | – | sync-job, låsefunksjon | Lås fornyes eller kjøretid < låsetid garantert | Enhetstest | Muligens | JA | M | Åpen |
| 52 | DFS-09 | DFS' tillatelse og robots-regler ikke dokumentert | LOW | NEI | C | UX-03 | Dokumentasjon | Skriftlig avklaring med DFS arkivert | Dokumentgjennomgang | NEI | NEI | L | Åpen |

### 2.7 AI-resultatimport (AI)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 53 | AI-01 | Opprydding av originaler avhenger av at brukeren åpner appen | MEDIUM | NEI | B.5 | DB-05 | Opprydding, scorecard-originals | Utløpte originaler fjernes innen 24 t etter utløp uten brukerhandling | Kontroll over 7 døgn | JA | Muligens | M | Åpen |
| 54 | AI-02 | Globalt kostnadstak teller kun fullførte kall | LOW | NEI | B.5 | – | Kvotefunksjoner | Tak teller reserverte kall | Enhetstest | JA | JA | M | Åpen |
| 55 | AI-03 | Admin-laben uten kvote/bruksregistrering | LOW | NEI | B.5 | – | Admin-lab | Kall registreres og har tak | Test i DEV | Muligens | JA | L | Åpen |
| 56 | AI-04 | Brukerfeil viser AI-tjenestens statuskode | LOW | NEI | B.4 | – | scorecard-analyze, importvisning | Brukervennlig melding uten teknisk kode | Enhetstest | NEI | Muligens | L | Åpen |
| 57 | AI-05 | Tekst i bilder kan havne i tekstfelt | LOW | NEI | B.4 | – | AI-kontrakt, validering | Tekstfelt begrenset i lengde/tegn; vises kun som tekst | Enhetstest med injiserte strenger | NEI | Muligens | L | Åpen |

### 2.8 Frontend (FE)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 58 | FE-01 | Én JS-fil på 2,1 MB | MEDIUM | NEI | B.6 | – | Ruter, Vite-oppsett | Startfil < 500 kB (ukomprimert) og lab-/testsider lastes ved behov | Byggrapport | NEI | NEI | L | Åpen |
| 59 | FE-02 | Ingen service worker | MEDIUM | NEI | B.6 (krav) | Beslutning om offline | PWA | Beslutning dokumentert; ved innføring: appen åpner uten nett | Test i flymodus | NEI | NEI | M | Åpen |
| 60 | FE-03 | Ingen feilgrense | MEDIUM | JA | B.4 | – | App-rot, ruter | Feil i én side viser feilmelding med «last på nytt», ikke hvit skjerm | Test med fremprovosert feil | NEI | NEI | L | Åpen |
| 61 | FE-04 | Ingen «side ikke funnet» | LOW | NEI | B.4 | – | Ruter | Ukjent adresse viser 404-side med vei tilbake | Manuell test | NEI | NEI | L | Åpen |
| 62 | FE-05 | Testsider i produksjon | LOW | NEI | B.4 | – | /wind-test, lab-sider | Testsider ikke tilgjengelige i PROD-bygg | Test av rute i PROD-bygg | NEI | NEI | L | Åpen |
| 63 | FE-06 | Innloggingshåndtering (kappløp, fornyelsesfeil) | LOW | NEI | B.4 | – | AuthContext | Ingen dobbel innlasting; fornyelsesfeil gir kontrollert utlogging/melding | Enhetstest + manuell test | NEI | NEI | L | Åpen |
| 64 | FE-07 | Mye konsollogging | LOW | NEI | B.6 | – | 33 filer | Ingen feilsøkingslogging i PROD-bygg | CI-tellesjekk | NEI | NEI | L | Åpen |

### 2.9 TypeScript (TS)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 65 | TS-01 | Etappe-siden skriver til kolonner som ikke finnes | MEDIUM | NEI | B.4 | Beslutning (utgått side?) | CompetitionStages | Siden fjernet eller lagrer korrekt | Manuell test / rutekontroll | NEI | NEI | L | Åpen |
| 66 | TS-02 | Forberedelsestid leses fra kolonne som ikke finnes | MEDIUM | NEI | B.4 | Beslutning | ActiveHoldScreen | Tilsiktet verdi dokumentert og koden samsvarer | Enhetstest | Muligens | NEI | L | Åpen |
| 67 | TS-03 | Genererte databasetyper og typesjekk i bygg | MEDIUM | NEI | B.0 (forberedes), B.6 | DB-01 | src/types, CI | Typer generert fra skjema; CI stopper nye typefeil (ratchet ≤ 185, senere 0) | CI | NEI | NEI | L | Åpen |

### 2.10 Release og arkitektur (REL, ARC)

| # | ID | Tittel | Alvor | Blokker | Fase | Avh. | Komponenter | Akseptansekriterium | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 68 | REL-01 | Ingen versjonskontroll og ingen CI | HIGH | JA | B.0 | Eiers godkjenning av repo | Hele prosjektet | Privat repo med verifisert baseline-tag; CI kjører på hver endring | Repo-gjennomgang, grønn CI-kjøring, hemmelighetsskanning = 0 | NEI | NEI | L | Under arbeid – filkontroll, .gitignore, CI og veiledning klar; repo ikke opprettet (avventer eier) |
| 69 | REL-02 | Bygg ikke fullt reproduserbare | MEDIUM | NEI | B.0 | REL-01 | package.json, Node-versjon | Node-versjon låst; `npm ci` gir identisk bygg (hash) to ganger | CI | NEI | NEI | L | Åpen |
| 70 | REL-03 | Ingen feilovervåking i produksjon | MEDIUM | JA (med EF-05) | B.5 | PRIV-07 (ny databehandler) | Frontend, funksjoner | Feil i frontend og funksjoner registreres og varsles | Fremprovosert testfeil | NEI | Muligens | L | Åpen |
| 71 | REL-04 | Versjonsmerking | LOW | NEI | B.0 | REL-01 | package.json, version-info | Pakkenavn og versjon riktig; versjon i appen = git-tag | Visuell kontroll + CI | NEI | NEI | L | Åpen |
| 72 | REL-05 | DEV/PROD-separasjon | MEDIUM | NEI | C | DB-04 | VITE_APP_ENV, returadresser, hemmeligheter, plans, cron | Sjekkliste for PROD-konfigurasjon fullført | Sjekkliste (kun navn på hemmeligheter) | Muligens | NEI | M | Åpen |
| 73 | REL-06 | Deployment Scope Gate finnes ikke | HIGH | JA* (del av EF-01) | B.0 | EF-01 | Prosedyre, CI | Scope Gate dokumentert og brukt ved alle distribusjoner | Logg over distribusjon | NEI | NEI | L | Under arbeid – Scope Gate-skript og CI-jobb klar; ikke testet (krever repo) |
| 74 | ARC-01 | Rot i prosjektet | LOW | NEI | B.6 (utvalg i B.0/B.1) | REL-01 | Rotmappe, public-clean, public-assets, .old-filer | Rotmappe kun med konfigurasjon; rapporter i docs/ | Filliste | NEI | NEI | L | Under arbeid – public-clean, public-assets og arbeidsfiler flyttet til ikke-versjonert område |
| 75 | ARC-02 | Duplisert kode | LOW | NEI | B.6 | – | return-origin (bevisst), ammo_profiles-migreringer | Duplisering dokumentert eller fjernet; synk-test beholdes | Test | NEI | NEI | L | Åpen |
| 76 | ARC-03 | Hardkodede verdier | LOW | NEI | B.6 | REL-05 | Returadresse, prøveperiode, DFS-vert, modellnavn | Verdier flyttet til konfigurasjon der det er relevant | Kodegjennomgang | Muligens | Muligens | L | Åpen |

**Telling per kategori:** PRIV 9 + PAY 13 + SEC 9 + DB 5 + EF 7 + DFS 9 + AI 5 + FE 7 + TS 3 + REL 6 + ARC 3 = **76**.


**Kontroll av alvorlighetsgrad:**
- **HIGH 17:** PRIV-01, PRIV-02, PRIV-03, PRIV-04, PAY-01, PAY-02, PAY-03, PAY-06, PAY-07, SEC-03, DB-01, DB-03, DB-04, EF-01, DFS-01, REL-01, REL-06.
- **LOW 24:** PRIV-08, PAY-10, PAY-12, SEC-06, SEC-07, SEC-08, SEC-09, EF-06, DFS-06, DFS-07, DFS-08, DFS-09, AI-02, AI-03, AI-04, AI-05, FE-04, FE-05, FE-06, FE-07, REL-04, ARC-01, ARC-02, ARC-03.
- **MEDIUM 35:** resten.

---

## 3. Produksjonsblokkere (27 enheter) med akseptansekriterier

| Nr | Enhet | Område | Fase | Akseptansekriterium (kort – full tekst i kap. 2) |
|---|---|---|---|---|
| B01 | PRIV-01 | Personvern | B.1 | Anonym lesing av alle brukerbilder avvist; tidsbegrensede adresser for eier |
| B02 | PRIV-02 | Personvern | B.1 | Bygget inneholder kun godkjente app-ressurser; CI stopper nye arbeidsfiler |
| B03 | PRIV-03 | Personvern | B.3 | Personvernerklæring, selvbetjent sletting og eksport fungerer |
| B04 | PRIV-04 | Personvern | B.3 | Sletting fjerner alle rader og filer, transaksjonelt, med korrekt feilstatus |
| B05 | PRIV-07 | Personvern | B.3 | Databehandleroversikt med avtaler |
| B06 | DFS-01 | Personvern | B.3 | Tilbaketrukket samtykke fører til sletting av DFS-data |
| B07 | DFS-02 | Personvern/release | B.0 | Hash-kontroll av core.js i CI |
| B08 | PAY-01 | Betaling | B.2 | DB-feil i webhook gir 500 og ny levering |
| B09 | PAY-02 | Betaling | B.2 | Ett abonnement per bruker |
| B10 | PAY-03 | Betaling | B.2 | Unik lisens per bruker/produkt |
| B11 | PAY-04 | Betaling | B.2 | Idempotent og rekkefølgesikker hendelsesbehandling |
| B12 | PAY-05 | Betaling | C | PROD-returadresser satt og testet |
| B13 | PAY-06 (betinget) | Betaling | B.2 | Beslutning tatt; ved betalte funksjoner: håndheving på serveren |
| B14 | PAY-07 | Betaling | B.3 | Sletting avslutter Stripe-abonnement |
| B15 | PAY-08 | Betaling | B.0 | Eksakte versjoner i alle funksjoner |
| B16 | PAY-11 | Betaling | C | Stripe Tax avklart |
| B17 | PAY-13 | Betaling | B.2 | Full testprotokoll i Stripe testmodus bestått |
| B18 | SEC-01 | Sikkerhet | B.1 | Beskyttede profilkolonner kan ikke endres av bruker |
| B19 | SEC-03 | Sikkerhet | B.4 | 0 high/critical i produksjonspakker eller dokumentert ikke utnyttbar |
| B20 | REL-01 | Release | B.0 | Privat repo, baseline-tag, grønn CI |
| B21 | EF-01 / REL-06 (+ EF-07) | Release | B.0 | Prøvd enkeltfunksjonsdistribusjon med Scope Gate og rollback i DEV |
| B22 | DB-01 | Release | B.0 | 0 diff mellom filer og DEV-skjema |
| B23 | DB-03 | Drift | B.5 | Gjenopprettingstest gjennomført |
| B24 | DB-04 | Release | C | Skjemadiff DEV/PROD = 0 eller dokumentert |
| B25 | EF-04 | AI/drift | C | Modell og kvote bevisst satt i PROD |
| B26 | EF-05 / REL-03 | Drift | B.5 | Feilvarsling i drift |
| B27 | FE-03 | Stabilitet | B.4 | Feilgrense hindrer hvit skjerm |

Fordeling per fase:
- B.0: 5 (B07, B15, B20, B21, B22)
- B.1: 3
- B.2: 6
- B.3: 5
- B.4: 2
- B.5: 2
- C: 4

Sum: 27.

---

## 4. De to ikke-verifiserte områdene

| ID | Område | Hvorfor ikke verifisert | Plan | Akseptanse | Fase | Status |
|---|---|---|---|---|---|---|
| FE-08 | Mobil og lys/mørk modus utenfor skivevisningen | Ingen systematisk visuell test av alle sider i denne fasen | Testmatrise: alle hovedsider × (lys, mørk) × (mobil 375 px, nettbrett, desktop); skjermbilder arkiveres | Ingen uleselig tekst, ingen avkuttet innhold, klikkflater ≥ 44 px | B.6 (UX-02 tidligere) | NOT VERIFIED – Åpen |
| FE-09 | Tilgjengelighet (a11y) | Ingen systematisk revisjon | Automatisk skanning (axe/Lighthouse) per side + manuell tastatur- og skjermlesertest av kjerneflyter | 0 kritiske/alvorlige axe-funn; kjerneflyter kan gjennomføres med tastatur | B.6 | NOT VERIFIED – Åpen |

Disse kan ikke lukkes som «bestått» uten testbevis. Hvis testen avdekker feil, opprettes nye graderte funn (FE-10 og videre), og registeret oppdateres.

---

## 5. Kontrollpunkter fra P4-B.0.0 (utenfor de 76)

| ID | Beskrivelse | Ansvar | Akseptanse | Status |
|---|---|---|---|---|
| NV-B00-1 | Er PROD-frontend publisert fra dette prosjektet, og er arbeidsfilene offentlig tilgjengelige der? | Eier | Dokumentert svar (statuskode for én fil fra privat nettleservindu) | NOT VERIFIED – prioritert |
| NV-B00-2 | Har DEV-siden tidligere vært offentlig? | Eier | Dokumentert svar fra Bolt-publiseringsinnstillinger | NOT VERIFIED |
| NV-B00-3 | Logger for uautorisert tilgang | Eier (dashbord) | Loggutdrag for relevant periode eller dokumentert at logger ikke finnes | NOT VERIFIED |

---

## 6. Avgrensede unntak fra Feature Freeze – «Mine stevner» (utenfor de 76)

| ID | Endring | Fase | Komponenter | Akseptanse | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|
| UX-01 | Flytt synkroniseringsstatus til rett over Personvern | Unntak, B.4 (UI) | DFS-beta-siden (statusbanner og Personvern-seksjon) | Statusen vises rett over Personvern; ingen andre endringer i innhold eller oppførsel | Skjermbilde mobil + desktop, lys + mørk | NEI | NEI | L | Godkjent som unntak – ikke startet |
| UX-02 | Korriger checkbox-størrelse og klikkflate | Unntak, B.4 (UI) | Innstillinger og stevnefilter i Mine stevner | Avkrysningsboks ≥ 20 px, hele raden (tekst + boks) er klikkbar, klikkflate ≥ 44 px høy | Skjermbilde + test på mobil | NEI | NEI | L | Godkjent som unntak – ikke startet |
| UX-03 | Analyse: brukerstyrt geografisk nedslagsfelt for DFS | Analyse levert i P4-B0-IMPLEMENTERINGSPLAN §F | dfs-sync, innstillinger, samtykke | Kun godkjente geografiske områder; gjenbruk av allerede innhentede data; innenfor eksisterende samtykke og budsjett-/forespørselsgrenser. Konsekvenser for funksjoner, DB, samtykke, DFS-belastning og budsjett godkjent **før** implementering | Godkjenning | Ja (forventet) | JA | M | Analyse – ikke godkjent for implementering |

---

## 7. Kryssreferanse

- **DB-06 (duplikatrisiko):** dekkes av PAY-03, PAY-04 og DFS-06. Ingen egen rad. Lukkes automatisk når de tre er lukket.

---

## 8. Nye tiltak registrert i P4-B.0 (utenfor de 76, endrer ikke tellingen)

| ID | Beskrivelse | Fase | Komponenter | Akseptanse | Verifikasjon | DB | Srv | RB | Status |
|---|---|---|---|---|---|---|---|---|---|
| OPT-IMG-01 | Bildekomprimering og lagringsgrenser per bildetype (analyse: `P4-B1-OPT-IMG-01-BILDEANALYSE.md`) | B.1 | image-compression, opplastingspunkter, bøttegrenser | Strategi per bildetype godkjent; AI-kvalitet uendret dokumentert uten nye AI-kall (eksisterende testgrunnlag) eller med godkjent test; ingen rekomprimering av eksisterende bilder | Byggtest + enhetstest + manuell mobiltest | Muligens (bøttegrenser) | NEI | L | Analyse levert – ikke godkjent for implementering |
| IMG-02 | Treningsbilder kodes om to ganger (tap av kvalitet uten gevinst) | B.1 (med OPT-IMG-01) | training-session-service, TrainingDetail | Ett komprimeringssteg | Enhetstest | NEI | NEI | L | Åpen |
| IMG-03 | Offline-kø og monitoropplasting merker andre formater som JPEG uten konvertering | B.1 (med OPT-IMG-01) | upload-queue, match-service | Filinnhold og filtype samsvarer | Enhetstest | NEI | NEI | L | Åpen |
| PRIV-01b | Eiers eget navn i 3 testfiler | B.1 | Tre testfiler for monitor-import | Eier beslutter: pseudonymiser eller aksepter | Skanning | NEI | NEI | L | Åpen – eierbeslutning |
| PRIV-10 | Eiers e-post og bruker-ID i historiske rapporter | B.0 | 6 rapport-/testfiler | Maskert; originaler kun i ikke-versjonert område | Skanning = 0 funn | NEI | NEI | L | Klar for verifikasjon |
| NV-B00-4 | Hostet DEV-bygg inneholder fortsatt gamle arbeidsfiler til neste publisering (siden er privat) | B.0 | Bolt Hosting DEV | Ny publisering etter godkjenning; filene gir 404 | HEAD-forespørsel | NEI | NEI | L | Avventer godkjenning av publisering |
| REG-PROFILE-01 | Lagring av profil feilet fordi lagringen skrev profilens interne nøkkel på nytt | B.1 | profile-save, Profile | Alle profilfelt kan lagres; historiske resultater uendret | 8 enhetstester + manuell test i DEV | NEI | NEI | L | Rettet og praktisk verifisert i DEV (P4-B.0.3). Må med i kontrollert PROD-distribusjon |
| REC-01 | 33 private arbeidsfiler og tilhørende kontrollsummer mangler etter gjenoppretting av arbeidsområdet | B.0 | `_privat/` (ikke versjonert) | Eier finner originalene i Bolts versjonshistorikk eller egne nedlastinger og oppbevarer dem utenfor prosjektet | Eiers kontroll | NEI | NEI | – | Åpent avvik – ikke rekonstruert |
| GIT-01 | `.gitignore` tilbakestilles til standard ved gjenoppretting av arbeidsområdet (påvist i P4-B.0.2 og P4-B.0.3) | B.0 | `.gitignore`, `scripts/ci/check-gitignore.mjs` | Påkrevde ekskluderinger finnes før hver commit; CI stopper hvis de mangler | `check-gitignore` lokalt og i CI | NEI | NEI | L | Gjeninnført P4-B.0.3 og igjen i P4-B.0.4 (tilbakestilt for tredje gang); kontroll i CI og i lokal PowerShell-verifikasjon |
| PROD-ASSET-01 | Fungerende logoer, favicon, Apple Touch Icon, PWA-ikoner og manifestreferanser i PROD kan overskrives ved distribusjon fra DEV. I DEV er 4 logofiler tomme (0 byte) og 4 er plassholdere på 1×1 piksel, deriblant filene som favicon, Apple Touch Icon og manifest peker på | C (obligatorisk punkt i Deployment Scope Gate) | `public/logo/`, `public/icons/`, `public/favicon.png`, `public/assets/`, `public/manifest*.json`, `index.html` | Før og etter hver PROD-distribusjon: PROD-ressursene er kartlagt og sikret (kontrollsum, størrelse, dimensjon), ingen fungerende ressurs slettes eller overskrives, også ved full erstatning av build-mappen; endringer i disse filene krever etiketten `scope:prod-assets` | `deploy-scope-gate` (PR) + manuell før/etter-kontroll av PROD-adressene | NEI | NEI | L | Åpent kontrollpunkt. Ingen endring av ressursene godkjent. Liste over filer som må sikres fra PROD: `P4-B04-EKSPORTRAPPORT.md` C |
| DFS-GEO-01 | Utvidelse av DFS-dekning utover dagens geografiske utvalg | Senere fase | DFS-synk | Eget forslag godkjent | – | Muligens | JA | M | Ikke startet – krever godkjenning |
| PARITY-01 | PROD Feature Parity: PROD har ikke DEV-endringene fra P2–P4 (inkl. REG-PROFILE-01) | C | Hele appen, DB, serverfunksjoner | Paritetssjekkliste godkjent og gjennomført i kontrollert rekkefølge | Sjekkliste før/etter | JA | JA | H | Åpen |

---

## 9. Milepæl: kontrollert PROD-pilot (før kommersiell lansering)

**Formål:** begrenset pilot i PROD med inviterte testbrukere, uten reell betaling. Ingen produksjonssetting er godkjent i P4-B.0.

**Regel:** Ingen åpen sikkerhets- eller personvernblokker som berører pilotmiljøet aksepteres. Reell betaling aktiveres ikke før Stripe-verifikasjonen (B17) er bestått.

### 9.1 Blokkere som må være lukket før pilot (18 av 27)

| Nr | Enhet | Hvorfor før pilot |
|---|---|---|
| B01 | PRIV-01 | Brukerbilder kan ellers leses uten innlogging |
| B02 | PRIV-02 | Tredjeparters navn i publisert bygg |
| B03 | PRIV-03 | Piloten behandler ekte personopplysninger: erklæring, sletting og eksport må finnes |
| B04 | PRIV-04 | Sletting av pilotbrukere må være fullstendig |
| B05 | PRIV-07 | Databehandleroversikt (AI-leverandør m.fl.) |
| B06 | DFS-01 | Kreves hvis DFS-beta er med i piloten. Ellers skal DFS være avslått i PROD |
| B07 | DFS-02 | Samme vilkår som B06 |
| B15 | PAY-08 | Deterministisk distribusjon av funksjoner |
| B18 | SEC-01 | Brukere kan ellers endre beskyttede profilfelter |
| B19 | SEC-03 | Sårbare pakker i produksjon |
| B20 | REL-01 | Versjonskontroll, baseline-tag og grønn CI |
| B21 | EF-01/REL-06/EF-07 | Kontrollert distribusjon og rollback |
| B22 | DB-01 | Reproduserbart skjema |
| B23 | DB-03 | Gjenopprettingstest før ekte data legges inn |
| B24 | DB-04 | PROD-skjema = DEV-skjema |
| B25 | EF-04 | Modell og AI-kvote bevisst satt (kostnadskontroll) |
| B26 | EF-05/REL-03 | Feilvarsling i drift |
| B27 | FE-03 | Hindrer hvit skjerm hos testbrukere |

### 9.2 Kan stå åpne under pilot – må lukkes før kommersiell lansering (9 av 27)

B08 PAY-01, B09 PAY-02, B10 PAY-03, B11 PAY-04, B12 PAY-05, B13 PAY-06 (betinget), B14 PAY-07, B16 PAY-11, B17 PAY-13.

**Vilkår:** Betaling er avslått eller skjult i PROD-piloten. Det brukes ingen live-nøkler for Stripe, og pilotbrukere får tilgang uten betaling.

### 9.3 Øvrige minimumskrav for pilot

- NV-B00-1, NV-B00-2 og NV-B00-3 er besvart av eier.
- NV-B00-4 er lukket.
- PRIV-01b er avklart.
- Kun inviterte brukere. Åpen registrering er avslått eller begrenset.
- Pilotbrukerne har fått skriftlig informasjon om piloten.
- Ingen brukerdata kopieres fra DEV til PROD.
- AI-kvoter per bruker og globalt er satt lavt for piloten.
- Et dokumentert avbruddsprosedyre (stopp pilot, rollback til tag) finnes.
- Manuell mobiltest av kjerneflyter er bestått (inkludert AI-Resultatimport).
