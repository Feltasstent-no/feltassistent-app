# P4-B.0.3 – Veiledning: koble Feltassistenten til privat GitHub-repository

Erstatter `P4-B0-GITHUB-VEILEDNING.md`. Ingenting er opprettet eller lastet opp automatisk. Kun prosjekteier kan koble til GitHub.

## 0. Viktig om hvordan Bolt bruker GitHub

- Bolt lager en commit automatisk **hver gang** prosjektet endres, og skyver den til grenen som er valgt i GitHub-menyen.
- Grener kan ikke slås sammen i Bolt. Det skjer via pull request i GitHub.
- Frakobling fra repositoryet er permanent. Prosjektet kan ikke kobles til samme repository igjen.
- **Konsekvens:** Hvis `main` beskyttes før Bolt er flyttet til en annen gren, stopper synkroniseringen. Rekkefølgen under må derfor følges.

Kilde: https://support.bolt.new/integrations/git

## 1. Før tilkobling (eier)

1. Be Bolt kjøre `node scripts/ci/check-gitignore.mjs` rett før tilkobling. Den må vise «alle 19 påkrevde ekskluderinger finnes». `.gitignore` er tilbakestilt to ganger ved gjenoppretting av arbeidsområdet (GIT-01).
2. Ta en lokal kopi utenfor Bolt av revisjonspakken (zip). Den lastes ikke opp.
3. De 33 private arbeidsfilene (REC-01) finnes ikke i prosjektet og lastes ikke opp.

## 2. Opprett og koble til (eier, i Bolt)

1. Klikk **GitHub-ikonet** øverst til høyre.
2. Første gang: logg inn på GitHub og installer **Bolt.new (by StackBlitz)**. Velg **Only select repositories**.
3. Repository-navn: **`feltassistenten`**.
4. Klikk **Create repository**. Repositoryet opprettes som **privat**. Ikke gjør det offentlig.
5. Bolt gjør første commit på `main` automatisk.

## 3. Kontroll av opplastede filer (eier, i GitHub)

1. Repositoryet er merket **Private**.
2. Forventet innhold: ca. 687 filer. Mappene `src`, `supabase`, `docs`, `scripts`, `public`, `.github` og konfigurasjonsfiler i roten.
3. Skal **ikke** finnes:
   - `.env` eller andre `.env.*`-filer;
   - zip-filer;
   - mappene `dist`, `node_modules`, `_privat`, `.v3`, `supabase/.temp`;
   - filer som starter med `.tmp-`;
   - pdf-, html- eller txt-filer og skjermbilder i `public`.
4. Funn av noe på listen: ikke gjør noe mer. Gi beskjed. Ikke slett historikk selv.

## 4. CI-verifikasjon

1. Gå til **Actions**. Arbeidsflyten **CI** skal ha kjørt på første commit.
2. Jobbene «Bygg, tester og ratchet-kontroller», «Avhengigheter» og «Hemmelighetsskanning» skal være grønne.
3. «Deployment Scope Gate» kjører kun på pull requests og vises ikke her.
4. Rød jobb: send skjermbilde av feilmeldingen. Ikke endre noe.

## 5. Baseline-tag

1. **Releases → Draft a new release → Choose a tag**: skriv `baseline-p4-b0-2026-12-07`, mål `main`.
2. Tittel: «P4-B.0 baseline (verifisert P4-B.0.3)».
3. Beskrivelse: 671/671 hovedtester, 13/17 ballistikk, 182 typefeil, build OK. Åpne avvik: REC-01, PROD-ASSET-01.
4. Publiser. En release distribuerer ingenting.

## 6. Grenstrategi (rekkefølgen er viktig)

1. I Bolt: GitHub-ikonet → **Create branch** → `develop`. Bolt jobber nå på `develop` (hake ved grenen).
2. Kontroller i GitHub at `develop` finnes.
3. Først nå: beskytt `main` (punkt 7).

| Gren | Bruk |
|---|---|
| `main` | Godkjent, verifisert tilstand. Kun via pull request med grønn CI. Bolt skal aldri stå på denne grenen etter punkt 6. |
| `develop` | Bolts arbeidsgren. All daglig endring havner her automatisk. |
| `fase/<navn>` | Valgfritt: egen gren per godkjent fase, opprettet fra `develop` i Bolt. |

Hver fase avsluttes med pull request `develop` → `main` etter godkjenning.

## 7. Beskyttelse av `main` (eier, i GitHub)

**Settings → Rules → Rulesets → New branch ruleset**, mål `main`:
- Require a pull request before merging.
- Require status checks to pass: «Bygg, tester og ratchet-kontroller», «Avhengigheter (ingen nye high/critical)», «Hemmelighetsskanning (gitleaks, full historikk)», «Deployment Scope Gate».
- Block force pushes. Restrict deletions.

**Settings → Code security:** slå på Secret scanning og Push protection.

**Issues → Labels:** opprett `deploy:<funksjonsnavn>` (f.eks. `deploy:dfs-sync`), `db-migration` og `scope:prod-assets`.

## 8. Kontroll av at ingen automatisk distribusjon er aktivert

1. **Settings → GitHub Apps / Integrations:** kun Bolt.new (by StackBlitz) skal ha tilgang. Ingen Vercel-, Netlify- eller annen hostingapp.
2. **Settings → Webhooks:** tom liste.
3. **Settings → Environments** og **Deployments** i repositoryet: tom.
4. **Ikke** koble repositoryet til Vercel eller andre tjenester. `vercel.json` ligger i repositoryet. En tilkobling kan føre til automatisk PROD-distribusjon og overskriving av fungerende logoer (PROD-ASSET-01).
5. CI-arbeidsflyten har kun lesetilgang og inneholder ingen distribusjonssteg.
6. Publisering i Bolt Hosting skjer kun når noen trykker Publish. En commit publiserer ikke.

## 9. Etter tilkobling (oss, etter godkjenning)

- Prøve-pull request uten reelle endringer i funksjoner for å teste Scope Gate.
- REL-01 lukkes når CI er grønn og baseline-taggen finnes.
