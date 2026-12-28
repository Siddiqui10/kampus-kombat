// KAMPUS KOMBAT Audio Engine
// 1. Pre-generated AI / real recorded voice clips from assets/voices/manifest.json (ZERO runtime API calls!)
// 2. Seamless browser SpeechSynthesis fallback for any clip not yet generated
// 3. Procedural Web Audio SFX + Original Arcade Background Music
// 4. Separate Master / Music / SFX / Voice volume controls

const DEFAULT_AUDIO = {
  master: 0.85,
  music: 0.5,
  sfx: 0.85,
  voice: 0.92,
  musicMuted: false,
  allMuted: false,
};

class SoundFX {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.voiceGain = null;
    this.settings = { ...DEFAULT_AUDIO };
    this._musicTimer = null;
    this._musicStep = 0;
    this._musicStyle = 'menu';

    // Pre-generated voice asset manifest & decoded AudioBuffer cache
    this._manifest = null;
    this._bufferCache = new Map();     // url -> AudioBuffer | null
    this._loadingUrls = new Map();     // url -> Promise<AudioBuffer|null>
    this._activeVoiceSource = null;    // current AudioBufferSourceNode
    this._lastClipId = new Map();      // "speaker:event" -> last clip id (avoid immediate repeats)
    this._lastSpeakTime = new Map();   // key -> timestamp ms (anti-spam cooldown)
    this._activeClipCount = 0;
    this._totalClipCount = 0;
    this._recordingCount = 0;

    // Fallback browser SpeechSynthesis voices
    this._voices = [];
    this._voiceMap = {};

