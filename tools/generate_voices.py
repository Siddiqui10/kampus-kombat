#!/usr/bin/env python3
"""
KAMPUS KOMBAT — Secure Pre-Generated AI Voice Generator (Sarvam AI Bulbul V4-Flash / V3)

Features:
- Generates funny Hinglish voice clips IN ADVANCE and saves them under assets/voices/<speaker>/<id>.mp3
- Zero API calls during gameplay! The browser only loads local static MP3 files.
- Persistent SHA-256 cache (assets/voices/.cache.json) skips unchanged clips to save API credits.
- Protects real human recordings: any clip marked `"source": "recording"` in manifest.json is never overwritten.
- Reads SARVAM_API_KEY strictly from the environment — never hardcodes or commits secrets!

Usage (PowerShell):
  $env:SARVAM_API_KEY = "YOUR_KEY_HERE"
  python tools/generate_voices.py --dry-run
  python tools/generate_voices.py
  python tools/generate_voices.py --model bulbul:v3 --speaker durgesh
  python tools/generate_voices.py --force --speaker sumit --event s3
"""

import argparse
import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG_PATH = ROOT / "tools" / "voice_catalog.json"
VOICES_DIR = ROOT / "assets" / "voices"
MANIFEST_PATH = VOICES_DIR / "manifest.json"
CACHE_PATH = VOICES_DIR / ".cache.json"
SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"


