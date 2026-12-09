# P4-B.0.4 – Kontrollert lokal eksport og GitHub-forberedelse

Dato: 2026-12-07 · Miljø: Bolt DEV · Pakke: `Feltassistenten-P4-B04-Baseline.zip`

Arbeidsflyt: last ned fra Bolt → verifiser lokalt i PowerShell → last opp manuelt til et privat
GitHub-repository. Automatisk GitHub-synkronisering fra Bolt aktiveres **ikke**.

Ingen databaseendringer, ingen serverdistribusjoner, ingen publisering, ingen GitHub-tilkobling.

---

## A. Endelig eksportkontroll

| Kontroll | Resultat |
|---|---|
| Git-ekskluderinger | Var tilbakestilt til standard igjen (GIT-01). De 15 manglende linjene er lagt inn på nytt. `check-gitignore`: alle 19 finnes |
| Filer i eksporten | 689 = 687 versjonerte filer + denne rapporten + filmanifestet |
| Miljøfiler, zip, ferdig app, midlertidige og private filer | 0 i pakken |
| Hemmeligheter og personopplysninger | Skanning av 686 filer: 0 funn |
| Ferdig app (`dist/`) | Bare godkjente ressurser. Skanning: 0 funn (26 filer). Ikke med i pakken |
| Migreringsfiler | 133 filer, alle med. Se D |
| Serverfunksjoner | 8 funksjoner, 13 filer. Kontrollsummer: 13/13 samsvarer med baseline. `dfs-sync/core.js` samsvarer med kildekoden |
| CI | Kan bare lese repositoryet og distribuerer ingenting. Bruker ingen hemmeligheter, bortsett fra GitHubs egen standardnøkkel til gitleaks. Scope Gate kjøres bare ved PR |
| Lockfile og byggefiler | `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig*.json`, `tailwind.config.js`, `postcss.config.js`, `eslint.config.js` og `index.html` er med |
| Deployment Scope Gate | Aktiv, inkludert PROD-ASSET-01 |

Merknader:
- `supabase/functions-deploy-state.json` inneholder Bolts interne prosjektnummer og
  kontrollsummer. Dette er ingen hemmelighet.
- `robots.txt` i den ferdige appen lages av byggeoppsettet i DEV og finnes ikke i `public/`.
  Det er forventet.
- Pakken inneholder ingen tidligere zip-filer. Den gamle auditpakken ligger bare lokalt i Bolt.

## B. Eksportpakke

Innhold: kildekode, migreringer, kildekoden til 8 serverfunksjoner, tester og syntetiske
testdata, CI, auditdokumentasjon, utbedringsregisteret, Deployment Scope Gate og gjeldende
baseline (`scripts/ci/baseline/`).

Filmanifestet `docs/p4-baseline/P4-B04-MANIFEST-SHA256.txt` inneholder SHA-256 for alle filer
i pakken unntatt seg selv. Kontrollsummen for selve zip-filen står i sluttrapporten i chatten.

Pakken er bygget ut fra Git-ekskluderingene, ikke fra en egen liste. Det som er i pakken, er
dermed nøyaktig det Git vil versjonere.

## C. PROD-ressurser (PROD-ASSET-01)

### Tilstand i DEV (ikke endret)

| Fil | Tilstand i DEV | Brukes av |
|---|---|---|
| `public/logo/fa-app-icon-180.png` | Tom (0 byte) | Ikke referert direkte |
| `public/logo/fa-app-icon-192.png` | Tom (0 byte) | Ikke referert direkte |
| `public/logo/fa-app-icon-512.png` | Tom (0 byte) | Ikke referert direkte |
| `public/logo/fa-header.png` | Tom (0 byte) | Logo i toppmenyen, lyst tema |
| `public/logo/fa-app-icon-dark-180.png` | Plassholder 1×1 | Apple Touch Icon |
| `public/logo/fa-app-icon-dark-192.png` | Plassholder 1×1 | Favicon og PWA-ikon 192 |
| `public/logo/fa-app-icon-dark-512.png` | Plassholder 1×1 | PWA-ikon 512, maskerbart ikon, delingsbilde (og:image/twitter:image) |
| `public/logo/fa-header-dark.png` | Plassholder 1×1 | Logo i toppmenyen, mørkt tema |
| `public/icons/fa-app-icon-180/192/512.png`, `fa-app-icon.png` | Ekte PNG (180, 192, 512, 512) | Ikke referert av startside eller manifest |
| `public/favicon.png` | Ekte PNG 32×32 | Ikke referert av startsiden |
| `public/assets/fa-logo-header.png` | Ekte PNG 591×441 | Ikke referert i koden |

