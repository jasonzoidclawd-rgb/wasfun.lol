"""Voice one English line with Kokoro: kokoro_voice.py <voice> <speed> <text> <out.wav>.

Run through shorts_render.voice ("kokoro:<voice>"), which supplies the uv environment.
"""
import sys

import numpy as np
import soundfile
from kokoro import KPipeline

voice, speed, text, out = sys.argv[1:5]
pipeline = KPipeline(lang_code="b" if voice.startswith("b") else "a")
audio = np.concatenate([chunk for _, _, chunk in pipeline(text, voice=voice, speed=float(speed))])
soundfile.write(out, audio, 24000)
