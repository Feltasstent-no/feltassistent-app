# P4-B.0 – Sikker teknisk grunnmur: detaljert implementeringsplan

Dato: 2026-12-07 · Status: **PLAN, ikke implementert**.

Denne fasen har ikke:
- endret kode, database eller migreringer;
- endret Stripe, serverfunksjoner eller publisering;
- opprettet noe eksternt repository;
- endret DFS-samtykke eller synkroniseringsinnstillinger.

Hvert steg under krever godkjenning før utførelse. Fasen avsluttes med STOPP.

---

## 0. Prioritert rekkefølge

| Pri | Steg | Avhenger av | Hvorfor først |
|---|---|---|---|
| 0 | **Avklar NV-B00-1/2** (PROD-eksponering og tidligere synlighet for DEV). Eieren gjør dette. | – | Avgjør om personvernavviket er offentlig og om art. 33-vurderingen må gjøres på nytt |
| 1 | **A1–A4: filutvalg, .gitignore og hemmelighetsskanning** lokalt, uten opplasting | – | Ingenting skal i Git før innholdet er kontrollert |
| 2 | **B: baseline-pakke**: kildearkiv med hash, skjema, migreringsliste, funksjonsliste, bøtter, policyer, navn på hemmeligheter, test- og byggbaseline | 1 | Fryser dagens kjente tilstand før noe endres |
| 3 | **A5–A8: privat repo** opprettes manuelt av eieren; første commit = verifisert baseline-tag | 1, 2 | REL-01 (blokker B20) |
| 4 | **E: CI med «ratchet»-regler** (ingen nye feil) | 3 | Beskytter alle senere faser |
| 5 | **D: migreringsavvik**: dokumentasjon, skjemadiff og additiv fil for manglende migrering | 3, 4 | DB-01 (blokker B22) |
| 6 | **C: kontrollert distribusjon av én funksjon**: prøves i DEV på en ufarlig funksjon, med rollback-øvelse | 3, 4 | EF-01/REL-06/EF-07 (blokker B21) |
| 7 | **PAY-08 og DFS-02** (låste versjoner, hash-kontroll av core.js) gjennom CI og prosedyre C | 4, 6 | Blokker B15 og B07 |

P4-B.1 (personvern) kan starte når steg 1–4 er godkjent. Flytting av arbeidsfilene ut av `public/` (PRIV-02) kan om ønskelig fremskyndes som første endring etter steg 1. Den er reversibel og uten risiko for brukerdata.

---

## A. Git og versjonskontroll

### A1. Filutvalg

**Skal med** (etter kontroll):

| Område | Innhold |
|---|---|
| Kildekode | `src/`, `index.html`, `scripts/` |
| Konfigurasjon | `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig*.json`, `tailwind.config.js`, `postcss.config.js`, `eslint.config.js`, `vercel.json` |
| Server | `supabase/functions/**` (inkludert bygget `dfs-sync/core.js`, se E), `supabase/migrations/**`, `supabase/config.toml` |
| App-ressurser | Godkjent liste fra `public/`: `favicon.png`, `manifest.json`, `manifest.dev.json`, `icons/`, `logo/`, `audio/`, `assets/fa-logo-header.png` (og `assets/image.png` hvis den brukes – kontrolleres i A3) |
| Dokumentasjon | `docs/` etter gjennomgang (A3), og rapportfilene i rotmappen etter gjennomgang. De bør flyttes til `docs/historikk/` i B.6 (ARC-01). |

**Skal ikke med:**

