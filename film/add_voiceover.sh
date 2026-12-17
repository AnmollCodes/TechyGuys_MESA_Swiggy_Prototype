#!/bin/sh
# Lay a narration track over the scored film.
#
# The music is ducked under the voice automatically with a sidechain
# compressor, so the score drops about 9 dB while you are speaking and comes
# back up in the gaps. That is what makes a bed sit under a voice instead of
# fighting it, and doing it by hand across eleven scenes is an afternoon.
#
#   ./add_voiceover.sh narration.wav
#   ./add_voiceover.sh narration.mp3 MESA_Campus_final.mp4
#
# The narration should start at 00:00 and run to the end. Silence between
# lines is expected and is what lets the score breathe back in.

set -e

VOICE="$1"
OUT="${2:-MESA_Campus_explainer_final.mp4}"
FILM="MESA_Campus_explainer_picture_only.mp4"
SCORE="score_final.wav"

if [ -z "$VOICE" ] || [ ! -f "$VOICE" ]; then
  echo "usage: $0 <narration audio file> [output.mp4]" >&2
  exit 1
fi
for f in "$FILM" "$SCORE"; do
  [ -f "$f" ] || { echo "missing $f, run capture.py and score.py first" >&2; exit 1; }
done

ffmpeg -y -loglevel error \
  -i "$FILM" -i "$SCORE" -i "$VOICE" \
  -filter_complex "\
    [2:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,\
highpass=f=85,equalizer=f=250:w=1.2:t=q:g=-2,equalizer=f=3200:w=1.5:t=q:g=2.5,\
acompressor=threshold=-20dB:ratio=3:attack=8:release=180[vox];\
    [1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[bed];\
    [vox]asplit=2[vox1][key];\
    [bed][key]sidechaincompress=threshold=0.045:ratio=9:attack=22:release=420:makeup=1[duck];\
    [vox1][duck]amix=inputs=2:weights=1 0.85:normalize=0,\
loudnorm=I=-15:TP=-1.5:LRA=11,alimiter=limit=0.95[out]" \
  -map 0:v -map "[out]" -c:v copy -c:a aac -b:a 192k -ar 44100 \
  -shortest -movflags +faststart "$OUT"

echo "wrote $OUT"
ffprobe -v quiet -show_entries format=duration:stream=codec_name -of default=nw=1 "$OUT" | sed 's/^/  /'
