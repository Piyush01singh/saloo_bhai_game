"""Checks that every built Hindi clip is intelligible, audible and not clipped, using local speech recognition.

  python tools/check-voices.py <whisper model dir> [--shard 0/2] [--only new_record,hiding]  # needs: pip install faster-whisper soundfile
Prints clips whose recognised text differs a lot from the script, worst first. Radio lines score lower by nature.
"""
import difflib, json, sys, unicodedata
from pathlib import Path
import subprocess
import numpy as np
from faster_whisper import WhisperModel

ROOT = Path(__file__).resolve().parent.parent
source = (ROOT / "tools" / "build-voices.py").read_text("utf8").rsplit("\nmain()", 1)[0]
builder = {"__file__": str(ROOT / "tools" / "build-voices.py"), "__name__": "builder"}
exec(compile(source, "build-voices.py", "exec"), builder)
shard = sys.argv[sys.argv.index("--shard") + 1] if "--shard" in sys.argv else "0/1"
index, count = map(int, shard.split("/"))
only = tuple(sys.argv[sys.argv.index("--only") + 1].split(",")) if "--only" in sys.argv else ("",)


def norm(s):
    s = unicodedata.normalize("NFD", s).replace("\u093c", "").replace("\u0901", "\u0902")
    return "".join(c for c in s if unicodedata.category(c)[0] in "LM")


model = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=2, download_root=sys.argv[1])
rows = []
for n, (clip, speaker, text, _pace) in enumerate(builder["jobs"]()):
    if n % count != index or not clip.startswith(only):
        continue
    path = ROOT / "public" / "audio" / "voice" / f"{clip}.mp3"
    pcm = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ar", "16000", "-ac", "1", "-f", "f32le", "-"], capture_output=True, check=True).stdout, np.float32)
    heard = " ".join(s.text for s in model.transcribe(pcm, language="hi", beam_size=1)[0]).strip()
    score = difflib.SequenceMatcher(None, norm(text), norm(heard)).ratio()
    rows.append(dict(clip=clip, speaker=speaker, score=round(score, 2), sec=round(len(pcm) / 16000, 2), peak=round(float(np.abs(pcm).max()), 2),
                     rmsDb=round(20 * float(np.log10(np.sqrt(np.mean(pcm ** 2)) + 1e-9)), 1), text=text, heard=heard))
rows.sort(key=lambda r: r["score"])
print(json.dumps(rows, ensure_ascii=False))
