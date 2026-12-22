# Akvarellväder – urtavla i Watch Face Format

Urtavla för Wear OS 6 och senare som visar vädret som ett animerat akvarellandskap. Den är byggd i
Watch Face Format (WFF) version 4 och innehåller ingen egen kod. Wear OS 7 blockerar urtavlor som
kör egen kod, så den tidigare Kotlin-versionen (`../akvarellvader`) går inte att använda där.

## Så fungerar den

- **Väder** kommer från klockans egen väderapp (`[WEATHER.*]`). Den sköter platsen själv, så
  urtavlan behöver ingen behörighet. Första gången kan det ta en stund innan vädret dyker upp.
- **Landskapet** är 36 förmålade bilder: gryning, dag, skymning och natt × klar, grå eller mörk
  himmel × barmark, snö eller frusen sjö. Det blir snötäcke vid snöfall eller vid 0° och kallare,
  och sjön fryser vid −2° och kallare.
- **Gryning och skymning:** WFF har ingen tid för soluppgång eller solnedgång. Därför används
  klockans timprognos: gryning är timmen innan det blir ljust, skymning är den sista ljusa timmen.
- **Animationer:** molnen och dimman glider med `Transform` och tiden. Snö, regn, duggregn och
  blixtar är animerade WebP-bilder i halv upplösning för att spara minne.
- **Alltid på:** svart bakgrund med bergens kontur och klockan i grått.

## Bygga och installera

```bash
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Bygget kräver JDK 17 och Android SDK 36, med sökvägen till SDK:n i `local.properties`.

## Ändra utseendet

Bilderna målas av samma akvarellmotor som förhandsvisningen (`../preview/engine.js`).

1. Starta den lokala servern, som serverar `../preview` och sparar bilderna den tar emot:

   ```bash
   python3 tools/render_server.py <mapp-med-png> ../preview
   ```

2. Öppna http://localhost:8765/render.html. Den målar alla bilder och laddar upp dem som PNG.
3. Packa bilderna till WebP:

   ```bash
   python3 tools/pack_assets.py <mapp-med-png> app/src/main/res/drawable
   ```

4. Generera `watchface.xml`. Ändra layout, färger och vilka väderkoder som ger vilken bild i
   `tools/gen_watchface.py`, inte i XML-filen.

   ```bash
   python3 tools/gen_watchface.py app/src/main/res/raw/watchface.xml
   ```

   Med `--debug` visas de råa vädervärdena i rött längst ner på urtavlan. Med till exempel
   `--fake=c:7,t:-3,day:1,h1:1,name:Snö` byggs en testversion med fast väder (c = väderkod,
   t = temperatur, day/h1 = dag nu/om en timme). Bygg om utan `--fake` innan du installerar på riktigt.

5. Validera med Googles verktyg från github.com/google/watchface (releases):

   ```bash
   java -jar wff-validator.jar 4 app/src/main/res/raw/watchface.xml
   java -jar memory-footprint.jar --watch-face app-debug.apk --schema-version 4 --ambient-limit-mb 10 --active-limit-mb 100
   ```

Typsnittet är Gelasio (SIL Open Font License, se `FONT-LICENSE-Gelasio.txt`).