| Fil/mappe | Grunn |
|---|---|
| `.env`, `*.local`, `.env.*` | Miljøvariabler og nøkler |
| `node_modules/`, `dist/`, `dist-ssr/` | Genererte filer |
| De tre startlistene i `public/` (2 HTML + 1 tekstfil) | **Tredjeparters personopplysninger** |
| PDF-ene i `public/` (Skytterboka og DFS-utdrag med kopier) | Opphavsrett og størrelse |
| Skjermbilder og `image*.png` i `public/` | Arbeidsfiler |
| `public-clean/`, `public-assets/` | Kopier av arbeidsfiler |
| `supabase/.temp/` | Lokal CLI-tilstand |
| `supabase/functions-deploy-state.json` | Bolt-intern tilstand. Holdes utenfor, eller tas med kun som sporingsinformasjon (beslutning). Den inneholder kun hasher, ingen hemmeligheter. |
| `*.zip` (inkludert auditeksporten) | Leveranser, ikke kilde |

### A2. Forslag til tillegg i `.gitignore`

Dagens fil utelater allerede `.env`, `node_modules`, `dist` og `*.local`. Forslag til tillegg (ikke lagt inn):

```
# Miljø og hemmeligheter
.env.*
!.env.example
supabase/.temp/
# Arbeidsfiler og personopplysninger
_privat/
public-clean/
public-assets/
public/*.pdf
public/*.html
public/*.txt
public/Screenshot*
public/image*.png
# Leveranser
*.zip
```

Merk: `public/*.html` tillater fortsatt rotfilen `index.html`, fordi den ligger i prosjektroten og ikke i `public/`.

Arbeidsfilene flyttes til en lokal mappe `_privat/` (i P4-B.1, krever godkjenning). Mappen verken publiseres eller versjoneres.

### A3. Kontroll før første opplasting

1. **Hemmelighetsskanning** med gitleaks (eller trufflehog) på hele arbeidsmappen.
   - Forventet funn: kun den offentlige anon-nøkkelen, som er tillatt og dokumentert i en tillatelsesliste.
   - Krav: 0 andre funn.
2. **Personopplysningsskanning:**
   - søk etter e-postmønstre, telefonnummer (8 siffer), fødselsnummer (11 siffer) og UUID-er i `docs/` og rotrapporter;
   - manuell gjennomgang av alle SQL-eksporter i `docs/p3a4/`, særlig `SAMLET-EKSPORT*.sql`, `SKJEMAUTSKRIFT-DEV.sql` og `p3a4_rls_rehearsal.sql`, som inneholder INSERT-setninger. Kontroller at de bare inneholder syntetiske data;
   - funn fjernes eller flyttes til `_privat/` før opplasting.
3. **Filtypekontroll i `public/`:** kun filer på godkjentlisten.
4. **Størrelseskontroll:** ingen fil over 5 MB i repoet.
5. Resultatet dokumenteres i en sjekkliste som eier godkjenner.

### A4. Repository

- **Privat** GitHub-repository, opprettet manuelt av eieren. Bolt-agenten oppretter ingenting eksternt.
- Tofaktorautentisering på kontoen.
- Ingen hemmeligheter i repoet. CI-hemmeligheter legges i GitHub Secrets, og bare der de trengs (se C og E).
- Bolt kan kobles til repoet senere. Det avklares separat, fordi Bolt da kan skrive til grenen.

### A5. Grenstrategi

| Gren | Formål | Regel |
|---|---|---|
| `main` | Det som er (eller skal) i PROD | Beskyttet. Kun via pull request med grønn CI og godkjenning. Ingen direkte push. |
| `develop` | DEV, det Bolt jobber mot | Beskyttet. Krever grønn CI. |
| `fase/p4-b1-...` | Én gren per fase eller pakke | Slås inn i `develop` etter STOPP og godkjenning |
| `hotfix/...` | Akutt PROD-feil | Fra `main`, tilbake til både `main` og `develop` |

### A6. Versjonsmerking

- **Baseline:** `baseline-p4-b0-2026-12-07`. Settes på første commit etter at A3 og B er verifisert.
- **Fasetagger:** `p4-b1-godkjent`, `p4-b2-godkjent` og så videre. Settes etter godkjent STOPP.
- **Release:** semantisk versjon `vMAJOR.MINOR.PATCH`, for eksempel `v1.0.0-rc.1` i P5.
- Pakkenavn og versjon i `package.json` og visningen i appen skal samsvare med taggen (REL-04).
- Hver tag har vedlagt testbaseline og SHA-256-manifest fra CI.

