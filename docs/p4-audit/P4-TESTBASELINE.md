# P4 – Dokumentert testbaseline

Kjørt på nytt 2026-12-07 (P4-B.0) i Bolt DEV-arbeidsområdet. Resultatet er identisk med auditen (P4-A.1 §3). Node 24.23.0, npm 11.21.3.

Denne baselinen er referansen for CI-regelen «ingen nye feil» (se `P4-B0-IMPLEMENTERINGSPLAN.md` §E). Eksisterende feil er **kjente og ikke rettet**. Tallene kan bare gå ned.

## 1. Sammendrag

| Kontroll | Kommando | Resultat | CI-regel |
|---|---|---|---|
| Hovedtester | `npm test` | **652/652 bestått**, 31 filer, 0 feilet | Alle må bestå; antall ≥ 652 |
| Ballistikk | `npm run test:ballistics` | **13/17** (4 kjente feil) | Maks de 4 kjente feilene under |
| Typesjekk | `npm run typecheck` | **185 typefeil** | ≤ 185 totalt og ingen økning per fil |
| Bygg | `npm run build` | OK. Advarsel om én stor JS-fil (ca. 2,1 MB, 553 kB komprimert). | Bygg må lykkes |
| Avhengigheter (produksjon) | `npm audit --omit=dev` | 3 high (react-router, react-router-dom, ws) | Ingen nye high/critical |
| Avhengigheter (alle) | `npm audit` | 24: 1 critical, 15 high, 6 moderate, 2 low | Ingen økning |
| Database-advisor sikkerhet | Supabase advisor | 37 advarsler (2 anon, 35 innlogget SECURITY DEFINER) | Ingen økning |
| Database-advisor ytelse | Supabase advisor | 303 | Ingen økning |

## 2. De 4 kjente ballistikkfeilene

| Test | Årsak (fra audit §3.1) |
|---|---|
| BC 0.6 / V0 800: Null ved 300 m gir 0 knepp | Feil i testen (verdien 0 tolkes som «mangler») |
| Norma 6.5 DL: Vind snittavvik ≤ 1,0 knepp | Vindmodellen undervurderer ved lang avstand og sterk vind |
| Norma 6.5 DL: Vind maks avvik ≤ 2,5 knepp | Samme |
| Norma 6.5 DL: Vind 94 % innenfor 2 knepp | Følge av de to over (31/33 = 93,9 %) |

## 3. Typefeil – fordeling

**Per feilkode:**

| Kode | Antall | Betydning |
|---|---|---|
| TS2339 | 75 | Egenskap finnes ikke på typen (mest utdaterte databasetyper) |
| TS6133 | 33 | Ubrukt variabel/import |
| TS2551 | 32 | Egenskap finnes ikke (med forslag) |
| TS18047 | 11 | Mulig null |
| TS2345 | 10 | Feil argumenttype |
| TS18048 | 8 | Mulig undefined |
| TS2353 | 7 | Ukjent felt i objekt |
| TS2322 | 7 | Feil tilordningstype |
| TS2724 | 1 | Ukjent eksport |
| TS2367 | 1 | Sammenligning uten overlapp |

**Per fil (baseline for ratchet):**

| Fil | Antall |
|---|---|
| pages/CompetitionRun.old.tsx | 34 |
| pages/Weapons.tsx | 24 |
| pages/CompetitionStages.tsx | 24 |
| pages/BallisticProfileDetail.tsx | 16 |
| pages/MatchConfigure.tsx | 10 |
| components/ActiveSetupSelector.tsx | 9 |
| pages/Admin.tsx | 6 |
| lib/barrel-lifespan.ts | 6 |
| pages/MatchPreview.tsx | 5 |
| pages/Competitions.tsx | 4 |
| components/match/ConfigureHoldEditor.tsx | 4 |
| pages/Rifles.tsx, pages/CompetitionConfigure.tsx, components/match/ActiveHoldScreen.tsx, components/AdminLicenses.tsx, components/AdminFieldFigures.tsx | 3 hver (15) |
| pages/CompetitionStart.tsx, pages/CompetitionDetail.tsx, pages/Ballistics.tsx | 2 hver (6) |
| 22 filer med 1 feil hver | 22 |
| **Sum** | **185** |

## 4. Testdekning – kjente hull (fra audit §3.2)

Mangler automatiske tester for:
- Stripe-webhook, checkout, kundeportal og start-trial;
- admin-sletting;
- innlogging og ProtectedRoute;
- offline- og opplastingskø;
- felt- og banestevneflyt;
- RLS-tilgang (eier, annen bruker, anonym);
- knepptabell-grensesnittet.

Disse legges til i fasene som retter de tilhørende funnene. Testene utfører ingen betalte AI-kall, ingen Stripe-livekall og ingen DFS-forespørsler.
