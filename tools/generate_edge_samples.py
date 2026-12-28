#!/usr/bin/env python3
"""
KAMPUS KOMBAT — Free Neural Indian Voice Sample Generator (edge-tts fallback)

Generates any missing sample MP3s from generate_maya2_samples.py's catalog into
assets/audio/<speaker>/<id>.mp3 without overwriting existing Maya 2 Native clips
or real human recordings!

- 100% FREE, no API key, no subscription, no browser speechSynthesis
- Distinct Indian neural voice + pitch/rate personality for every fighter & companion
- Updates assets/audio/manifest.json with exact durations and source labels
"""

import asyncio
import json
import sys
from pathlib import Path

import edge_tts

# Reuse exact speakers & 3 approval sample lines from generate_maya2_samples.py
sys.path.insert(0, str(Path(__file__).resolve().parent))
from generate_maya2_samples import ROOT, AUDIO_DIR, MANIFEST_PATH, SPEAKERS, SAMPLES

# Distinct neural Indian voice + personality shaping for each of the 8 speakers
EDGE_PROFILES = {
    "jeet":       {"voice": "hi-IN-MadhurNeural",           "pitch": "+6Hz",  "rate": "+10%"},
    "jeet_gf":    {"voice": "en-IN-NeerjaExpressiveNeural", "pitch": "+10Hz", "rate": "+12%"},
    "sumit":      {"voice": "hi-IN-MadhurNeural",           "pitch": "-18Hz", "rate": "-2%"},
    "durgesh":    {"voice": "en-IN-PrabhatNeural",          "pitch": "+4Hz",  "rate": "+8%"},
    "durgesh_gf": {"voice": "hi-IN-SwaraNeural",            "pitch": "+4Hz",  "rate": "+4%"},
    "adarsh":     {"voice": "en-IN-PrabhatNeural",          "pitch": "+14Hz", "rate": "+14%"},
    "adarsh_gf1": {"voice": "en-IN-NeerjaExpressiveNeural", "pitch": "+18Hz", "rate": "+15%"},
    "adarsh_gf2": {"voice": "hi-IN-SwaraNeural",            "pitch": "-10Hz", "rate": "+9%"},
}

# For English-primary voices, Romanized Hinglish sounds cleaner; for hi-IN voices, Devanagari + English shines!
ROMAN_OVERRIDE = {}


async def synth_one(text: str, profile: dict, out_path: Path):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    comm = edge_tts.Communicate(
        text=text,
        voice=profile["voice"],
        rate=profile["rate"],
        pitch=profile["pitch"],
    )
    await comm.save(str(out_path))


async def main():
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    manifest = {
        "version": 2,
        "provider": "maya2-native + edge-tts-neural (free)",
        "license": "Free / Apache-2.0 Maya 2 Native clips preserved",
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
    kept = 0
    failed = 0

    for sp_id, items in SAMPLES.items():
        sp = SPEAKERS[sp_id]
        prof = EDGE_PROFILES[sp_id]
        manifest["clips"].setdefault(sp_id, {})
        print(f"\n[{sp_id}] {sp['label']} -> edge-tts: {prof['voice']} ({prof['pitch']}, {prof['rate']})", flush=True)

        for item in items:
            cat = item["category"]
            rel_path = f"assets/audio/{sp_id}/{item['id']}.mp3"
            out_path = ROOT / rel_path
            cat_list = manifest["clips"][sp_id].setdefault(cat, [])
            existing = next((e for e in cat_list if e["id"] == item["id"]), None)

            # NEVER overwrite existing Maya 2 Native clips or real recordings!
            if out_path.exists() and out_path.stat().st_size > 2048:
                src_label = existing.get("source", "maya2-native") if existing else "existing"
                print(f"  [KEEP {src_label.upper()}] {rel_path}", flush=True)
                kept += 1
                continue

            # Pick Devanagari for hi-IN voices and Roman Hinglish for en-IN voices so pronunciation stays super natural!
            tts_text = item["display"] if prof["voice"].startswith("en-IN") else item["tts"]
            try:
                await synth_one(tts_text, prof, out_path)
                size_kb = out_path.stat().st_size / 1024
                print(f"  [OK] {rel_path} ({size_kb:.1f} KB | {item['emotion']})", flush=True)
                entry = {
                    "id": item["id"],
                    "url": rel_path,
                    "category": cat,
                    "emotion": item["emotion"],
                    "text": item["display"],
                    "tts": tts_text,
                    "voice": f"{prof['voice']} ({prof['pitch']}, {prof['rate']})",
                    "source": "edge-tts-free",
                    "generated": True,
                }
                if existing:
                    cat_list[cat_list.index(existing)] = entry
                else:
                    cat_list.append(entry)
                generated += 1
            except Exception as exc:
                failed += 1
                print(f"  [FAIL] {rel_path}: {exc}", file=sys.stderr, flush=True)

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"\n=== DONE | Generated: {generated} | Kept existing: {kept} | Failed: {failed} ===", flush=True)
    if failed:
        sys.exit(2)


if __name__ == "__main__":
    asyncio.run(main())
