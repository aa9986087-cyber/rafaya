# python3 tts.py name "text" [prev] [next] : one narrator line from ElevenLabs (the proxy adds the key)
import json, sys, subprocess
name, text = sys.argv[1], sys.argv[2]
prev = sys.argv[3] if len(sys.argv) > 3 else ""
nxt = sys.argv[4] if len(sys.argv) > 4 else ""
body = {"text": text, "model_id": "eleven_multilingual_v2",
        "voice_settings": {"stability": 0.42, "similarity_boost": 0.85, "style": 0.38, "use_speaker_boost": True, "speed": 0.93}}
if prev: body["previous_text"] = prev
if nxt: body["next_text"] = nxt
open(f"{name}.json", "w").write(json.dumps(body, ensure_ascii=False))
r = subprocess.run(["curl", "-sS", "-o", f"{name}.mp3", "-w", "%{http_code}", "-X", "POST",
    "https://api.elevenlabs.io/v1/text-to-speech/XdoLPWNt7ytn6BtU4FBf?output_format=mp3_44100_128",
    "-H", "Content-Type: application/json", "--data-binary", f"@{name}.json"], capture_output=True, text=True)
print(name, r.stdout, r.stderr[:300])
