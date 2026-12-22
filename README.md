# Akvarellväder

En urtavla för Wear OS som visar aktuellt väder i ett stiliserat landskap målat som akvarell:
fjäll, granskog, en röd stuga och en sjö. Snö, regn, dimma och åska rör sig; moln driver över
himlen, ljuset följer dygnet och sjön fryser när det är kallt nog.

Urtavlan är skriven i Watch Face Format (WFF) och kräver ingen app-kod. Vädret kommer från
klockans eget väder (samma plats som klockans väderapp).

- `watchface/` – själva urtavlan (Android-projekt, WFF v4, Wear OS 6 och senare). Se
  [watchface/README.md](watchface/README.md) för hur man bygger och installerar.
- `preview/` – akvarellmotorn i JavaScript (`engine.js`), en interaktiv förhandsvisning
  (`index.html`) och `render.html`, som målar alla bilder som urtavlan använder.

Typsnittet Gelasio används under SIL Open Font License, se
[watchface/FONT-LICENSE-Gelasio.txt](watchface/FONT-LICENSE-Gelasio.txt).
