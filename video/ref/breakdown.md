# Reference breakdown — reav launch film (Kun Chen, X post 2132881795163336759)

Source video: 1920x1080, 24 fps, 40.000 s, H.264 + AAC (mean -18.3 dB, peak -1.4 dB; digital silence from 37.9 s).
**Key finding:** the video in the post *is* the launch film of the open-source REAV skill (https://github.com/kunchenguid/reav, MIT).
Its full recipe is public: `docs/launch-film/{cues.json,recipe.json,scene.py,sound.py,textures.py,assemble.py}`.
REAV = "Reverse Engineer Any Video": measures cuts/words/beats of a reference video (here an iPhone launch film),
writes a *recipe* (rules, not shots), then an agent re-makes an original film from the recipe (this one: Blender 4.5 render + generated music/SFX).
It is a recipe for a 3D-rendered "film lab" look; I follow the *rhythm/structure* (beats, cut clock, hits, silence) and rebuild it with HTML motion graphics for Naturklubben.

## Structure (from cues.json, confirmed visually on 1 fps frames + scene-change detection)
| Time (s) | Beat | What is on screen | Feel / sound |
|---|---|---|---|
| 0–6 | hook | ONE shot. Full-frame picture (lighthouse) drifts 3.5 s, then camera pulls back 3.5→6.0: it was one frame of a film strip on a glowing light table in a dark room | quiet, held breath |
| 6–8 | teardown | overhead flat lay on pale paper (cut-up film, colour chips, loupe, steel rule, pencil); cut at 7.0 to closer low view | pulse starts at 6.0 (180 bpm, beat = 8 frames) |
| 8–13.67 | build | 13 fast macro shots (0.33–0.67 s each): rule on film, loupe, sound strip, pencil on drawing … | driving, climbing |
| 13.67–14.67 | burst | 8 earlier "kinds of notes" flash in one locked frame, 3 frames (0.125 s) each | music thins to riser; shutter click per change |
| 14.67–17 | hold | recipe card alone, 2.3 s, soft light sweep | deep impact @14.667, warm chord; calmest point |
| 17–24.33 | explain | 2 slow shots (cut 20.667): lens travels down card lines; card beside empty strip that fills with new frames | half-time, simple motif |
| 24.33–31.33 | proof | two pairs: result under loupe (2 s) → result alone in black card window (1.5 s); rule vs new film (2 s) → slip of checked rules on dark desk (1.5 s) | pulse returns; soft shutter at 26.33, 29.83 |
| 31.33–34.67 | reassembly | one shot: 3 film pieces + sound strip slide in and lock into one strip (locks 32.0, 32.67, 33.33, 34.0) | rising build, click per lock |
| 34.67–36.67 | lineup | recipe card in 4 paper stocks, same framing, hard cuts on 34.667/35.0/35.333/35.667, 4th holds | four rising hits |
| 36.67–40 | card | black end card: "Reverse Engineer Any Video" (initials R E A V in orange) + install command; last note dies by 37.9, then digital silence | |

Cuts: 36 hard cuts, no dissolves. Pace: slow (hook 6 s, hold 2.3 s) → very fast (3-frame burst) → slow again → rhythmic 4-hit lineup → silence.

## Typography / colour / camera
- Almost no text until the end: picture does the talking; the only type is on the recipe card (high-contrast serif, small caps labels in red-orange: RULE / MAKE / CHECK / FREE) and the end title (serif, centred, white on near-black, 4 orange initials, tiny sans sub-line, 2-line footnote in grey).
- Palette: near-black (#0a0a0a–#111) rooms, warm-white light table, pale cream paper, teal/orange picture grade, single accent orange (~#d9694a).
- Camera: shallow depth of field (f/2.8 ↔ f/11), slow glides/pushes, pull-back reveal, macro, soft light sweep over a still card, vignette + film grain.
- Cut rhythm tied to sound: every hit lands exactly on a cut.

## How I adapt it for Naturklubben — v2 beat list (50 s, 24 fps)
Same REAV rhythm (slow hook, flat lay, fast build, 3-frame burst, still hold, slow explain, proof pairs, locks, 4-hit lineup, end card + digital silence). v2 inserts two new beats (BRAL, BT-golf) after the proof beat, shifting reassembly, lineup and end card by +10 s (40 s -> 50 s). No earlier beat was removed.

| Time (s) | Beat | Content |
|---|---|---|
| 0–6 | hook | forest-lake photo on phone, 3.5 s drift then pull-back to phone on dark table; "Naturen er bedre sammen." |
| 6–8 | teardown | flat lay of app screens on paper (cut 7.0 to low angle) |
| 8–13.667 | build | 13 macro cuts: Kalender, Meld dig til, Turene, Billeder, Albums, Chat, Afstemninger, Reaktioner, Medlemmer, Badges, Nyheder, Uden net, Åbent for alle |
| 13.667–14.667 | burst | 8 spil (Tetris, 2048, Naturquiz, Stifinderen, Fugletræk, 7-kabale, Boble-spillet, Kaptajn Kaper), 3 frames each |
| 14.667–17 | hold | club card (Kalender/Billeder/Chat/Badges) with light sweep |
| 17–24.333 | explain | travel down card lines (17–20.667); photos fill the gallery (20.667–24.333) |
| 24.333–31.333 | proof | badge under loupe (→26.333) + badge card (→27.833); "Ude i skoven?" offline queue (→29.833) + "Uden net" slip (→31.333) |
| **31.333–34.667** | **BRAL: production** | cans 31.333 · melt 32.0 · pour 32.667 · hammer 33.333 · strike 34.0 (hammer hits 34.25, flash + sparks) — each 0.667 s, cuts on the 180 bpm beat grid |
| **34.667–38.0** | **BRAL: hero** | real coin photo, "Vi støber vores egen valuta." → coin flips (35.17–35.77) to reverse → "1 bral = 1 øl." |
| **38.0–41.333** | **BT-golf** | golf ball + club macro (38.0–39.0), ball flies to a flag (39.15 strike), title "BT-golf" + "En slags golf. Ude i naturen." |
| 41.333–44.667 | reassembly | 4 app screens lock into one film strip (locks 42.0, 42.667, 43.333, 44.0); "Ét sted til hele klubben." |
| 44.667–46.667 | lineup | club card in 4 stocks, hits on 44.667/45.0/45.333/45.667 |
| 46.667–50 | card | naturklubben.dk; last note 46.667, digital silence from 47.9 |

Audio: self-synthesised (src/audio.py): 180 bpm pulse, impacts, shutter clicks, riser, bells; new beats add melt crackle (32.0), pour sizzle (32.667), hammer taps (33.333/33.667), strike clang (34.25), coin-flip whoosh + ring (35.17/35.77), golf ball "tok" (39.15) and landing (40.35).
Flash safety (WCAG 2.3.1, rough): see README.md.
