# Speaks the listening test's phrases (tests/ear-phrases.json) with Kokoro, in three voices, into sound files only: nothing is ever played.
# Each clip gets a small room (a short echo tail) and light noise, and is written as 16 kHz, 16-bit, one channel: what the microphone gives the listener.
# Usage: python tests/ear-voices.py <out folder> [hard|music|talk]     (the tools\tts venv; files already there are kept)
# hard: a livelier room (0.6 s of echo, mixed in at two fifths) and more noise (8 to 14 dB below the voice), nearer a desk mic in a real room
import sys, os, json, re, zlib, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..'))
TOOLS = next((d for d in [os.path.join(ROOT, 'tools'), r'D:\Workstation\tools'] if os.path.isdir(os.path.join(d, 'tts', 'model'))), os.path.join(ROOT, 'tools'))
M = os.path.join(TOOLS, 'tts', 'model')
OUT = sys.argv[1]
MODE = sys.argv[2] if len(sys.argv) > 2 else ''
HARD = MODE == 'hard'
# music, talk: something plays on throughout, as Spotify through speakers or a video does, from a second before the phrase to three seconds after it,
# 6 to 12 dB under the voice; only the setup answers and a few commands. index.json gives where the speech starts and ends in each clip, in seconds.
BED = MODE in ('music', 'talk')
SR = 16000
def slug(t): return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
def resample(a, sr):
    n = int(round(len(a) * SR / sr)); f = np.fft.rfft(a); m = n // 2 + 1
    g = np.zeros(m, dtype=complex); k = min(m, len(f)); g[:k] = f[:k]
    return np.fft.irfft(g, n) * (n / len(a))
def room(a, rng):
    # a small room: an exponentially fading noise tail, about 0.35 s to fall 60 dB, mixed in at a fifth
    t = np.arange(int((.7 if HARD else .4) * SR)) / SR; ir = rng.standard_normal(len(t)) * np.exp(-6.9 * t / (.6 if HARD else .35)); ir[:int(.004 * SR)] = 0; ir /= np.sqrt((ir ** 2).sum())
    n = len(a) + len(ir) - 1; L = 1 << (n - 1).bit_length(); w = np.fft.irfft(np.fft.rfft(a, L) * np.fft.rfft(ir, L), L)[:len(a)]
    return a + (.4 if HARD else .2) * w * (np.sqrt((a ** 2).mean()) / max(1e-9, np.sqrt((w ** 2).mean())))
def noise(n, rng):
    # pinkish hiss and a faint mains hum, as a home office has
    w = rng.standard_normal(n); f = np.fft.rfft(w); k = np.arange(len(f)); k[0] = 1; p = np.fft.irfft(f / np.sqrt(k), n)
    p /= np.sqrt((p ** 2).mean()); return p + .3 * np.sin(2 * np.pi * 50 * np.arange(n) / SR)
def music(n, rng):
    # a pop loop at 120 bpm: four chords, a bass, kick, snare and hats; it is not random from bar to bar, as music is not
    t = np.arange(n) / SR; out = np.zeros(n); chords = [[261.6, 329.6, 392.0], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6], [196.0, 246.9, 293.7]]
    for b in range(int(n / SR / 2) + 1):
        a, e = int(b * 2 * SR), min(n, int((b + 1) * 2 * SR)); tt = t[a:e] - t[a]; ch = chords[b % 4]; env = np.minimum(1, tt / .05) * np.exp(-tt * .6)
        for fq in ch: out[a:e] += env * (np.sin(2 * np.pi * fq * tt) + .4 * np.sin(4 * np.pi * fq * tt) + .2 * np.sin(6 * np.pi * fq * tt)) * .3
        out[a:e] += .8 * np.sin(2 * np.pi * ch[0] / 2 * tt) * env
    for k in range(int(n / SR / .25) + 1):
        a = int(k * .25 * SR); m = min(n - a, int(.3 * SR))
        if m <= 0: break
        tt = np.arange(m) / SR
        if k % 2 == 0: out[a:a + m] += 2.5 * np.sin(2 * np.pi * (50 + 70 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 9)
        if k % 4 == 2: out[a:a + m] += 1.2 * rng.standard_normal(m) * np.exp(-tt * 18)
        h = np.diff(rng.standard_normal(m + 1)); out[a:a + m] += .25 * h * np.exp(-tt * 60)
    return out / np.sqrt((out ** 2).mean())
TALK = None
def talk(n, rng, k):
    # someone else talking on a video: George, reading on and on
    global TALK
    if TALK is None:
        a, sr = k.create('So the thing about building a good desk setup is that you start with the chair, and then the light, and then you realise the cables are the real problem. We tried three different trays before one of them actually held everything, and honestly the cheapest one was the best. Anyway, the second part of the video is about monitors, and why two smaller screens can beat one huge one, depending on what you do all day.', voice='bm_george', speed=1.0, lang='en-gb')
        TALK = resample(np.asarray(a, dtype=np.float64), sr); TALK /= np.sqrt((TALK ** 2).mean())
    o = int(rng.integers(0, max(1, len(TALK) - n))); x = np.resize(TALK[o:], n); return x
def main():
    js = json.load(open(os.path.join(HERE, 'ear-phrases.json'), encoding='utf-8'))
    os.makedirs(OUT, exist_ok=True); k = None; made = 0; ix = os.path.join(OUT, 'index.json'); index = json.load(open(ix)) if os.path.exists(ix) else {}
    phrases = ([p for p in js['phrases'] if p.get('step')] + [p for p in js['phrases'] if p['kind'] == 'command'][:6]) if BED else js['phrases']
    for v in js['voices']:
        for p in phrases:
            f = os.path.join(OUT, v + '-' + slug(p['text']) + '.wav')
            if os.path.exists(f): continue
            if k is None: k = Kokoro(os.path.join(M, 'kokoro-v1.0.onnx'), os.path.join(M, 'voices-v1.0.bin'))
            rng = np.random.default_rng(zlib.crc32(f.encode()) & 0xffffffff)
            a, sr = k.create(p['text'], voice=v, speed=1.0, lang='en-gb' if v.startswith('b') else 'en-us')
            a = resample(np.asarray(a, dtype=np.float64), sr); a = room(a, rng)
            lead, tail = (1.0, 3.0) if BED else (.5, 1.4); loud = np.nonzero(np.abs(a) > .02 * np.abs(a).max())[0]
            index[os.path.basename(f)] = [round(lead + loud[0] / SR, 3), round(lead + loud[-1] / SR, 3)]
            a = np.concatenate([np.zeros(int(lead * SR)), a, np.zeros(int(tail * SR))])
            s = np.sqrt((a[a != 0] ** 2).mean()); snr = rng.uniform(8, 14) if HARD else rng.uniform(18, 26)
            a = a + noise(len(a), rng) * s / (10 ** (snr / 20))
            if BED: a = a + (music(len(a), rng) if MODE == 'music' else talk(len(a), rng, k)) * s / (10 ** (rng.uniform(6, 12) / 20))
            a *= .25 / max(1e-9, np.abs(a).max())
            sf.write(f, (a * 32767).astype(np.int16), SR, subtype='PCM_16'); made += 1
    json.dump(index, open(ix, 'w'), indent=0); print(json.dumps({'made': made}))
main()
