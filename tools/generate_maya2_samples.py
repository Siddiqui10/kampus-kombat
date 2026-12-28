#!/usr/bin/env python3
"""
KAMPUS KOMBAT — FREE AI Voice Sample Generator using Maya 2 Native (Apache 2.0)
Space endpoint: https://maya-research-maya2-native-studio.hf.space

Generates 3 approval sample dialogues for ALL 4 fighters + ALL 4 companions (24 MP3 clips)
and saves them directly under assets/audio/<speaker>/.

- 100% FREE (no paid API, no subscription, no browser speechSynthesis)
- Saves compact 24kHz MP3 files via bundled imageio-ffmpeg
- Writes assets/audio/manifest.json for both the game & voice_preview.html
- Protects any clip marked "source": "recording" from ever being overwritten
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

import imageio_ffmpeg

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "assets" / "audio"
MANIFEST_PATH = AUDIO_DIR / "manifest.json"
BASE_URL = "https://maya-research-maya2-native-studio.hf.space"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

# 8 DISTINCT built-in Maya 2 Native Indian voices (4 fighters + 4 separate female companions!)
SPEAKERS = {
    "jeet": {
        "label": "Jeet – Bullet Baba",
        "gender": "male",
        "voice": "Siddhant",
        "lang": "hi",
        "personality": "Young Indian male, confident, energetic, North Indian biker Hinglish",
    },
    "jeet_gf": {
        "label": "Jeet's GF (Pillion Queen)",
        "gender": "female",
        "voice": "Charvi",
        "lang": "hi",
        "personality": "Playful, energetic young Indian female cheering on the Bullet",
    },
    "sumit": {
        "label": "Sumit – Dumbbell Destroyer",
        "gender": "male",
        "voice": "Abhay",
        "lang": "hi",
        "personality": "Loud, funny, overconfident gym bro with comic shouting",
    },
    "durgesh": {
        "label": "Durgesh – Distracted Coder",
        "gender": "male",
        "voice": "Ritvik",
        "lang": "hi",
        "personality": "Funny, slightly confused, relatable Indian engineering student",
    },
    "durgesh_gf": {
        "label": "Durgesh's Bihari GF",
        "gender": "female",
        "voice": "Ishwari",
        "lang": "hi",
        "personality": "Expressive Bihari-influenced Hindi accent, playful & dramatic",
    },
    "adarsh": {
        "label": "Adarsh – Double Trouble",
        "gender": "male",
        "voice": "Satvik",
        "lang": "hi",
        "personality": "Playful, dramatic, charming college Romeo with 2 girlfriends",
    },
    "adarsh_gf1": {
        "label": "Adarsh's GF 1 (Pink Energy)",
        "gender": "female",
        "voice": "Ahana",
        "lang": "hi",
        "personality": "Bright, bubbly, super energetic young Indian female",
    },
    "adarsh_gf2": {
        "label": "Adarsh's GF 2 (Purple Energy)",
        "gender": "female",
        "voice": "Vrinda",
        "lang": "hi",
        "personality": "Bold, distinct, jealous-funny assertive Indian female",
    },
}

# 3 approval sample lines per character & companion (code-switched Devanagari + English for native Maya 2 delivery!)
# First line for each playable fighter is also their iconic CHARACTER SELECT key line!
SAMPLES = {
    "jeet": [
        {
            "id": "select_1",
            "category": "select",
            "emotion": "confident",
            "display": "Side ho jao, Bullet aa rahi hai! 350 CC ka asli baap!",
            "tts": "अरे ओये! साइड हो जाओ, Bullet आ रही है! 350 CC का असली बाप!",
            "seed": 42,
        },
        {
            "id": "s3_1",
            "category": "s3",
            "emotion": "excitement",
            "display": "Arre pyaar bhi hai, power bhi hai! Full throttle, jaan!",
            "tts": "अरे प्यार भी है, power भी है! चल जान, full throttle मारते हैं!",
            "seed": 43,
        },
        {
            "id": "victory_1",
            "category": "victory",
            "emotion": "laughter",
            "display": "Ha ha! Dekha Bullet ka jalwa? Bike puncture kar di kya teri?",
            "tts": "हा हा! देखा Bullet का जलवा? अरे भाई, तेरी हवा निकाल दी आज!",
            "seed": 44,
        },
    ],
    "jeet_gf": [
        {
            "id": "select_1",
            "category": "companion_select",
            "emotion": "playful",
            "display": "Woo-hoo! Bullet pe baith ke sabko uda denge aaj!",
            "tts": "अरे वाह! Bullet पे बैठ के आज तो सबको उड़ा देंगे! चलो!",
            "seed": 101,
        },
        {
            "id": "superGf_1",
            "category": "superGf",
            "emotion": "excitement",
            "display": "Chalo jaan, uda do! Full speed, main peeche hoon!",
            "tts": "चलो जान, उड़ा दो! Full speed, मैं पीछे हूँ!",
            "seed": 102,
        },
        {
            "id": "idle_1",
            "category": "gf_interaction",
            "emotion": "teasing",
            "display": "Oye hero, stunt mat maro zyada, pehle isko harao!",
            "tts": "ओये hero, stunt मत मारो ज़्यादा! पहले इसको हराओ, फिर चाय पिएँगे!",
            "seed": 103,
        },
    ],
    "sumit": [
        {
            "id": "select_1",
            "category": "select",
            "emotion": "loud_comic",
            "display": "Bhaiiii, LUCKNOW CHALTE HAI! Warm-up abhi shuru hua hai!",
            "tts": "भाईईई! Lucknow चलते हैं! अरे तेरा warm-up अभी शुरू हुआ है!",
            "seed": 201,
        },
        {
            "id": "s2_1",
            "category": "s2",
            "emotion": "excitement",
            "display": "Protein ki kami nahi hai! Utha ke patak dunga!",
            "tts": "अरे protein की कमी नहीं है! अभी उठा के पटक दूँगा!",
            "seed": 202,
        },
        {
            "id": "victory_1",
            "category": "victory",
            "emotion": "laughter",
            "display": "Ha ha! Gym mein aaja bhai, asli power pata chalegi!",
            "tts": "हा हा हा! Gym में आजा भाई, असली power पता चलेगी!",
            "seed": 203,
        },
    ],
    "durgesh": [
        {
            "id": "select_1",
            "category": "select",
            "emotion": "confused_funny",
            "display": "Aaj toh coding complete karni hai... bhai, assignment pending hai!",
            "tts": "अरे आज तो coding complete करनी है! भाई, assignment pending है यार!",
            "seed": 301,
        },
        {
            "id": "s2_1",
            "category": "s2",
            "emotion": "frustrated_funny",
            "display": "Arre yeh semicolon kahan gaya?! Error aa gaya phir se!",
            "tts": "अरे ये semicolon कहाँ चला गया?! फिर से error आ गया यार!",
            "seed": 302,
        },
        {
            "id": "superStart_1",
            "category": "superStart",
            "emotion": "funny_panic",
            "display": "Coding baad mein, girlfriend pehle! Dimag ghoom gaya!",
            "tts": "अरे coding बाद में, girlfriend पहले! मेरा दिमाग़ घूम गया है!",
            "seed": 303,
        },
    ],
    "durgesh_gf": [
        {
            "id": "select_1",
            "category": "companion_select",
            "emotion": "bihari_playful",
            "display": "E suno ji! Humse baat karo pehle, coding baad mein kariyega!",
            "tts": "ए सुनो जी! हमसे बात करो पहिले, coding बाद में करिएगा!",
            "seed": 401,
        },
        {
            "id": "s3Gf_1",
            "category": "s3Gf",
            "emotion": "dramatic_cute",
            "display": "Arre babu! Phone kaahe nahi utha rahe? Laptop band karo!",
            "tts": "अरे बाबू! Phone काहे नहीं उठा रहे? पहले laptop बंद करो!",
            "seed": 402,
        },
        {
            "id": "idle_1",
            "category": "gf_interaction",
            "emotion": "teasing",
            "display": "Ka ji, assignment zaroori hai ki hum? Jaldi bataiye!",
            "tts": "का जी, assignment ज़रूरी है कि हम? जल्दी बताइए!",
            "seed": 403,
        },
    ],
    "adarsh": [
        {
            "id": "select_1",
            "category": "select",
            "emotion": "dramatic_cocky",
            "display": "Ek girlfriend se kya hoga? Dono meri jaan, dono meri shaan!",
            "tts": "अरे एक girlfriend से क्या होगा? दोनों मेरी जान, दोनों मेरी शान!",
            "seed": 501,
        },
        {
            "id": "s1_1",
            "category": "s1",
            "emotion": "funny_panic",
            "display": "Baby, help! Dono aa jao jaldi, relationship complicated hai!",
            "tts": "Baby, help! अरे दोनों आ जाओ जल्दी, relationship बड़ा complicated है!",
            "seed": 502,
        },
        {
            "id": "victory_1",
            "category": "victory",
            "emotion": "laughter",
            "display": "Ha ha! Single log peeche hatt jao, Double Trouble jeet gaya!",
            "tts": "हा हा! Single लोग पीछे हट जाओ, Double Trouble जीत गया!",
            "seed": 503,
        },
    ],
    "adarsh_gf1": [
        {
            "id": "select_1",
            "category": "companion_select",
            "emotion": "bubbly",
            "display": "Coming baby! Pink power full ready hai, tension mat lo!",
            "tts": "Coming baby! Pink power एकदम ready है, tension मत लो!",
            "seed": 601,
        },
        {
            "id": "s3Gf_1",
            "category": "s3Gf",
            "emotion": "jealous_cute",
            "display": "Oye! Adarsh sirf mere saath coffee pe jaayega, samjhi?",
            "tts": "ओये! आदर्श सिर्फ़ मेरे साथ coffee पे जाएगा, समझी?",
            "seed": 602,
        },
        {
            "id": "superGf_1",
            "category": "superGf",
            "emotion": "excitement",
            "display": "Yay! Pink heart blast! Chalo dono milke udha dete hain!",
            "tts": "Yay! Pink heart blast! चलो आज दोनों मिलके उड़ा देते हैं!",
            "seed": 603,
        },
    ],
    "adarsh_gf2": [
        {
            "id": "select_1",
            "category": "companion_select",
            "emotion": "assertive",
            "display": "Hatt jao sab! Main sambhaal lungi, seedha knockout!",
            "tts": "हट जाओ सब! मैं सम्भाल लूँगी, सीधा knockout मारती हूँ!",
            "seed": 701,
        },
        {
            "id": "s3Gf_1",
            "category": "s3Gf",
            "emotion": "jealous_sassy",
            "display": "Excuse me?! Pehle maine message kiya tha usko, line mein lago!",
            "tts": "Excuse me? पहिले मैंने message किया था उसको, line में लगो!",
            "seed": 702,
        },
        {
            "id": "superGf_1",
            "category": "superGf",
            "emotion": "shouting",
            "display": "Purple storm ready! Ab khatam kar do isko!",
            "tts": "Purple storm ready! अब ख़त्म कर दो इसको!",
            "seed": 703,
        },
    ],
}


def synthesize_maya2(text: str, lang: str, voice: str, seed: int, retries: int = 3):
    last_err = None
    for attempt in range(1, retries + 1):
        try:
            post_body = {
                "text": text,
                "lang": lang,
                "voice": voice,
                "normalize": True,
                "seed": seed,
                "randomize": False,
            }
            headers = {"Content-Type": "application/json"}
            hf_token = os.environ.get("HF_TOKEN", "").strip()
            if hf_token:
                headers["Authorization"] = f"Bearer {hf_token}"
            req = urllib.request.Request(
                f"{BASE_URL}/gradio_api/call/v2/speak",
                data=json.dumps(post_body).encode("utf-8"),
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=25) as resp:
                event_id = json.loads(resp.read().decode("utf-8"))["event_id"]

            sse_headers = {"Authorization": f"Bearer {hf_token}"} if hf_token else {}
            sse_req = urllib.request.Request(f"{BASE_URL}/gradio_api/call/speak/{event_id}", headers=sse_headers)
            result_data = None
            with urllib.request.urlopen(sse_req, timeout=120) as sse_resp:
                for raw_line in sse_resp:
                    line = raw_line.decode("utf-8", errors="ignore").strip()
                    if line.startswith("data:"):
                        payload = line[5:].strip()
                        if payload and payload != "null":
                            parsed = json.loads(payload)
                            if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
                                if parsed[0].get("audio_url"):
                                    result_data = parsed[0]
                                    break
                            if isinstance(parsed, dict) and parsed.get("error"):
                                raise RuntimeError(str(parsed["error"]))

            if not result_data:
                raise RuntimeError(f"No audio_url returned for {voice}: {text[:32]}")

            audio_url = result_data["audio_url"]
            if audio_url.startswith("/"):
                audio_url = f"{BASE_URL}{audio_url}"

            wav_req = urllib.request.Request(audio_url)
            with urllib.request.urlopen(wav_req, timeout=45) as wresp:
                wav_bytes = wresp.read()

            return wav_bytes, float(result_data.get("duration") or 0.0)
        except Exception as exc:
            last_err = exc
            print(f"    retry {attempt}/{retries} failed: {exc}", flush=True)
            time.sleep(2.0 * attempt)
    raise RuntimeError(f"Maya 2 Native failed after {retries} retries: {last_err}")


def wav_bytes_to_mp3(wav_bytes: bytes, mp3_path: Path):
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tf.write(wav_bytes)
        tmp_wav = Path(tf.name)
    try:
        subprocess.run(
            [FFMPEG, "-y", "-loglevel", "error", "-i", str(tmp_wav), "-ac", "1", "-ar", "24000", "-b:a", "96k", str(mp3_path)],
            check=True,
        )
    finally:
        tmp_wav.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="Generate 3 Maya 2 Native sample clips per character & companion.")
    parser.add_argument("--speaker", default=None, help="Only generate for one speaker ID")
    parser.add_argument("--force", action="store_true", help="Overwrite existing AI clips (keeps recordings)")
    args = parser.parse_args()

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {
        "version": 2,
        "provider": "maya2-native",
        "license": "Apache-2.0 (free open-weight)",
        "mode": "samples_for_approval",
        "speakers": SPEAKERS,
        "clips": {},
    }
    if MANIFEST_PATH.exists():
        try:
            old = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
            if isinstance(old.get("clips"), dict):
                manifest["clips"] = old["clips"]
        except Exception:
            pass

    generated = 0
    skipped = 0
    failed = 0

    for sp_id, items in SAMPLES.items():
        if args.speaker and sp_id != args.speaker:
            continue
        sp = SPEAKERS[sp_id]
        manifest["clips"].setdefault(sp_id, {})

        print(f"\n[{sp_id}] {sp['label']} -> Maya 2 voice: {sp['voice']}", flush=True)
        for item in items:
            cat = item["category"]
            rel_path = f"assets/audio/{sp_id}/{item['id']}.mp3"
            out_path = ROOT / rel_path
            cat_list = manifest["clips"][sp_id].setdefault(cat, [])
            existing = next((e for e in cat_list if e["id"] == item["id"]), None)

            if existing and existing.get("source") == "recording" and out_path.exists():
                print(f"  [KEEP REC] {rel_path}", flush=True)
                skipped += 1
                continue

            if not args.force and out_path.exists() and out_path.stat().st_size > 2048:
                print(f"  [EXISTS]   {rel_path}", flush=True)
                skipped += 1
                continue

            print(f"  [GEN] {item['id']} ({item['emotion']}): {item['display']}", flush=True)
            try:
                wav_bytes, dur = synthesize_maya2(item["tts"], sp["lang"], sp["voice"], item["seed"])
                wav_bytes_to_mp3(wav_bytes, out_path)
                size_kb = out_path.stat().st_size / 1024
                print(f"  [OK]  {rel_path} ({dur:.2f}s | {size_kb:.1f} KB)", flush=True)
                entry = {
                    "id": item["id"],
                    "url": rel_path,
                    "category": cat,
                    "emotion": item["emotion"],
                    "text": item["display"],
                    "tts": item["tts"],
                    "duration": round(dur, 2),
                    "voice": sp["voice"],
                    "source": "maya2-native",
                    "generated": True,
                }
                if existing:
                    cat_list[cat_list.index(existing)] = entry
                else:
                    cat_list.append(entry)
                generated += 1
                # Persist manifest progressively after every successful clip
                MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
            except Exception as exc:
                failed += 1
                print(f"  [FAIL] {rel_path}: {exc}", file=sys.stderr, flush=True)

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\n=== DONE | Generated: {generated} | Skipped: {skipped} | Failed: {failed} ===", flush=True)
    if failed:
        sys.exit(2)


if __name__ == "__main__":
    main()