### Filer som må sikres fra eksisterende PROD før en fremtidig release

1. `logo/fa-app-icon-dark-180.png`
2. `logo/fa-app-icon-dark-192.png`
3. `logo/fa-app-icon-dark-512.png`
4. `logo/fa-header.png`
5. `logo/fa-header-dark.png`
6. `logo/fa-app-icon-180.png`, `logo/fa-app-icon-192.png`, `logo/fa-app-icon-512.png`
7. `favicon.png` og hele `icons/`
8. `assets/fa-logo-header.png`
9. `manifest.json`, slik PROD faktisk serverer den
10. `<head>`-delen av PROD-startsiden: favicon, apple-touch-icon, manifest og delingsbilder

Fremgangsmåte, ikke utført nå:
- Last ned hver fil fra PROD-domenet og lagre den utenfor repositoryet.
- Registrer størrelse, piksler og SHA-256.
- Sammenlign med DEV.
- Etter distribusjon: last ned de samme adressene på nytt og bekreft samme SHA-256. Dette
  gjelder også når hele build-mappen erstattes.

PROD-ASSET-01 er fortsatt et obligatorisk distribusjonskontrollpunkt. Scope Gate stopper
endringer i `public/logo/`, `public/icons/`, `public/assets/`, `public/favicon.png`,
`public/manifest*.json` og `index.html` uten etiketten `scope:prod-assets`. Ingen ressurser er
endret.

## D. Database og serverfunksjoner

### Migreringer

- **Filer i prosjektet:** 133.
- **Registrert i DEV-databasen:** 134, lest uten endringer.
- **Kjente avvik:**
  1. **Én registrert migrering har ingen fil:** `20260324192210_add_muzzle_velocity_ms_to_ammo_profiles`.
     Den ble kjørt i DEV, men filen finnes ikke. En ny database bygd fra filene alene vil
     mangle denne endringen.
  2. **Rekkefølgen avviker:** `20260316114852_fix_competition_templates_values` er registrert
     rett etter `20260315230808` i databasen, altså før flere eldre filer. Den ble kjørt i en
     annen rekkefølge enn filnavnene tilsier.
  3. **Øvrig historisk drift** er dokumentert i `docs/p4-audit/` og utbedringsregisteret.
- **Utbedring:** Ingen. Ingen migreringer er kjørt, og ingen drift er rettet automatisk.

### Serverfunksjoner

| Funksjon | Kildekode i pakken | Aktiv i DEV | Innlogging kreves |
|---|---|---|---|
| admin-delete-user | Ja | Ja | Ja |
| create-checkout-session | Ja | Ja | Ja |
| create-customer-portal-session | Ja | Ja | Ja |
| dfs-sync | Ja | Ja | Nei (egen planleggernøkkel) |
| generate-competition-summary | Ja | Ja | Ja |
| scorecard-analyze | Ja | Ja | Ja |
| start-trial | Ja | Ja | Ja |
| stripe-webhook | Ja | Ja | Nei (Stripe-signatur) |
| **update-shot-count** | **Nei** | Ja | Ja |

`update-shot-count` er aktiv i DEV, men kildekoden finnes ikke i prosjektet (EF-02). Den
står heller ikke i `supabase/config.toml`. Den er ikke rekonstruert og ikke distribuert.

### Nødvendige eksterne konfigurasjoner

Bare navn er oppgitt, aldri verdier. Alt ligger utenfor repositoryet.

- **Bygg:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` og `VITE_APP_ENV`. Uten URL og nøkkel
  stopper appen ved oppstart. Bygget lykkes likevel.
- **Serverfunksjoner:**
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY` og `SUPABASE_SERVICE_ROLE_KEY`;
  - `STRIPE_SECRET_KEY` og `STRIPE_WEBHOOK_SECRET`;
  - `ANTHROPIC_API_KEY` og `OPENAI_API_KEY`;
  - `SCORECARD_LAB_ENABLED`, `SCORECARD_MODEL_PRICING`, `SCORECARD_GLOBAL_DAILY_LIMIT` og
    `SUMMARY_USER_DAILY_LIMIT`;
  - `DFS_SCHEDULER_SECRET`.
- **Utenfor koden:**
  - planleggeren hos cron-job.org;
  - webhook-endepunktet i Stripe og godkjente retur-adresser;
  - lagringsmapper og deres tilgangsregler;
  - Bolt Hosting.

