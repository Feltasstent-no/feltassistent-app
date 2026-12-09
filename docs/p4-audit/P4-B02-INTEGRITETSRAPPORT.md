# P4-B.0.2 – Integritet i arbeidsområdet og fullføring av avbrutt arbeid

Dato: 2026-12-07. Kun DEV. Ingen endringer i database, lagring, serverfunksjoner, Stripe eller PROD.

## 1. Integritet

| Kontroll | Resultat | Status |
|---|---|---|
| Mappen `_privat/` (33 arbeidsfiler, ca. 28 MB) | Finnes ikke i arbeidsområdet. Søk i hele det tilgjengelige filsystemet etter filnavnene (startlister, PDF-er, skjermbilder, tekstfil, kontrollsumfil) ga 0 treff. Ingen Git-historikk finnes. Filene er **ikke gjenfunnet** og er ikke gjenskapt. | AVVIK – åpen |
| Kontrollsumfilen `_privat/SHA256SUMS-ALL.txt` | Lå i den forsvunne mappen. Kan ikke brukes til verifikasjon. | AVVIK – åpen |
| Arbeidsfiler i `public/` | 0. `public/` inneholder kun godkjente app-ressurser (kontroll mot `scripts/ci/baseline/public.sha256`). | OK |
| Arbeidsfiler i ferdig bygg (`dist/`) | 0 html-, pdf-, txt- eller skjermbildefiler utover appens egne. Sensitiv skanning av bygget: 0 funn. | OK |
| `.gitignore` | Var tilbakestilt til standardinnhold (kontrollsum avviker fra P4-B.0-baseline). Gjenopprettet etter dokumentert forslag (P4-B0-IMPLEMENTERINGSPLAN A2) pluss `_baseline/` og `.tmp-*`. Det eksakte P4-B.0-innholdet kunne ikke gjenskapes byte for byte; kontrollsum er derfor ny. | Gjenopprettet, ikke identisk |
| Kildefiler mot `SOURCE-SHA256.txt` (674 filer) | 0 mangler. 25 endret – alle er de dokumenterte P4-B.1-endringene, pluss `.gitignore`. | OK |
| Auditdokumentasjon, CI-oppsett, baseline-dokumentasjon, revisjonspakke (zip) | Alle til stede. | OK |
| Testenes avhengighet av forsvunne filer | Ingen. Alle testsett bruker syntetiske data og består. | OK |

**Sannsynlig årsak:** arbeidsområdet ble gjenopprettet på nytt (alle filer har samme tidsstempel). Mappen `_privat/` og den utvidede `.gitignore` var trolig ikke med i det Bolt tok vare på. Det er **ikke verifisert**.

**Anbefaling til eier:** de originale arbeidsfilene kan finnes i en tidligere versjon i Bolts versjonshistorikk (klokkeikonet), eller i eiers egne nedlastinger. Ikke gjenopprett dem til `public/`.

## 2. JPEG-metadata (OPT-IMG-01)

- **Rotårsak:** en feil i implementeringen, ikke i testgrunnlaget. Søket etter bildeslutt (EOI) stoppet to byte for tidlig. Derfor ble vanlige JPEG-bilder aldri renset.
- **Retting:** løkken leser nå helt til EOI.
- **Rensing etter faktisk innhold:** rensingen bruker nå filens faktiske format i stedet for filtypen som oppgis. En feilmerket fil blir dermed også renset, og den oppgitte typen endres ikke i stillhet.
- **Hva som fjernes:** EXIF (inkludert GPS), XMP, IPTC/Photoshop, kommentarer, miniatyrbilder (MPF) og vedlagte bilder etter EOI.
- **Hva som beholdes:** fargeprofil (ICC), Adobe-segmentet og orienteringen. Orienteringen skrives inn på nytt som en minimal EXIF-blokk.
- **Dobbel komprimering:**
  - Omkodingen etter komprimering er fjernet fra opplasting av stevnebilder for etapper.
  - Filendelsen følger nå faktisk innhold i de tre opplastingene for hold og delhold.
  - Treningsbilder ble rettet i P4-B.1.
