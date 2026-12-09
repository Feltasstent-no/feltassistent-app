# P3-B.1.B – Analyse av skuddplassering på den digitale skiven

Kun analyse. Ingen kode, database eller serverfunksjon er endret.

## Eksempelet 50/3* og 52,4

Lagret serie i DEV (eldre import, uten lagret originalbilde):

| Skudd | Verdi | Pil lest av AI | Tegnes i dag |
|---|---|---|---|
| 1 | X.3 | S (ned) | ned |
| 2 | *.7 | NW (opp venstre) | rett opp (pilen ignoreres) |
| 3 | *.6 | NE (opp høyre) | nede til høyre, kl. 4 (pilen ignoreres) |
| 4 | X.3 | W (venstre) | venstre |
| 5 | *.5 | SW (ned venstre) | nede til venstre, kl. 8 (tilfeldigvis nær riktig) |

- Etter pilene: 3 til venstre, 1 til høyre og 1 rett ned.
- På skiven i dag: 2 til venstre, 1 til høyre, 1 opp og 1 ned.
- På gravlappen: 4 til venstre og 1 til høyre.

Poengsum og desimalsum er riktige, fordi de bare bygger på verdiene.

## Dataflyten trinn for trinn

1. **Originalbilde:** lagres uendret.
2. **AI-avlesning:** leser verdi, innertier og desimal per skudd. Dette fungerer.
3. **Enkelttreff:** AI-en blir aldri bedt om å finne treffhullene i skivebildet på gravlappen. Den leser bare
   den trykte pilen ved siden av verdien, og bare når pilen er tydelig.
4. **Koordinater:** finnes ikke. Kontrakt v1–v3 har bare pilretning i 8 sektorer à 45°, pluss sentrum.
   Skivebildet blir bare rammet inn med en boks (`targetBox`) til utsnitt, og den brukes ikke til
   plassering. Feltet `estimatedCoordinates` er alltid tomt.
5. **Normalisering:** ugyldige retninger blir tomme. Ingen retning går tapt for gyldige verdier.
6. **Orientering:** riktig. Nord er opp og vest er venstre. Det er ingen speilingsfeil.
7. **Lagring:** retning og usikkerhetsflagg lagres per skudd. Det finnes ingen kolonner for x/y.
8. **Tegning på skiven** (`src/lib/target-display.ts`):
   - **Feil 1, innertiere:** pilen ignoreres helt (`scoreZone` linje 122, `groupKey` linje 145).
     Innertiere fordeles jevnt rundt sentrum (0°, 120°, 240°) uansett hva pilen viser. Dette er
     hovedårsaken i eksempelet.
   - **Feil 2, desimalen:** den brukes ikke til avstand fra sentrum. Avstanden følger et fast mønster
     (midt i ringen, eller 35 % / 65 % av ringbredden). En *.7 og en *.5 tegnes like langt fra sentrum.
   - **Begrensning 3, pilen er grov:** den gir bare 45° nøyaktighet. Et skudd litt til venstre for loddlinjen
     får pilen «S» og tegnes rett ned. Dette forklarer trolig hvorfor gravlappen viser 4 til venstre og ikke 3.
     Det kan ikke bekreftes uten originalbildet.
9. **Reserveløsning:**
   - Tiere uten pil fordeles jevnt i tierringen.
   - Skudd under 10 uten pil plasseres ikke, men vises i raden «Uten retning».
   - Ingenting av dette lagres.
   - Merkingen «Illustrativ plassering» står alltid på skiven.
   - Visningen for målte treff (`measuredHits`) finnes, men brukes ikke av noen skjerm.

**Rotårsak:**
- Avviket oppstår i tegningen (trinn 8), fordi innertiere mister pilen og desimalen ikke brukes.
- I tillegg kommer en grunnleggende begrensning i avlesningen (trinn 3–4): det finnes bare grove piler, ingen
  treffpunkter.

## Berørte filer og funksjoner

