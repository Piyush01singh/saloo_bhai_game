"""Builds the game's Hindi voice clips from content/voice/lines.json and the story scenes.

Uses only the stock synthetic Hindi voices of Kokoro-82M (Apache-2.0), run locally. No real person's voice is cloned.

  python tools/build-voices.py <dir with kokoro-v1.0.onnx and voices-v1.0.bin> [--shard 0/2] [--only cue]
  python tools/build-voices.py --manifest      # after all shards: write content/voice/manifest.json

Needs: pip install kokoro-onnx soundfile, and ffmpeg with rubberband. Unchanged lines are skipped.
"""
import argparse, hashlib, json, os, re, subprocess, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "audio" / "voice"
LINES = ROOT / "content" / "voice" / "lines.json"
MANIFEST = ROOT / "content" / "voice" / "manifest.json"
BUILT = ROOT / "content" / "voice" / "built.json"

RADIO = "highpass=f=380,lowpass=f=3100,acompressor=threshold=-24dB:ratio=8:attack=3:release=60:makeup=6,acrusher=bits=11:mix=0.25"
# mix: weights of stock voices. pitch: semitones. fx: ffmpeg filters after the pitch change.
CAST = {
    "kabir": dict(mix={"hm_omega": 1.0}, speed=1.04, pitch=-1.4, fx="bass=g=4:f=140,treble=g=1.5:f=4500,acompressor=threshold=-20dB:ratio=3:makeup=3"),
    "rawat": dict(mix={"hm_psi": 1.0}, speed=0.9, pitch=-3.2, fx="bass=g=5:f=130," + RADIO),
    "raghu": dict(mix={"hm_psi": 0.65, "hm_omega": 0.35}, speed=1.14, pitch=2.0, fx="acompressor=threshold=-20dB:ratio=3:makeup=3"),
    "police": dict(mix={"hm_omega": 0.5, "hm_psi": 0.5}, speed=1.12, pitch=-0.4, fx=RADIO),
    "meera": dict(mix={"hf_alpha": 1.0}, speed=1.08, pitch=0.0, fx="acompressor=threshold=-20dB:ratio=3:makeup=3"),
}
# Spoken form where the written line would be read out badly, and pace where a scene slot is short.
SAY = {"scene_b1": ("NB 04 2711.", "सत्ताईस ग्यारह।")}
PACE = {"scene_o4": 1.06, "scene_b1": 1.04}
URGENT = {"near_miss", "big_crash", "traffic_hit", "police_ram", "nitro", "drift", "idle", "spotted_again", "pedestrian_accident", "deer_injury"}


def jobs():
    for cue, exchanges in json.loads(LINES.read_text("utf8")).items():
        for i, lines in enumerate(exchanges):
            for j, (speaker, hi, _en) in enumerate(lines):
                yield f"{cue}_{i}_{j}", speaker, hi, 1.09 if cue in URGENT else 1.0
    # Story lines, except private ones, which stay subtitled by design.
    source = (ROOT / "content" / "locales" / "scenes.ts").read_text("utf8")
    for block in re.findall(r"\{[^{}]*?speaker:[^{}]*?\}", source, re.S):
        field = lambda k: (re.search(rf'\b{k}: "((?:[^"\\]|\\.)*)"', block) or [None, None])[1]
        speaker = (field("speaker") or "").lower()
        if speaker in CAST and "privateAudio: true" not in block:
            clip = f"scene_{field('id')}"
            yield clip, speaker, field("hi").replace(*SAY.get(clip, ("", ""))), PACE.get(clip, 0.96)


def digest(speaker, text, pace):
    return hashlib.sha256(json.dumps([CAST[speaker], text, pace], ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def seconds(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True, check=True)
    return round(float(r.stdout), 2)


def write_json(path, data):
    path.write_text(json.dumps(data, indent=0, sort_keys=True) + "\n", "utf8", newline="\n")


def manifest():
    all_jobs = list(jobs())
    missing = [j[0] for j in all_jobs if not (OUT / f"{j[0]}.mp3").exists()]
    if missing:
        raise SystemExit(f"Missing clips: {missing}")
    keep = {j[0] for j in all_jobs}
    stale = [p.name for p in OUT.glob("*.mp3") if p.stem not in keep]
    write_json(MANIFEST, {j[0]: seconds(OUT / f"{j[0]}.mp3") for j in all_jobs})
    write_json(BUILT, {j[0]: digest(*j[1:]) for j in all_jobs})
    print(f"{len(all_jobs)} clips, {sum(p.stat().st_size for p in OUT.glob('*.mp3')) // 1024} KB. Unused files: {stale or 'none'}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("models", nargs="?")
    ap.add_argument("--shard", default="0/1")
    ap.add_argument("--only")
    ap.add_argument("--manifest", action="store_true")
    a = ap.parse_args()
    if a.manifest:
        return manifest()
    index, count = map(int, a.shard.split("/"))
    built = json.loads(BUILT.read_text("utf8")) if BUILT.exists() else {}
    OUT.mkdir(parents=True, exist_ok=True)
    todo = [j for n, j in enumerate(jobs()) if n % count == index and (not a.only or j[0].startswith(a.only))
            and not (built.get(j[0]) == digest(*j[1:]) and (OUT / f"{j[0]}.mp3").exists())]
    print(len(todo), "clips to build", flush=True)
    if not todo:
        return
    import onnxruntime as ort
    import soundfile as sf
    from kokoro_onnx import Kokoro
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2  # leave the machine usable, and let two shards run side by side
    session = ort.InferenceSession(os.path.join(a.models, "kokoro-v1.0.onnx"), options, providers=["CPUExecutionProvider"])
    tts = Kokoro.from_session(session, os.path.join(a.models, "voices-v1.0.bin"))
    for clip, speaker, text, pace in todo:
        c = CAST[speaker]
        voice = sum(tts.get_voice_style(name) * weight for name, weight in c["mix"].items())
        wav, rate = tts.create(text, voice=voice, speed=c["speed"] * pace, lang="hi")
        with tempfile.TemporaryDirectory() as tmp:
            raw = os.path.join(tmp, "raw.wav")
            sf.write(raw, wav, rate, subtype="PCM_16")
            trim = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse"
            chain = f"{trim},rubberband=pitch={2 ** (c['pitch'] / 12):.5f},{c['fx']},loudnorm=I=-15:TP=-1.5:LRA=7,aresample=24000,apad=pad_dur=0.06"
            subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", raw, "-af", chain, "-ac", "1", "-c:a", "libmp3lame", "-b:a", "56k", str(OUT / f"{clip}.mp3")], check=True)
        print(clip, flush=True)


main()
