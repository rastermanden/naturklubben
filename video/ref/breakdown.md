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

## How I adapt it for Naturklubben (see video/README.md)
Same 10-beat clock and cut times; film-lab props are replaced with the app: hook = nature photo on a phone → pull back; teardown = flat lay of app screens on pale paper; build = macro UI details; burst = the 8 games; hold = the club card (Natur · fællesskab · oplevelser); explain = calendar scroll + photos fill in; proof = badge + offline queue; reassembly = 4 screens lock together; lineup = card in 4 colours; end card = naturklubben.dk, silence.
