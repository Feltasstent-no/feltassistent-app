# DFS-integrasjon – P3-A.3: kalender, påmeldinger og fremtidig innhenting

Status: kun DEV, kun adminlaben (`/admin/dfs-integration-lab`). Ingenting er aktivert for vanlige brukere.

## 1. Nåværende arkitektur (P3-A.3)

| Lag | Modul | Ansvar |
|---|---|---|
| Kildeadapter (HTML) | `entry-list-parser.ts`, `calendar-parser.ts`, `geography.ts` | Leser lagrede Mitt DFS-sider som inert tekst. Ingen nettverk. |
| Kildenøytral modell | `types.ts`, `DfsCalendarEvent`, `DfsGeography` | Alt etter adapteren avhenger bare av disse typene. |
| Domenelogikk | `profile-match.ts`, `registrations.ts`, `coverage.ts`, `calendar-filter.ts` | Matching, identitet, avstemming, dekning, duplikater, filtrering, kobling. |
| Visning | `MyRegistrations`, `NextEventPreview`, `StevneportalTile`, `dfs-lab/*` | Mates fra normaliserte resultater, aldri fra HTML. |

HTML-adapteren er utskiftbar: når DFS lanserer en ny løsning (API, RSS, CSV eller ny HTML), skrives en ny adapter som
leverer samme modell. Domenelogikk og visning skal ikke endres.

### RSS/CSV (kun arkitektur, §12)
- En RSS- eller CSV-adapter skal implementere samme kontrakt som `DfsEntryListAdapter` / kalendermodellen og levere `DfsCalendarEvent`.
- Ingen slik adapter er implementert. `GetRegistrationsForEvent` eller andre interne DFS-endepunkter kalles aldri.

## 2. Fremtidig innhenting (P3-A.4 – ikke implementert, §16)

- **Sentral innhenting på server**: én serverfunksjon henter for alle brukere. Nettleseren kontakter aldri DFS.
- **Cache**: kalender og lagoppsett caches per stevne og dag; samme side hentes ikke på nytt for hver bruker.
- **Geografisk avgrensning**: bare samlag/kretser som har aktive brukere hentes (kalenderadresse fra `buildDfsCalendarUrl`; parameternavnene er ikke verifisert mot DFS).
- **Prioritet**: antall påmeldte («Ant.») er kun et prioriteringssignal for hvor ofte et stevne sjekkes, aldri en persontelling.
- **Synkmodell per stevne og dag**: `sist_sjekket`, `sist_endret`, `feilstatus`, `kildestatus` (ok / endret struktur / utilgjengelig).
- **Global rate limit** for alle forespørsler mot DFS, og en **global kill switch** som stopper all innhenting umiddelbart.
- **Aktivering per bruker fra Admin**, og et **overvåkingspanel** med synkstatus, feil og strukturavvik.
- **Permanent lagring** gjelder bare brukerens egne påmeldinger (ikke hele lister), med eierskapskontroll.
- Bakgrunnssynk skal bruke samme avstemmingsregler som laben: aldri automatisk sammenslåing eller sletting.

## 3. Sikkerhet og personvern (§17)

- Vilkårsteksten «Innholdet kan ikke benyttes kommersielt uten samtykke fra DFS» er **uavklart**. Det er ikke trukket noen juridisk konklusjon. Avklaring med DFS må skje før noe aktiveres for brukere.
- Ingen lagring av lister: dokumenter leses i nettleserens minne i laben og forsvinner ved ny lasting.
- Andre skytteres navn logges aldri og vises ikke; laben viser bare antall. Kun brukerens egne treff vises.
- Ingen passord, informasjonskapsler eller sesjoner fra DFS brukes eller lagres. Skjemafelt (VIEWSTATE o.l.) leses aldri.
- Ingen AI brukes i DFS-integrasjonen.
- Alle dokumenter behandles som upålitelige: skript, iframes og objekter fjernes før lesing, ingenting kjøres, størrelsesgrense 3 MB,
  lenker godtas bare som https (DFS-lenker bare mot mittdfs.no), `javascript:`/`data:`/legitimasjon i adresser avvises.
- Testdata er anonymiserte eller syntetiske. Ekte dokumenttester sjekker bare tall, datoer og ID-er.

## 4. Identitet og avstemming

- Nøkkel: stevne (verifisert ID) + øvelse + dato + navnetokens + klubb. Tid, skive og lag er aldri identitet.
- Endret tid/skive/lag samme dag = oppdatering. Annen dag/øvelse på samme stevne = avstemmingskandidat («flyttet» eller «to separate»).
- Identisk navn + klubb flere ganger i én liste = separate kandidater som brukeren må bekrefte.
- Motstridende DFS-skytter-ID = «conflicting», kan ikke bekreftes og vises aldri som neste stevne.
- Dokumenter uten eller med motstridende stevne-ID slås aldri sammen med andre.
- Fravær er bare et fravær på undersøkte dager; delvis undersøkte stevner merkes.

## 5. Kjent blokkering

Det ekte kalenderdokumentet («Pasted text(2).txt») fantes ikke i prosjektet. Kalenderparseren er testet mot et syntetisk
dokument bygget etter strukturen i spesifikasjonen, ikke mot det ekte dokumentet. Laben tar imot det ekte dokumentet for manuell test.
