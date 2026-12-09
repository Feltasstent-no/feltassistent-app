# P4-B.0.0 – Umiddelbar personvernkontroll

Dato: 2026-12-07 · Miljø: Bolt DEV · Type: ikke-destruktiv kontroll.
Det er ikke slettet, flyttet eller endret noe. Ingen bøtter, filer, innstillinger eller publiseringer er endret.
Rapporten inneholder ingen navn, ID-er, filstier, nøkler eller innhold fra bildene eller listene.

Status-begreper: **CONFIRMED** = påvist. **NOT VERIFIED** = kunne ikke kontrolleres med tilgjengelig tilgang. NOT VERIFIED betyr aldri «i orden».

---

## 1. Konklusjon

| # | Spørsmål | Svar | Status |
|---|---|---|---|
| 1 | Hvilke tre bildemapper er offentlige? | `monitor-photos`, `target-images` og `avatars`. `field-figures` er også offentlig, men inneholder kun DFS-figurer og er akseptabel. | CONFIRMED |
| 2 | Hva inneholder de? | `monitor-photos`: 3 bilder. Alle er skjermbilder av appen fra eierens egen administratorkonto, ikke bilder av skivemonitorer. `target-images` og `avatars`: tomme. | CONFIRMED |
| 3 | Ekte brukerdata eller testdata? | Ekte data om én person: eieren selv. Bildene viser initialer, egne resultater, eget utstyr og **serienummeret på et våpen**. Det finnes ingen data om andre brukere. | CONFIRMED |
| 4 | DEV, PROD eller begge? | DEV er bekreftet. PROD er ikke undersøkt fordi det er forbudt. | DEV: CONFIRMED · PROD: NOT VERIFIED |
| 5 | Kan bildene leses uten innlogging? | **Ja.** Hver fil hentes uten innlogging og uten nøkkel hvis man kjenner hele adressen. Liste over filer gis ikke til anonyme (avvist). Adressene inneholder to tilfeldige ID-er og kan ikke gjettes i praksis. | CONFIRMED |
| 6 | Hvilken påmeldingsliste og hvilke arbeidsfiler ligger i bygget? | Tre DFS-startlister: Romjulscup påmelding (HTML), en stevneside for samme stevne (HTML) og en tekstfil med startliste for et annet stevne. I tillegg 11 PDF-er (Skytterboka og DFS-utdrag, med kopier), 4 skjermbilder av appen og 1 skjermbilde av en filmappe. | CONFIRMED |
| 7 | Inneholder filene ekte personopplysninger? | **Ja, i de tre startlistene.** Til sammen ca. 80 navneoppføringer for andre skyttere, med skytterlag og klasse. Ingen e-postadresser, telefonnumre eller fødselsdatoer. Skjermbildene i `public/` viser kun appens grensesnitt. | CONFIRMED |
| 8 | Er filene tilgjengelige fra en offentlig app? | **DEV-appen er publisert som privat side.** Alle adresser, også forsiden og arbeidsfilene, sendes videre til Bolts innloggingsside. Filene ligger altså i det publiserte DEV-bygget, men er ikke åpne for anonyme i dag. | DEV i dag: CONFIRMED · tidligere synlighet og PROD: NOT VERIFIED |
| 9 | Finnes det logger som kan avklare uautorisert tilgang? | Ikke tilgjengelig med verktøyene i denne fasen. Lagringslogger finnes i Supabase-dashbordet, men hvor lenge de lagres avhenger av abonnementet. Tilgangslogger for Bolt Hosting er ikke tilgjengelige. | NOT VERIFIED |

### Vurdering

Det er funnet to forhold. Begge registreres som **prioriterte avvik**:

**AVVIK-B00-1 – Startlister med andre skytteres navn ligger i det publiserte bygget (PRIV-02).**
- Risikonivå i DEV i dag: **lav**. Siden er privat.
- Risikonivå hvis det samme bygget er eller har vært publisert offentlig, for eksempel i PROD eller i en tidligere offentlig DEV-versjon: **middels**.
- Det gjelder tredjeparters navn, satt i sammenheng med skytterlag og stevnedeltakelse.
- Det begrensende momentet er at DFS selv publiserer startlistene offentlig.
- Status: **betinget prioritert avvik** inntil PROD og tidligere synlighet er avklart.

**AVVIK-B00-2 – Offentlig lesbare skjermbilder med våpenserienummer (PRIV-01).**
- Gjelder kun eierens egne data, i DEV.
- Filene kan bare nås med eksakt adresse, og adressen er bare lagret i eierens egne rader.
- Risikonivå: **lav**.
- Våpenserienummer er likevel sikkerhetsmessig følsomt og bør ikke være offentlig lesbart.

Det finnes **ingen** indikasjoner på at andre brukeres opplysninger ligger i offentlige bøtter.

---

## 2. Detaljer – bildemapper (DEV)

| Bøtte | Offentlig | Objekter | Grenser | Anonym lesing | Innhold |
|---|---|---|---|---|---|
| monitor-photos | ja | 3 (ca. 360 kB) | ingen størrelses- eller typegrense | **Ja** via offentlig adresse (svar 200, bilde). Liste avvist (400). | 3 skjermbilder fra eierens administratorkonto. Filene er PNG selv om navnet sier jpg. |
| target-images | ja | 0 | ingen | Ville vært ja for nye filer | – |
| avatars | ja | 0 | 2 MB, jpeg/png/webp | Ville vært ja for nye filer, og egen policy «alle kan se» | – |
| field-figures | ja | 71 | – | ja (ønsket) | DFS-figurer, ingen personopplysninger |
| scorecard-originals | **nei** | 28 | – | nei | AI-originaler, korrekt privat |