    this._loadSettings();
    this._initVoices();
    this._loadVoiceManifest();
  }

  _initVoices() {
    if (!('speechSynthesis' in window)) return;
    const refresh = () => {
      const list = window.speechSynthesis.getVoices() || [];
      if (!list.length) return;
      this._voices = list;
      this._assignCharacterVoices(list);
    };
    refresh();
    window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
    setTimeout(refresh, 400);
    setTimeout(refresh, 1200);
  }

  _assignCharacterVoices(list) {
    const pick = (patterns, exclude = []) => {
      for (const p of patterns) {
        const rx = new RegExp(p, 'i');
        const hit = list.find((v) => !exclude.includes(v.name) && rx.test(`${v.name} ${v.lang}`));
        if (hit) return hit;
      }
      return list.find((v) => !exclude.includes(v.name)) || list[0];
    };

    const used = [];
    const take = (patterns) => {
      const v = pick(patterns, used);
      if (v) used.push(v.name);
      return v;
    };

    // Distinct fallback voices for all fighters + female companions!
    this._voiceMap = {
      jeet:       take(['ravi', 'rishi', 'prabhat', 'en-IN.*male', 'google uk english male', 'david', 'mark', 'en-IN']),
      jeet_gf:    take(['heera', 'swara', 'neerja', 'zira', 'samantha', 'female', 'aria', 'jenny']),
      sumit:      take(['george', 'daniel', 'mark', 'david', 'guy', 'google us english', 'male', 'en-US']),
      durgesh:    take(['madhur', 'hi-IN.*male', 'hindi', 'hi-IN', 'hemant', 'en-IN', 'google uk english male']),
      durgesh_gf: take(['swara', 'heera', 'neerja', 'google हिन्दी', 'hi-IN', 'female', 'samantha']),
      adarsh:     take(['ryan', 'alex', 'fred', 'eric', 'andrew', 'en-GB', 'en-AU', 'en-US']),
      adarsh_gf1: take(['neerja', 'jenny', 'aria', 'zira', 'samantha', 'female']),
      adarsh_gf2: take(['heera', 'swara', 'karen', 'victoria', 'moira', 'female']),
      gf:         take(['heera', 'swara', 'neerja', 'zira', 'samantha', 'female', 'aria', 'jenny']),
    };
  }

  async _loadVoiceManifest() {
    try {
      const res = await fetch('assets/voices/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const manifest = await res.json();
      this._manifest = manifest;

      let total = 0;
      let ready = 0;
      let recordings = 0;
      const preloadUrls = [];

      for (const events of Object.values(manifest.clips || {})) {
        for (const list of Object.values(events || {})) {
          for (const entry of list || []) {
            total += 1;
            if (entry.generated && entry.url) {
              ready += 1;
              if (entry.source === 'recording') recordings += 1;
              // Preload ready clips eagerly in the background (no API calls, purely local!)
              if (preloadUrls.length < 48) preloadUrls.push(entry.url);
            }
          }
        }
      }
      this._totalClipCount = total;
      this._activeClipCount = ready;
      this._recordingCount = recordings;
      // Pre-warm cache politely after initial render
      setTimeout(() => {
        preloadUrls.forEach((u) => this._fetchBuffer(u).catch(() => {}));
      }, 900);
    } catch {
      // Manifest absent — silently continue using fallback voices
    }
  }

  async _fetchBuffer(url) {
    if (this._bufferCache.has(url)) return this._bufferCache.get(url);
    if (this._loadingUrls.has(url)) return this._loadingUrls.get(url);

    const promise = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          this._bufferCache.set(url, null);
          return null;
        }
        const arr = await res.arrayBuffer();
        const ctx = this.ensureContext();
        if (!ctx) return null; // keep uncached until user unlocks AudioContext
        const buf = await ctx.decodeAudioData(arr);
        this._bufferCache.set(url, buf);
        return buf;
      } catch {
        this._bufferCache.set(url, null);
        return null;
      } finally {
        this._loadingUrls.delete(url);
      }
    })();

    this._loadingUrls.set(url, promise);
    return promise;
  }

  getVoiceDebugSummary() {
    const base = `Clips ready: ${this._activeClipCount}/${this._totalClipCount}` +
      (this._recordingCount ? ` (${this._recordingCount} real recordings)` : '') +
      (this._activeClipCount === 0 ? ' — fallback SpeechSynthesis active until Sarvam clips are generated' : '');
    const voices = Object.entries(this._voiceMap)
      .filter(([k]) => ['jeet', 'sumit', 'durgesh', 'adarsh', 'gf'].includes(k))
      .map(([k, v]) => `${k}: ${v ? v.name : 'default'}`);
    return [base, ...voices];
  }

  _loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem('df_audio') || 'null');
      if (saved) Object.assign(this.settings, saved);
    } catch {}
  }

  saveSettings() {
    try {
      localStorage.setItem('df_audio', JSON.stringify(this.settings));
    } catch {}
  }

  get muted() { return this.settings.allMuted; }
  get musicMuted() { return this.settings.musicMuted; }

  ensureContext() {
    if (this.settings.allMuted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = this.settings.master * this.settings.voice;
      this.voiceGain.connect(this.ctx.destination);
      this._createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _createNoiseBuffer() {
    const length = this.ctx.sampleRate * 1.0;
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
  }

  toggleMute() {
    this.settings.allMuted = !this.settings.allMuted;
    if (this.settings.allMuted) this.stopVoice();
    this._syncVoiceGain();
    this.saveSettings();
    return this.settings.allMuted;
  }

  toggleMusic() {
    this.settings.musicMuted = !this.settings.musicMuted;
    this.saveSettings();
    return this.settings.musicMuted;
  }

  setVolume(channel, val) {
    this.settings[channel] = Math.max(0, Math.min(1, Number(val)));
    if (channel === 'master' || channel === 'voice') this._syncVoiceGain();
    this.saveSettings();
  }

  _syncVoiceGain() {
    if (this.voiceGain) {
      this.voiceGain.gain.value = this.settings.allMuted ? 0 : this.settings.master * this.settings.voice;
    }
  }

  stopVoice() {
    try {
      if (this._activeVoiceSource) {
        this._activeVoiceSource.stop();
        this._activeVoiceSource.disconnect();
        this._activeVoiceSource = null;
      }
    } catch {}
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch {}
  }

  _sfxGain(base) {
    return base * this.settings.master * this.settings.sfx;
  }

  _musicGain(base) {
    if (this.settings.allMuted || this.settings.musicMuted) return 0;
    return base * this.settings.master * this.settings.music;
  }

  _playTone(f0, f1, dur, type = 'sine', gainPeak = 0.25, delay = 0, isMusic = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const gScale = isMusic ? this._musicGain(gainPeak) : this._sfxGain(gainPeak);
    if (gScale <= 0.001) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(22, f1), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gScale, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  _playNoise(dur, freq = 1200, filterType = 'bandpass', gainPeak = 0.2, delay = 0, isMusic = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const gScale = isMusic ? this._musicGain(gainPeak) : this._sfxGain(gainPeak);
    if (gScale <= 0.001) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gScale, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.02);
  }

  // Pick a non-repeating clip entry from manifest.json
  _pickManifestClip(speaker, eventKey) {
    const list = this._manifest?.clips?.[speaker]?.[eventKey];
    if (!list || !list.length) return null;
    const ready = list.filter((e) => e.generated && e.url);
    const pool = ready.length ? ready : list;
    const key = `${speaker}:${eventKey}`;
    const lastId = this._lastClipId.get(key);
    const candidates = pool.length > 1 ? pool.filter((e) => e.id !== lastId) : pool;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    this._lastClipId.set(key, chosen.id);
    return chosen;
  }

  _playBuffer(buf, interrupt = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain) return false;
    this._syncVoiceGain();
    if (interrupt) this.stopVoice();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.voiceGain);
    this._activeVoiceSource = src;
    src.onended = () => {
      if (this._activeVoiceSource === src) this._activeVoiceSource = null;
    };
    src.start();
    return true;
  }

  /**
   * Primary combat/UI voice trigger!
   * Plays pre-generated AI or real recorded MP3/WAV from assets/voices/ if available,
   * otherwise falls back gracefully to SpeechSynthesis with zero errors and zero API calls.
   */
  playEvent(speaker, eventKey, fallbackText = '', { interrupt = false, chance = 1.0, cooldownMs = 0 } = {}) {
    if (this.settings.allMuted || this.settings.voice * this.settings.master < 0.05) return fallbackText;
    if (chance < 1.0 && Math.random() > chance) return fallbackText;

    const now = performance.now();
    const cdKey = cooldownMs > 0 ? `${speaker}:${eventKey}` : null;
    if (cdKey && now - (this._lastSpeakTime.get(cdKey) || 0) < cooldownMs) return fallbackText;
    if (cdKey) this._lastSpeakTime.set(cdKey, now);

    const entry = this._pickManifestClip(speaker, eventKey);
    const spokenText = entry?.text || fallbackText;

    if (entry && entry.generated && entry.url) {
      const cached = this._bufferCache.get(entry.url);
      if (cached) {
        this._playBuffer(cached, interrupt);
        return spokenText;
      }
      if (cached === undefined) {
        this._fetchBuffer(entry.url).then((buf) => {
          if (buf) this._playBuffer(buf, interrupt);
          else if (spokenText) this.speak(spokenText, { profile: speaker, interrupt });
        });
        return spokenText;
      }
    }

    if (spokenText) this.speak(spokenText, { profile: speaker, interrupt });
    return spokenText;
  }

  // Fallback browser SpeechSynthesis playback (used until pre-generated AI/real clips are added)
  speak(text, { pitch = 1.0, rate = 1.05, interrupt = false, profile = 'jeet' } = {}) {
    if (!text || this.settings.allMuted || this.settings.voice * this.settings.master < 0.05) return;
    if (!('speechSynthesis' in window)) return;
    try {
      if (!this._voices.length) this._initVoices();
      if (interrupt) window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);

      const assigned = this._voiceMap[profile] || this._voiceMap.gf;
      if (assigned) {
        u.voice = assigned;
        u.lang = assigned.lang || 'en-IN';
      } else {
        u.lang = 'en-IN';
      }

      const profileTune = {
        jeet:       { pitch: 1.04, rate: 1.12 },
        jeet_gf:    { pitch: 1.38, rate: 1.14 },
        sumit:      { pitch: 0.56, rate: 0.92 },
        durgesh:    { pitch: 1.14, rate: 1.08 },
        durgesh_gf: { pitch: 1.36, rate: 1.08 },
        adarsh:     { pitch: 1.22, rate: 1.16 },
        adarsh_gf1: { pitch: 1.46, rate: 1.18 },
        adarsh_gf2: { pitch: 1.28, rate: 1.06 },
        gf:         { pitch: 1.38, rate: 1.12 },
      }[profile] || { pitch, rate };

      u.pitch = profileTune.pitch ?? pitch;
      u.rate = profileTune.rate ?? rate;
      u.volume = Math.min(1, this.settings.master * this.settings.voice);
      window.speechSynthesis.speak(u);
    } catch {}
  }

  // Original procedural arcade background music loop (Indian percussion + synth groove!)
  startMusic(style = 'menu') {
    this._musicStyle = style;
    if (this._musicTimer) return;
    const bpmMs = 138;
    this._musicTimer = setInterval(() => {
      if (this.settings.allMuted || this.settings.musicMuted) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      const s = this._musicStep++ % 16;

      if (s === 0 || s === 6 || s === 8 || s === 12) {
        this._playTone(130, 42, 0.14, 'sine', 0.24, 0, true);
      }
      if (s === 4 || s === 10 || s === 14) {
        this._playNoise(0.08, this._musicStyle === 'desi' ? 1400 : 2100, 'bandpass', 0.12, 0, true);
      }
      if (s % 2 === 1) {
        this._playNoise(0.03, 5200, 'highpass', 0.05, 0, true);
      }

      const riffs = {
        menu:   [110, 0, 110, 130.8, 0, 146.8, 130.8, 0, 98, 0, 98, 110, 0, 130.8, 146.8, 164.8],
        street: [110, 110, 0, 130.8, 146.8, 0, 130.8, 110, 98, 0, 110, 130.8, 0, 164.8, 146.8, 130.8],
        gym:    [82.4, 0, 82.4, 82.4, 98, 0, 82.4, 0, 73.4, 0, 82.4, 98, 0, 110, 98, 82.4],
        desi:   [146.8, 0, 164.8, 174.6, 196, 174.6, 164.8, 0, 146.8, 0, 196, 220, 196, 174.6, 164.8, 146.8],
        neon:   [130.8, 0, 155.6, 0, 196, 0, 174.6, 155.6, 130.8, 0, 155.6, 196, 233.1, 0, 196, 155.6],
      };
      const pattern = riffs[this._musicStyle] || riffs.menu;
      const note = pattern[s];
      if (note > 0) {
        const wave = this._musicStyle === 'gym' ? 'sawtooth' : this._musicStyle === 'desi' ? 'triangle' : 'square';
        this._playTone(note, note * 0.99, 0.12, wave, 0.065, 0, true);
      }
    }, bpmMs);
  }

  stopMusic() {
    if (this._musicTimer) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
  }

  // Standard + Character-Specific SFX
  click() { this._playTone(540, 820, 0.06, 'triangle', 0.15); }
  hover() { this._playTone(420, 520, 0.035, 'sine', 0.06); }
  whoosh() { this._playNoise(0.11, 900, 'bandpass', 0.12); this._playTone(260, 120, 0.09, 'sine', 0.05); }
  hitLight() { this._playTone(190, 55, 0.11, 'triangle', 0.34); this._playNoise(0.07, 1900, 'bandpass', 0.26); }
  hitHeavy() { this._playTone(165, 36, 0.22, 'sawtooth', 0.36); this._playTone(110, 32, 0.26, 'sine', 0.42); this._playNoise(0.14, 1400, 'lowpass', 0.38); }
  block() { this._playTone(420, 260, 0.09, 'square', 0.14); this._playTone(880, 620, 0.07, 'triangle', 0.12); }
  grab() { this._playTone(140, 240, 0.1, 'triangle', 0.24); this._playNoise(0.09, 600, 'lowpass', 0.22); }
  slam() { this._playTone(110, 28, 0.34, 'sine', 0.5); this._playNoise(0.24, 520, 'lowpass', 0.42); }
  jump() { this._playTone(180, 420, 0.12, 'sine', 0.11); }

  bulletRev() {
    this._playTone(52, 118, 0.28, 'sawtooth', 0.22);
    this._playTone(48, 86, 0.38, 'sawtooth', 0.2, 0.26);
    this._playNoise(0.5, 420, 'lowpass', 0.18, 0.1);
  }
  dumbbellClang() {
    this._playTone(620, 590, 0.32, 'triangle', 0.25);
    this._playTone(1180, 1120, 0.22, 'sine', 0.18);
    this._playNoise(0.1, 2400, 'bandpass', 0.18);
  }
  desiDhol() {
    this._playTone(180, 64, 0.24, 'sine', 0.36);
    this._playTone(320, 190, 0.14, 'triangle', 0.22, 0.12);
    this._playNoise(0.1, 1600, 'bandpass', 0.22, 0.12);
  }
  portalChime() {
    this._playTone(440, 880, 0.26, 'sine', 0.2);
    this._playTone(660, 1320, 0.32, 'triangle', 0.16, 0.08);
  }
  carHorn() {
    this._playTone(392, 392, 0.16, 'sawtooth', 0.24, 0);
    this._playTone(494, 494, 0.16, 'sawtooth', 0.2, 0);
    this._playTone(392, 392, 0.24, 'sawtooth', 0.26, 0.22);
    this._playTone(494, 494, 0.24, 'sawtooth', 0.22, 0.22);
  }
  tyreScreech() {
    this._playNoise(0.42, 2600, 'bandpass', 0.2, 0);
    this._playTone(110, 68, 0.35, 'sawtooth', 0.14, 0.05);
  }
  keyboardTyping() {
    for (let i = 0; i < 6; i++) {
      this._playNoise(0.025, 3200 + i * 260, 'highpass', 0.12, i * 0.045);
    }
  }
  errorBuzz() {
    this._playTone(220, 195, 0.16, 'sawtooth', 0.25, 0);
    this._playTone(165, 130, 0.24, 'square', 0.22, 0.12);
  }
  phoneRing() {
    this._playTone(880, 1046, 0.12, 'triangle', 0.18, 0);
    this._playTone(880, 1046, 0.12, 'triangle', 0.18, 0.16);
    this._playTone(1174, 1396, 0.14, 'triangle', 0.16, 0.36);
  }
  notifPing() {
    this._playTone(988, 1318, 0.09, 'sine', 0.2, 0);
    this._playTone(1318, 1568, 0.12, 'sine', 0.16, 0.09);
  }
  specialReady() {
    this._playTone(587, 880, 0.12, 'triangle', 0.2, 0);
    this._playTone(880, 1175, 0.18, 'sine', 0.22, 0.1);
  }

  superActivate() {
    this._playTone(140, 640, 0.42, 'sawtooth', 0.24);
    this._playTone(280, 960, 0.5, 'triangle', 0.2, 0.06);
    this._playTone(90, 42, 0.55, 'sine', 0.42);
    this._playNoise(0.45, 2200, 'bandpass', 0.22);
  }
  superImpact() {
    this._playTone(130, 24, 0.55, 'sawtooth', 0.44);
    this._playTone(75, 22, 0.65, 'sine', 0.55);
    this._playNoise(0.5, 900, 'lowpass', 0.48);
  }
  roundBell() { this._playTone(740, 725, 0.55, 'sine', 0.24); this._playTone(1480, 1450, 0.35, 'triangle', 0.12); }
  fightHorn() { this._playTone(220, 220, 0.25, 'sawtooth', 0.2); this._playTone(330, 330, 0.28, 'sawtooth', 0.18, 0.04); this._playTone(440, 440, 0.34, 'triangle', 0.22, 0.08); }
  koBoom() { this._playTone(150, 28, 0.75, 'sawtooth', 0.4); this._playTone(95, 24, 0.85, 'sine', 0.5); this._playNoise(0.65, 650, 'lowpass', 0.42); this._playNoise(0.9, 1300, 'bandpass', 0.18, 0.2); }
  victoryFanfare() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => this._playTone(n, n * 1.01, 0.28, 'triangle', 0.22, i * 0.11));
    this._playNoise(0.8, 1500, 'bandpass', 0.16, 0.1);
  }
}

export const sfx = new SoundFX();
