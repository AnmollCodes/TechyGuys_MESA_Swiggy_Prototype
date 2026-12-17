# The explainer film

The film is a pure function of time. `film.html` exposes `render(t)` which
draws the frame for second `t` and nothing else. No requestAnimationFrame, no
CSS transition and no clock reading, so two runs produce identical frames and
a re-encode after a text fix is safe.

```
script.json   narration, timings, captions. The spine of everything else.
facts.js      generated from mesa.facts, so the film cannot contradict the deck
draw.js       primitives: buildings, figures, scooters, counters, bars, paths
scenes.js     one function per narration cue, each taking its own 0 to 1 progress
film.html     the player, the caption band and the batch capture hook
capture.py    walks the film and writes one JPEG per frame
```

Rebuild after any change:

```sh
python3 -c "import sys,json; sys.path.insert(0,'..'); from mesa.facts import all_facts; \
  open('facts.js','w').write('var FACTS = '+json.dumps(all_facts(),indent=1)+';\n')"
python3 capture.py
ffmpeg -y -framerate 24 -i frames/f%05d.jpg -vf format=yuv420p \
  -c:v libx264 -preset slow -crf 19 -movflags +faststart MESA_Campus_explainer.mp4
```

## The score

`score.py` writes the music. It is synthesised from scratch with numpy, no
samples and no library, composed against the same `script.json` the picture
is cut to, so every chord change lands on a scene change. The harmony sits
low and unresolved through the problem, opens at the insight, and warms
through the solution. Per scene gain means the film opens at its quietest.

Delivered at -16.1 LUFS integrated, true peak -4.7 dBFS: web standard, with
headroom left for a voice on top.

## Files

```
MESA_Campus_explainer.mp4               the film, with score. Watch this one.
MESA_Campus_explainer_picture_only.mp4  no audio, the input for a voiceover
score_final.wav                         the mastered score on its own
MESA_Campus_narration_script.txt        the narration, with timecodes
MESA_Campus_explainer.srt               the same text as a subtitle track
```

## Adding a voiceover

There is no narration on the delivered file. The picture is cut to the
script's timings, so a take that lands within a second of each mark sits
correctly with no re-editing.

```sh
./add_voiceover.sh narration.wav
```

That does the whole mix: it shapes the voice, ducks the score under it with
a sidechain compressor so the music drops while you speak and returns in the
gaps, then normalises to -15 LUFS. Doing that by hand across eleven scenes
is an afternoon's work.

Record straight through from 00:00, leaving the pauses the script shows.
The pauses are not dead air, they are where the score comes back up.
