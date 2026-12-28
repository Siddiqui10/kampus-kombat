# KAMPUS KOMBAT — AI Voice Dialogue System (Sarvam AI Bulbul V4-Flash / V3)

Every fighter (`jeet`, `sumit`, `durgesh`, `adarsh`) and every female companion (`jeet_gf`, `durgesh_gf`, `adarsh_gf1`, `adarsh_gf2`) has a distinct voice personality, emotional delivery, and pre-generated Hinglish dialogue slots.

**Zero API calls happen during gameplay** — the game plays local `.mp3` files from `assets/voices/` and automatically falls back to browser voices for any clip not generated yet.

---

## 1. Preview All Dialogues & Character Count (Free, No Key Needed)

```powershell
cd clash-arena-3d
python tools/generate_voices.py --dry-run
```

## 2. Generate & Cache All AI Voice Clips via Sarvam AI

Set your key **only in your terminal environment** (never paste it into frontend JS or commit it to Git):

```powershell
$env:SARVAM_API_KEY = "YOUR_SARVAM_API_KEY"
python tools/generate_voices.py
```

### Useful Options
- Use classic `bulbul:v3` instead of `bulbul:v4-flash`:
  ```powershell
  python tools/generate_voices.py --model bulbul:v3
  ```
- Regenerate only one character or one move:
  ```powershell
  python tools/generate_voices.py --speaker durgesh_gf
  python tools/generate_voices.py --speaker sumit --event s3 --force
  ```
- Output WAV instead of MP3:
  ```powershell
  python tools/generate_voices.py --codec wav
  ```

### Caching
Generated hashes are stored in `assets/voices/.cache.json`. Re-running `generate_voices.py` skips any clip whose text/emotion/speaker didn't change so you never waste API credits.

*(If Sarvam reports an invalid `v4-flash` persona ID for any speaker, the HTTP 400 message lists the exact valid persona IDs—update `v4_speaker` inside `tools/voice_catalog.json` and re-run.)*

---

## 3. Replace Any AI Clip With a Real Friend's Recording Later

No combat code changes needed!

1. Record the line and save it with the exact matching filename under `assets/voices/<speaker>/`, e.g.:
   - `assets/voices/sumit/s3_1.mp3` (*"Bhai, Lucknow chalte hai!"*)
   - `assets/voices/durgesh_gf/s3Gf_1.mp3` (*"E suno ji! Humse baat karo pehle!"*)
2. In `assets/voices/manifest.json`, set `"source": "recording"` and `"generated": true` for that clip.
3. Future runs of `generate_voices.py` will **never overwrite** clips marked `"source": "recording"`.
