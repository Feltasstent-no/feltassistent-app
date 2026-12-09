# P4-A.1 – Komplett teknisk audit av Feltassistenten

Dato: 2026-12-07 · Miljø: Bolt DEV (ekstern Supabase/PROD ikke berørt) · Type: ikke-destruktiv analyse.
Ingen kode, database, Stripe-konfigurasjon, brukerpreferanser eller serverfunksjoner er endret. Eneste endring er denne rapporten.

Status-begreper: **CONFIRMED** = påvist i kode/database/testkjøring. **SUSPECTED** = sterk indikasjon, ikke fullt bevist. **NOT VERIFIED** = kunne ikke kontrolleres med tilgjengelig tilgang (aldri tolket som PASS).

---

## 0. Avslutning av P3-B.1.B.1 (godkjent)

- **Lyst område utenfor siktefeltet påvirkes ikke av tema.** Papirfarge (#f3f0e7), svart siktefelt (#1c1f24), ringlinjer og ringtall er faste konstanter i skivekomponenten. Ingen tema-variabler brukes på selve skiva; dette vernes av en egen test (temauavhengighet).
- **Svart bakgrunn i de siste skjermbildene skyldes zoom, ikke en bakgrunn i komponenten.** Skiva tegnes innenfor en sirkulær beskjæring uten egen bakgrunnsflate. Ved nærzoom (detaljvisning) fyller det svarte siktefeltet hele utsnittet, slik at det ser ut som svart bakgrunn. Utenfor sirkelen er skiva gjennomsiktig og viser appens egen bakgrunn (lys eller mørk etter tema).
- Godkjente prinsipper (ingen spredning/forflytning, overlapp er ønsket, valgt skudd fremst i blått, siste skudd oransje, usikkerhetsområde og originalutsnitt beholdes, estimert plassering presenteres aldri som målt) er registrert. Fase 2 (bildebasert plassering) er utsatt.

---

## 1. Executive summary

Feltassistenten er funksjonelt rik og har solide deler: alle 68 databasetabeller har tilgangsregler (RLS) med policyer, ingen «tillat alt»-skrivepolicyer, ingen eksponerte hemmelige nøkler, AI-importen har atomisk kvotereservasjon og streng svarvalidering, og DFS-synkroniseringen kjører stabilt innenfor budsjett.

**Appen er likevel ikke produksjonsklar.** Hovedårsakene er:

1. **Personvern:** tre bildemapper er offentlig lesbare (inkludert monitorbilder med andre skytteres navn), en påmeldingsliste og andre arbeidsfiler publiseres som offentlige filer, admin-sletting av brukere etterlater bilder og Stripe-abonnement, og det finnes ingen personvernerklæring, selvbetjent sletting eller dataeksport.
2. **Betaling:** betalingsmottaket (webhook) ignorerer databasefeil og svarer «OK» til Stripe, samme bruker kan få to abonnementer, det er ingen unik regel for lisens per bruker, og returadresser for PROD er ikke satt (betaling vil avvises i PROD).
3. **Driftssikkerhet:** ingen versjonskontroll, ingen CI, ikke-deterministisk distribusjon av serverfunksjoner, avvik mellom database og migreringsfiler, kjente sårbarheter i avhengigheter, og ingen feilovervåking.

Telling: **0 CRITICAL, 17 HIGH, 35 MEDIUM, 24 LOW**, pluss 2 NOT VERIFIED-områder uten gradering. 27 funn er markert som produksjonsblokkere (se kapittel 7).

---

## 2. Systemarkitektur

| Lag | Teknologi |
|---|---|
| Frontend | React 18.3, TypeScript 5.5, Vite 5.4, Tailwind 3.4, react-router-dom 7.13, @tanstack/react-query 5.90, lucide-react, browser-image-compression |
| Hosting | Bolt Hosting (vercel.json med SPA-omskriving finnes også) |
| Backend | Supabase: Postgres (68 tabeller i public), Auth (e-post/passord), Storage (5 bøtter), 9 Edge Functions (Deno) |
| Tredjeparter | Stripe (betaling), OpenAI (resultatavlesning), Anthropic (stevneoppsummering), DFS/mittdfs.no (kalender/påmeldinger), cron-job.org (scheduler), Google Fonts |

**Dataflyt:**
- Nettleser → database direkte (tabeller via RLS, ~160 RPC-kall til SECURITY DEFINER-funksjoner for import, DFS og admin).
- Nettleser → serverfunksjoner med brukerens innloggingstoken (start-trial, checkout, kundeportal, scorecard-analyze, generate-competition-summary, admin-delete-user, dfs-sync manuell).
- Stripe → stripe-webhook (signatur). cron-job.org → dfs-sync (delt hemmelighet).
- Serverfunksjoner → database med service-rolle.

**Hovedmoduler:** feltstevne/match (match_*, competition_*), banestevne og trening (training_*), våpen/løp/ammunisjon, ballistikk og knepptabeller, AI-Resultatimport (scorecard_*/result_import_*), DFS Stevneportal/beta (dfs_*), lisens/abonnement (licenses, stripe_*), administrasjon (app_admins, audit-logger, feltfigurer).

**Gjennomgåtte moduler:** alle 9 serverfunksjoner, alle migreringer (stikkprøver + målrettet), databasens faktiske tilstand (RLS, bøtter, constraints, advisors, DFS-jobber), frontendruter, AuthContext/ProtectedRoute, AI-import, DFS-bibliotek, offentlige filer, typefeil, tester, avhengigheter.

---

## 3. Testbaseline (2026-12-07)

| Kontroll | Resultat |
|---|---|
| Hovedtester (egen testkjører) | 652/652 bestått, 31 filer |
| Ballistikk | 13/17 (4 feil, uendret) |
| Typefeil | 185 (uendret) |
| Bygg | OK, men én JS-fil på 2,1 MB (553 kB komprimert) – advarsel om stor fil |
| npm audit (kun produksjonspakker) | 3 high (react-router, react-router-dom, ws) |
| npm audit (alle) | 24: 1 critical, 15 high, 6 moderate, 2 low |
| Database-advisors sikkerhet | 37 advarsler (2 anon, 35 innlogget – SECURITY DEFINER) |
| Database-advisors ytelse | 303 (178 RLS-initplan, 44 FK uten indeks, 70 ubrukte indekser, 10 overlappende policyer) |

### 3.1 Analyse av de fire ballistikkfeilene (ingen endring gjort)

| Test | Faktisk | Krav | Årsak |
|---|---|---|---|
| BC 0.6 / V0 800: «Null ved 300 m gir 0 knepp» | 0 knepp | \|verdi\| < 0,5 | **Feil i testen.** Uttrykket `expectedClicks[300] \|\| 999` tolker korrekt verdi 0 som «mangler» og bruker 999. Beregningen er riktig. |
| Norma 6.5: Vind snittavvik ≤ 1,0 knepp | 1,12 | ≤ 1,0 | **Implementering/numerisk modell.** Vindmodellen undervurderer avdrift på lange hold ved sterk vind. |
| Norma 6.5: Vind maks avvik ≤ 2,5 knepp | 3,0 (550 m/15 m/s: 36 mot 39; 600 m/15 m/s: 40 mot 43) | ≤ 2,5 | Samme som over – systematisk underestimat i ytterkant av referansetabellen. |
| Norma 6.5: 94 % innenfor 2 knepp | 31/33 = 93,9 % | ≥ 94 % | Følge av de to punktene over; avrunding gjør utslaget marginalt (ett punkt fra grensen). |

Konklusjon: 1 testgrunnlagsfeil, 3 modellavvik ved ekstreme verdier (lang avstand + 15 m/s). Ikke enhetskonvertering. Referanseverdiene fra DFS anses riktige.

### 3.2 Testdekning – kritiske hull

Godt dekket: AI-import (kontrakt, validering, flerbilde, konsolidering, kø), DFS (parser, scheduler, budsjett, edge-handler), skivevisning, returadresse-logikk for Stripe.
Mangler tester for: Stripe-webhook, checkout/portal/start-trial, admin-sletting, autentisering/ProtectedRoute, offline-kø/opplastingskø, felt-/banestevneflyt (MatchActive, CompetitionRun), RLS-regler (ingen automatiske tilgangstester), knepptabell-UI. Typesjekk og tester kjøres ikke automatisk ved bygging.

---

## 4. Funnregister

Format: **ID – tittel** · Kategori · Alvor · Status · Blokker.
Felter: Beskrivelse / Berørt / Evidens / Rotårsak / Konsekvens / Tiltak / Kompleksitet / Avhengigheter / Akseptanse / DB-endring / Serverdistribusjon.

### 4.1 Personvern og datasikkerhet

**PRIV-01 – Offentlige bildebøtter** · Personvern · HIGH · CONFIRMED · Blokker: JA
- Beskrivelse: Bøttene `monitor-photos`, `target-images` og `avatars` er offentlige (også `field-figures`, som er greit). Alle med en URL kan lese bildene uten innlogging, permanent.
- Berørt: migreringer 20260326183405, 20260414113258, 20260414121628, 20260325165938; `HoldImageUpload.tsx` (getPublicUrl).
- Evidens: databasen viser `public=true` for fire bøtter; monitor-photos har 3 objekter, target-images 0, avatars 0. `target-images` har ingen størrelsesgrense.
- Rotårsak: tidligere valg for å unngå signerte URL-er.
- Konsekvens: monitorbilder kan vise andre skytteres navn/klubb; kan ikke trekkes tilbake etter deling.
- Tiltak: gjør bøttene private, eier-baserte lesepolicyer, signerte URL-er (samme mønster som `scorecard-originals`), filtype/størrelsesgrense.
- Kompleksitet: Middels. Avh.: REL-01. Akseptanse: anonym henting av kjent URL gir 401/400; eier ser egne bilder.
- DB-endring: JA (bøtte/policy). Serverdistribusjon: NEI.

**PRIV-02 – Arbeidsfiler med mulige personopplysninger publiseres** · Personvern/Distribusjon · HIGH · CONFIRMED (publisering) / SUSPECTED (innhold) · Blokker: JA
- Beskrivelse: Alt i `public/` følger med bygget og blir offentlig tilgjengelig: en påmeldingsliste for Romjulscup (HTML, 192 tabellrader), en stevneside, `Pasted_text(1).txt`, skjermbilder, `image copy*.png` og 27 MB PDF-er (Skytterboka/DFS-utdrag, med 2–3 identiske kopier). Ingen av filene brukes av appen ved kjøring.
- Evidens: `public/` = 27 MB; kildesøk finner ingen kjøretidsreferanser.
- Konsekvens: mulig publisering av andre skytteres navn/påmeldinger; opphavsrett for Skytterboka; unødvendig stor distribusjon.
- Tiltak: flytt testmateriale ut av `public/` (til en ikke-publisert testmappe), fjern kopier.
- Kompleksitet: Lav. Akseptanse: bygget inneholder kun appressurser (ikoner, logo, lyd, manifest).
- DB: NEI. Server: NEI.

**PRIV-03 – Ingen personvernerklæring, selvbetjent sletting eller dataeksport** · GDPR · HIGH · SUSPECTED (søk) · Blokker: JA
- Beskrivelse: Kun DFS-beta har samtykketekst. Ingen side for personvern, ingen «slett min konto», ingen eksport.
- Konsekvens: brudd på GDPR art. 13/15/17/20 ved offentlig lansering.
- Tiltak: personvernerklæring (inkl. databehandlere), selvbetjent sletting (via sikker serverfunksjon som også rydder filer og Stripe), eksport (JSON).
- Kompleksitet: Høy. Avh.: PRIV-04, PAY-07. DB: muligens. Server: JA.

**PRIV-04 – Admin-sletting av bruker er ufullstendig** · Dataintegritet/GDPR · HIGH · CONFIRMED · Blokker: JA
- Beskrivelse: `admin-delete-user` sletter fra en hardkodet liste med 25 tabeller, svelger feil, sletter ingen filer i lagring, kansellerer ikke Stripe, og svarer `success:true` selv om sletting av innloggingskontoen feiler. Ikke transaksjonell; siste-admin-sjekk kan kollidere.
- Berørt: `supabase/functions/admin-delete-user/index.ts` (ca. linje 105–214).
- Tiltak: én databasefunksjon for sletting (transaksjon) + sletting av lagringsobjekter per brukermappe + Stripe-kansellering + korrekt feilstatus.
- Kompleksitet: Middels/Høy. Avh.: PAY-07. DB: JA. Server: JA.
- Akseptanse: etter sletting finnes ingen rader eller filer knyttet til brukeren, og Stripe-abonnementet er avsluttet.

**PRIV-05 – EXIF/GPS beholdes i originalbilder og sendes til OpenAI** · Personvern · MEDIUM · CONFIRMED · Blokker: NEI
- `import-service.ts`, `collection-service.ts` laster opp originalfil uendret; `image-compression.ts` returnerer originalen når komprimering ikke gir mindre fil.
- Tiltak: fjern metadata (re-koding) før opplasting/AI-kall, eller dokumenter bevisst valg. Merk: «originaler endres aldri» er et produktprinsipp; avklar om metadatafjerning er akseptabelt. DB: NEI. Server: NEI.

**PRIV-06 – Google Fonts lastes fra Google** · Personvern · MEDIUM · CONFIRMED · Blokker: NEI (anbefalt før PROD)
- `index.html` linje 20–22. Hver besøkendes IP sendes til Google. Tiltak: selvhost Inter. Lav kompleksitet.

**PRIV-07 – Ingen oversikt over databehandlere/tredjeparter** · GDPR · MEDIUM · CONFIRMED · Blokker: JA (dokumentasjon)
- Supabase, Stripe, OpenAI, Anthropic, DFS, cron-job.org, Bolt Hosting, Google Fonts. Tiltak: databehandleroversikt + avtaler.

**PRIV-08 – Personopplysninger i lokal lagring tømmes ikke ved utlogging** · Personvern · LOW · SUSPECTED · Blokker: NEI
- Profilcache (navn, telefon, fødselsår) og offline-kø i nettleserens lokale lagring.

**PRIV-09 – Revisjonslogg beholder slettede brukeres navn, e-post og IP uten sletteregel** · GDPR · MEDIUM · CONFIRMED · Blokker: NEI
- `admin_audit_logs`. Tiltak: dokumentert lagringstid + rydding/pseudonymisering.

### 4.2 Betaling og abonnement (Stripe)

Oversikt over dagens arkitektur:
- **Prøveperiode:** lokal 90 dagers lisens (start-trial), uten Stripe; `plans.trial_days` leses men brukes ikke.
- **Checkout:** pris fra `plans.stripe_price_id` (plan «full»), kunde gjenbrukes hvis registrert, `automatic_tax` på.
- **Kundeportal:** krever eksisterende `stripe_customers`-rad.
- **Webhook:**
  - Signaturen verifiseres korrekt mot rå body.
  - Hendelser som håndteres: checkout.session.completed, subscription.created/updated/deleted, invoice.paid og invoice.payment_failed.
- **Tilgang:** `has_active_license` krever trialing/active og at `current_period_end` ligger i framtiden, eller demo.
- **Test-/live-modus:** styres kun av nøklene i miljøet og pris-ID i databasen.
- **Dagens data i DEV:** 1 lisens (trialing).

**PAY-01 – Webhook ignorerer databasefeil og svarer 200** · Betaling · HIGH · CONFIRMED · Blokker: JA
- `stripe-webhook/index.ts` (oppdaterings-/innsettingskall uten feilsjekk, ca. linje 185–388). Stripe forsøker aldri på nytt → tapt lisensendring.
- Tiltak: sjekk alle resultater, returner 500 ved feil. Lav kompleksitet. DB: NEI. Server: JA (stripe-webhook).

**PAY-02 – Doble abonnement mulig** · Betaling · HIGH · CONFIRMED (kodebane) · Blokker: JA
- Checkout sjekker ikke eksisterende aktivt abonnement; andre kjøp overskriver `stripe_subscription_id`, det første fortsetter å trekke penger uten kobling.
- Tiltak: avvis checkout ved aktivt abonnement (send til kundeportal); Stripe idempotensnøkkel. Server: JA.

**PAY-03 – Ingen unik regel for lisens per bruker/produkt** · Dataintegritet · HIGH · CONFIRMED (database) · Blokker: JA
- `licenses` har kun primærnøkkel. Parallelle start-trial-kall kan gi to lisenser; deretter feiler `maybeSingle()` og nye rader kan opprettes.
- Tiltak: unik indeks (user_id, product_id) etter duplikatkontroll av eksisterende data (i dag 1 rad). DB: JA. Server: JA (start-trial/webhook håndterer konflikt).

**PAY-04 – Ingen beskyttelse mot dobbel eller forsinket webhookhendelse** · Betaling · MEDIUM · CONFIRMED · Blokker: JA (står på teamets egen liste)
- `stripe_event_id` er ikke unik. En sen «updated (active)» etter «deleted» kan gjenåpne en kansellert lisens. Tiltak: hendelseslogg med unik ID + tidsstempelsjekk. DB: JA. Server: JA.

**PAY-05 – Godkjente returadresser er ikke konfigurert** · Betaling/Distribusjon · MEDIUM · CONFIRMED · Blokker: JA
- Hemmeligheten `STRIPE_ALLOWED_RETURN_ORIGINS` finnes ikke i listen over hemmeligheter. Koden faller da tilbake til kun DEV-adressen.
- **Hva det faktisk innebærer:**
  - Dette er ikke et sikkerhetshull. Løsningen feiler lukket: ingen åpen omdirigering.
  - I PROD vil checkout og kundeportal avvise alle forespørsler med feilkode 400 fordi PROD-adressen ikke er godkjent. Betaling vil altså ikke fungere i PROD før hemmeligheten settes der.
- Tiltak: sett hemmeligheten i PROD med nøyaktig PROD-adresse(r). Ingen kodeendring. DB: NEI. Server: NEI (kun hemmelighet).

**PAY-06 – Lisens håndheves ikke på serversiden** · Tilgangskontroll · HIGH · SUSPECTED · Blokker: JA hvis betalte funksjoner skal beskyttes
- `has_active_license` brukes ikke av appens kode eller RLS. Tilgang avgjøres i grensesnittet. Tiltak: forretningsbeslutning om hvilke funksjoner som er betalte, deretter håndheving i database/serverfunksjoner.

**PAY-07 – Sletting av bruker kansellerer ikke Stripe-abonnement** · Betaling/GDPR · HIGH · CONFIRMED · Blokker: JA
- Se PRIV-04. En slettet bruker kan fortsatt bli belastet.

**PAY-08 – Ufullstendig versjonslåsing** · Avhengigheter · MEDIUM · CONFIRMED · Blokker: JA
- `stripe@14`, `supabase-js@2` uten fast versjon i 4 funksjoner; API-versjon 2024-06-20 med eldre bibliotek. Koden leser `current_period_*` på abonnement (fjernet i nyere API-versjoner).

**PAY-09 – Parallell checkout kan lage dupliserte Stripe-kunder** · MEDIUM · CONFIRMED · Blokker: NEI · upsert-feil ignoreres.

**PAY-10 – Webhook returnerer signaturfeilens tekst** · LOW · CONFIRMED · Blokker: NEI.

**PAY-11 – Automatisk mva krever Stripe Tax i live-modus** · MEDIUM · NOT VERIFIED · Blokker: JA inntil verifisert.

**PAY-12 – Mislykket betaling stenger tilgang umiddelbart (ingen frist)** · LOW · CONFIRMED · Forretningsbeslutning.

**PAY-13 – Betalingsflyten er ikke testet etter redistribusjonen i P3-A.5** · MEDIUM · NOT VERIFIED · Blokker: JA
- Gjelder prøveperiode, checkout, portal, fornyelse, oppsigelse og mislykket betaling. Testes i Stripe testmodus før PROD.

### 4.3 Sikkerhet

**SEC-01 – Brukere kan endre egen e-post, opprettelsesdato og brukermodus i profilen** · Tilgangskontroll · MEDIUM · CONFIRMED · Blokker: JA (billig)
- Kolonnetillatelser i migrering 20261202101739 (linje 29–31) inkluderer `email`, `created_at`, `user_mode`. Admin-sletting og revisjonslogg stoler på `profiles.email`.
- Tiltak: fjern disse fra skrivbare kolonner, synk e-post fra innloggingssystemet. DB: JA.

**SEC-02 – SVG fra databasen settes inn uten rensing** · XSS · MEDIUM · CONFIRMED · Blokker: NEI
- `FieldFigure.tsx:49`, `FieldFigureSvg.tsx:69`, `FieldClockDisplay.tsx:111`. Kun administratorer kan skrive feltfigurer, så risikoen krever en kompromittert admin. Tiltak: rens SVG eller vis som bilde.

**SEC-03 – Kjente sårbarheter i produksjonsavhengigheter** · Avhengigheter · HIGH · CONFIRMED (rapport) / NOT VERIFIED (utnyttbarhet) · Blokker: JA inntil vurdert
- npm audit: react-router / react-router-dom (high), ws (high). Totalt 24 inkl. utviklingsverktøy (1 critical). Tiltak: vurder hver sårbarhet, oppgrader kontrollert i egen fase.

**SEC-04 – Ingen sikkerhetshoder** · MEDIUM · CONFIRMED · Blokker: NEI (anbefalt)
- Ingen CSP, frame-ancestors, HSTS, Referrer-Policy. Avhengig av hosting (Bolt Hosting – hvordan hoder settes er NOT VERIFIED).

**SEC-05 – Deaktivert bruker slipper inn ved nettverksfeil** · Tilgangskontroll · MEDIUM · CONFIRMED (klient) · Blokker: NEI
- `AuthContext.tsx` ca. linje 36 og 80–91: `isDisabled` starter som false og beholdes ved feil. Om databasen håndhever deaktivering er NOT VERIFIED.

**SEC-06 – Triggerfunksjoner for ny bruker kan kalles av anonyme** · LOW · CONFIRMED (advisor) · Blokker: NEI
- `handle_new_user`, `handle_new_user_setup`. Triggerfunksjoner kan i praksis ikke kjøres direkte; hygienetiltak: fjern EXECUTE fra anon/authenticated.

**SEC-07 – 35 SECURITY DEFINER-funksjoner kan kalles av innloggede** · LOW · NOT VERIFIED per funksjon · Blokker: NEI
- Forventet for import/DFS/admin-RPC-er, men hver funksjons interne eier-/admin-sjekk bør gjennomgås systematisk.

**SEC-08 – Adminsider beskyttes kun i grensesnittet på rutenivå** · LOW · CONFIRMED · Databasen håndhever admin (app_admins, SECURITY DEFINER-sjekker).

**SEC-09 – CORS «*» på alle serverfunksjoner** · LOW · CONFIRMED · Akseptabelt med token-autentisering.

Positive kontroller: ingen hemmelige nøkler i kode eller filer (kun offentlig anon-nøkkel), `.env` er utelatt fra versjonering, alle 68 tabeller har RLS og policyer, ingen FOR ALL-policyer, ingen «alltid sann»-skrivepolicyer, ingen eval/innerHTML/postMessage, eksterne lenker valideres.

### 4.4 Database og dataintegritet

**DB-01 – Avvik mellom database og migreringsfiler** · Release · HIGH · CONFIRMED · Blokker: JA
- Databasen har 134 registrerte migreringer, prosjektet 133 filer. `20260324192210_add_muzzle_velocity_ms_to_ammo_profiles` finnes kun i databasen. Rekkefølgeavvik (f.eks. 20260316114852 registrert tidlig). To migreringer oppretter `ammo_profiles`. En ny database bygget fra filene blir ikke lik DEV.
- Tiltak: rekonstruer manglende fil fra databasens faktiske skjema (kun dokumentasjon/ny additiv fil), skjemadiff DEV mot PROD. DB: JA (registreringsmessig).

**DB-02 – Ytelsesadvarsler** · Ytelse · MEDIUM · CONFIRMED · Blokker: NEI
- 178 policyer kaller `auth.uid()` per rad (bør være `(select auth.uid())`), 44 fremmednøkler uten indeks, 70 ubrukte indekser, 10 tilfeller av overlappende policyer. Lav betydning med 11 brukere; viktig ved vekst.

**DB-03 – Backup og gjenoppretting er ikke verifisert** · Drift · HIGH · NOT VERIFIED · Blokker: JA
- Dokumentasjon finnes (docs/p3a4), men ingen gjennomført gjenopprettingstest. PROD-backupnivå (PITR) er ukjent.

**DB-04 – DEV vs PROD-forskjeller** · Release · HIGH · NOT VERIFIED · Blokker: JA
- PROD skal ikke berøres; skjemadiff må gjøres i egen godkjent fase.

**DB-05 – Ingen planlagte jobber i databasen** · Drift · MEDIUM · CONFIRMED · Blokker: NEI
- pg_cron er ikke installert. Opprydding av AI-originaler og utløpte importer skjer kun når brukeren selv åpner appen (se AI-01).

**DB-06 – Duplikatrisiko** · Dataintegritet · se PAY-03, PAY-04, DFS-06. AI-import har idempotensnøkler og duplikatkontroll (positivt).

### 4.5 Serverfunksjoner og distribusjon

Ni funksjoner er aktive: start-trial, dfs-sync, create-customer-portal-session, generate-competition-summary, scorecard-analyze, admin-delete-user, update-shot-count, create-checkout-session og stripe-webhook.

JWT-kontroll er av kun for stripe-webhook og dfs-sync, og begge har egen autentisering (Stripe-signatur og hemmelig nøkkel). Alle funksjonene bruker service-rollen.

**EF-01 – Distribusjon er ikke deterministisk** · Release · HIGH · CONFIRMED · Blokker: JA
- Bolt-verktøyet distribuerer alle funksjoner det anser som endret, basert på egne hasher i `functions-deploy-state.json`. Dette ga redistribusjon av 7 ekstra funksjoner i P3-A.5.
- **Deterministisk metode for én navngitt funksjon:**
  1. Lås alle bibliotekversjoner.
  2. Ta SHA-256 av alle funksjonsfiler før distribusjon.
  3. Distribuer med Supabase CLI fra kontrollert maskin/CI: `supabase functions deploy <navn> --project-ref <ref>` med eksplisitt JWT-innstilling.
  4. Etterkontroll: list funksjoner. Kun målfunksjonen skal ha ny versjon, alle skal være ACTIVE, og JWT-innstillinger skal være uendret.
  5. Arkiver hash og versjon i en distribusjonslogg.
- Bolt-verktøyet kan ikke garantere omfang og bør ikke brukes mot PROD.

**EF-02 – `update-shot-count` er distribuert uten kildekode i prosjektet** · Release · MEDIUM · CONFIRMED · Blokker: NEI
- Ukjent innhold/eier. Tiltak: hent kildekode eller avvikle etter kontroll av brukere.

**EF-03 – generate-competition-summary** · MEDIUM · CONFIRMED/SUSPECTED · Blokker: NEI
- Kvoten kan omgås med parallelle kall.
- Den returnerer 500 i stedet for 401 ved manglende innlogging.
- Den logger hele feilobjekter fra AI-tjenesten.
- Modellen `claude-3-5-sonnet-20241022` kan være utgått. Da faller den stille tilbake til en demo-tekst (SUSPECTED).

**EF-04 – scorecard-analyze bruker standardverdier for modell og brukerkvote** · AI/Drift · MEDIUM · CONFIRMED · Blokker: JA (beslutning)
- `SCORECARD_USER_MODEL` og `SCORECARD_USER_DAILY_LIMIT` er ikke satt som hemmeligheter, så standardverdiene i koden brukes. Standardmodellnavnets gyldighet er NOT VERIFIED.

**EF-05 – Ingen tilgang til funksjonslogger og ingen overvåking** · Drift · MEDIUM · CONFIRMED · Blokker: JA (minimum varsling for betaling)

**EF-06 – Ingen rate limiting på start-trial, checkout, portal eller admin-sletting** · LOW · CONFIRMED.

**EF-07 – Rollback finnes kun for dfs-sync** (`docs/p3a5/rollback-p3a42`) · MEDIUM · CONFIRMED · Blokker: JA (inngår i EF-01).

### 4.6 DFS-integrasjonen

Resultat etter siste reaktivering:
- 6 planlagte kjøringer (05.12 21:15 til 07.12 09:01 UTC) er fullført uten feil, med 8–17 forespørsler per kjøring.
- 63 forespørsler siste 24 t, mot en grense på 100. Totalt 109, hvorav 106 OK og 3 feil (nettverk, tidsavbrudd, ny-prøv).
- Alle 21 stevnedager er undersøkt. 2 egne påmeldinger er funnet.
- Heartbeat hvert 5. minutt: 288 «not_due», 6 «run_due».
- Fiskå-feilen er ikke gjentatt.

**DFS-01 – Tilbaketrekking av samtykke sletter ikke lagrede DFS-data** · Personvern · HIGH · SUSPECTED · Blokker: JA
- Data slettes kun ved sletting av hele kontoen. Tiltak: slett påmeldinger/endringer ved avmelding, eller dokumentert brukerstyrt sletting.

**DFS-02 – Serverbunten (`core.js`) har ingen kontroll mot avvik fra kildekoden** · Release · MEDIUM · CONFIRMED (risiko) · Blokker: JA inntil kontroll
- Bygges manuelt med skript. Det finnes ingen hash og ingen automatisk sammenligning.

**DFS-03 – Manuelle kjøringer ignorerer brukerens valg om automatisk søk** · Samtykke · MEDIUM · CONFIRMED · Blokker: NEI.

**DFS-04 – Ingen sletteregel for logger** · Personvern/Drift · MEDIUM · CONFIRMED · Blokker: NEI
- Heartbeats vokser med ca. 288 rader per døgn, og forespørselslogg og jobbhistorikk vokser uten grense.

**DFS-05 – Tre påfølgende feil stopper kjøringen og kan bidra til auto-pause** · MEDIUM · SUSPECTED · Blokker: NEI.

**DFS-06 – Endringsvarsler kan dupliseres ved ny kjøring** (deduplisering på tidsstempel) · LOW · SUSPECTED.

**DFS-07 – Ny-prøving uten ventetid** (backoff-funksjon definert, men ubrukt) · LOW · CONFIRMED.

**DFS-08 – Låsen fornyes ikke** (teoretisk 315 s mot låsetid 300 s) · LOW · CONFIRMED.

**DFS-09 – DFS' tillatelse og robots-regler er ikke dokumentert** · LOW · NOT VERIFIED.

Positive kontroller:
- Scheduler-hemmeligheten sammenlignes i konstant tid.
- Budsjett og lås håndheves i databasen.
- Andre skytteres data lagres ikke, og navn blankes før lagring.
- User-Agent er tydelig, og DFS-svar som 401/403/429 respekteres.
- Kun godkjente adresser kan hentes, med vern mot interne adresser.

### 4.7 AI-resultatimport

**AI-01 – Opprydding av originaler avhenger av at brukeren åpner appen** · Personvern/Drift · MEDIUM · CONFIRMED · Blokker: NEI
- Ingen planlagt serverjobb. 28 originaler ligger i dag i den private bøtta. Utløpstiden på 168 t håndheves bare når oppryddingen faktisk kjører.

**AI-02 – Det globale kostnadstaket teller kun fullførte kall** · LOW · CONFIRMED.

**AI-03 – Admin-laben har ingen kvote eller bruksregistrering** (bak av/på-bryter) · LOW · CONFIRMED.

**AI-04 – Brukerfeilmeldinger viser AI-tjenestens statuskode** · LOW · CONFIRMED.

**AI-05 – Tekst i bilder (prompt injection) kan havne i lagrede tekstfelt** · LOW · SUSPECTED · Risikoen er begrenset:
- Det strenge svarskjemaet og databasegrensene holder skadeomfanget nede.
- Det gjelder kun brukerens egne data.
- Brukeren kontrollerer resultatet før lagring.

Positive kontroller:
- API-nøkkelen ligger kun på serveren.
- Kvoten reserveres atomisk før hvert kall.
- Det brukes et strengt JSON-skjema.
- Poengsummene regnes ut på nytt og kontrolleres.
- Databasen håndhever verdigrenser.
- Originaler ligger i en privat bøtte med eier-mapper og signerte URL-er.
- Filtypen sjekkes på filinnholdet, og størrelsesgrensene er tydelig kommunisert.
- Originaler endres aldri.

### 4.8 Frontend, PWA og mobil

**FE-01 – All kode leveres i én JS-fil på 2,1 MB (553 kB komprimert)** · Ytelse · MEDIUM · CONFIRMED · Blokker: NEI
- Det er ingen oppdeling av koden: alle sider, inkludert lab- og testsider, lastes ved oppstart. Dette gir treg første lasting på mobil.

**FE-02 – Ingen service worker** · PWA/Offline · MEDIUM · CONFIRMED · Blokker: NEI (avhenger av krav)
- Manifest finnes, men appen fungerer ikke uten nett ved ny åpning. Offline-køen dekker kun lagring mens appen er åpen.
- Det finnes ingen cache- eller oppdateringsmekanisme, så det er heller ingen risiko for utdatert hurtigbuffer.

**FE-03 – Ingen feilgrense (ErrorBoundary)** · Stabilitet · MEDIUM · CONFIRMED · Blokker: JA (anbefalt)
- En uventet feil i én komponent gir hvit skjerm i hele appen.

**FE-04 – Ingen «side ikke funnet»** · LOW · CONFIRMED · Ukjente adresser gir tom side.

**FE-05 – Testsider i produksjon** · LOW · CONFIRMED
- `/wind-test` er åpen for alle innloggede. Lab-sidene er beskyttet inne på selve siden.

**FE-06 – Innloggingshåndtering** · LOW · CONFIRMED · Blokker: NEI
- Det finnes et kappløp mellom oppstartssjekk og hendelseslytter.
- Feil ved fornyelse av innlogging håndteres ikke eksplisitt (tidligere observerte 504-feil fra innloggingstjenesten).

**FE-07 – Mye konsollogging** · LOW · CONFIRMED · 103 logglinjer i 33 filer.

**FE-08 – Mobil og lys/mørk modus utenfor skivevisningen er ikke systematisk verifisert** · NOT VERIFIED.

**FE-09 – Tilgjengelighet er ikke systematisk revidert** · NOT VERIFIED
- Skivevisningen har gode beskrivende etiketter.

### 4.9 TypeScript og kodekvalitet (185 typefeil, ikke rettet)

| Gruppe | Antall | Rotårsak | Alvor |
|---|---|---|---|
| Utdaterte håndskrevne databasetyper (felt finnes i databasen, men ikke i typene: barrel_number, weapon_type, total_shots_fired …) | ca. 90 | `src/types/database.ts` er ikke generert fra skjemaet | LOW–MEDIUM (skjuler reelle feil) |
| **Kode som bruker kolonner som ikke finnes i databasen** | ca. 22 | Se TS-01, TS-02 | **MEDIUM–HIGH, reell funksjonsfeil** |
| Død fil `CompetitionRun.old.tsx` (importeres ikke) | 34 | Gammel kopi | LOW |
| Ubrukte variabler/importer (TS6133) | 33 | Opprydding | LOW |
| Mulig null/undefined (TS18047/18048) | 19 | Manglende null-sjekk | MEDIUM (mulige kjøretidsfeil) |
| Promise/PromiseLike, unknown → ReactNode, streng mot enum | ca. 15 | Typemessige avvik | LOW |
| Testkode (ballistics-regression.test.ts) | 1 | number/null | LOW |
| Konfigurasjon: typesjekk er ikke en del av bygget | – | Byggeoppsett | MEDIUM |

Fordeling per fil (topp):
- CompetitionRun.old: 34
- Weapons: 24
- CompetitionStages: 24
- BallisticProfileDetail: 16
- MatchConfigure: 10
- ActiveSetupSelector: 9

**TS-01 – Etappe-siden skriver til kolonner som ikke finnes** · Funksjonell feil · MEDIUM · CONFIRMED (kolonnene mangler) / SUSPECTED (praktisk bruk) · Blokker: NEI
- `CompetitionStages.tsx` (linje 105–151) lagrer `figure_id`, `shoot_seconds` og `shots_count` til `competition_stages`. Kolonnene finnes ikke, så lagring vil feile.
- Ruten `/competitions/:competitionId/stages` er tilgjengelig, men ingen intern lenke er funnet. Avklar om siden er utgått, og fjern eller rett den.

**TS-02 – Forberedelsestid leses fra en kolonne som ikke finnes** · Funksjonell feil · MEDIUM · CONFIRMED (kolonnen mangler) · Blokker: NEI
- `ActiveHoldScreen.tsx` (linje 193, 472) bruker `field_figure.prep_time_seconds`, som ikke finnes i databasen. Forberedelsestiden blir derfor alltid standardverdien 15 s.
- Avklar om dette er tilsiktet (DFS-standard) eller en feil.

**TS-03 – Generer databasetyper fra skjemaet og ta typesjekk inn i byggekontroll** · MEDIUM · Avh.: DB-01.

### 4.10 Arkitektur, release og drift

**REL-01 – Ingen versjonskontroll og ingen CI** · Release · HIGH · CONFIRMED · Blokker: JA
- Ingen git og ingen automatiske bygg/tester. Gjenoppretting avhenger av Bolts versjonshistorikk.
- Tiltak: GitHub-repo (krever egen godkjenning), CI med tester, typesjekk og bygg, versjonsmerking.

**REL-02 – Bygg er ikke fullt reproduserbare** · MEDIUM · CONFIRMED
- Låsefil finnes, men Node-versjon er ikke låst. Alle pakker bruker «^»-områder, og én er en forhåndsversjon (eslint-plugin-react-hooks rc).

**REL-03 – Ingen feilovervåking i produksjon** (ingen Sentry e.l.) · MEDIUM · CONFIRMED · Blokker: JA (minimum)

**REL-04 – Versjonsmerking** · LOW · CONFIRMED
- Pakkenavnet er fortsatt malens («vite-react-typescript-starter» 0.0.0). Releasenavnet er hardkodet i `version-info.ts`.

**REL-05 – DEV/PROD-separasjon** · MEDIUM · CONFIRMED/NOT VERIFIED
- Miljøet styres av `VITE_APP_ENV` (standard PROD, som er trygt).
- Returadresse-fallback er hardkodet til DEV-adressen.
- PROD-konfigurasjon (hemmeligheter, Stripe live, pris-ID i `plans`, cron) er NOT VERIFIED.

**REL-06 – Deployment Scope Gate finnes ikke som prosedyre** · HIGH · CONFIRMED · Blokker: JA · Inngår i EF-01.

**ARC-01 – Rot i prosjektet** · Vedlikehold · LOW · CONFIRMED
- Ca. 60 rapportfiler i rotmappen, test-*.js og tre .old-filer.
- `public-clean/`, `public-assets/` og en bygget `dist/` med kopier av PDF-ene.
- To nesten like sider (Rifles og Weapons).

**ARC-02 – Duplisert kode** · LOW · CONFIRMED
- `return-origin.ts` er duplisert i to funksjoner (bevisst, fordi serverfunksjoner ikke kan dele kode; holdes synkron av test).
- Overlappende migreringer for `ammo_profiles`.

**ARC-03 – Hardkodede verdier** · LOW · CONFIRMED
- DEV-adresse i returadresse-fallback, 90 dagers prøveperiode, DFS-vertsnavn og sidevelgere, AI-modellnavn som standard.
- TODO/FIXME: 1 forekomst (ubetydelig).

---

## 5. Risikovurdering

| Område | Risiko | Begrunnelse |
|---|---|---|
| Personvern/GDPR | **Høy** | Offentlige bilder og filer, manglende sletting, eksport og erklæring |
| Betaling | **Høy** | Tap av webhook-oppdateringer, doble abonnement, ufullstendig sletting, ikke testet |
| Release/drift | **Høy** | Ingen versjonskontroll, ikke-deterministisk distribusjon, migreringsdrift, ingen overvåking |
| Avhengigheter | Middels–høy | 3 high i produksjonspakker, ikke vurdert |
| Dataintegritet | Middels | Manglende unik regel for lisens; ellers gode constraints i import/DFS |
| Stabilitet | Middels | Ingen feilgrense, to kjente funksjonsfeil i gammel kode, 4 ballistikkavvik |
| DFS | Lav–middels | Stabil drift; samtykke og sletting må avklares |
| AI-import | Lav–middels | Robust; opprydding og EXIF gjenstår |
| Ytelse | Middels | Stor bundle, RLS-ytelse ved vekst |

---

## 6. Anbefalt utbedringsrekkefølge og avhengigheter

1. **P4-B.0 Sikker release-grunnmur** (forutsetning for alt annet):
   - REL-01: versjonskontroll og CI.
   - EF-01/REL-06: deterministisk distribusjon og Scope Gate.
   - DB-01: rekonstruer manglende migreringsfil.
   - PAY-08: lås bibliotekversjoner.
   - TS-03 forberedes.
2. **P4-B.1 Personvern-eksponering (raske gevinster):**
   - PRIV-02: rydd `public/`.
   - PRIV-01: private bøtter og signerte URL-er.
   - SEC-01: kolonnetillatelser.
   - PRIV-06: selvhostet font.
   - Krever DB-endring (additiv/tilgang) og frontendendring, ingen serverdistribusjon.
3. **P4-B.2 Betalingsintegritet:**
   - PAY-03: unik lisensregel, krever DB.
   - PAY-04: hendelseslogg, krever DB.
   - PAY-01 og PAY-02 i webhook og checkout, krever distribusjon via EF-01-metoden.
   - Deretter PAY-13: full testmodusverifisering.
   - PAY-05 settes ved PROD-oppsett.
4. **P4-B.3 Sletting og GDPR-rettigheter:**
   - PRIV-04/PAY-07: komplett sletting inkl. filer og Stripe.
   - PRIV-03: selvbetjent sletting, eksport og personvernerklæring.
   - DFS-01, PRIV-07 og PRIV-09.
   - Avhenger av B.2.
5. **P4-B.4 Stabilitet:**
   - FE-03: feilgrense.
   - TS-01/TS-02: avklar og rett eller fjern.
   - SEC-03: vurdering og oppgradering av avhengigheter.
   - SEC-05: deaktivering.
   - EF-03.
6. **P4-B.5 Drift og overvåking:**
   - REL-03/EF-05: feilvarsling.
   - DB-03: gjenopprettingstest.
   - DB-05/AI-01: planlagt opprydding.
   - DFS-04: logglagringstid.
   - DFS-02: hash-kontroll av core.js.
7. **P4-B.6 Kvalitet og ytelse:**
   - Typefeil (generert typer).
   - Kodeoppdeling (FE-01).
   - DB-02: RLS-ytelse og indekser.
   - Ballistikk: rett testfeil og vurder vindmodellen.
   - Opprydding (ARC-01).
8. **P4-C PROD-forberedelse:**
   - DB-04: skjemadiff DEV mot PROD.
   - PAY-05, PAY-11, EF-04 og REL-05.
   - Stripe live.
   - Release-sjekkliste.

Kritiske avhengigheter:
- B.0 før enhver serverdistribusjon.
- PAY-03 krever duplikatkontroll av eksisterende lisensrader først.
- PRIV-01 krever at visningskoden går over til signerte URL-er samtidig.
- PRIV-03 bygger på PRIV-04.

---

## 7. Release readiness

**Vurdering: IKKE KLAR FOR PRODUKSJON.**

Produksjonsblokkere (27):
- **Personvern:** PRIV-01, PRIV-02, PRIV-03, PRIV-04, PRIV-07, DFS-01, DFS-02.
- **Betaling:** PAY-01, PAY-02, PAY-03, PAY-04, PAY-05, PAY-06 (hvis betalte funksjoner), PAY-07, PAY-08, PAY-11, PAY-13.
- **Sikkerhet:** SEC-01, SEC-03.
- **Release og drift:** REL-01, EF-01/REL-06, DB-01, DB-03, DB-04, EF-04, EF-05/REL-03, FE-03.

Funksjonalitet som er klar: AI-resultatimport (DEV-verifisert), DFS-beta (stabil drift), skivevisning (godkjent), trening/historikk (regresjonstestet).

---

## 8. Forslag til videre faser

- **P4-B.0–B.6** som i kapittel 6, hver med egen godkjenning, STOPP og testrapport.
- **P4-C:** PROD-forberedelse (skjemadiff, hemmeligheter, Stripe live, sikkerhetshoder, gjenopprettingstest).
- **P4-D:** Kontrollert lansering (begrenset brukergruppe, overvåking, rollback-øvelse).
- **Etter lansering:** fase 2 bildebasert treffplassering, felt-lagring (krever additiv tabell), AI-kontrakt v4.

---

## 9. Begrensninger i denne auditen

- PROD er ikke undersøkt (forbudt). Alle PROD-forhold er NOT VERIFIED.
- Ingen betalinger, AI-kall eller DFS-forespørsler er utført.
- Funksjonslogger er ikke tilgjengelige.
- Mobil- og tilgjengelighetstest av hele appen er ikke gjennomført (kun skivevisningen er verifisert visuelt).
- Innholdet i `public/`-filene er ikke lest i detalj for å unngå behandling av personopplysninger. Funnet er basert på filtype, navn og struktur.
- Ca. 100 RPC-kall og alle 35 SECURITY DEFINER-funksjoner er ikke gjennomgått enkeltvis.