| Del | Filer |
|---|---|
| Fase 1 (bare visning) | `src/lib/target-display.ts` (`scoreZone`, `illustrativePlacements`, `groupKey`), `src/components/DigitalTarget.tsx` (merketekst og sektor for valgt skudd), `src/lib/target-display.test.ts`, eventuelt `src/lib/p2b71.test.tsx` |
| Bruker skiven, ingen endring | `SessionImportTargets.tsx`, `ScorecardSeriesGrid.tsx`, `ScorecardSeriesViewer.tsx` |
| Fase 2 (krever egen godkjenning) | `supabase/functions/scorecard-analyze/handler.ts`, `src/lib/scorecard/ai-contract.ts`, `types.ts`, `import-payload.ts`, ny tilleggsmigrering, og `DigitalTarget.tsx` (`measuredHits`) |

## Forslag til korrigering

**Fase 1: riktig bruk av data vi allerede har.** Ingen AI-endring, ingen redistribusjon og ingen databaseendring.
1. Innertiere med pil tegnes i pilens sektor, innenfor innertiersirkelen.
2. Avstand fra sentrum regnes ut fra desimalen, lineært innenfor ringen skuddet traff, og holdes alltid
   innenfor den ringen.
   - Eksempel: *.7 tegnes nærmere sentrum enn *.5, og X.4 nærmere enn X.3.
   - Uten desimal: dagens midtplassering.
3. Skudd i samme sektor spres bare så mye at de ikke overlapper, og alltid innenfor ±22,5°.
4. Ny merketekst:
   - «Plassering etter pil (±22,5°) og desimal – ikke målte treffpunkter».
   - Skudd uten pil vises som før i egen rad.
5. Originalutsnittet vises fortsatt ved siden av, der det finnes.

**Fase 2 (valgfri): treffpunkter lest fra skivebildet på gravlappen.**
- Krever ny AI-kontrakt (v4), endring og redistribusjon av scorecard-analyze, en ny tilleggskolonne og nye
  AI-kall.
- Treff kan bare knyttes til skudd når skivebildet viser skuddnumre.
- Slike punkter skal merkes «Estimert fra bilde», aldri «Målt treff».
- AI-ens presisjon på posisjoner i bilder er usikker og må måles mot et referansesett før den tas i bruk.

## Testgrunnlag og akseptansekriterier (fase 1)

1. **52,4-serien:** hvert merke ligger innenfor ±22,5° av sin pil, også innertierne. Fordelingen blir
   3 venstre / 1 høyre / 1 ned, slik pilene sier.
2. **Desimal:** høyere desimal gir alltid kortere avstand til sentrum. Merket ligger alltid i ringen skuddet
   scoret i.
3. **Speiling:** W gir merke til venstre, E til høyre og N opp.
4. **Uten pil:**
   - Skudd 1–9 uten pil plasseres ikke.
   - Tiere og innertiere uten pil beholder dagens fordeling.
   - Bom og ugyldige verdier plasseres ikke.
5. **Ingenting endres i data:**
   - Sum, innertiere og desimalsum er uendret.
   - Referansene Ørsta 348/17, Ørskog 344/15 + 50/2, Sunnylven 341/9 og Kongsberg 343/10 består.
6. Visningen er lik ved hver opptegning og lagres aldri.
7. Teksten sier aldri «målt».
8. Eksisterende tester som krever jevn fordeling av innertiere og ingen sektor for innertiere (linje 103 og
   230–237) må oppdateres. De beskriver dagens feil.
9. Eieren kontrollerer visuelt mot en ekte gravlapp med bilde. Serien med 52,4 har ikke lagret originalbilde.

## Konsekvenser for tidligere lagrede resultater

- Fase 1 er ren visning. Alle lagrede resultater med pil og desimal får automatisk bedre plassering.
- Ingen data endres, ingen ny avlesning skjer, og poengsummene påvirkes ikke.
- Resultater uten pil ser ut som før.
- I fase 2 kan eldre resultater bare få treffpunkter ved ny avlesning, etter godkjenning per tilfelle. Det
  skjer aldri automatisk.

## Må scorecard-analyze endres eller redistribueres?

- **Fase 1:** nei. Verken endring eller redistribusjon.
- **Fase 2:** ja. Det krever endring, redistribusjon og en distribusjonsmetode som bare treffer én funksjon,
  jf. `docs/p3a5/P3A51-VERIFIKASJON.md` del C.
