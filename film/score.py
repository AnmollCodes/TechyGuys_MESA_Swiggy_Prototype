"""Compose and render the film's score.

There is no voice track, so the music carries the shape of the argument: it
sits low and unresolved while the problem is stated, opens at the insight,
and warms through the solution. It is written against the same script.json
the picture is cut to, so a chord change lands on a scene change.

Everything is synthesised from scratch with numpy. No samples, no library.
"""
import json
from pathlib import Path
import numpy as np

SR = 44100
A2 = 110.0

# Scale degrees as semitone offsets from A, so chords can be written by name.
NOTE = {"A": 0, "B": 2, "C": 3, "D": 5, "E": 7, "F": 8, "G": 10}


def hz(name: str, octave: int = 0) -> float:
    """Frequency of a note name, octaves up from A2."""
    return A2 * 2 ** ((NOTE[name] + 12 * octave) / 12.0)


def adsr(n: int, a: float, d: float, s: float, r: float) -> np.ndarray:
    """A linear envelope of n samples, times in seconds."""
    ai, di, ri = int(a * SR), int(d * SR), int(r * SR)
    si = max(0, n - ai - di - ri)
    return np.concatenate([
        np.linspace(0, 1, ai, endpoint=False),
        np.linspace(1, s, di, endpoint=False),
        np.full(si, s),
        np.linspace(s, 0, max(0, n - ai - di - si)),
    ])[:n]


def pad(freqs, dur: float, gain: float = 0.22) -> np.ndarray:
    """A soft chord. Each note is three slightly detuned partials, which is
    what stops a stack of pure sines sounding like a test tone."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for f in freqs:
        for k, (mul, amp, cents) in enumerate(
                [(1.0, 0.72, -4), (1.0, 0.64, 5), (2.0, 0.46, 2),
                 (3.0, 0.24, -3), (4.0, 0.12, 6), (6.0, 0.05, -5)]):
            fr = f * mul * 2 ** (cents / 1200.0)
            # a slow vibrato, different per partial, so the chord breathes
            vib = 1 + 0.0016 * np.sin(2 * np.pi * (0.16 + 0.03 * k) * t + k)
            out += amp * np.sin(2 * np.pi * fr * t * vib)
    out /= max(1e-9, np.max(np.abs(out)))
    return out * adsr(n, min(2.2, dur * 0.35), 0.6, 0.78, min(2.6, dur * 0.4)) * gain


def sub(f: float, dur: float, gain: float = 0.09) -> np.ndarray:
    """The root an octave down, felt rather than heard."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    return np.sin(2 * np.pi * f * t) * adsr(n, 1.4, 0.5, 0.8, 1.8) * gain


