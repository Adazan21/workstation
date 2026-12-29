# Speaks the setup's lines with Kokoro, as film/tts.py does for the trailer (runs on this PC; nothing is sent anywhere).
# Reads script.json, writes vo/<step id>.wav (and vo/<step id>-<choice>.wav for replies), turns each into a small Opus .ogg,
# then writes the real audio paths and lengths back into script.json. Only the lines named on the command line are spoken again, if any.
import sys, os, re, json, subprocess, soundfile as sf
from kokoro_onnx import Kokoro
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TOOLS = next((d for d in [os.path.join(ROOT, 'tools'), r'D:\Workstation\tools'] if os.path.isdir(os.path.join(d, 'tts', 'model'))), os.path.join(ROOT, 'tools'))  # tools\ is not in git: a worktree uses the live copy's
M = os.path.join(TOOLS, 'tts', 'model')
FF = os.path.join(TOOLS, 'ffmpeg', 'ffmpeg.exe')
VO = os.path.join(HERE, 'vo')
SCRIPT = os.path.join(HERE, 'script.json')
# how a word is said, where the spelling would trip Kokoro up (the words on screen keep their spelling)
SAY = [(r'\bOLED\b', 'oh-led'), (r'\bOpenRGB\b', 'Open R G B'), (r'\bRGB\b', 'R G B'), (r'\bGodot\b', 'Go-doh'), (r'\bLM Studio\b', 'L M Studio'),
       (r'\bOllama\b', 'Oh-llama'), (r'\bGOG\b', 'G O G'), (r'Battle\.net', 'Battle net'), (r'\bAIs\b', 'A eyes'), (r'\b120\b', 'a hundred and twenty')]
# pace, as in the trailer: slower and warm for the welcome and the finale, a touch brisker in between
SPEED = {'hello': .92, 'finale': .9}
# short lines that are not steps or replies, kept as vo/<name>.ogg
EXTRA = [('which-one', 'Which one?')]
def spoken(t):
    for a, b in SAY: t = re.sub(a, b, t)
    return t
def slug(t): return re.sub(r'[^a-z0-9]+', '-', t.lower()).strip('-')
def main():
    only = set(sys.argv[1:])
    k = Kokoro(os.path.join(M, 'kokoro-v1.0.onnx'), os.path.join(M, 'voices-v1.0.bin'))
    js = json.load(open(SCRIPT, encoding='utf-8'))
    V = js.get('voice', 'af_heart')
    os.makedirs(VO, exist_ok=True)
    done = {}  # the same reply said twice is one file
    def speak(name, text, sp, old=None):
        if text in done: return done[text]
        ogg = os.path.join(VO, name + '.ogg')
        if not only or name in only or not os.path.exists(ogg) or not old:
            a, sr = k.create(spoken(text), voice=V, speed=sp, lang='en-us')
            wav = os.path.join(VO, name + '.wav')
            sf.write(wav, a, sr)
            subprocess.run([FF, '-y', '-loglevel', 'error', '-i', wav, '-c:a', 'libopus', '-b:a', '40k', '-ac', '1', ogg], check=True)
            os.remove(wav)
            secs = round(len(a) / sr, 2)
        else:
            secs = old
        done[text] = ('vo/' + name + '.ogg', secs)
        return done[text]
    total = 0
    for ch in js['chapters']:
        sp = SPEED.get(ch['id'], 1.0)
        for s in ch['steps']:
            s['audio'], s['secs'] = speak(s['id'], s['say'], sp, s.get('secs')); total += s['secs']
            for c in s.get('choices', []):
                if c.get('say'):
                    c['audio'], c['secs'] = speak(s['id'] + '-' + slug(c['label']), c['say'], sp, c.get('secs'))
                else:
                    c.pop('audio', None); c.pop('secs', None)
    # lines she says outside the script (app/looks/shared/setup.js names each file and gives its length): spoken when named, or when missing
    extra = {}
    for name, text in EXTRA:
        if not only or name in only or not os.path.exists(os.path.join(VO, name + '.ogg')):
            extra[name] = speak(name, text, 1.0)[1]
    with open(SCRIPT, 'w', encoding='utf-8', newline='\n') as f: f.write(json.dumps(js, indent=1, ensure_ascii=False) + '\n')
    print(json.dumps({'steps': sum(len(c['steps']) for c in js['chapters']), 'files': len(done), 'narration_secs': round(total, 1), 'extra_secs': extra}))
main()