### A7. Rollback-strategi

| Lag | Metode |
|---|---|
| Frontend | Publiser bygget fra forrige tag på nytt. Bolt Versjonshistorikk er reserve. |
| Serverfunksjon | Distribuer kildekoden fra forrige tag på nytt, for én funksjon om gangen, etter prosedyre C |
| Database | Kun additive migreringer, så normal tilbakeføring er en ny fremover-migrering. Hver migrering har et dokumentert tilbakeføringsskript, testet i DEV. Data gjenopprettes fra backup bare ved alvorlig hendelse (DB-03). |
| Hemmeligheter og konfigurasjon | Logg over endringer (navn, tidspunkt, hvem). Ingen verdier i logg. |

---

## B. Backup og baseline

Alt utføres med lesetilgang og lagres i en baseline-mappe utenfor publisering (`_baseline/<dato>/`), som ikke versjoneres. Bare manifestet og oppsummeringen legges i Git.

| # | Hva | Hvordan | Lagres som | Sensitivitet |
|---|---|---|---|---|
| B1 | Kildekode | Arkiv av godkjent filutvalg (A1) og SHA-256 per fil | `kilde.tar.gz` + `kilde.sha256` | Lav (etter A3) |
| B2 | Databaseskjema | `pg_dump --schema-only --no-owner --no-privileges` mot DEV fra kontrollert maskin. Alternativ: katalogspørringer (tabeller, kolonner, constraints, indekser, funksjoner, triggere). | `skjema-dev.sql` | Lav. Ingen data. |
| B3 | Migreringshistorikk | Liste over registrerte migreringer i databasen + liste over filer + diff | `migreringer-db.txt`, `migreringer-filer.txt`, `avvik.md` | Lav |
| B4 | Serverfunksjoner | Kildekode (via Git) + funksjonsliste med navn, versjon, status og JWT-innstilling + SHA-256 per funksjonsmappe | `funksjoner.json`, `funksjoner.sha256` | Lav |
| B5 | Konfigurasjon | `supabase/config.toml`, `vercel.json`, Vite- og TS-oppsett, liste over miljøvariabelnavn (ikke verdier) | Inngår i B1 + `env-navn.txt` | Lav |
| B6 | Storage | Bøtteliste: navn, offentlig ja/nei, størrelsesgrense, filtyper. Lagringspolicyer. Antall objekter per bøtte (ikke filnavn). | `storage.json` | Lav |
| B7 | RLS og tilganger | Alle policyer (tabell, kommando, roller, uttrykk), tabell- og kolonnetillatelser, SECURITY DEFINER-funksjoner med EXECUTE-tillatelser | `tilgang.json` | Lav |
| B8 | Hemmeligheter | **Kun navn** fra listen over serverhemmeligheter, med dato for kontroll | `hemmeligheter-navn.txt` | Lav. Aldri verdier. |
| B9 | Testbaseline | Fullt resultat fra `npm test`, ballistikk (med navn på de 4 kjente feilene), typesjekk (antall per fil og per feilkode), `npm audit` (JSON) | `test-baseline.json` | Lav |
| B10 | Byggbaseline | `npm ci && npm run build`: filliste i bygget med størrelser og SHA-256, Node- og npm-versjon | `bygg-manifest.json` | Lav |
| B11 | Data (for gjenoppretting) | Supabase sin egen backup. Eksport av data lagres **aldri** i Git, og bare kryptert hvis den lages i det hele tatt. Gjenopprettingstest i B.5 (DB-03). | – | **Høy** |

Dagens kjente verdier for B9/B10 står i `P4-TESTBASELINE.md`.

---

## C. Kontrollert distribusjon av én navngitt serverfunksjon

**Mål:** én funksjon endres, og alle andre er bevisbart uendret. Prosedyren er ikke utført.

