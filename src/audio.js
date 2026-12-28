// KAMPUS KOMBAT Audio Engine
// Procedural Web Audio SFX + Original Arcade Background Music + Character Voices (SpeechSynthesis)

const DEFAULT_AUDIO = {
  master: 0.85,
  music: 0.5,
  sfx: 0.85,
  voice: 0.9,
  musicMuted: false,
  allMuted: false,
};

class SoundFX {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.settings = { ...DEFAULT_AUDIO };
    this._musicTimer = null;
    this._musicStep = 0;
    this._musicStyle = 'menu';
    this._voices = [];
    this._voiceMap = {};
    this._loadSettings();
    this._initVoices();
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

    // Assign a DISTINCT free installed voice to every character + GF companion!
    this._voiceMap = {
      jeet:    take(['ravi', 'rishi', 'prabhat', 'en-IN.*male', 'google uk english male', 'david', 'mark', 'en-IN']),
      sumit:   take(['george', 'daniel', 'mark', 'david', 'guy', 'google us english', 'male', 'en-US']),
      durgesh: take(['madhur', 'hi-IN.*male', 'hindi', 'hi-IN', 'hemant', 'en-IN', 'google uk english male']),
      adarsh:  take(['ryan', 'alex', 'fred', 'eric', 'andrew', 'en-GB', 'en-AU', 'en-US']),
      gf:      take(['heera', 'swara', 'neerja', 'zira', 'samantha', 'female', 'google uk english female', 'aria', 'jenny']),
    };
  }

  getVoiceDebugSummary() {
    return Object.entries(this._voiceMap).map(([k, v]) => `${k}: ${v ? `${v.name} (${v.lang})` : 'default'}`);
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
    if (this.settings.allMuted && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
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
    this.saveSettings();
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

  // Distinct character voice playback via browser SpeechSynthesis (zero broken MP3 links!)
  speak(text, { pitch = 1.0, rate = 1.05, interrupt = false, profile = 'jeet' } = {}) {
    if (!text || this.settings.allMuted || this.settings.voice * this.settings.master < 0.05) return;
    if (!('speechSynthesis' in window)) return;
    try {
      if (!this._voices.length) this._initVoices();
      if (interrupt) window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);

      // Apply character-specific assigned voice + unmistakable pitch/rate separation
      const assigned = this._voiceMap[profile];
      if (assigned) {
        u.voice = assigned;
        u.lang = assigned.lang || 'en-IN';
      } else {
        u.lang = 'en-IN';
      }

      const profileTune = {
        jeet:    { pitch: 1.04, rate: 1.1 },
        sumit:   { pitch: 0.56, rate: 0.9 },
        durgesh: { pitch: 1.16, rate: 1.08 },
        adarsh:  { pitch: 1.24, rate: 1.15 },
        gf:      { pitch: 1.38, rate: 1.12 },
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
    const bpmMs = 138; // ~109 BPM 16th-ish 8th step feel
    this._musicTimer = setInterval(() => {
      if (this.settings.allMuted || this.settings.musicMuted) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      const s = this._musicStep++ % 16;

      // Dhol / kick pattern
      if (s === 0 || s === 6 || s === 8 || s === 12) {
        this._playTone(130, 42, 0.14, 'sine', 0.24, 0, true);
      }
      // Tabla / snare accent
      if (s === 4 || s === 10 || s === 14) {
        this._playNoise(0.08, this._musicStyle === 'desi' ? 1400 : 2100, 'bandpass', 0.12, 0, true);
      }
      // Hi-hat groove
      if (s % 2 === 1) {
        this._playNoise(0.03, 5200, 'highpass', 0.05, 0, true);
      }

      // Style-specific bass & riff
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

  // Jeet: Bullet 350 engine rev!
  bulletRev() {
    this._playTone(52, 118, 0.28, 'sawtooth', 0.22);
    this._playTone(48, 86, 0.38, 'sawtooth', 0.2, 0.26);
    this._playNoise(0.5, 420, 'lowpass', 0.18, 0.1);
  }
  // Sumit: Dumbbell metallic clang!
  dumbbellClang() {
    this._playTone(620, 590, 0.32, 'triangle', 0.25);
    this._playTone(1180, 1120, 0.22, 'sine', 0.18);
    this._playNoise(0.1, 2400, 'bandpass', 0.18);
  }
  // Durgesh: Desi dhol hit!
  desiDhol() {
    this._playTone(180, 64, 0.24, 'sine', 0.36);
    this._playTone(320, 190, 0.14, 'triangle', 0.22, 0.12);
    this._playNoise(0.1, 1600, 'bandpass', 0.22, 0.12);
  }
  // Adarsh: Magical twin portal chime!
  portalChime() {
    this._playTone(440, 880, 0.26, 'sine', 0.2);
    this._playTone(660, 1320, 0.32, 'triangle', 0.16, 0.08);
  }
  // Sumit: Funny car horn ("HONK-HONK!") & tyre screech for LUCKNOW CHALTE HAI!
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
  // Durgesh: Keyboard typing, coding error buzz & phone ring!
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
