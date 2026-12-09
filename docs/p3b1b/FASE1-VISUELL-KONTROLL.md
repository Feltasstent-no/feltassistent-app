# P3-B.1.B.1 – Visuell kontroll og beregningskontroll (fase 1)

Kun Bolt DEV. Ingen endring i AI-avlesning, serverfunksjoner, database, Stripe, abonnement, innlogging eller DFS-synk. Ingen publisering.

## Informasjonstekst
«Estimert treffplassering basert på registrerte retnings- og poengdata.» Teksten er kildenøytral og vises under den store skiva.
Forklaringen under serieoversikten sier i tillegg at skiva er en forenklet tegning med like brede ringer og ikke en målriktig gjengivelse av en bestemt DFS-skive.

## Beregning (kun visning, lagres aldri)
- Skiva er normalisert. Ytterkanten har radius 1, og hver ring er 0,1 bred. Ytterkanten av ring v ligger på (11 − v) / 10. Innertiersirkelen har radius 0,05.
- Vinkelen kommer fra den lagrede pilen: N 0°, NØ 45°, Ø 90°, SØ 135°, S 180°, SV 225°, V 270° og NV 315°, regnet med klokka fra kl. 12.
- Avstanden regnes som r = (11 − desimal − 0,05) × 0,1. Det er midten av desimaltrinnet.
- Sonegrenser: r holdes innenfor poengsonen skuddet fikk.

  | Skudd | Sone |
  | --- | --- |
  | Innertier | 0–0,05 |
  | Tier uten innertier | 0,05–0,10 |
  | Andre verdier | eget ringbånd |

  Ligger r utenfor, legges skuddet 0,002 innenfor kanten og merkes «justert».
- Ved motstrid mellom desimal og innertiermerke bestemmer innertiermerket fra kilden sonen. *10,1 havner da i innertiersonen og X,7 i tiersonen, begge merket «justert».
- Uten desimal legges skuddet midt i poengbåndet og merkes «ringmidtpunkt».
- Skudd uten retning, eller med sentrumssymbol, tegnes ikke på skiva. De listes under «Uten retning».
- Like data gir samme punkt. Skuddene spres ikke, forskyves ikke og krympes ikke. Hel og delvis overlapp er forventet. Det finnes ingen antallsmerker (fjernet i sluttjusteringen).

Kontrollverdier, verifisert i testene:

| Skudd | Radius |
| --- | --- |
| *,7 | 0,025 |
| *,6 | 0,035 |
| X,3 | 0,065 |
| 9,0 | 0,195 |
| 9,9 | 0,105 |

Uten desimal: 9 gir 0,15, * gir 0,025 og 10 gir 0,075.

Summer, desimalsummer og antall innertiere regnes som før og endres ikke. Ingen lagrede data skrives.

## Skjermbilder
Bildene ligger i `nettleser/`. De er tatt i Chromium med appens egne visninger for serieoversikt og stor skive, med appens stiler, i lys og mørk modus og i desktop- (1280 px) og mobilbredde (390 px).
Dataene er konstruerte eksempelserier. De er vist både med gravlapp-notasjon (Megalink) og monitor-notasjon (Kongsberg). Bildene viser ikke innlogget app med ekte lagrede økter.
Testsiden ligger i `scripts/visual-harness/` og er ikke en del av appen.
Bildene i `nettleser/` ble tatt før sluttjusteringen og viser fortsatt antallsmerker.

## Sluttjustering (UX)
Bildene ligger i `sluttjustering/`.

- Antallsmerkene er fjernet fra både stor skive og seriekort. Treffene beholder de beregnede koordinatene sine.
- Når et skudd velges, tegnes det øverst med synlig nummer. Usikkerhetsområdet vises som før. Koordinatene endres ikke. Navigeringen fungerer også når alle treffene ligger på samme punkt.
- Valgt skudd beholder den eksisterende blå fargen. Oransje er fortsatt fargen for siste skudd.
- Skivas utseende følger ikke temaet. Kremhvitt papir, svart siktefelt, ringlinjer, ringtall og treffmarkører har faste farger i både lys og mørk modus. Bare omgivelsene følger app-temaet. Dette er verifisert i en test.
- Mobil: det tomme området over dialogen på de tidligere bildene kom av skjermbildemetoden. Vinduet var 1200 px høyt, og dialogen legger seg nederst og er bare så høy som innholdet. Med vanlig mobilhøyde (390 × 844) fyller dialogen skjermen, og skiva ligger øverst (`mobil-lys-stor-skive.png`). Til sammenligning: `mobil-hoyt-vindu-forklaring.png`. Det er ingen åpningsanimasjon. Innholdet ruller inne i dialogen.