### C1. Verktøy

- Supabase CLI i **fast versjon**, for eksempel `npx supabase@<eksakt versjon>`. Versjonen noteres i loggen.
- Flagget `--use-api` gir bunting hos Supabase, slik at Docker ikke trengs og resultatet er likt på alle maskiner.
- Node (låst versjon, se E) for hash- og diffskript.
- Kjøres fra GitHub Actions (anbefalt) eller én dokumentert, kontrollert maskin.

### C2. Autentisering

- Personlig tilgangstoken fra Supabase (`SUPABASE_ACCESS_TOKEN`), lagret som GitHub Secret i et eget miljø med godkjenningskrav («environment protection»).
- Separate miljøer i GitHub for **DEV** og **PROD**.
- PROD-miljøet krever manuell godkjenning fra eieren for hver kjøring.
- Tokenet skrives aldri ut. Loggen maskeres.

### C3. Verifikasjon av riktig miljø

1. Prosjektreferansen hentes fra miljøets hemmelighet. Den skrives aldri inn manuelt i kommandoen.
2. Før start: `supabase functions list --project-ref $REF` skal vise **nøyaktig** de forventede 9 funksjonene, inkludert `update-shot-count` (EF-02). Avvik stopper jobben.
3. Et «fingeravtrykk» sammenlignes: antall funksjoner, navn og JWT-innstillinger skal være like den lagrede miljøbeskrivelsen for DEV eller PROD. Feil miljø stopper jobben.

### C4. Deployment Scope Gate (sjekkliste – alle må være JA)

- [ ] Endringen ligger på en gren med grønn CI.
- [ ] Endrede filer under `supabase/functions/` berører **bare** målfunksjonens mappe. Ingen delt kode.
- [ ] Navngitt målfunksjon og miljø er godkjent skriftlig (fase-STOPP).
- [ ] Importversjoner i målfunksjonen er eksakte (PAY-08).
- [ ] JWT-innstillingen i `config.toml` for målfunksjonen er uendret, eller endringen er eksplisitt godkjent.
- [ ] For `dfs-sync`: `core.js` er bygget fra kilde, og hashen stemmer (DFS-02).
- [ ] Rollback-kilde (forrige tag) er identifisert, og hashen er kjent.
- [ ] Ingen databaseendring i samme jobb. Databaseendring er egen, godkjent jobb.

### C5. Preflight

1. Lagre en før-liste med navn, versjon, status, JWT-innstilling og oppdateringstid for alle funksjoner.
2. Beregn SHA-256 for alle filer i målfunksjonens mappe, og for hver annen funksjonsmappe.
3. Kjør funksjonens enhetstester (for eksempel return-origin, edge-handler og webhook-tester når de finnes).
4. Dry-run: bunt funksjonen lokalt og bekreft at den kan bygges.

### C6. Distribusjon

```
npx supabase@<versjon> functions deploy <navn> --project-ref "$REF" --use-api [--no-verify-jwt kun for stripe-webhook og dfs-sync]
```

- Ingen `functions deploy` uten funksjonsnavn. Det distribuerer alt.
- Bolts eget distribusjonsverktøy brukes **ikke** for kontrollerte distribusjoner. Det velger funksjoner selv ut fra sin egen tilstandsfil.
- **Viktig sideeffekt:** etter en CLI-distribusjon stemmer ikke Bolts tilstandsfil lenger. Neste bruk av Bolt-verktøyet kan derfor redistribuere funksjoner.
- Regel: Bolt-verktøyet skal ikke brukes mot et miljø som styres av denne prosedyren. Alternativt må tilstandsfilen oppdateres kontrollert (beslutning i B.0).

### C7. Distribusjonsverifikasjon

1. Etter-liste over funksjoner.
2. Automatisk diff mot før-listen:
   - kun målfunksjonen har ny versjon;
   - alle er ACTIVE;
   - JWT-innstillinger er uendret;
   - andre funksjoner har uendret versjon og oppdateringstid.
