# Builds the sounds made of noise and arithmetic (tools/sounds/made): the punch and the kick, his steps on paving, grass and
# earth, and the three birds of the parks, each as the owner chose it by ear. Needs numpy, and ffmpeg on PATH. Run before
# make_sounds.mjs, which lists them in the manifest (the paving step also mixes in its street step, so that one must be there).
# Usage: python tools/make_foley.py
import subprocess, tempfile
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'tools' / 'sounds' / 'made'
R = 22050
RB = 44100  # the blows are made at 44.1 kHz, as he heard them
N = int(.32 * R)  # a step
t = np.arange(N) / R


def ffmpeg(*args, data=None):
    return subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, args)], input=data, capture_output=True, check=True).stdout


def decode(path):
    return np.frombuffer(ffmpeg('-i', path, '-ac', 1, '-ar', R, '-f', 'f32le', '-'), np.float32).astype(float)


def band(x, lo, hi, soft=.35, rate=R):
    F = np.fft.rfft(x)
    octave = np.log2(np.maximum(np.fft.rfftfreq(len(x), 1 / rate), 1))
    return np.fft.irfft(F / (1 + np.exp(-(octave - np.log2(lo)) / soft * 3)) / (1 + np.exp((octave - np.log2(hi)) / soft * 3)), len(x))


def unit(x):
    return x / np.abs(x).max()


def fade_out(x):
    x = x - x.mean()
    x[-int(.03 * R):] *= np.linspace(1, 0, int(.03 * R))
    return x


# A boxing bag: dull and heavy. The kick is the same blow 20 % lower, a third longer and with less slap.
def blow(seed, kick=False):
    pitch, long, slapped = (.8, 4 / 3, .28) if kick else (1, 1, .45)
    r = np.random.default_rng(seed)
    n = int(.34 * long * RB)
    u = np.arange(n) / RB
    w = 1 + .08 * (r.random() - .5)
    hit = lambda lo, hi: band(r.standard_normal(n), lo * pitch, hi * pitch, .3, RB)
    slap = np.zeros(n)
    for at, g, d in ((0, 1, .007), (.0045 * w, .7, .010), (.011 * w, .55, .018)):
        v = u - at
        slap += np.where(v >= 0, np.exp(-np.maximum(v, 0) / d) * np.minimum(1, np.maximum(v, 0) / .0006), 0) * g
    slap = unit(hit(500, 2000) * slap)
    meat = unit(hit(160, 620) * np.exp(-u / (.036 * long)) * np.minimum(1, u / .002))
    f = (105 * w * np.exp(-u / .05) + 46) * pitch
    body = np.sin(np.cumsum(2 * np.pi * f / RB)) * np.exp(-u / (.062 * long)) * np.minimum(1, u / .0015)
    cloth = unit(band(r.standard_normal(n), 1800, 6500, .3, RB) * np.exp(-((u - .05) / .03) ** 2))
    tail = unit(hit(300, 2400) * np.exp(-u / (.085 * long)) * np.minimum(1, u / .02))
    x = np.tanh((slapped * slap + meat + .8 * body + .07 * cloth + .1 * tail) * 2.0 / 2.2)
    x[-1500:] *= np.linspace(1, 0, 1500)
    return unit(x)


def env(a, p, d):
    return np.where(t < a, 0, np.where(t < a + p, (np.maximum(t - a, 0) / p) ** 1.5, np.exp(-np.maximum(t - a - p, 0) / d)))


def grains(r, count, t0, t1, lo, hi, ms):
    y = np.zeros(N)
    for _ in range(count):
        at = r.beta(1.6, 2.6) * (t1 - t0) + t0
        n = int(R * ms * (.5 + r.random()) / 1000)
        i = int(at * R)
        if i + n < N:
            y[i:i + n] += band(np.pad(r.standard_normal(n), (0, 256)), lo, hi)[:n] * np.hanning(n) * (.3 + r.random())
    return y


def grass(seed):
    r = np.random.default_rng(seed)
    swish = band(r.standard_normal(N), 1300, 4200) * (env(.012, .045, .05) + .55 * env(.10, .05, .045))
    blades = grains(r, 46, .01, .24, 1800, 5200, 7)
    thud = np.sin(2 * np.pi * (95 - 40 * t) * t) * env(.0, .012, .03)
    return fade_out(.75 * unit(swish) + .5 * unit(blades) + .35 * thud)


def earth(seed):
    r = np.random.default_rng(seed)
    grit = grains(r, 70, .005, .17, 500, 2600, 5)
    crunch = band(r.standard_normal(N), 250, 1100) * env(.002, .014, .045)
    thud = np.sin(2 * np.pi * (110 - 60 * t) * t) * env(0, .01, .035)
    return fade_out(.8 * unit(grit) + .6 * unit(crunch) + .5 * thud)


