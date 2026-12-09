# Åpne tekniske mangler før PROD (teknisk audit og release hardening)

Samlet liste. Ingen av punktene er rettet. De skal behandles i en egen, strukturert gjennomgang før PROD.
Stripe, autentisering, abonnement, prøveperiode og kundeportal er ikke endret.

## Betaling og abonnement
1. Stripe-webhooken har ingen sperre mot dobbel behandling av samme hendelse. Lisensen blir riktig, men
   hendelsesloggen kan få doble rader.
2. Listen over godkjente adresser man sendes tilbake til etter betaling er ikke satt. Bare DEV fungerer.
   Må settes før PROD.
3. Ugyldig Stripe-signatur gir en teknisk feiltekst i svaret. Bør gi en generell feilmelding.
4. Betaling, prøveperiode og kundeportal er ikke funksjonstestet etter redistribusjonen i P3-A.5.

## Brukere og data
5. Sletting av bruker er avhengig av at databasen sletter tilhørende DFS- og importdata automatisk.
   Ingen egen kontroll av at alt faktisk er borte.

## Distribusjon og drift
6. Distribusjonsavviket fra P3-A.5 er åpent. Sju funksjoner ble redistribuert utilsiktet, og identitet med
   tidligere versjoner kan ikke bevises.
7. Bolt-verktøyet kan ikke distribuere én bestemt funksjon. Anbefalt metode er beskrevet i
   `docs/p3a5/P3A51-VERIFIKASJON.md` del C.
8. Fem funksjoner bruker kodebiblioteker uten fast versjon.
9. Loggene for serverfunksjonene har ikke vært tilgjengelige for kontroll.
10. Databasen og migreringsfilene er ikke helt i samsvar (historisk drift). Ikke reparert.

## Valgfrie innstillinger uten verdi (trygge standardverdier brukes)
11. Modell, daglig grense per bruker og daglig kostnadsgrense for AI-Resultatimport bruker standardverdier.
    Må vurderes bevisst før PROD.
