# P4-B.0 – Veiledning: privat GitHub-repository

> **Erstattet av `P4-B03-GITHUB-VEILEDNING.md` (P4-B.0.3).** Denne versjonen anbefalte å beskytte `main` mens Bolt arbeider der. Bolt lager commits automatisk ved hver endring, så det stopper synkroniseringen. Bruk den nye veiledningen.

**Ikke start før filkontrollen i P4-B.0 er godkjent.** Ingenting er opprettet eller lastet opp automatisk.

## 1. Før tilkobling (eier)

1. Les gjennom sluttrapporten for P4-B.0 og godkjenn filkontrollen.
2. Avklar PRIV-01b, det vil si eiers eget navn i 3 testfiler: skal det pseudonymiseres eller beholdes?
3. Mappen med private arbeidsfiler og revisjonspakken (zip) er utelatt fra Git. Ta gjerne en egen kopi av dem lokalt, utenfor Bolt.

## 2. Koble til GitHub i Bolt (eier – kun eier kan gjøre dette)

1. Åpne prosjektet i Bolt og klikk **GitHub-ikonet** øverst.
2. Logg inn på GitHub og installer **Bolt GitHub App**.
3. Velg **«Only select repositories»**, ikke «All repositories».
4. Velg **Create repository**. Gi det et navn, for eksempel `feltassistenten`. Repositoryet opprettes **privat**.
5. Bolt gjør den første innsjekkingen automatisk på grenen `main`.
6. **Merk:** Frakobling fra GitHub kan ikke angres i Bolt. Ikke koble fra uten avtale.

## 3. Kontroll rett etter første opplasting (eier, i GitHub)

1. Kontroller at repositoryet er merket **Private**.
2. Kontroller at følgende **ikke** finnes i repositoryet:
   - mappen `_privat`;
   - filer som heter `.env`;
   - zip-filer;
   - html-, pdf- eller txt-filer i `public`.
3. Gå til **Actions** og kontroller at arbeidsflyten **CI** har kjørt og er grønn.
   - Hvis den er rød: ikke gjør noe mer, men send oss skjermbilde av feilen.

## 4. Baseline-tag

1. I GitHub: **Releases → Draft a new release → Choose a tag**.
2. Skriv `baseline-p4-b0-2026-12-07` og velg grenen `main`.
3. Tittel: «P4-B.0 baseline». Lim inn kontrollsummen fra `docs/p4-baseline/P4-B0-BASELINE.md`, kapittel 2.
4. Publiser releasen. Den gjør ingen distribusjon, den markerer kun versjonen.

## 5. Grenstrategi

| Gren | Bruk |
|---|---|
| `main` | Godkjent, verifisert tilstand. Endres kun via pull request med grønn CI. |
| `develop` | Samlegren for godkjent arbeid i en fase. Opprettes i Bolts GitHub-meny. |
| `fase/<navn>` | Én gren per godkjent fase, f.eks. `fase/p4-b1-personvern`. |
| `hotfix/<navn>` | Akutte rettelser fra `main`. |

Bolt arbeider på den grenen som er valgt i GitHub-menyen. Sammenslåing skjer i GitHub via pull request.

## 6. Beskyttelse av `main` (eier, i GitHub)

**Settings → Branches → Add branch ruleset** for `main`:
- Require a pull request before merging.
- Require status checks to pass. Velg:
  - «Bygg, tester og ratchet-kontroller»;
  - «Avhengigheter»;
  - «Hemmelighetsskanning»;
  - «Deployment Scope Gate».
- Block force pushes.
- Restrict deletions.

**Settings → Code security:** slå på Secret scanning og Push protection.

## 7. Etiketter for pull requests

Opprett etikettene under **Issues → Labels**:
- `deploy:<funksjonsnavn>`, for eksempel `deploy:dfs-sync`. Påkrevd når en serverfunksjon endres.
- `db-migration`. Påkrevd for en ny databasemigrering. Kun additive endringer slippes gjennom.

CI distribuerer **aldri** noe. Distribusjon skjer kun manuelt etter egen godkjenning, med Scope Gate.

## 8. Etter tilkobling (oss, etter godkjenning)

- Teste Scope Gate på en prøve-pull request uten reelle endringer i funksjoner.
- Lukke REL-01 når CI er grønn og baseline-taggen finnes.