def bell(f: float, dur: float = 2.4, gain: float = 0.14) -> np.ndarray:
    """A struck tone for a number landing. Fast attack, long decay."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    tone = (np.sin(2 * np.pi * f * t)
            + 0.4 * np.sin(2 * np.pi * f * 2.01 * t)
            + 0.16 * np.sin(2 * np.pi * f * 3.02 * t))
    return tone * np.exp(-t * 2.3) * gain


def tick(dur: float = 0.22, gain: float = 0.05) -> np.ndarray:
    """A soft percussive pulse, filtered noise rather than a click."""
    n = int(dur * SR)
    rng = np.random.default_rng(7)
    x = rng.standard_normal(n)
    # one pole low pass, twice, to take the fizz off
    for _ in range(2):
        y = np.zeros(n); acc = 0.0
        for i in range(n):
            acc += 0.08 * (x[i] - acc); y[i] = acc
        x = y
    t = np.arange(n) / SR
    return x / max(1e-9, np.max(np.abs(x))) * np.exp(-t * 26) * gain


def whoosh(dur: float = 0.9, gain: float = 0.05) -> np.ndarray:
    """A transition sweep, noise through a rising then falling envelope."""
    n = int(dur * SR)
    rng = np.random.default_rng(11)
    x = rng.standard_normal(n)
    acc = 0.0; y = np.zeros(n)
    for i in range(n):
        cut = 0.004 + 0.05 * (i / n)          # the filter opens as it passes
        acc += cut * (x[i] - acc); y[i] = acc
    t = np.linspace(0, 1, n)
    return y / max(1e-9, np.max(np.abs(y))) * np.sin(np.pi * t) ** 2 * gain


def place(buf: np.ndarray, sig: np.ndarray, at: float) -> None:
    """Mix sig into buf starting at `at` seconds, clipped to the buffer."""
    i = int(at * SR)
    if i >= len(buf):
        return
    end = min(len(buf), i + len(sig))
    buf[i:end] += sig[:end - i]


def reverb(x: np.ndarray, mix: float = 0.26) -> np.ndarray:
    """A cheap but clean tail: a few decaying taps at prime delays, which
    avoids the metallic ring a single repeated delay produces."""
    out = x.copy()
    for delay_ms, amp in [(37, 0.34), (61, 0.26), (89, 0.20),
                          (127, 0.15), (173, 0.11), (229, 0.08)]:
        d = int(delay_ms * SR / 1000)
        tail = np.zeros_like(x)
        tail[d:] = x[:-d] * amp
        out += tail * mix
    return out


def limit(x: np.ndarray, ceiling: float = 0.89) -> np.ndarray:
    """Soft knee limiting, so the mix is loud without clipping."""
    peak = np.max(np.abs(x))
    if peak > 0:
        x = x / peak * 0.98
    return np.tanh(x * 1.25) * ceiling


# The harmonic plan. Each scene gets a chord, and whether it carries a pulse.
# Per scene gain, so the score opens quietly and grows with the argument.
GAIN = {"open": 0.52, "riders": 0.72, "wall": 0.80, "swiggy": 0.86,
        "insight": 0.92, "product": 1.0, "split": 0.96, "onetrip": 1.0,
        "economics": 0.96, "servers": 0.92, "close": 0.80}

PLAN = {
    "open":      (["A", "C", "E"], 0, False),
    "riders":    (["A", "C", "E"], 0, True),
    "wall":      (["F", "A", "C"], 0, True),
    "swiggy":    (["D", "F", "A"], 0, True),
    "insight":   (["C", "E", "G"], 1, False),
    "product":   (["F", "A", "C"], 1, True),
    "split":     (["C", "E", "G"], 1, True),
    "onetrip":   (["G", "B", "D"], 1, True),
    "economics": (["C", "E", "G"], 1, True),
    "servers":   (["F", "A", "C"], 1, False),
    "close":     (["A", "C", "E"], 1, False),
}


def main() -> None:
    """Render the score to a WAV the length of the film."""
    film_dir = Path(__file__).resolve().parent
    script = json.loads((film_dir / "script.json").read_text(encoding="utf-8"))
    total = script["total"]
    buf = np.zeros(int((total + 2.5) * SR))
    beat = 60.0 / 84                                  # 84 bpm, an unhurried walk

    for cue in script["cues"]:
        name, start, dur = cue["id"], cue["start"], cue["dur"]
        notes, octave, pulsing = PLAN[name]
        freqs = [hz(n, octave) for n in notes]

        # the chord, overlapping the next scene slightly so changes are not cuts
        gain = GAIN[name]
        place(buf, pad(freqs, dur + 1.6, 0.21 * gain), start)
        place(buf, sub(hz(notes[0], octave - 1), dur + 1.0, 0.09 * gain), start)
        place(buf, whoosh(), max(0.0, start - 0.35))

        if pulsing:
            t = start + beat
            while t < start + dur - beat:
                place(buf, tick(gain=0.05 * gain), t)
                t += beat

        # a bell where the scene lands its number
        if name in ("riders", "swiggy", "onetrip", "economics", "split"):
            place(buf, bell(hz(notes[-1], octave + 1)), start + dur * 0.62)

    # the closing chord rings past the last frame rather than stopping dead
    last = script["cues"][-1]
    place(buf, pad([hz("A", 1), hz("C", 1), hz("E", 1)], 4.0, 0.2),
          last["start"] + last["dur"] - 1.2)

    buf = limit(reverb(buf))

    # fade in from silence and out to it, and trim to the picture
    n = int(total * SR)
    buf = buf[:n]
    fi, fo = int(1.6 * SR), int(2.2 * SR)
    buf[:fi] *= np.linspace(0, 1, fi)
    buf[-fo:] *= np.linspace(1, 0, fo)

    stereo = np.stack([buf, np.roll(buf, 240)], axis=1)   # a touch of width
    data = (np.clip(stereo, -1, 1) * 32767).astype(np.int16)

    import wave
    with wave.open(str(film_dir / "score.wav"), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(data.tobytes())
    print("  score written: %.1fs, peak %.2f" % (len(buf) / SR, np.max(np.abs(buf))))


if __name__ == "__main__":
    main()