3. Røyktest:
   - forhåndsforespørsel (OPTIONS) gir 200 med CORS-hoder;
   - kall uten innlogging gir 401, eller 400/401 ved feil signatur for webhook;
   - for betaling: én hendelse fra Stripe CLI i **testmodus**.
4. Distribusjonsloggen arkiveres som artefakt: funksjon, miljø, versjon før og etter, hasher, CLI-versjon, tidspunkt og godkjenner.

### C8. Rollback

1. Sjekk ut kildekoden for funksjonen fra forrige tag.
2. Kjør samme prosedyre (C4–C7) med den koden.
3. Kontroller at hashen er lik forrige distribusjonslogg.

Supabase har ingen innebygd «gå tilbake til versjon», så rollback betyr ny distribusjon av gammel kode. Øves i DEV i B.0 (EF-07).

---

## D. Database og migreringsavvik

### D1. Kartlagte avvik (kun lesing, 2026-12-07)

| # | Avvik | Konsekvens |
|---|---|---|
| 1 | Databasen har 134 registrerte migreringer, prosjektet 133 filer. Én migrering (tillegg av kolonnen for munningshastighet i m/s i ammunisjonsprofiler, mars 2026) finnes **kun i databasen**. | En ny database bygget fra filene mangler kolonnen, og appen kan feile der |
| 2 | Ingen filer finnes kun i prosjektet. Ingen filer har samme versjon men annet navn. | Positivt |
| 3 | **Tre rekkefølgeavvik** i registreringen (en migrering er registrert før en lavere versjon): ved 2026-03-16, ved 2026-03-20 og ved 2026-12-02, der en migrering med april-versjon er registrert etter desember-migreringene | Ved ny oppbygging kjøres filene i versjonsrekkefølge, ikke i faktisk rekkefølge. Resultatet kan avvike hvis migreringene avhenger av hverandre. |
| 4 | To migreringer oppretter tabellen for ammunisjonsprofiler (med ca. 1 times mellomrom) | Ved ny oppbygging må den andre tåle at tabellen finnes. Må kontrolleres. |
| 5 | Tidligere funn (P3-A.4): manuelle eller utenom-fil-endringer kan finnes | Kun skjemadiff kan avdekke dette |

### D2. Forslag til pålitelig baseline (ingen migrering kjøres)

1. **Skjemautskrift av DEV** (B2).
2. **Tom testdatabase** (lokal Postgres med Supabase-skjemaene auth/storage, eller et separat midlertidig Supabase-prosjekt). Ikke DEV, ikke PROD.
3. **Kjør alle 133 filer** i versjonsrekkefølge mot testdatabasen. Noter eventuelle feil, for eksempel nr. 4.
4. **Skjemadiff** mellom testdatabasen og DEV med et diff-verktøy (for eksempel migra, eller `pg_dump` + tekstdiff). Resultatet er en liste over forskjeller.
5. **Rekonstruer den manglende filen** fra databasens faktiske skjema som en **idempotent** fil (`ADD COLUMN IF NOT EXISTS`) med **samme versjonsnummer** som er registrert i databasen.
   - Den kjøres aldri mot DEV, fordi den allerede er registrert der.
   - Den gjør nye databaser like.
6. Øvrige forskjeller fra trinn 4 håndteres med en ny **additiv** og idempotent «avstemmingsmigrering». Den legges som fil, kjøres mot testdatabasen først og godkjennes før den eventuelt anvendes.
7. **Gjenta trinn 3–4** til diffen er 0. Da er DB-01 lukket for DEV.
8. **PROD (P4-C, DB-04):** samme diff mot PROD, kun lesing og med egen godkjenning. PROD endres aldri for å «rette» historikk.
9. **Ikke:** slette, omdøpe eller omskrive eksisterende migreringsfiler. Ikke reparere migreringstabellen manuelt. Ikke «squashe» historikk nå. Det kan vurderes for nye miljøer etter P5.

