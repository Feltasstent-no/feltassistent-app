# OPT-IMG-01 – Analyse av bildekomprimering (P4-B.1)

Kun analyse. Ingen bilder er endret eller komprimert på nytt, og det er ikke gjort noen AI-kall. Tallene er aggregater (antall, snitt, min, maks) uten innhold, filnavn eller bruker-ID-er.

## 1. Eksisterende komprimering

Felles hjelpefunksjon `src/lib/image-compression.ts` (biblioteket browser-image-compression):
- lengste side maks 1600 px;
- mål 0,7 MB;
- startkvalitet 0,7.

Den beholder originalen hvis resultatet ikke blir mindre, og gjør det samme ved feil. GIF og SVG hoppes over. Omkodingen fjerner EXIF-metadata, inkludert GPS.

## 2. Opplastingspunkter

| Bildetype | Opplastingspunkt | Komprimeres? | Bøtte | Metadata |
|---|---|---|---|---|
| Monitorbilder (stevne/match) | HoldImageUpload, MatchActive (2 steder), CompletedHoldDetail (2), match-service, offline-kø | Ja: felles funksjon + egen nedskalering til JPEG | monitor-photos (**offentlig**) | Fjernes |
| Treningsbilder | training-session-service, TrainingDetail | Ja, men **to ganger** (felles funksjon og så ny JPEG-koding med kvalitet 0,7) → unødvendig kvalitetstap (IMG-02) | target-images (offentlig) | Fjernes |
| Gravlapper / monitorbilder til AI-Resultatimport | import-service, collection-service | **Nei – originalen lagres uendret** (bevisst: dokumentasjonsverdi og SHA-256-duplikatkontroll) | scorecard-originals (privat) | **Beholdes**, også GPS hvis bildet har det, og sendes til AI-leverandøren (PRIV-05) |
| Utsnitt (crops) | ScorecardCropDialog, seriekort | Lagres **ikke som filer**; kun koordinater, tegnes fra originalen | – | – |
| Miniatyrbilder | Flerbildeimport | Lagres **ikke**; vises kun lokalt i nettleseren | – | – |
| Profilbilder | Ingen opplasting finnes i appen | – | avatars (offentlig, 2 MB, tom) | – |
| Referansefigurer (admin) | AdminFieldFigures | Nei (PNG/SVG, små filer) | field-figures (offentlig, tilsiktet) | – |
| Gammel kode | CompetitionRun.old.tsx | Ubrukt fil (ARC-01) | – | – |

Tilleggsfunn IMG-03: offline-køen og monitoropplastingen merker andre filformater som JPEG uten å konvertere dem. Filtype og innhold kan da avvike.

## 3. Lagring i dag (DEV, aggregert)

| Bøtte | Objekter | Snitt | Min–maks | Totalt | Format |
|---|---|---|---|---|---|
| scorecard-originals | 28 | 887 kB | 352 kB – 4,9 MB | 24,2 MB | JPEG |
| monitor-photos | 3 | 116 kB | 104–125 kB | 0,34 MB | JPEG |
| field-figures | 71 | 6 kB | 0–44 kB | 0,43 MB | PNG/SVG |
| target-images, avatars | 0 | – | – | – | – |

**Duplisert lagring i AI-Resultatimport:**
- 33 registrerte filreferanser fordeler seg på 29 ulike filinnhold, altså opptil 4 tilfeller av samme bilde. Duplikatkontrollen (spør brukeren) forklarer dette, så det er tilsiktet.
- 0 filer uten referanse.
- 21 filer ligger i oppryddingskøen (utløpte importer, 7 døgn).

**Grenser:**
- Appen avviser filer over 25 MB.
- AI-avlesning tar bilder opp til 8 MB (likt i appen og på serveren).
- monitor-photos og target-images har ingen størrelses- eller typegrense i bøtten.

## 4. Vurdering

- **97 % av lagringen** er originaler til AI-Resultatimport. Monitor- og treningsbilder er allerede små.
- **AI-kvalitet:** Bildet sendes til AI med høy detaljgrad. Ifølge leverandørens dokumentasjon skaleres slike bilder ned på serversiden for flere modeller (typisk til maks ca. 2048 px). Det betyr trolig at piksler utover dette ikke gir bedre avlesning. **Ikke verifisert for den valgte modellen.** Det kan ikke bekreftes uten AI-kall, og AI-kall er ikke godkjent nå.
- **Mulig besparelse (estimat, ikke målt):**
  - En egen AI-kopi med maks 2560 px og JPEG-kvalitet 0,9 kan redusere opplastet mengde til AI med ca. 30–60 % for store mobilbilder.
  - Med et snitt på 0,9 MB per original og 20 000 importer per år blir lagringen ca. 18 GB per år før opprydding. Rydding av utløpte importer reduserer dette allerede.
  - Gevinsten er først og fremst raskere opplasting på mobil og lavere AI-kostnad, ikke lagringskostnad.

## 5. Foreslått strategi per bildetype (krever godkjenning)

| Bildetype | Forslag | Begrunnelse |
|---|---|---|
| Originaler til AI-Resultatimport | **Lagres uendret** (dokumentasjon og duplikatkontroll). Beslutning om GPS (PRIV-05): enten fjerne kun GPS i en egen AI-kopi, eller dokumentere at originalen beholdes. Valgfritt senere: egen AI-kopi (maks 2560 px, JPEG 0,9), men først etter en godkjent sammenligningstest med lav og kjent kostnad. | Originalens dokumentasjonsverdi; AI-kvalitet skal ikke forringes |
| Monitorbilder (stevne/match) | Behold dagens 1600 px / 0,7 MB. Sett bøttegrense 2 MB og kun JPEG/PNG/WEBP. Gjør bøtten privat (PRIV-01). Rett IMG-03. | Allerede effektivt |
| Treningsbilder | Ett komprimeringssteg (1600 px, kvalitet 0,8). Bøttegrense 2 MB og typegrense. Privat bøtte (PRIV-01). | Fjerner dobbel omkoding |
| Profilbilder (når de innføres) | 512 px, JPEG/WEBP, maks 2 MB (finnes), metadata fjernet | Små visningsbilder |
| Referansefigurer (admin) | Kun PNG, eller SVG med rensing; grense 1 MB | Admin-opplasting, offentlig bøtte |
| Alle | Ingen rekomprimering av eksisterende bilder. Nye regler gjelder kun nye opplastinger. | Krav fra eier |

Format: JPEG beholdes som standard av hensyn til kompatibilitet og AI-leverandør. WEBP vurderes kun for visningskopier.
