"""
Mix the voice-over into the film.

  python mix.py <voice files...>

  * 7 files (one per section, in order 1..7): each is trimmed of leading silence and
    placed at its section's start time from VOICEOVER.md.
  * 1 file (one continuous take): leading silence is trimmed and the voice starts at 0:06.

Music is ducked under the voice (sidechain), every clip gets a 150 ms fade in/out (no hard
cuts), and the music bed runs under the whole film. Output: rialto-syndicate-film-final.mp4
"""
import subprocess, sys, os

FF = r"C:\Users\LENOVO\anaconda3\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-v9.0.2.exe"
HERE = os.path.dirname(os.path.abspath(__file__))
VIDEO = os.path.join(HERE, os.environ.get("FILM", "rialto-syndicate-film-silent.mp4"))
MUSIC = os.path.join(HERE, "music-bed.m4a")
OUT = os.path.join(HERE, os.environ.get("OUT", "rialto-syndicate-film-final.mp4"))
STARTS = [float(x) for x in os.environ.get("STARTS","6,29,63,107,138,197,225").split(",")]  # section voice start times (s), VOICEOVER.md

voices = sys.argv[1:]
if len(voices) != 1 and len(voices) != len(STARTS):
    sys.exit("give 1 continuous take or one file per STARTS entry")
starts = [6] if len(voices) == 1 else STARTS

def dur(f):
    r = subprocess.run([FF, "-i", f], capture_output=True, text=True).stderr
    h, m, s = r.split("Duration: ")[1].split(",")[0].split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)

inputs = ["-i", VIDEO, "-i", MUSIC]
chains = []
for i, (v, st) in enumerate(zip(voices, starts)):
    inputs += ["-i", v]
    d = dur(v)
    chains.append(
        f"[{i+2}:a]aresample=48000,aformat=channel_layouts=stereo,"
        f"silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,"
        f"highpass=f=70,acompressor=threshold=-20dB:ratio=3:attack=5:release=120,"
        f"afade=t=in:d=0.15,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.25,afade=t=in:d=0.15,areverse,"
        f"adelay={int(st*1000)}|{int(st*1000)}[v{i}]"
    )
    end = st + d
    nxt = starts[i + 1] if i + 1 < len(starts) else 240
    if end > nxt + 0.5:
        print(f"note: clip {i+1} may run {end - nxt:.1f}s into the next section")
n = len(voices)
mixv = "".join(f"[v{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0,volume=1.6,alimiter=limit=0.95[voice]"
duck = "[voice]asplit=2[vo][sc];[1:a]volume=1.0[mus];[mus][sc]sidechaincompress=threshold=0.02:ratio=8:attack=20:release=400[ducked];[vo][ducked]amix=inputs=2:normalize=0,alimiter=limit=0.95[a]"
fc = ";".join(chains + [mixv, duck])
cmd = [FF, "-y", "-loglevel", "error", *inputs, "-filter_complex", fc, "-map", "0:v", "-map", "[a]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-vf", "fade=t=out:st=236.4:d=1.6", "-t", "238", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", OUT]
subprocess.run(cmd, check=True)
print("wrote", OUT)