Rollback: trinnene endrer bare filer og testdatabase. DEV og PROD berøres ikke, så rollback for databasen er ikke nødvendig.

---

## E. Automatisk kvalitetskontroll (CI)

### E1. Forslag: GitHub Actions, kjøres ved hver pull request og push til `develop`/`main`

| Jobb | Innhold | Stopp-regel |
|---|---|---|
| `install` | Låst Node-versjon (dagens 24.x, festet i `.nvmrc` og `engines`), `npm ci` | Feil i installasjon |
| `build` | `npm run build`, filliste og størrelser | Byggfeil. Startfil større enn baseline + 5 % gir advarsel (FE-01). |
| `test` | `npm test` | Noen feil, **eller** antall tester lavere enn baseline (652) |
| `ballistics` | `npm run test:ballistics` | Mer enn 4 feil, **eller** andre feil enn de 4 kjente (navnene sammenlignes) |
| `typecheck` | `npm run typecheck` | Antall typefeil over baseline (185), **eller** økning i noen fil sammenlignet med baseline per fil. Baseline senkes når feil rettes («ratchet»). |
| `lint` | `npm run lint` | Kun rapport til baseline er etablert, deretter ratchet |
| `audit` | `npm audit --omit=dev --json` | Nye high/critical utover de 3 kjente (tillatelsesliste med utløpsdato) |
| `secrets` | gitleaks | Ethvert funn utenfor tillatelseslisten (kun offentlig anon-nøkkel) |
| `sensitive-files` | Godkjentliste for `public/`. Blokker `.env*`, `*.pdf`, `*.html`, `*.txt`, `*.csv`, `*.xlsx`, `*.sql` med INSERT, og mønstre for e-post, telefon og fødselsnummer i nye filer. | Ethvert brudd |
| `deploy-scope` | Lister hvilke funksjonsmapper som er endret | Endring i mer enn én funksjonsmappe i samme pull request uten etikett «multi-function-approved». Endring i migreringer uten etikett «db-change-approved». |
| `migrations-lint` | Nye migreringsfiler: må ha kommentarblokk og idempotente uttrykk. Ingen `DROP TABLE`, `DROP COLUMN`, `ALTER ... TYPE`, `RENAME`, `BEGIN/COMMIT`. | Ethvert brudd |
| `dfs-core-hash` | Bygg `core.js` fra kilde med byggeskriptet og sammenlign SHA-256 med innsjekket fil | Ulik hash |
| `env-check` | Bygget skal ikke inneholde service-nøkkelmønster eller andre hemmelighetsnavn | Ethvert funn |

### E2. Baseline (dokumentert i `P4-TESTBASELINE.md`)

- Hovedtester 652/652.
- Ballistikk 13/17. De 4 kjente feilene er navngitt.
- Typefeil 185, med fordeling per fil.
- npm audit: 3 high i produksjonspakker og 24 totalt.

**Nye feil tillates ikke.** Eksisterende feil kan bare reduseres. Hver reduksjon oppdaterer baseline-filen i samme pull request.

### E3. Regresjoner

- Testene for kjerneområdene (AI-import, DFS, skivevisning, return-origin) skal alltid kjøres.
- Nye funn som rettes, skal få en regresjonstest i samme endring.
- RLS-tester (tilgang som eier, annen bruker og anonym) innføres i B.1 og kjøres mot en egen testdatabase, aldri PROD.

---

## F. Gjenstående UX-punkter i «Mine stevner» (avgrensede unntak)

| ID | Endring | Omfang | Når |
|---|---|---|---|
| UX-01 | Flytte synkroniseringsstatus til rett over Personvern | Kun plassering på DFS-beta-siden. Statusen vises i dag øverst, Personvern nederst. | Etter godkjenning, som egen liten pakke (anbefalt etter B.0 steg 4, slik at CI fanger regresjoner) |
| UX-02 | Checkbox-størrelse og klikkflate | Avkrysningsboksene i innstillinger (automatisk søk, vis neste stevne) og stevnefilter (kun mitt samlag, vis avlyste). Ca. 20 px boks, hele raden klikkbar, minst 44 px høy. | Samme pakke som UX-01 |
| UX-03 | Brukerstyrt geografisk nedslagsfelt | **Kun analyse (under).** Ikke implementeres før konsekvensene er godkjent. | Egen beslutning |

