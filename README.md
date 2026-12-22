# Namnbricka

Webbapp som skapar 3D-utskrivbara namnbrickor i flera färger. Allt körs i webbläsaren, inget laddas upp någonstans.

## Funktioner

Gränssnittet är byggt för datorn och går i sex steg: Text, Font, Stil och form, Färger och lager, Upphängning och Exportera. Varje steg visar bara sina egna inställningar, sällan använda reglage ligger under *Fler inställningar*, och Ångra/Gör om (Ctrl+Z/Ctrl+Y) och nedladdningen finns alltid ovanför 3D-vyn.

- **Text**: en eller flera rader, ♥ och ★ som symboler, å/ä/ö, justering, teckenavstånd och radavstånd.
- **Stilar**: färdiga stilmallar som bara ändrar formen (texten och fonten behålls): *Skrivstil med kontur* (mellanlagret som mörk kontur), *Lodrät* (staplade bokstäver), *Bricka* (kapselform med hål i brickan), *Bricka med kant* (rundad rektangel med upphöjd kant i textens färg), *Bagagelapp* (vågig kant, mindre andra rad), *Initial* (namnet lagt i en stor första bokstav, så stort det får plats och i den vinkel som ger mest plats) och *Med symbol* (hjärta, stjärna, måne, tass, ben eller löv efter namnet, i egen färg) och *Jul* (en tomteluva som vilar snett till vänster på första bokstaven utan att täcka texten: mörkröd luva, vit kant i en båge och en vit tofs som hänger i luvans spets, fri från kanten, med inställbar storlek, lutning och placering i sidled; fungerar med ögla, glaskrok och klips och hänger rakt). Alla delar går också att ställa in var för sig.
- **Fonter**: 19 fonter (skrivstil, feta, lekfulla och raka) som är inbakade i själva appen, så att inget behöver hämtas från nätet eller som separata filer. Varje font ligger i en egen del av paketet och laddas först när den behövs. Det går också att ladda upp en egen TTF/OTF/WOFF.
- **Storlek**: anges som versalhöjd i mm eller som textens totala bredd.
- **Lager**: bas med kant runt texten, valfritt mellanlager och text överst. Varje lager har egen färg och höjd, och texten kan få en färg per rad.
- **Ögla i jämvikt**: appen räknar ut tyngdpunkten för hela 3D-volymen och lägger öglan på linjen genom den. Med öglan upptill hänger taggen vågrätt, med vänster eller höger hänger den lodrätt. Hålet håller bara avstånd till texten, inte till baskanten, så det kan sjunka ner i kanten och fliken blir kort. Övergången mellan flik och tagg rundas (inställbart). Vyn *Hänger* visar hur den kommer att hänga.
- **Dricksglas**: en fjäderklämma griper tag om glaskanten. En rundad båge sitter på kanten, benen smalnar av till en klämpunkt som är lite smalare än glaset (*grepp*, standard 0,6 mm) och spetsarna vidgar sig så att klämman går lätt att trycka på. Benen fjädrar isär och nyper glaset.
  - *Krok*: klämman är en separat krok som skrivs ut liggande, så att lagren följer böjen. Ytterbenet går direkt och mjukt över i en J-ögla där taggen hänger. Öglans bredd går att ställa in och ändrar bara bredden: botten behåller sitt djup och sin rundning, och spetsen sin höjd. Öglan kan göras ned till 3 mm, men måste vara minst 0,6 mm bredare än basen, eftersom det är fliken med hålet (bara basen) som sitter i kroken. Spetsen blir aldrig högre än inställt. På en smal ögla böjer den in så långt som det går utan att öppningen blir för liten för basen, och appen varnar om taggen inte går att trä på. En hel böj inåt kräver ungefär 6 mm ögla med 2 mm bas och 7 mm med 3 mm bas. Krokens tjocklek (från 1 mm) och bredd (från 1,5 mm) ställs in för sig, och klämman behåller sin egen tjocklek med en mjuk övergång. Taggen glider själv till öglans lägsta punkt och hålls kvar av en spets som böjer inåt som en fiskkrok (öppningen mot benet går att ställa in, standard 4 mm). Öglan på taggen sitter rakt ovanför tyngdpunkten, så taggen hänger rakt utanför glaset. Öglan kan placeras upptill, på vänster eller höger kortsida eller i valfri vinkel, precis som för nyckelringen. På en kortsida hänger taggen lodrätt från kroken.
  - *Klips*: ett separat klips med ett rakt ben som skjuts in i en ficka i taggens överkant, en överliggare över kanten och ett snett ben som nyper glaset mot taggens baksida. Nypet är en mjuk båge, och spetsen viker av lite utåt (standard 20° från lodrätt) så att kanten glider in. Fickan sitter rakt ovanför tyngdpunkten, och basen delas i tre lager (under, runt och över fickan) så att fickan blir en tunnel. Basen behöver vara minst klipsets tjocklek + spelet + 1,2 mm.
  - *På kanten*: klämman byggs in i taggen rakt under tyngdpunkten, och taggen står upprätt på kanten som en skylt.
  - Glasets godstjocklek, grepp, klämmans djup och benens tjocklek går att ställa in.
