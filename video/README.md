# Film på forsiden

Forsiden viser `V2/public/film/naturklubben.mp4` med plakaten
`V2/public/film/poster.jpg`. Afspilleren står i `V2/src/pages/HeroPage.tsx`.
Den side er forsiden både før og efter login.

Filmen varer 50 sekunder, er 1280×720, H.264/AAC, og vejer 3,96 MB.
Det er under grænsen på 4 MB i `V2/publicFilm.test.ts`.
Lyden er slået fra, indtil man selv skruer op. Filen hentes først, når nogen
trykker play (`preload="metadata"`).

## Kredit

[REAV](https://github.com/kunchenguid/reav) (MIT, Kun Chen) er en agent-skill,
der måler en referencefilms klip, ord og slag og skriver en opskrift.
Opskriften er regler, ikke den andens billeder.

Slagene i den film, der ligger her, er taget fra REAVs offentlige
[`docs/launch-film/cues.json`](https://github.com/kunchenguid/reav/blob/main/docs/launch-film/cues.json)
og tjekket ved at se launch-filmen
([sådan er den lavet](https://github.com/kunchenguid/reav/blob/main/docs/launch-film/README.md),
[opslaget på X](https://x.com/kunchenguid/status/2132881795163336759)).
Filmen er ikke kørt gennem `verify.py` eller `compare.py`. Billeder, lyd og
HTML er Naturklubbens. Ingen ramme fra referencen er med.

Slagene, inklusive BRAL og BT-golf, står i `video/ref/breakdown.md`.

| Tid (s) | Slag |
| --- | --- |
| 0–6 | Hook. Skov og sø på en telefon, så trækker billedet tilbage. |
| 6–8 | Fladt udlæg af appens skærme. |
| 8–13,667 | Tretten nærbilleder af appen. |
| 13,667–14,667 | Otte spil, tre billeder hver. |
| 14,667–17 | Klubkortet holdes stille. |
| 17–24,333 | Kalenderen og billederne forklares. |
| 24,333–31,333 | Badge og køen uden net. |
| 31,333–38,0 | BRAL. Dåser, smeltning, støbning, hammer, så den rigtige mønt. |
| 38,0–41,333 | BT-golf. Bold, kølle og flag. |
| 41,333–44,667 | Fire skærme låses sammen. |
| 44,667–46,667 | Klubkortet i fire farver. |
| 46,667–50 | Slutkort, naturklubben.dk. Derefter stilhed. |

BRAL-billederne af mønten er rigtige fotos fra [bral.dk](https://bral.dk).
Kilden og krediteringen står i `video/src/bral/SOURCE.md`. Procesbillederne
og golfbillederne er lavet af en billedmodel.

## Lav en ny film

Du skal bruge Node.js 22 eller nyere, `npx`, [uv](https://docs.astral.sh/uv/),
`ffmpeg` og `ffprobe`. REAV henter ikke Node selv. Mangler `uv`, siger
`doctor.py` hvilken installationskommando der hører til maskinen. Kør den kun,
når et menneske har sagt ja.

### 1. Hent REAV

```sh
npx skills add kunchenguid/reav -g -s reav -a cursor
```

`-g` lægger skillen hos agenten, ikke i dette repo. `-a` kan også være
`claude-code`, `codex`, `gemini-cli` eller `github-copilot`. Uden `-g` lægges
den kun i den mappe, du står i. Genstart agenten, hvis den ikke ser skillen.

Skillen bor i `skills/reav/SKILL.md` i REAV-repoet. Scriptene ligger ved siden
af, i `skills/reav/scripts/`. Nedenfor hedder den mappe `$S`.

### 2. Vælg en reference, du må bruge

Giv agenten en videofil eller et YouTube-link, du har lov at analysere.
Playlister og livestreams dur ikke. Læg ikke referencefilmen i dette offentlige
repo. REAV gemmer medier og beviser lokalt. Bevismappen kan indeholde rammer
fra referencen, så den committes ikke.

Den nuværende film følger uret i launch-filmens `cues.json`, fordi den er
offentlig og hører til projektet. En ny film må gerne bruge en anden reference,
og den skal måles med REAV, som næste afsnit beskriver.

### 3. Få opskriften

Sig til agenten, med filen eller linket:

```text
Use reav to read the editing and visual choices in this video and write a
recipe for an original video with the same choices: <fil eller link>
```

Agenten opretter en ny, privat bevismappe `$E` og kører, som `SKILL.md`
foreskriver:

```sh
uv run "$S/doctor.py" && uv run "$S/fetch.py" "$E" -- "$SOURCE"
uv run "$S/measure.py" "$E"
```

`measure.py` skriver `summary.md` og målingerne (klip, skud, tale, slag,
lydstyrke, finish). Agenten læser tallene, før den åbner billeder, og skriver
derefter `$E/recipe.json`. Det er opskriften: varighed, `beat_sheet`,
`shots`, regler og påstande. Formatet står i
[references/recipe.md](https://github.com/kunchenguid/reav/blob/main/skills/reav/references/recipe.md).

Reglerne beskriver forhold, der kan holde for et andet emne og en anden
længde (et tempo, et antal, en rækkefølge). De er ikke klokkeslæt kopieret
fra referencen.

Tjek opskriften med REAVs animatic, før du renderer rigtige billeder. `$W` er
en ny mappe til animaticen, `$A` en ny mappe til målingen af den:

```sh
uv run "$S/animatic.py" "$E/recipe.json" "$W/animatic.mp4"
uv run "$S/fetch.py" "$A" -- "$W/animatic.mp4" && uv run "$S/measure.py" "$A"
uv run "$S/verify.py" "$E" "$A"
uv run "$S/compare.py" "$E" "$A"
```

`verify.py` kører reglerne på referencen først og derefter på animaticen.
Fejler en regel på referencen, er reglen forkert. Ret reglen, ikke tærsklen,
så den nye film kan bestå. Et bestået tjek dækker kun de regler, opskriften
selv har nævnt.

REAVs launch-film har desuden en `cues.json`: uret med slag, klip og tale, som
Blender-pipelinen i `docs/launch-film/` læser. Den fil er ikke et almindeligt
output fra skillen. En ny læsning skriver `recipe.json`. Vil du bygge med
Blender på samme måde som launch-filmen, skriver du selv en `cues.json` i det
format, `docs/launch-film/README.md` beskriver.

Lytning via ekstern tjeneste (Gemini) kører kun, hvis et menneske udtrykkeligt beder om det
og accepterer, at et offentligt YouTube-link sendes. Nøglen må ikke ind i
repoet, i chatten eller i bevismappen.

### 4. Skriv Naturklubbens manus og billeder

Oversæt opskriftens regler til klubbens eget stof. Kalender, billeder, chat
og ture må gerne være tegnet, med opdigtede navne. Brug ikke rigtige
medlemmer, rigtige beskeder eller et login.

I den HTML-pipeline, denne film er lavet med:

- `video/src/film.js` er tidslinjen. `shot(start, slut, ...)` lægger et klip,
  og `window.render(t)` viser sekund `t`. Slagene i den nuværende film,
  med BRAL fra 31,333 til 38,0 og BT-golf fra 38,0 til 41,333, står som
  kommentarer i filen og i `video/ref/breakdown.md`.
- `video/src/app.js` tegner appens skærme.
- `video/src/style.css` er lys, korn og dybdeskarphed. Inter og Noto Serif
  Display (SIL Open Font License 1.1) ligger i `video/src/fonts/` med
  licensfilerne `OFL-Inter.txt` og `OFL-NotoSerifDisplay.txt`. `@font-face`
  henter dem, så renderen ikke afhænger af skrifttyper installeret på maskinen.
  Filerne er det latinske udsnit (inkl. æ, ø og å) i vægtene 400, 500, 600 og,
  for Inter, 700.
- `video/src/img/` er naturfotos til filmen. De er lavet af en billedmodel.
  Læg nye fotos der med korte filnavne, og peg på dem fra `film.js`.
- `video/src/audio.py` lægger musik og effekter. Den bruger numpy og skriver
  en wav. Kør den med `uv run --with numpy audio.py ../audio.wav`, så numpy
  ikke skal være installeret i forvejen. Den kopierer ikke referencens lyd.

### 5. Render

**HTML, Playwright og ffmpeg** (den vej, den nuværende film er gået). Kræver
Chrome eller Chromium og `playwright-core`. 1200 billeder ved 24 fps er 50
sekunder. Kør det i bidder, så en afbrydelse ikke koster det hele.

```sh
cd video/src
npm install
export CHROME=/usr/bin/google-chrome   # eller stien til Chromium
mkdir -p ../frames
node capture.mjs 0 120 ../frames
node capture.mjs 120 240 ../frames
node capture.mjs 240 360 ../frames
node capture.mjs 360 480 ../frames
node capture.mjs 480 600 ../frames
node capture.mjs 600 720 ../frames
node capture.mjs 720 840 ../frames
node capture.mjs 840 960 ../frames
node capture.mjs 960 1080 ../frames
node capture.mjs 1080 1200 ../frames
uv run --with numpy audio.py ../audio.wav
ffmpeg -y -framerate 24 -i ../frames/f_%04d.jpg -i ../audio.wav \
  -c:v libx264 -crf 21 -maxrate 10M -bufsize 20M -pix_fmt yuv420p \
  -c:a aac -b:a 192k -movflags +faststart -t 50 ../master.mp4
```

Et enkelt billede, til at se et slag, før du renderer det hele:

```sh
cd video/src
node still.mjs 0 6 14.67
```

Billederne lander i `video/src/stills/`. `frames/`, `stills/`, wav og
`master.mp4` er i `video/.gitignore`.

**Blender**, som REAV selv gør i launch-filmen: følg afsnittet "Make it again"
i [docs/launch-film/README.md](https://github.com/kunchenguid/reav/blob/main/docs/launch-film/README.md).
Det kræver Blender 4.5, uv og ffmpeg. Render dine egne kulisser. Læg ikke
REAVs renderede rammer ind her.

Når filmen er færdig, mål den i en ny mappe `$M` og tjek den mod opskriften:

```sh
uv run "$S/fetch.py" "$M" -- "$W/made.mp4"
uv run "$S/measure.py" "$M"
uv run "$S/verify.py" "$E" "$M" --made
uv run "$S/compare.py" "$E" "$M"
```

### 6. Komprimer til web

Den fil, forsiden henter, er masteren skaleret til 1280 px i bredden:

```sh
ffmpeg -y -i video/master.mp4 \
  -c:v libx264 -preset slow -crf 28 -vf scale=1280:-2 \
  -c:a aac -b:a 96k -movflags +faststart \
  V2/public/film/naturklubben.mp4
```

`+faststart` lægger moov-atomet forrest, så `preload="metadata"` kan nøjes med
starten af filen. Hold webfilen under 4 MB. `V2/publicFilm.test.ts`
afviser en større fil. Den må ikke med i service
workerens precache. `V2/vite.config.ts` lister kun
`js,css,html,svg,png,ico,webmanifest` i `globPatterns`. Tilføj ikke `mp4`.

Plakat til afspilleren, ét billede fra filmen:

```sh
ffmpeg -y -ss 3.5 -i video/master.mp4 -frames:v 1 -q:v 3 \
  V2/public/film/poster.jpg
```

Vælg et sekund, der kan ses uden lyd, og som ikke viser et rigtigt medlem.

### 7. Læg den på forsiden

Erstat de to filer i `V2/public/film/`. `HeroPage.tsx` peger allerede på
`film/naturklubben.mp4` og `film/poster.jpg`, med `import.meta.env.BASE_URL`
foran, så stien virker både på `naturklubben.dk` og på et PR-preview.

Afspilleren skal blive ved med at have `controls`, `muted`, `playsInline` og
`preload="metadata"`, og den må ikke have `autoPlay`. Så starter den ikke selv
med lyd, og telefonen henter ikke filen, før nogen trykker play.

En ny film på forsiden giver ikke af sig selv en nyhed til medlemmerne.
Ejeren godkender den slags beskeder for sig.

## Blink

Mellem 13,667 og 14,667 sekunder skifter otte spilkort, tre billeder hver.
[WCAG 2.3.1](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)
tillader højst tre blink i sekundet i et område, der er stort nok.

Et groft tjek af den nye web-fil, 15. december 2026, på 24 fps-billeder
skaleret til 96 gange 54 og relativ luminans. Hele billedet blinker ikke
mere end én gang i sekundet. Det værste lokale område er 1,58 procent af
skærmen over tre blink i sekundet, i vinduet 6,96 til 7,96 sekunder, hvor
kameraet bevæger sig over telefonens mørke kanter på papiret. 5,4 procent
af skærmen rammer præcis tre i sekundet. Grænsen for et felt på ti grader
er omkring 25 procent af det felt, her omkring 3 procent af skærmen. Der
er ingen røde blink over grænsen. Tjekket er groft og ikke en certificering.
Scriptene er `video/src/flashcheck.py` og `video/src/flashwin.py`. En ny
film skal måles igen, før den lægges på forsiden.

## Hvad der ikke skal committes

`node_modules`, renderede frames, wav, master, bevismapper fra REAV, og
`imgs_check.png` (et 2,4 MB kontrolark). De eneste store binære filer i git er
web-mp4'en, plakaten, naturfotosene i `video/src/img/` og møntfotosene
i `video/src/bral/img/`. Ingen hemmeligheder,
miljøfiler eller backups.