### F1. Analyse av UX-03 – brukerstyrt geografisk nedslagsfelt for DFS

**Dagens løsning:**
- Brukeren kan allerede velge egne samlag i innstillingene.
- Serveren bruker likevel bare valgene som ligger innenfor administratorens **pilotområde**: 4 samlag i én krets.
- Alle brukeres områder slås sammen til **én** kalenderforespørsel per kjøring, etterfulgt av detaljforespørsler per stevnedag.
- Budsjett: maks 100 forespørsler per 24 timer og 25 per kjøring. Siste døgn ble 63 brukt, med 8–17 per kjøring.

| Konsekvensområde | Vurdering |
|---|---|
| Serverfunksjoner | Pilotfilteret i `dfs-sync` må erstattes av en godkjentliste med tillatte områder. Antall stevnedager per kjøring vokser med området, så kjøringen må prioritere (for eksempel stevner med egne påmeldinger først, deretter nærmeste dato) og fordele over flere kjøringer. Krever ny bunting av `core.js` og distribusjon etter prosedyre C. |
| Database | Sannsynligvis en liste over tillatte kretser/samlag i integrasjonsinnstillingene, og validering av brukerens valg mot listen. Eventuelt en grense for antall samlag per bruker. Kun additivt. |
| Samtykke | Samtykketeksten beskriver i dag pilotområdet. Et brukerstyrt område krever oppdatert tekst om hvilke områder som søkes og at brukeren kan endre dem. Eksisterende samtykker berøres ikke uten ny bekreftelse. |
| DFS-belastning | Forespørslene øker omtrent lineært med antall stevnedager i det samlede området. Én ekstra krets kan omtrent doble antallet. DFS' tillatelse og robots-regler er ikke avklart (DFS-09) og bør være på plass før utvidelse. |
| Budsjett | Med dagens tak på 100 per døgn vil to kretser trolig nå taket. Alternativer: høyere tak (krever DFS-avklaring), sjeldnere kjøringer for fjerne områder, eller hurtigbuffer der stevnedager som ikke er endret ikke hentes på nytt. |

**Anbefaling:**
1. Variant B: brukeren velger fritt **innenfor en administratorstyrt godkjentliste** av kretser.
2. Fast maksimalt antall samlag per bruker.
3. Budsjettvern som allerede finnes, med prioritering.
4. Forutsetninger: DFS-09 avklart, oppdatert samtykketekst og prosedyre C på plass.

**Ikke anbefalt:** fritt valg av hele landet (variant C).

---

## G. Faseinndeling (beholdt)

| Fase | Innhold | Blokkere |
|---|---|---|
| P4-B.0.0 | Umiddelbar personvernkontroll – **levert** | (PRIV-01/02 kartlagt) |
| P4-B.0 | Sikker teknisk grunnmur (A–E over) | B07, B15, B20, B21, B22 |
| P4-B.1 | Personvern og eksponerte data | B01, B02, B18 |
| P4-B.2 | Stripe og betalingsintegritet | B08–B11, B13, B17 |
| P4-B.3 | Brukerrettigheter og kontosletting | B03–B06, B14 |
| P4-B.4 | Stabilitet og funksjonelle feil (inkl. UX-01/02) | B19, B27 |
| P4-B.5 | Drift og overvåking | B23, B26 |
| P4-B.6 | Kvalitet og ytelse (inkl. FE-08/09) | – |
| P4-C | Production readiness | B12, B16, B24, B25 |
| P5 | Release Candidate og PROD | Alle 27 lukket |

Hver fase avsluttes med testrapport, oppdatert register og STOPP.