## E. Lokal verifikasjon i PowerShell

Forutsetninger: Node 22 eller nyere (CI bruker 22) og Git.

```powershell
# 1. Pakk ut og kontroller filmanifestet
Expand-Archive .\Feltassistenten-P4-B04-Baseline.zip -DestinationPath .\feltassistenten
Set-Location .\feltassistenten
$avvik = 0; $antall = 0
Get-Content .\docs\p4-baseline\P4-B04-MANIFEST-SHA256.txt | ForEach-Object {
  $hash, $fil = $_ -split '  ', 2; $antall++
  if ((Get-FileHash -Algorithm SHA256 -LiteralPath $fil).Hash.ToLower() -ne $hash) { $avvik++; "AVVIK: $fil" }
}
"Manifest: $antall filer, $avvik avvik"            # forventet: 688 filer, 0 avvik

# 2. Plassholdere for bygg (samme som CI – ingen ekte nøkler)
$env:VITE_SUPABASE_URL = 'https://ci-placeholder.supabase.co'
$env:VITE_SUPABASE_ANON_KEY = 'ci-placeholder-anon-key'
$env:VITE_APP_ENV = 'development'

# 3. Installasjon fra lockfile
npm ci

# 4. Tester, typekontroll og bygg
npm test                                           # forventet: 671/671
npm run test:ballistics                            # forventet: 13/17 (kjente feil)
node scripts/ci/test-ratchet.mjs                   # forventet: begge lik baseline
node scripts/ci/typecheck-ratchet.mjs              # forventet: 182 (baseline 182)
npm run build                                      # forventet: OK (kjent advarsel om stor fil)

# 5. Innholds- og hemmelighetskontroll
node scripts/ci/check-public.mjs public
node scripts/ci/check-public.mjs dist
node scripts/ci/scan-sensitive.mjs                 # uten --local: pakken har ingen .env/zip
node scripts/ci/scan-sensitive.mjs dist
node scripts/build-dfs-edge-core.mjs --check
node scripts/ci/verify-function-checksums.mjs --report   # forventet: 13 filer samsvarer

# 6. Git-preflight (lokalt repository, ingen opplasting)
git init -b main
git config core.autocrlf false                     # hindrer at kontrollsummene endres av linjeskift
node scripts/ci/check-gitignore.mjs                # forventet: alle 19 finnes
git add -A
(git diff --cached --name-only | Measure-Object).Count       # forventet: 689
git diff --cached --name-only | Select-String '(^|/)\.env|\.zip$|^dist/|^node_modules/|^\.tmp-|^\.v3/|_privat/'
                                                   # forventet: ingen linjer
git commit -m "baseline-p4-b0-2026-12-07"
git tag baseline-p4-b0-2026-12-07

# 7. Deployment Scope Gate, inkludert PROD-ASSET-01 (på en midlertidig gren)
git switch -c test-scope-gate
Add-Content index.html '<!-- scope-gate-test -->'
git commit -am "test PROD-ASSET-01"
$env:BASE_REF = 'main'; $env:PR_LABELS = ''
node scripts/ci/deploy-scope-gate.mjs              # forventet: FEIL PROD-ASSET-01: index.html
$env:PR_LABELS = 'scope:prod-assets'
node scripts/ci/deploy-scope-gate.mjs              # forventet: godkjent
git switch main
git branch -D test-scope-gate                      # fjerner testen; main er urørt
```

Første opplasting til GitHub gjøres først når alle punktene over stemmer, og etter egen
godkjenning. Det skjer manuelt til et privat repository med `git remote add origin …` og
`git push -u origin main --tags`. Deretter følges `P4-B03-GITHUB-VEILEDNING.md` fra punkt 3, men
uten Bolt-tilkoblingen. Grenbeskyttelse på `main` kan da aktiveres med en gang, fordi Bolt ikke
skriver til repositoryet.

## F. Gjeldende baseline

| Måling | Verdi |
|---|---|
| Hovedtester | 671/671 |
| Bildetester (del av hovedtestene) | 11/11 |
| Ballistikk | 13/17 (4 kjente) |
| Typefeil | 182 |
| Build | PASS |
| Kontrollsummer for serverfunksjoner | 13/13 |

Åpne punkter som fortsatt gjelder:
- REC-01, de 33 manglende filene;
- EF-02, update-shot-count;
- migreringsavvikene over;
- PROD-ASSET-01;
- lagringstilgang, backup, OPT-IMG-01, DFS-GEO-01, Stripe og PARITY-01;
- øvrige funn i utbedringsregisteret.