def load_json(path: Path, default):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def save_json(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def clip_hash(model: str, speaker_id: str, lang: str, pace: float, temp: float, text: str) -> str:
    payload = f"{model}|{speaker_id}|{lang}|{pace:.2f}|{temp:.2f}|{text}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]


def call_sarvam_tts(api_key: str, *, text: str, language_code: str, model: str, speaker: str,
                    pace: float, temperature: float, sample_rate: int = 22050, codec: str = "mp3") -> bytes:
    body = {
        "text": text,
        "language_code": language_code,
        "model": model,
        "speaker": speaker,
        "pace": round(max(0.5, min(2.0, pace)), 2),
        "speech_sample_rate": sample_rate,
        "output_audio_codec": codec,
    }
    # bulbul:v3 supports temperature; v4-flash ignores or accepts it depending on API release
    if model == "bulbul:v3":
        body["temperature"] = round(max(0.01, min(1.0, temperature)), 2)

    req = urllib.request.Request(
        SARVAM_TTS_URL,
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "api-subscription-key": api_key,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    audios = data.get("audios") or []
    if not audios:
        raise RuntimeError(f"Empty audio array returned for speaker={speaker}: {data}")
    return base64.b64decode(audios[0])


def build_manifest_entry(rel_path: str, item: dict, generated: bool, source: str, speaker_meta: dict, model: str) -> dict:
    return {
        "id": item["id"],
        "url": rel_path.replace("\\", "/"),
        "text": item["text"],
        "emotion": item.get("emotion", "neutral"),
        "generated": generated,
        "source": source,  # "sarvam" | "recording" | "pending"
        "model": model if source == "sarvam" else source,
        "speaker_id": speaker_meta.get("resolved_speaker", ""),
    }


def main():
    parser = argparse.ArgumentParser(description="Pre-generate KAMPUS KOMBAT AI voice clips via Sarvam AI Bulbul.")
    parser.add_argument("--model", default=None, help="Sarvam model (e.g. bulbul:v4-flash or bulbul:v3)")
    parser.add_argument("--speaker", default=None, help="Generate only one speaker (e.g. jeet, sumit, durgesh_gf)")
    parser.add_argument("--event", default=None, help="Generate only one event key (e.g. s3, superStart, victory)")
    parser.add_argument("--codec", default="mp3", choices=["mp3", "wav"], help="Audio output format (default: mp3)")
    parser.add_argument("--sample-rate", type=int, default=22050, help="Audio sample rate in Hz (default: 22050)")
    parser.add_argument("--force", action="store_true", help="Ignore cache and regenerate matching AI clips")
    parser.add_argument("--dry-run", action="store_true", help="Preview clips and estimated characters without API calls")
    parser.add_argument("--delay", type=float, default=0.18, help="Delay between API calls in seconds")
    args = parser.parse_args()

    catalog = load_json(CATALOG_PATH, None)
    if not catalog:
        print(f"ERROR: Could not read {CATALOG_PATH}", file=sys.stderr)
        sys.exit(1)

    model = args.model or catalog.get("default_model", "bulbul:v4-flash")
    emotion_presets = catalog.get("emotion_presets", {})
    speakers = catalog.get("speakers", {})
    clips_map = catalog.get("clips", {})

    existing_manifest = load_json(MANIFEST_PATH, {"version": 1, "provider": "sarvam", "speakers": {}, "clips": {}})
    cache = load_json(CACHE_PATH, {})

    api_key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not args.dry_run and not api_key:
        print(
            "ERROR: SARVAM_API_KEY environment variable is not set.\n"
            "Set it securely in your shell before running (do NOT put it in frontend code or Git):\n"
            "  PowerShell:  $env:SARVAM_API_KEY = 'YOUR_KEY_HERE'\n"
            "  Bash/macOS:  export SARVAM_API_KEY='YOUR_KEY_HERE'\n"
            "Or run with --dry-run to preview all dialogue lines and character counts.",
            file=sys.stderr,
        )
        sys.exit(1)

    manifest = {
        "version": 1,
        "provider": "sarvam",
        "model": model,
        "speakers": existing_manifest.get("speakers", {}),
        "clips": existing_manifest.get("clips", {}),
    }

    total_chars = 0
    generated_count = 0
    skipped_cached = 0
    skipped_recording = 0
    failed_count = 0

    print(f"=== KAMPUS KOMBAT Voice Generator | Model: {model} | Codec: {args.codec} | Dry-run: {args.dry_run} ===")

    for speaker_key, events in clips_map.items():
        if args.speaker and speaker_key != args.speaker:
            continue
        sp_cfg = speakers.get(speaker_key, {})
        resolved_speaker = sp_cfg.get("v4_speaker" if "v4" in model else "v3_speaker")
        if not resolved_speaker:
            resolved_speaker = "shubh_enhi_ads" if "v4" in model else "shubh"
        lang = sp_cfg.get("language_code", catalog.get("language_code", "hi-IN"))
        base_pace = float(sp_cfg.get("base_pace", 1.0))

        manifest["speakers"][speaker_key] = {
            "label": sp_cfg.get("label", speaker_key),
            "gender": sp_cfg.get("gender", "male"),
            "personality": sp_cfg.get("personality", ""),
            "resolved_speaker": resolved_speaker,
        }
        manifest["clips"].setdefault(speaker_key, {})

        for event_key, items in events.items():
            if args.event and event_key != args.event:
                continue

            old_entries = {e["id"]: e for e in manifest["clips"][speaker_key].get(event_key, [])}
            new_entries = []

            for item in items:
                clip_id = item["id"]
                text = item["text"].strip()
                emotion = item.get("emotion", "neutral")
                emo_cfg = emotion_presets.get(emotion, {"pace": 1.0, "temperature": 0.72})
                pace = max(0.5, min(2.0, base_pace * float(emo_cfg.get("pace", 1.0))))
                temp = float(emo_cfg.get("temperature", 0.72))
                rel_path = f"assets/voices/{speaker_key}/{clip_id}.{args.codec}"
                out_path = ROOT / rel_path
                old_entry = old_entries.get(clip_id)

                # Never overwrite a real human recording!
                if old_entry and old_entry.get("source") == "recording" and out_path.exists():
                    skipped_recording += 1
                    print(f"  [KEEP REC] {speaker_key}/{event_key}/{clip_id}")
                    new_entries.append(old_entry)
                    continue

                h = clip_hash(model, resolved_speaker, lang, pace, temp, text)
                cache_key = f"{speaker_key}/{clip_id}.{args.codec}"
                total_chars += len(text)

                if not args.force and cache.get(cache_key) == h and out_path.exists() and out_path.stat().st_size > 128:
                    skipped_cached += 1
                    new_entries.append(build_manifest_entry(rel_path, item, True, "sarvam", manifest["speakers"][speaker_key], model))
                    continue

                if args.dry_run:
                    print(f"  [DRY-RUN] {speaker_key:11s} | {event_key:13s} | {emotion:10s} | {resolved_speaker:22s} | pace={pace:.2f} | {text}")
                    kept_gen = bool(out_path.exists() and out_path.stat().st_size > 128)
                    kept_src = old_entry.get("source", "pending") if (old_entry and kept_gen) else "pending"
                    new_entries.append(build_manifest_entry(rel_path, item, kept_gen, kept_src, manifest["speakers"][speaker_key], model))
                    continue

                try:
                    audio_bytes = call_sarvam_tts(
                        api_key,
                        text=text,
                        language_code=lang,
                        model=model,
                        speaker=resolved_speaker,
                        pace=pace,
                        temperature=temp,
                        sample_rate=args.sample_rate,
                        codec=args.codec,
                    )
                    out_path.parent.mkdir(parents=True, exist_ok=True)
                    out_path.write_bytes(audio_bytes)
                    cache[cache_key] = h
                    generated_count += 1
                    print(f"  [SAVED] {rel_path} ({len(audio_bytes):,} bytes | {emotion})")
                    new_entries.append(build_manifest_entry(rel_path, item, True, "sarvam", manifest["speakers"][speaker_key], model))
                    save_json(CACHE_PATH, cache)
                    save_json(MANIFEST_PATH, manifest)
                    if args.delay > 0:
                        time.sleep(args.delay)
                except urllib.error.HTTPError as err:
                    failed_count += 1
                    detail = err.read().decode("utf-8", errors="ignore")
                    print(f"  [HTTP {err.code}] {speaker_key}/{event_key}/{clip_id} ({resolved_speaker}): {detail}", file=sys.stderr)
                    new_entries.append(old_entry or build_manifest_entry(rel_path, item, False, "pending", manifest["speakers"][speaker_key], model))
                except Exception as exc:
                    failed_count += 1
                    print(f"  [ERROR] {speaker_key}/{event_key}/{clip_id}: {exc}", file=sys.stderr)
                    new_entries.append(old_entry or build_manifest_entry(rel_path, item, False, "pending", manifest["speakers"][speaker_key], model))

            manifest["clips"][speaker_key][event_key] = new_entries

    save_json(MANIFEST_PATH, manifest)
    if not args.dry_run:
        save_json(CACHE_PATH, cache)

    print(
        f"\nDone! Generated: {generated_count} | Cached skipped: {skipped_cached} | "
        f"Recordings kept: {skipped_recording} | Failed: {failed_count} | Total chars: {total_chars}"
    )
    if args.dry_run:
        print(f"Manifest synced at: {MANIFEST_PATH}")
    if failed_count > 0:
        sys.exit(2)


if __name__ == "__main__":
    main()