- **Export**: 3MF med ett objekt per tagg och en del per färg (Bambu Studio, OrcaSlicer, PrusaSlicer). I Bambu Studio och OrcaSlicer får delarna namn (Bas, Text …) och filament efter färg via `Metadata/model_settings.config`. Krokar och klips exporteras som en egen 3MF-fil (Bambu Studio och OrcaSlicer läser bara byggplattor ur sina egna projektfiler), så de kan läggas på en egen platta: öppna taggens fil, lägg till en platta, markera den och importera krokens fil. Varje fil är centrerad på plattan för vald skrivare (A1 mini, A1/P1/X1 eller H2D), och delas upp i flera filer om allt inte ryms. Vid batch med total bredd får alla namn samma bokstavshöjd, den som gör det längsta namnet så brett som valt (går att stänga av), STL per färg i en zip, och batch med många namn på en gång.

## Julkort

Fliken *Julkort* (växla överst i menyn) gör ett kort i bankkortsformat, 85,6 × 54 mm, som julklapp när pengarna förs över via Swish eller banken:

- **Framsidan**: egen bank med logga (stjärna, gran eller hjärta), kortets namn, chip med linjer, kontaktlös-symbol, beloppet stort bredvid chipet (inställbar höjd), hälsningen där kortnumret brukar stå, giltighet och avsändaren i fet stil. Mönster: en stor och en liten snöflinga (eller stjärna) i hörnet under beloppet, som krymper om texten når dit, eller en våg.
- **Baksidan**: magnetremsa, signaturfält med namnet i skrivstil, en ruta med kod och upp till tre rader text. Baksidan är spegelvänd i filen och läses rätt när kortet vänds.
- **Texter med mallar**: `{namn}` och `{belopp}` fylls i. *Kort till flera barn* tar ett barn per rad (`Arvid 500`) och lägger alla kort på så få plattor som möjligt.
- **Utskrift**: framsidan uppåt, 1,4 mm tjockt. Varje färg är 0,6 mm tjock och har minst 0,6 mm annat material bakom sig, så att ljusa färger inte skimrar igenom till andra sidan: baksidans färger 0–0,6 mm, framsidans färger 0,6–1,2 mm, och översta lagret (0,2 mm) har bara kortets egen färg. Då tar strykningen (ironing) bara kortets färg, och 3MF-filen ber om `ironing_type = topmost`. Mönster, flöde och inset väljs i slicern: koncentriskt mönster och stor inset ger en ring runt varje symbol, så använd vanligt sicksack-mönster, lågt flöde och liten inset. Tunnare kort går att välja, men appen varnar. Texten kan också läggas i nivå eller präglas över ytan, och då stryks alla toppytor. Fyra färger: kortet, text, chip och detaljer.
- **Baksidans text** radbryts automatiskt och är 3,4 mm hög som standard. Den krymper bara om det inte får plats, och aldrig under 3 mm, eftersom den skrivs i första lagret.
- Inga riktiga bankers namn eller loggor följer med.

## Kom igång utan installation

Ladda ner repot och dubbelklicka på **`namnbricka.html`**. Filen innehåller hela appen, med alla fonter inbakade, och fungerar direkt från disken utan webbserver eller internet.

`index.html` i samma mapp är källkoden och fungerar bara via `npm run dev`. Öppnar man den direkt blockerar webbläsaren skripten.

Om webbläsaren inte kan starta 3D (WebGL) visas en 2D-vy i stället. Måtten, öglan och exporten fungerar likadant.

## Utveckla

```bash
npm install
```

```bash
npm run dev
```

Bygg om `namnbricka.html` (och `dist/index.html`) efter ändringar i koden:

```bash
npm run build
```

Tester för geometrin (tyngdpunkt, ögla, vattentäta meshar och export):

```bash
npm test
```

## Hur jämvikten räknas ut

En tagg som hänger i en punkt vrider sig tills tyngdpunkten ligger lodrätt under upphängningen. Appen räknar tyngdpunkten som ett volymvägt medelvärde av varje lagers yta och höjd, och letar sedan längs en stråle från tyngdpunkten i vald riktning tills hålet får plats utanför basen med tillräckligt gods runt sig. Eftersom fliken och hålet är symmetriska kring strålen ligger den slutliga tyngdpunkten kvar på samma linje, så taggen hänger exakt i vald vinkel.

En utskrift har inte helt jämn densitet (väggar och topplager är solida, insidan har infill). För tunna taggar är skillnaden liten, normalt under en grad.

## Struktur

| Fil | Innehåll |
| --- | --- |
| `src/geom/clip.js` | Polygonoperationer ovanpå Clipper (union, offset, tyngdpunkt, strålar) |
| `src/geom/text.js` | Text till polygoner med opentype.js, symboler och radlayout |
| `src/export/layout.js` | Packning och centrering på byggplattan |
| `src/geom/tag.js` | Lager, öglans placering, glaskrok och slits |
| `src/geom/styles.js` | Brickformer, upphöjd kant och initialen med namnet i |
| `src/geom/charms.js` | Symbolerna efter namnet |
| `src/geom/card.js` | Julkortet: fram- och baksida, mönster och lager |
| `src/geom/mesh.js` | Extrudering till vattentäta trianglar |
| `src/export/export.js` | 3MF och STL |
| `src/viewer.js` | three.js-vy: utskrift, hänger och på glas |
| `src/viewer2d.js` | 2D-vy som används när WebGL saknas |
| `src/main.js` | Gränssnitt och tillstånd |
| `src/fonts.js` | Fontlista och inladdning av de inbakade fonterna |
| `src/assets/fonts/` | Fontfilerna och deras licenser |

## Licenser

Fonterna kommer från [Google Fonts](https://github.com/google/fonts) och används under SIL Open Font License eller Apache 2.0. Licenstexterna finns i `src/assets/fonts/licenses/` och följer med bygget till `dist/fonts/licenses/`.