- **Lagrede bilder:** eksisterende lagrede bilder er ikke endret.
- **AI-kall:** ingen nye AI-kall er gjort.
- **Tester:** 11 tester, alle med syntetiske bytes. 3 av dem er nye: XMP/IPTC med lesbar orientering, feilmerket fil, og stevnebilder.

## 3. UX-punkter (bekreftet i kildekoden)

| Punkt | Status |
|---|---|
| Kompakt «Aktivt oppsett» | Bevart |
| Tydeligere dato og klokkeslett | Bevart (ukedag og dato, «kl.» i fet skrift) |
| Fremheving av skivenummer | Bevart (eget merke «Skive N») |
| «Oppdatert» rett over Personvern | Bevart; advarsler og feil vises fortsatt øverst |
| Like avkrysningsbokser med klikkbar tekst | Bevart |
| «Marker som trukket» med bekreftelse | Bevart |

«Marker som trukket» lagrer kun statusen på brukerens egen påmeldingsrad i appen. Ingenting sendes til DFS. Ved neste DFS-synkronisering beholdes statusen fra forrige gang, slik at påmeldingen forblir trukket selv om den fortsatt står i DFS. «Gjenopprett» setter den tilbake.

## 4. REG-PROFILE-01

- **Rotårsak (bekreftet mot DEV-rettighetene, kun lesing):** innloggede brukere har lov til å endre alle profilfelt unntatt `id`. Den gamle lagringen skrev `id` på nytt og ble avvist.
- **Endrede filer:** `src/lib/profile-save.ts`, `src/pages/Profile.tsx` og `src/lib/profile-save.test.ts` (8 tester).
- **Lagring:**
  - en eksisterende profil oppdateres med en vanlig oppdatering;
  - en manglende profil opprettes;
  - lagringen krever at nøyaktig én rad treffes.
- **Øvrige profilfelt:**
  - navn, telefon, DFS-nummer, klubb og fødselsår lagres på samme måte og har samme rettigheter;
  - ukjent eller deaktivert klasse lar klassen være uendret.
- **Historiske resultater:** endres ikke. Lagringen gjelder bare profilraden.
- **Eiers profil:** er ikke endret.

## 5. Verifikasjon

| Kontroll | Resultat |
|---|---|
| Hovedtester | 671/671 (ny baseline 671; tidligere 660) |
| Bildetester | 11/11 (inngår i hovedtestene) |
| Ballistikk | 13/17, de samme 4 kjente feilene |
| Typekontroll | 182 (ny baseline 182; tidligere 185); ingen fil har økt |
| Bygg | OK (kjent advarsel om stor hovedfil) |
| `public/` | Kun godkjente ressurser |
| Sensitiv skanning, arbeidsområdet (lokal modus) | 683 filer, 0 funn |
| Sensitiv skanning, bygget | 26 filer, 0 funn |
| Kontrollsummer for serverfunksjoner | 13/13 samsvarer |
| Avhengigheter | Ingen nye high/critical |
| Kontroll av distribusjonsomfang | Kan ikke kjøres uten Git-repository (forventet) |

## 6. Gjenværende blokkere (utdrag)

- Arbeidsfilene i `_privat/` er ikke gjenfunnet, og kontrollsummene for dem mangler.
- GitHub-repository er ikke opprettet.
- Backup av databasen og lagringen er ikke tatt.
- Avviket mellom databasen og migreringsfilene (134 mot 133) er ikke rettet.
- Kontrollert distribusjon av serverfunksjoner er ikke gjennomført.
- Monitor-photos og target-images er fortsatt offentlige. Endring er bare forberedt og krever godkjenning.
- Profilrettingen må distribueres. REG-PROFILE-01 er en produksjonsblokker.
- Øvrige blokkere står i `P4-REMEDIATION-REGISTER.md`.