Bruk i databasen:
- 1 hold og 2 delhold peker til monitor-photos.
- 0 rader peker til target-images.
- 0 profiler har profilbilde.

Viktig om offentlige bøtter: tilgangsreglene i databasen styrer bare listing og innlogget API. Den offentlige adressen leverer alltid filen, uansett tilgangsregler.

**Kontrollens egen påvirkning:** Det er gjort 4 anonyme forespørsler mot lagringen: 3 bildehentinger og 1 listeforsøk. Disse vil vises i eventuelle logger med dagens dato. Bildene ble åpnet midlertidig for å klassifisere innholdet, og den midlertidige kopien er slettet.

---

## 3. Detaljer – arbeidsfiler i `public/`

Vite kopierer alt i `public/` uendret inn i bygget, og Bolt Hosting publiserer bygget. Ingen av filene under brukes av appen.

| Type | Antall | Personopplysninger | Merknad |
|---|---|---|---|
| DFS-startliste / påmelding (HTML) | 2 | Ja: navn, skytterlag, klasse (ca. 34 + 22 oppføringer) | Samme stevne |
| Startliste (tekstfil med HTML) | 1 | Ja: navn, skytterlag, klasse (ca. 24 oppføringer) | Annet stevne |
| Skytterboka og DFS-utdrag (PDF) | 11 | Ikke gjennomgått i detalj. Offentlige DFS-publikasjoner. | Opphavsrett. 2–3 identiske kopier. Til sammen ca. 27 MB. |
| Skjermbilder av appen (PNG) | 4 | Nei | Viser kun grensesnitt |
| Skjermbilde av filmappe (PNG) | 1 | Nei. Viser et lokalt brukernavn og en mappestruktur. | Lav risiko |

Mappene `public-clean/` og `public-assets/` publiseres ikke, men inneholder kopier av skjermbilder. De skal holdes utenfor Git (se implementeringsplanen).

Mappen `dist/` (lokalt bygg) finnes ikke i arbeidsområdet nå. Konklusjonen om at filene publiseres bygger på hvordan Vite fungerer og på tidligere byggelister.

---

## 4. Forslag til skadebegrensning (krever godkjenning – ikke utført)

Rekkefølgen er prioritert. Alle tiltak kan reverseres, bortsett fra der det er merket.

1. **Avklar PROD-eksponering med én gang.** Dette gjør eieren, ikke Bolt-agenten.
   - Er PROD-frontend publisert fra dette prosjektet?
   - Er den offentlig?
   - Hvis ja: åpne PROD-adressen etterfulgt av filnavnet til en startliste i et privat nettleservindu, og noter svaret.
2. **Avklar tidligere synlighet for DEV.** Har DEV-siden noen gang vært publisert som offentlig? Dette kan sjekkes i Bolt (publiseringsinnstillinger og versjonshistorikk).
3. **Flytt arbeidsfilene ut av `public/`** til en mappe som verken publiseres eller legges i Git. Publiser deretter DEV på nytt.
   - Dette er en filflytting, ikke sletting, og kan reverseres.
   - Planlagt i P4-B.1 (PRIV-02).
4. **Gjør `monitor-photos`, `target-images` og `avatars` private**, og bytt visningen til tidsbegrensede adresser, slik `scorecard-originals` allerede gjør.
   - Krever samtidig kodeendring, ellers slutter eksisterende bilder å vises.
   - Planlagt i P4-B.1 (PRIV-01).
   - Mellomløsning som kan gjøres uten kode: eieren vurderer selv om de 3 egne skjermbildene skal fjernes.
5. **Søkemotorer:** private sider indekseres ikke. Hvis PROD har vært offentlig med filene, bør man:
   - fjerne filene;
   - legge inn en `robots.txt` som stenger alt utenom appen;
   - be om fjerning i Google Search Console.
6. **Logger:** hvis punkt 1 eller 2 viser offentlig eksponering, sjekk lagrings- og tilgangslogger i Supabase-dashbordet og hos hosting-leverandøren for den aktuelle perioden, før de roteres bort.
7. **GDPR art. 33 (melding til Datatilsynet innen 72 timer):**
   - Plikten gjelder bare hvis bruddet sannsynligvis medfører risiko for de registrerte.
   - Med dagens funn (privat DEV-side, opplysninger som DFS allerede publiserer, ingen kontaktopplysninger) er risikoen vurdert som lav. Melding er etter denne vurderingen sannsynligvis ikke nødvendig.
   - Avvik skal uansett dokumenteres internt (art. 33 nr. 5). Denne rapporten kan brukes som dokumentasjon.
   - Hvis PROD har vært offentlig med filene, må vurderingen gjøres på nytt. Fristen løper fra man blir kjent med bruddet.
   - Dette er ikke juridisk rådgivning. Vurderingen bør bekreftes av den behandlingsansvarlige.

---

## 5. Påvirkning på funnregisteret

- **PRIV-01:** evidensen er oppdatert. Anonym lesing er påvist, og innholdet er klassifisert (eiers egne data, inkludert våpenserienummer). Alvorlighetsgrad uendret (HIGH), fordi nye bilder fra alle brukere ville blitt offentlige.
- **PRIV-02:** innholdet er endret fra SUSPECTED til **CONFIRMED** (tredjeparters navn). Publisering til privat DEV er CONFIRMED. Offentlig eksponering er NOT VERIFIED.
- Nye kontrollpunkter i registeret: **NV-B00-1** (PROD-eksponering), **NV-B00-2** (tidligere synlighet for DEV) og **NV-B00-3** (logger).