# The three calls of the park he heard: four chirps down, two notes up and down, one long trill; each with its near echo.
# Twenty times as loud as heard, so that the mp3 keeps them; nature.mjs plays them that much lower.
def bird(kind):
    r = np.random.default_rng(21)
    x = np.zeros(int(.8 * R))

    def note(at, f0, f1, d, v, trill=0):
        n = int(d * R)
        u = np.arange(n) / n
        f = f0 + (f1 - f0) * u + trill * np.sin(2 * np.pi * 28 * u * d)
        i = int(at * R)
        x[i:i + n] += np.sin(2 * np.pi * np.cumsum(f) / R) * np.sin(np.pi * u) ** .8 * v * 20

    if kind == 1:
        for k in range(4):
            note(.01 + k * .14, 3600 + r.integers(-150, 150), 2700, .09, .03)
    elif kind == 2:
        note(.01, 2500, 3300, .16, .026)
        note(.22, 3300, 2300, .22, .03)
    else:
        note(.01, 4200, 4000, .42, .017, 420)
    x = x[:int((np.nonzero(x)[0][-1] / R + .15) * R)]
    F = np.fft.rfft(x)
    dull = np.fft.irfft(F / (1 + (np.fft.rfftfreq(len(x), 1 / R) / 3000) ** 4), len(x))
    d = int(.11 * R)
    x[d:] += .3 * dull[:-d]
    return x


def encode(x, rate, out, level=None, measure=None):
    """x to out as a 48 kbps mono mp3 at R Hz; with a measure, at this level measured on what comes out of the file."""
    g = level / measure(x) if measure else 1
    for _ in range(3 if measure else 1):
        ffmpeg('-f', 'f32le', '-ar', rate, '-ac', 1, '-i', '-', '-ac', 1, '-ar', R, '-b:a', '48k', out, data=(x * g).astype('<f4').tobytes())
        if measure:
            g *= level / measure(decode(out))


peak = lambda x: np.abs(x).max()
rms = lambda x: np.sqrt((x ** 2).mean())


def hard_steps(tmp):
    """The two steps of the recording as they were before they were softened: the cut of make_sounds.mjs, at its level."""
    src = ROOT / 'tools' / 'sounds' / 'cartoon_concrete_footsteps.mp3'
    x = decode(src)
    f = int(R * .01 + .5)  # as JavaScript rounds 220.5
    r = np.sqrt((x[:len(x) // f * f].reshape(-1, f) ** 2).mean(axis=1))
    jump = [0 if i < 3 else r[i] - r[i - 3:i].max() for i in range(len(r))]
    picks = []
    for i in sorted(range(len(r)), key=lambda i: -jump[i]):
        if len(picks) < 2 and jump[i] >= max(jump) * .5 and all(abs(q - i) * f / R >= .4 for q in picks):
            picks.append(i)
    steps = []
    for i in sorted(picks):
        top = i * f + int(np.abs(x[i * f:i * f + int(.15 * R)]).argmax())
        start, g, out = max(0, top / R - .03), 1.0, Path(tmp) / f'{i}.mp3'
        for _ in range(3):
            ffmpeg('-ss', f'{start:.3f}', '-t', '0.300', '-i', src, '-af', f'volume={.7 * g:.4f},afade=t=in:d=0.015,afade=t=out:st=0.285:d=0.015',
                   '-ac', 1, '-ar', R, '-b:a', '48k', out)
            g *= .06 / rms(decode(out))
        steps.append(decode(out))
    return steps


def step(x):
    return np.pad(x, (0, max(0, N - len(x))))[:N]


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for i, seed in enumerate((10, 13, 16), 1):
        encode(blow(seed), RB, OUT / f'punch-{i}.mp3', 1.0, peak)
    for i, seed in enumerate((10, 13), 1):
        encode(blow(seed, True), RB, OUT / f'kick-{i}.mp3', 1.0, peak)
    with tempfile.TemporaryDirectory() as tmp:
        tile = [fade_out(.62 * band(step(hard), 90, 1900) + .38 * step(decode(OUT / f'step-{i}.mp3'))) for i, hard in enumerate(hard_steps(tmp), 1)]
    for name, takes, level in (('tile', tile, .06), ('grass', [grass(3), grass(8)], .05), ('earth', [earth(5), earth(11)], .055)):
        for i, x in enumerate(takes, 1):
            encode(x, R, OUT / f'step-{name}-{i}.mp3', level, rms)
    for kind in (1, 2, 3):
        encode(bird(kind), R, OUT / f'bird-{kind}.mp3')
    print('now run: node tools/make_sounds.mjs (manifest and game/sounds/pack.bin)')
