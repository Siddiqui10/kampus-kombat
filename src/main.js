import * as THREE from 'three';
import { ROSTER, ARENAS, UNLOCK_RULES, createCustomFighter, pickCatchphrase, pickVoiceLine } from './roster.js?v=8';
import { ArenaManager } from './arena3d.js';
import { VFXManager } from './vfx.js?v=8';
import { FightingEngine } from './engine.js?v=8';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);

function showFatalError(msg) {
  $('webgl-error').classList.remove('hidden');
  $('webgl-error-detail').textContent = msg;
}

// Persistent Progress & Coins
const loadCoins = () => Number(localStorage.getItem('df_coins') || '0');
const saveCoins = (n) => {
  localStorage.setItem('df_coins', String(n));
  const el = $('coins-badge');
  if (el) el.textContent = `🪙 ${n} Coins`;
};

const state = {
  roster: [...ROSTER],
  p1Id: ROSTER[0].id,
  p2Id: ROSTER[1].id,
  rosterInspectId: ROSTER[0].id,
  pickTurn: 'p1',
  mode: 'cpu', // 'cpu' | '2p' | 'arcade'
  difficulty: 'normal',
  arena: 'desiGali',
  arcadeQueue: [],
  arcadeStage: 0,
  uploadedImageDataUrl: null,
  coins: loadCoins(),
};

const getFighter = (id) => state.roster.find((f) => f.id === id) || state.roster[0];

// Setup Three.js
let scene, camera, renderer, arena, vfx, engine;
try {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.1, 120);
  camera.position.set(0, 2.75, 11.4);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  $('canvas-container').appendChild(renderer.domElement);

  arena = new ArenaManager(scene);
  arena.load(state.arena);
  vfx = new VFXManager(scene, $('callouts-layer'), camera);
} catch (err) {
  showFatalError(err.message);
  throw err;
}

const uiCallbacks = {
  updateHud(eng) {
    const [f1, f2] = eng.fighters;
    if (!f1 || !f2) return;
    $('round-label').textContent = eng.suddenDeath ? 'SUDDEN DEATH' : (eng.wins.p1 === 1 && eng.wins.p2 === 1 ? 'FINAL ROUND' : `ROUND ${eng.round}`);
    $('match-timer').textContent = String(Math.ceil(eng.timer)).padStart(2, '0');

    const updateSide = (prefix, f, winsCount, badgeLabel) => {
      const pct = Math.max(0, Math.min(100, (f.hp / f.maxHp) * 100));
      const fill = $(`${prefix}-health-fill`);
      const lag = $(`${prefix}-health-lag`);
      fill.style.width = `${pct}%`;
      if (lag.dataset.target !== String(Math.round(pct))) {
        lag.dataset.target = String(Math.round(pct));
        if (parseFloat(lag.style.width || '100') < pct) lag.style.width = `${pct}%`;
        else setTimeout(() => { lag.style.width = `${pct}%`; }, 220);
      }
      fill.classList.toggle('low', pct < 25);

      const sPct = Math.max(0, Math.min(100, f.superMeter));
      const sFill = $(`${prefix}-super-fill`);
      sFill.style.width = `${sPct}%`;
      sFill.classList.toggle('max', sPct >= 100);
      $(`${prefix}-super-ready`).classList.toggle('hidden', sPct < 100);
      $(`${prefix}-hud-name`).textContent = f.isBoss ? `★ ${f.config.name}` : f.config.name;

      const img = $(`${prefix}-hud-portrait`);
      const badge = $(`${prefix}-hud-badge`);
      const cardSrc = f.config.cardPortraitUrl || f.config.portraitUrl;
      if (cardSrc) { img.src = cardSrc; img.classList.remove('hidden'); badge.classList.add('hidden'); }
      else { img.classList.add('hidden'); badge.classList.remove('hidden'); badge.textContent = badgeLabel; }

      const pips = $(`${prefix}-round-pips`).children;
      for (let i = 0; i < pips.length; i++) pips[i].classList.toggle('won', i < winsCount);

      const comboEl = $(`${prefix}-combo`);
      if (f.comboHits >= 2) { comboEl.classList.remove('hidden'); comboEl.querySelector('.combo-count').textContent = f.comboHits; }
      else comboEl.classList.add('hidden');
    };

    updateSide('p1', f1, eng.wins.p1, 'P1');
    updateSide('p2', f2, eng.wins.p2, eng.mode === '2p' ? 'P2' : 'CPU');

    // Update P1 Circular Special Power Orbs (Desktop #sp-orb-* AND Mobile #t-btn-* live Locked / Hits / Cooldown / Ready!)
    const specs = f1.config.specials || {};
    ['s1', 's2', 's3'].forEach((sl) => {
      const s = specs[sl] || {};
      const req = s.hitsReq || UNLOCK_RULES[`${sl}Hits`] || 3;
      const remHits = Math.max(0, req - (f1.hitsLanded || 0));
      const cd = f1.cooldowns?.[sl] || 0;
      const cost = s.cost || 20;
      let stateCls = 'ready';
      let deskText = 'READY!';
      let mobText = 'GO!';
      if (remHits > 0) {
        stateCls = 'locked';
        deskText = `${remHits} HIT${remHits > 1 ? 'S' : ''}`;
        mobText = `${remHits}H`;
      } else if (cd > 0) {
        stateCls = 'cooling';
        deskText = `${cd.toFixed(1)}s`;
        mobText = `${cd.toFixed(1)}s`;
      } else if (f1.superMeter < cost) {
        stateCls = 'locked';
        deskText = `${Math.round(cost)} MP`;
        mobText = `${Math.round(cost)}%`;
      }
      const orb = $(`sp-orb-${sl}`);
      const badge = $(`sp-badge-${sl}`);
      if (orb && badge) {
        orb.classList.remove('locked', 'cooling', 'ready');
        orb.classList.add(stateCls);
        badge.textContent = deskText;
      }
      const tBtn = $(`t-btn-${sl}`);
      const tBadge = $(`t-badge-${sl}`);
      if (tBtn && tBadge) {
        tBtn.classList.remove('locked', 'cooling', 'ready');
        tBtn.classList.add(stateCls);
        tBadge.textContent = mobText;
      }
    });
    const ultReady = f1.superMeter >= 100;
    const ultOrb = $('sp-orb-ult');
    const ultBadge = $('sp-badge-ult');
    if (ultOrb && ultBadge) {
      ultOrb.classList.toggle('ready', ultReady);
      ultOrb.classList.toggle('locked', !ultReady);
      ultBadge.textContent = ultReady ? 'READY!' : `${Math.round(f1.superMeter)}%`;
    }
    const tUlt = $('t-btn-super');
    const tUltBadge = $('t-badge-ult');
    if (tUlt && tUltBadge) {
      tUlt.classList.toggle('ready', ultReady);
      tUlt.classList.toggle('locked', !ultReady);
      tUltBadge.textContent = ultReady ? 'MAX!' : `${Math.round(f1.superMeter)}%`;
    }
    // Guarantee mobile controls never stay hidden or show up late during a fight!
    if (isTouchDevice() && ['intro', 'fighting', 'roundOver'].includes(eng.phase) && !(isPhoneLike() && isPortraitNow())) {
      $('touch-controls').classList.remove('hidden');
    }
  },

  showToast(msg) {
    const el = $('special-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add('hidden'), 1800);
  },

  announce(mainText, subText = '') {
    $('announce-text').textContent = mainText;
    $('announce-sub').textContent = subText;
    const banner = $('announce-banner');
    banner.classList.remove('hidden');
    $('announce-text').style.animation = 'none';
    void $('announce-text').offsetWidth;
    $('announce-text').style.animation = '';
  },
  hideAnnounce() { $('announce-banner').classList.add('hidden'); },
  setCinematic(active) {
    $('super-vignette').classList.toggle('active', active);
    $('speed-lines').classList.toggle('active', active);
    $('letterbox-top').classList.toggle('active', active);
    $('letterbox-bottom').classList.toggle('active', active);
  },
  setTicker(text) { if ($('ticker-text')) $('ticker-text').textContent = text; },

  showGameOver(winner, loser, wins, mode, stats) {
    const p1Won = winner.side === 'p1';
    const earned = p1Won ? (mode === 'arcade' ? 100 : 50) : 15;
    state.coins += earned;
    saveCoins(state.coins);

    $('go-winner-label').textContent = p1Won ? 'PLAYER 1 WINS!' : (mode === '2p' ? 'PLAYER 2 WINS!' : 'DEFEAT!');
    $('go-winner-name').textContent = winner.config.name;
    $('go-winner-quote').textContent = `"${pickVoiceLine(winner.config, 'victory') || pickCatchphrase(winner.config)}"`;
    $('go-win-img').src = winner.config.cardPortraitUrl || winner.config.portraitUrl || '';
    $('go-lose-img').src = loser.config.cardPortraitUrl || loser.config.portraitUrl || '';
    $('go-score-p1').textContent = `${wins.p1}-${wins.p2}`;
    $('go-dmg-p1').textContent = stats.p1.damage;
    $('go-combo-p1').textContent = `${stats.p1.maxCombo}x`;
    $('go-coins').textContent = `+${earned}`;

    const hasNextArcade = mode === 'arcade' && p1Won && state.arcadeStage < state.arcadeQueue.length - 1;
    $('btn-arcade-next').classList.toggle('hidden', !hasNextArcade);
    $('btn-rematch').classList.toggle('hidden', hasNextArcade);

    $('screen-gameover').classList.remove('hidden');
    $('touch-controls').classList.add('hidden');
  },
};

engine = new FightingEngine(scene, camera, vfx, arena, uiCallbacks);
saveCoins(state.coins);

// ====== SCREEN, MOBILE LANDSCAPE & FULLSCREEN HELPERS ======
function hideAllScreens() {
  ['screen-title', 'screen-select', 'screen-roster', 'screen-pause', 'screen-gameover', 'hud', 'touch-controls'].forEach((id) => $(id).classList.add('hidden'));
}

const isTouchDevice = () => {
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
  const mobileUA = /android|iphone|ipod|ipad|mobile/i.test(navigator.userAgent);
  return coarse || mobileUA || (hasTouch && window.innerWidth <= 960);
};

const isPhoneLike = () => {
  const minSide = Math.min(window.screen?.width || window.innerWidth, window.screen?.height || window.innerHeight);
  const hasTouch = navigator.maxTouchPoints > 0 || 'ontouchstart' in window || window.matchMedia('(pointer: coarse)').matches;
  return hasTouch && (minSide <= 900 || /android|iphone|ipod|ipad|mobile/i.test(navigator.userAgent));
};

const isPortraitNow = () => {
  if (window.matchMedia) return window.matchMedia('(orientation: portrait)').matches;
  return window.innerHeight > window.innerWidth;
};

const getFullscreenElement = () =>
  document.fullscreenElement ||
  document.webkitFullscreenElement ||
  document.msFullscreenElement ||
  null;

const canUseFullscreen = () => {
  const el = document.documentElement;
  return Boolean(el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen);
};

async function enterFullscreenAndLandscape() {
  const el = document.documentElement;
  try {
    if (!getFullscreenElement()) {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else if (el.msRequestFullscreen) el.msRequestFullscreen();
    }
  } catch {
    // Browsers block silent fullscreen without a user gesture; handled via #fs-prompt-chip / first tap
  }
  try {
    if (screen.orientation?.lock) await screen.orientation.lock('landscape');
  } catch {
    // Unsupported on iOS Safari or non-fullscreen contexts
  }
  updateFullscreenUI();
  scheduleResize();
}

async function toggleFullscreen() {
  sfx.ensureContext();
  try {
    if (!getFullscreenElement()) {
      await enterFullscreenAndLandscape();
    } else if (document.exitFullscreen) {
      await document.exitFullscreen();
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
  } catch {
    // Safe ignore
  }
  updateFullscreenUI();
  scheduleResize();
}

let loadingStarted = false;
let autoPausedByRotate = false;
let autoFsArmed = false;

function armFirstTapFullscreen() {
  if (autoFsArmed || getFullscreenElement() || !canUseFullscreen() || !isPhoneLike()) return;
  autoFsArmed = true;
  const onFirstTap = () => {
    autoFsArmed = false;
    if (isPhoneLike() && !isPortraitNow() && !getFullscreenElement()) {
      enterFullscreenAndLandscape();
    }
  };
  window.addEventListener('pointerdown', onFirstTap, { once: true, capture: true });
}

function updateFullscreenUI() {
  const fsOn = Boolean(getFullscreenElement());
  const chip = $('fs-prompt-chip');
  if (chip) {
    const showChip = isPhoneLike() && !isPortraitNow() && !fsOn && canUseFullscreen();
    chip.classList.toggle('hidden', !showChip);
  }
  const hudBtn = $('btn-fullscreen-hud');
  if (hudBtn) hudBtn.textContent = fsOn ? '🗗' : '⛶';
  const titleBtn = $('btn-fullscreen-title');
  if (titleBtn) titleBtn.textContent = fsOn ? '🗗 Exit Full' : '⛶ Fullscreen';
}

function syncTouchControls() {
  const inBattle = ['intro', 'fighting', 'roundOver'].includes(engine.phase);
  const pausedByUser = engine.phase === 'paused' && !autoPausedByRotate;
  const showTouch = isTouchDevice() && inBattle && !pausedByUser && !(isPhoneLike() && isPortraitNow());
  $('touch-controls').classList.toggle('hidden', !showTouch);
}

function resizeViewport() {
  const w = window.visualViewport?.width || window.innerWidth;
  const h = window.visualViewport?.height || window.innerHeight;
  if (w <= 0 || h <= 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function scheduleResize() {
  resizeViewport();
  setTimeout(resizeViewport, 120);
  setTimeout(resizeViewport, 340);
}

function applyOrientationState(fromRotation = false) {
  const touch = isTouchDevice();
  const phone = isPhoneLike();
  const portrait = isPortraitNow();

  document.body.classList.toggle('is-touch', touch);
  document.body.classList.toggle('is-mobile-portrait', phone && portrait);
  document.body.classList.toggle('is-mobile-landscape', phone && !portrait);

  const rotateOverlay = $('rotate-overlay');
  if (phone && portrait) {
    rotateOverlay.classList.remove('hidden');
    if (engine.phase === 'fighting' && !autoPausedByRotate) {
      autoPausedByRotate = true;
      engine.togglePause();
    }
    syncTouchControls();
    updateFullscreenUI();
    return;
  }

  // Landscape (or desktop): hide rotate gate & launch/resume automatically!
  rotateOverlay.classList.add('hidden');
  if (autoPausedByRotate && engine.phase === 'paused') {
    autoPausedByRotate = false;
    engine.togglePause();
    $('screen-pause').classList.add('hidden');
  }
  if (!loadingStarted) {
    loadingStarted = true;
    runLoadingSequence();
  }
  if (phone && fromRotation && !getFullscreenElement()) {
    enterFullscreenAndLandscape();
    armFirstTapFullscreen();
  } else if (phone && !getFullscreenElement()) {
    armFirstTapFullscreen();
  }
  syncTouchControls();
  updateFullscreenUI();
  scheduleResize();
}

function openTitle() {
  hideAllScreens();
  engine.phase = 'menu';
  engine.showTitleLineup(state.roster);
  $('screen-title').classList.remove('hidden');
  sfx.startMusic('menu');
}

function openSelect(mode = state.mode) {
  state.mode = mode;
  hideAllScreens();
  engine.phase = 'select';
  updateModeUI();
  renderRosterGrid();
  updateSelectTags();
  engine.showPreview(getFighter(state.p1Id), getFighter(state.p2Id));
  $('screen-select').classList.remove('hidden');
}

function openRosterScreen() {
  hideAllScreens();
  engine.phase = 'roster';
  renderRosterInspector();
  $('screen-roster').classList.remove('hidden');
}

function launchMatch(isBoss = false) {
  sfx.click();
  hideAllScreens();
  $('hud').classList.remove('hidden');
  if (isTouchDevice()) $('touch-controls').classList.remove('hidden');
  arena.load(state.arena);
  const arenaObj = ARENAS.find((a) => a.id === state.arena);
  sfx.startMusic(arenaObj?.musicStyle || 'street');

  const p1Cfg = getFighter(state.p1Id);
  if (p1Cfg.specials) {
    $('hud-s1-label').textContent = p1Cfg.specials.s1?.name || 'Spec 1';
    $('hud-s2-label').textContent = p1Cfg.specials.s2?.name || 'Spec 2';
    $('hud-s3-label').textContent = p1Cfg.specials.s3?.name || 'Spec 3';
    ['s1', 's2', 's3'].forEach((sl) => {
      const icon = p1Cfg.specials[sl]?.icon || '⚡';
      if ($(`sp-icon-${sl}`)) $(`sp-icon-${sl}`).textContent = icon;
      if ($(`t-icon-${sl}`)) $(`t-icon-${sl}`).textContent = icon;
      if ($(`sp-orb-${sl}`)) $(`sp-orb-${sl}`).title = p1Cfg.specials[sl]?.name || sl;
    });
  }
  if ($('sp-icon-ult')) $('sp-icon-ult').textContent = p1Cfg.superIcon || '★';
  if ($('t-icon-ult')) $('t-icon-ult').textContent = p1Cfg.superIcon || '★';
  $('hud-ult-label').textContent = p1Cfg.superName || 'SUPER';
  // Start match FIRST so engine.phase === 'intro' before syncTouchControls() runs!
  engine.startMatch(p1Cfg, getFighter(state.p2Id), state.mode, state.difficulty, isBoss);
  syncTouchControls();
}

function startArcade() {
  state.mode = 'arcade';
  const opponents = state.roster.filter((f) => f.id !== state.p1Id).map((f) => f.id);
  state.arcadeQueue = [...opponents, opponents[opponents.length - 1] || state.p2Id];
  state.arcadeStage = 0;
  state.p2Id = state.arcadeQueue[0];
  launchMatch(false);
}

// ====== CINEMATIC LOADING SEQUENCE ======
function runLoadingSequence() {
  const msgs = [
    'Preparing the battlefield...',
    'Loading your fighters...',
    'Charging superpowers...',
    'Getting ready for destruction!',
  ];
  let pct = 0;
  const sils = [0, 1, 2, 3].map((i) => $(`ls-${i}`));
  const timer = setInterval(() => {
    pct = Math.min(100, pct + 4);
    $('loading-fill').style.width = `${pct}%`;
    $('loading-pct').textContent = `${pct}%`;
    $('loading-msg').textContent = msgs[Math.min(3, Math.floor(pct / 26))];
    if (pct >= 12) sils[0]?.classList.add('show');
    if (pct >= 32) sils[1]?.classList.add('show');
    if (pct >= 54) sils[2]?.classList.add('show');
    if (pct >= 74) sils[3]?.classList.add('show');
    if (pct >= 100) {
      clearInterval(timer);
      setTimeout(() => {
        $('screen-loading').classList.add('fade-out');
        openTitle();
        setTimeout(() => $('screen-loading').classList.add('hidden'), 460);
      }, 280);
    }
  }, 55);
}

// ====== CHARACTER SELECT & STATS ======
function updateModeUI() {
  document.querySelectorAll('.mode-pill').forEach((btn) => btn.classList.toggle('active', btn.dataset.mode === state.mode));
  document.querySelectorAll('.diff-pill').forEach((btn) => btn.classList.toggle('active', btn.dataset.diff === state.difficulty));
  $('difficulty-wrap').classList.toggle('hidden', state.mode === '2p');
  $('sel-p2-label').textContent = state.mode === '2p' ? 'P2' : (state.mode === 'arcade' ? 'LADDER' : 'CPU');
}

function updateSelectTags() {
  const f1 = getFighter(state.p1Id);
  const f2 = getFighter(state.p2Id);
  $('sel-p1-cat').textContent = f1.powerCategory || 'Fighter';
  $('sel-p1-name').textContent = f1.name;
  $('sel-p1-title').textContent = f1.title;
  $('sel-p1-super').textContent = `${f1.superIcon} ${f1.superName}`;
  $('p1-str').style.width = `${f1.ratings?.strength || 80}%`;
  $('p1-spd').style.width = `${f1.ratings?.speed || 80}%`;
  $('p1-def').style.width = `${f1.ratings?.defence || 80}%`;

  $('sel-p2-name').textContent = f2.name;
  $('sel-p2-title').textContent = f2.title;
  $('sel-p2-super').textContent = `${f2.superIcon} ${f2.superName}`;
  $('p2-str').style.width = `${f2.ratings?.strength || 80}%`;
  $('p2-spd').style.width = `${f2.ratings?.speed || 80}%`;
  $('p2-def').style.width = `${f2.ratings?.defence || 80}%`;

  const badge = $('pick-turn-badge');
  badge.textContent = state.pickTurn === 'p1' ? 'SELECTING: PLAYER 1' : (state.mode === '2p' ? 'SELECTING: PLAYER 2' : 'SELECTING: OPPONENT');
  badge.className = `pick-badge ${state.pickTurn}`;
}

function renderRosterGrid() {
  const grid = $('roster-grid');
  grid.innerHTML = '';
  for (const f of state.roster) {
    const card = document.createElement('div');
    card.className = 'roster-card';
    if (f.id === state.p1Id) card.classList.add('sel-p1');
    if (f.id === state.p2Id) card.classList.add('sel-p2');

    const chips = [];
    if (f.id === state.p1Id) chips.push('<span class="slot-chip p1">P1</span>');
    if (f.id === state.p2Id) chips.push(`<span class="slot-chip p2">${state.mode === '2p' ? 'P2' : 'CPU'}</span>`);
    const src = f.cardPortraitUrl || f.portraitUrl;

    card.innerHTML = `
      <div class="card-tag-row">${chips.join('')}</div>
      <div class="card-avatar" style="background: linear-gradient(135deg, ${f.colors.primary}, ${f.colors.accent});">
        ${src ? `<img src="${src}" alt="${f.name}" />` : f.name.charAt(0)}
      </div>
      <div class="card-info">
        <div class="card-name">${f.name}</div>
        <div class="card-style">${f.title}</div>
      </div>
      <button type="button" class="photo-swap-btn" title="Upload face photo for ${f.name}">📷</button>
      <input type="file" accept="image/*" class="hidden photo-swap-input" />
    `;

    card.querySelector('.photo-swap-btn').addEventListener('click', (ev) => { ev.stopPropagation(); card.querySelector('.photo-swap-input').click(); });
    card.querySelector('.photo-swap-input').addEventListener('click', (ev) => ev.stopPropagation());
    card.querySelector('.photo-swap-input').addEventListener('change', (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        f.portraitUrl = reader.result;
        f.cardPortraitUrl = reader.result;
        f.sprites = null;
        sfx.superActivate();
        renderRosterGrid();
        engine.showPreview(getFighter(state.p1Id), getFighter(state.p2Id));
      };
      reader.readAsDataURL(file);
    });

    card.addEventListener('click', () => {
      sfx.click();
      const line = pickVoiceLine(f, 'select');
      if (line) sfx.speak(line, { profile: f.id, interrupt: true });
      if (state.pickTurn === 'p1') { state.p1Id = f.id; state.pickTurn = 'p2'; }
      else { state.p2Id = f.id; state.pickTurn = 'p1'; }
      renderRosterGrid();
      updateSelectTags();
      engine.showPreview(getFighter(state.p1Id), getFighter(state.p2Id));
    });
    grid.appendChild(card);
  }
}

// ====== CHARACTER ROSTER INSPECTOR ======
function renderRosterInspector() {
  const f = getFighter(state.rosterInspectId);
  $('ri-cat').textContent = f.powerCategory || 'Fighter';
  $('ri-name').textContent = f.name;
  $('ri-title').textContent = f.title;
  $('ri-bio').textContent = f.bio || '';
  $('ri-str').style.width = `${f.ratings?.strength || 80}%`;
  $('ri-spd').style.width = `${f.ratings?.speed || 80}%`;
  $('ri-def').style.width = `${f.ratings?.defence || 80}%`;
  const sp = f.specials || {};
  $('ri-moves').innerHTML = `
    <div class="ri-move"><b>${sp.s1?.icon || '⚡'} ${sp.s1?.name}:</b> ${sp.s1?.desc || ''}</div>
    <div class="ri-move"><b>${sp.s2?.icon || '💥'} ${sp.s2?.name}:</b> ${sp.s2?.desc || ''}</div>
    <div class="ri-move"><b>${sp.s3?.icon || '🔥'} ${sp.s3?.name}:</b> ${sp.s3?.desc || ''}</div>
    <div class="ri-move ult"><b>${f.superIcon} ULTIMATE – ${f.superName}:</b> ${f.superDesc || ''}</div>
  `;
  engine.showSingleRosterPreview(f);

  const cards = $('ri-cards');
  cards.innerHTML = '';
  for (const item of state.roster) {
    const c = document.createElement('div');
    c.className = 'roster-card' + (item.id === state.rosterInspectId ? ' sel-p1' : '');
    const src = item.cardPortraitUrl || item.portraitUrl;
    c.innerHTML = `
      <div class="card-avatar">${src ? `<img src="${src}" alt="${item.name}" />` : item.name[0]}</div>
      <div class="card-info"><div class="card-name">${item.name}</div><div class="card-style">${item.title}</div></div>
    `;
    c.addEventListener('click', () => {
      sfx.click();
      state.rosterInspectId = item.id;
      renderRosterInspector();
      const line = pickVoiceLine(item, 'select');
      if (line) sfx.speak(line, { profile: item.id, interrupt: true });
    });
    cards.appendChild(c);
  }
}

// Drag-to-rotate preview zones
function bindDragRotate(el) {
  let dragging = false, lastX = 0;
  el.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; });
  window.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    engine.rotatePreview(e.clientX - lastX);
    lastX = e.clientX;
  });
  window.addEventListener('pointerup', () => { dragging = false; });
}
bindDragRotate($('select-drag-zone'));
bindDragRotate($('roster-drag-zone'));

// ====== MENU & BUTTON BINDINGS ======
document.querySelectorAll('button').forEach((b) => {
  b.addEventListener('pointerenter', () => sfx.hover());
});

$('btn-start-menu').addEventListener('click', () => { sfx.click(); openSelect('cpu'); });
$('btn-play-friend').addEventListener('click', () => { sfx.click(); $('modal-friend').classList.remove('hidden'); });
$('btn-close-friend').addEventListener('click', () => $('modal-friend').classList.add('hidden'));
$('btn-friend-local').addEventListener('click', () => { $('modal-friend').classList.add('hidden'); openSelect('2p'); });
$('btn-arcade-mode').addEventListener('click', () => { sfx.click(); openSelect('arcade'); });
$('btn-roster-view').addEventListener('click', () => { sfx.click(); openRosterScreen(); });
$('btn-roster-back').addEventListener('click', () => { sfx.click(); openTitle(); });
$('btn-roster-voice').addEventListener('click', () => {
  const f = getFighter(state.rosterInspectId);
  const line = pickVoiceLine(f, 'intro') || pickCatchphrase(f);
  sfx.speak(line, { profile: f.id, interrupt: true });
});

$('btn-back-title').addEventListener('click', () => { sfx.click(); openTitle(); });
$('btn-start-fight').addEventListener('click', () => {
  if (state.mode === 'arcade') startArcade();
  else launchMatch(false);
});
$('btn-random-pick').addEventListener('click', () => {
  sfx.click();
  const r = () => state.roster[Math.floor(Math.random() * state.roster.length)].id;
  state.p1Id = r();
  state.p2Id = r();
  renderRosterGrid();
  updateSelectTags();
  engine.showPreview(getFighter(state.p1Id), getFighter(state.p2Id));
});

document.querySelectorAll('.mode-pill').forEach((btn) => {
  btn.addEventListener('click', () => { sfx.click(); state.mode = btn.dataset.mode; updateModeUI(); renderRosterGrid(); updateSelectTags(); });
});
document.querySelectorAll('.diff-pill').forEach((btn) => {
  btn.addEventListener('click', () => { sfx.click(); state.difficulty = btn.dataset.diff; updateModeUI(); });
});
document.querySelectorAll('.arena-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    sfx.click(); state.arena = btn.dataset.arena;
    document.querySelectorAll('.arena-pill').forEach((b) => b.classList.toggle('active', b === btn));
    arena.load(state.arena);
  });
});

// Sound / Music toggles
function updateAudioButtons() {
  $('btn-mute-hud').textContent = sfx.muted ? '🔇' : '🔊';
  $('btn-mute-title').textContent = sfx.muted ? '🔇 Sound: OFF' : '🔊 Sound: ON';
  $('btn-music-hud').textContent = sfx.musicMuted ? '🔇' : '🎵';
  $('btn-music-title').textContent = sfx.musicMuted ? '🎵 Music: OFF' : '🎵 Music: ON';
}
$('btn-mute-hud').addEventListener('click', () => { sfx.toggleMute(); updateAudioButtons(); });
$('btn-mute-title').addEventListener('click', () => { sfx.toggleMute(); updateAudioButtons(); });
$('btn-music-hud').addEventListener('click', () => { sfx.toggleMusic(); updateAudioButtons(); });
$('btn-music-title').addEventListener('click', () => { sfx.toggleMusic(); updateAudioButtons(); });

// Settings modal
$('btn-open-settings').addEventListener('click', () => {
  $('set-master').value = sfx.settings.master;
  $('set-music').value = sfx.settings.music;
  $('set-sfx').value = sfx.settings.sfx;
  $('set-voice').value = sfx.settings.voice;
  $('set-shake').checked = engine.cameraShakeEnabled;
  $('set-fx').checked = engine.screenEffectsEnabled;
  const listEl = $('voice-status-list');
  if (listEl) listEl.textContent = 'Assigned voices — ' + sfx.getVoiceDebugSummary().join(' | ');
  $('modal-settings').classList.remove('hidden');
});
$('btn-test-voices').addEventListener('click', () => {
  sfx.ensureContext();
  const samples = [
    ['jeet', 'Bullet Badshah taiyaar hai!'],
    ['sumit', 'Protein ka power! Beast mode!'],
    ['durgesh', 'Hum Bihari hain, halka mein mat lena!'],
    ['adarsh', 'Ek nahi, do-do! Double trouble!'],
    ['gf', 'Chalo, uda do!'],
  ];
  samples.forEach(([profile, line], i) => {
    setTimeout(() => sfx.speak(line, { profile, interrupt: false }), i * 2400);
  });
});
$('btn-close-settings').addEventListener('click', () => $('modal-settings').classList.add('hidden'));
['master', 'music', 'sfx', 'voice'].forEach((ch) => {
  $(`set-${ch}`).addEventListener('input', (e) => sfx.setVolume(ch, e.target.value));
});
$('set-shake').addEventListener('change', (e) => { engine.cameraShakeEnabled = e.target.checked; });
$('set-fx').addEventListener('change', (e) => { engine.screenEffectsEnabled = e.target.checked; });
$('set-quality').addEventListener('change', (e) => {
  const q = e.target.value;
  renderer.shadowMap.enabled = q === 'high';
  renderer.setPixelRatio(q === 'low' ? 1 : Math.min(window.devicePixelRatio, q === 'medium' ? 1.5 : 2));
});
$('btn-fullscreen').addEventListener('click', toggleFullscreen);
$('btn-fullscreen-hud')?.addEventListener('click', toggleFullscreen);
$('btn-fullscreen-title')?.addEventListener('click', toggleFullscreen);
$('fs-prompt-chip')?.addEventListener('click', () => {
  sfx.ensureContext();
  enterFullscreenAndLandscape();
});
$('btn-enter-landscape-fs')?.addEventListener('click', async () => {
  sfx.ensureContext();
  await enterFullscreenAndLandscape();
  // Even if orientation lock isn't supported on iOS, check state & resize cleanly
  setTimeout(() => applyOrientationState(false), 180);
});

// Pause & Result
function handlePauseToggle() {
  autoPausedByRotate = false;
  const paused = engine.togglePause();
  $('screen-pause').classList.toggle('hidden', !paused);
  syncTouchControls();
}
$('btn-pause-hud').addEventListener('click', handlePauseToggle);
$('btn-resume').addEventListener('click', handlePauseToggle);
$('btn-pause-rematch').addEventListener('click', () => { $('screen-pause').classList.add('hidden'); arena.load(state.arena); engine.rematch(); });
$('btn-pause-select').addEventListener('click', () => openSelect(state.mode));
$('btn-pause-menu').addEventListener('click', openTitle);

$('btn-arcade-next').addEventListener('click', () => {
  state.arcadeStage += 1;
  state.p2Id = state.arcadeQueue[state.arcadeStage];
  const isBoss = state.arcadeStage === state.arcadeQueue.length - 1;
  launchMatch(isBoss);
});
$('btn-rematch').addEventListener('click', () => {
  $('screen-gameover').classList.add('hidden');
  arena.load(state.arena);
  engine.rematch();
  syncTouchControls();
});
$('btn-go-select').addEventListener('click', () => openSelect(state.mode));
$('btn-go-menu').addEventListener('click', openTitle);

// How to Play modal
$('btn-show-controls').addEventListener('click', () => $('modal-controls').classList.remove('hidden'));
$('btn-close-controls').addEventListener('click', () => $('modal-controls').classList.add('hidden'));

// Custom Fighter Creator
$('btn-open-creator').addEventListener('click', () => { sfx.click(); $('modal-creator').classList.remove('hidden'); });
$('btn-close-creator').addEventListener('click', () => $('modal-creator').classList.add('hidden'));
$('cf-image').addEventListener('change', (e) => {
  const file = e.target.files?.[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    state.uploadedImageDataUrl = reader.result;
    $('creator-img-el').src = reader.result;
    $('creator-img-el').classList.remove('hidden');
    $('creator-photo-preview').querySelector('span').classList.add('hidden');
    $('cf-clear-img').classList.remove('hidden');
  };
  reader.readAsDataURL(file);
});
$('cf-clear-img').addEventListener('click', () => {
  state.uploadedImageDataUrl = null; $('cf-image').value = '';
  $('creator-img-el').classList.add('hidden');
  $('creator-photo-preview').querySelector('span').classList.remove('hidden');
  $('cf-clear-img').classList.add('hidden');
});
$('creator-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const custom = createCustomFighter({
    name: $('cf-name').value, title: $('cf-title').value, catchphrase: $('cf-phrase').value,
    superName: $('cf-super-name').value, superVfx: $('cf-vfx').value, accessory: $('cf-accessory').value,
    primary: $('cf-primary').value, accent: $('cf-accent').value, skin: $('cf-skin').value,
    portraitUrl: state.uploadedImageDataUrl,
  });
  state.roster.push(custom);
  if ($('cf-slot').value === 'p1') state.p1Id = custom.id; else state.p2Id = custom.id;
  $('modal-creator').classList.add('hidden');
  sfx.superActivate();
  openSelect(state.mode);
});

// Keyboard Controls (spec: M music, N mute, Esc pause)
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  const k = e.key.toLowerCase();
  sfx.ensureContext();
  if (k === 'm') { sfx.toggleMusic(); updateAudioButtons(); return; }
  if (k === 'n') { sfx.toggleMute(); updateAudioButtons(); return; }
  if (k === 'escape') { if (engine.phase === 'fighting' || engine.phase === 'paused') handlePauseToggle(); return; }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();

  const p1 = engine.inputs.p1, p2 = engine.inputs.p2;
  const isCpu = engine.mode !== '2p';

  if (k === 'a' || (isCpu && k === 'arrowleft')) { if (!p1.left) engine.registerTapDirection('p1', -1); p1.left = true; }
  if (k === 'd' || (isCpu && k === 'arrowright')) { if (!p1.right) engine.registerTapDirection('p1', 1); p1.right = true; }
  if (k === 'w' || (isCpu && k === 'arrowup')) p1.up = true;
  if (k === 's' || (isCpu && k === 'arrowdown')) p1.down = true;
  if (!e.repeat) {
    if (k === 'j' || k === 'f') p1.punchPressed = true;
    if (k === 'k' || k === 'g') p1.kickPressed = true;
    if (k === 'i' || k === 'h') p1.grabPressed = true;
    if (k === 'u' || k === 'r') p1.s1Pressed = true;
    if (k === 'o' || k === 't') p1.s2Pressed = true;
    if (k === 'p' || k === 'y') p1.s3Pressed = true;
    if (k === 'l' || k === ' ') p1.superPressed = true;
  }

  if (!isCpu) {
    if (k === 'arrowleft') { if (!p2.left) engine.registerTapDirection('p2', -1); p2.left = true; }
    if (k === 'arrowright') { if (!p2.right) engine.registerTapDirection('p2', 1); p2.right = true; }
    if (k === 'arrowup') p2.up = true;
    if (k === 'arrowdown') p2.down = true;
    if (!e.repeat) {
      if (k === '1') p2.punchPressed = true;
      if (k === '2') p2.kickPressed = true;
      if (k === '4') p2.grabPressed = true;
      if (k === '5') p2.s1Pressed = true;
      if (k === '6') p2.s2Pressed = true;
      if (k === '7') p2.s3Pressed = true;
      if (k === '3' || k === 'enter') p2.superPressed = true;
    }
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  const p1 = engine.inputs.p1, p2 = engine.inputs.p2;
  const isCpu = engine.mode !== '2p';
  if (k === 'a' || (isCpu && k === 'arrowleft')) p1.left = false;
  if (k === 'd' || (isCpu && k === 'arrowright')) p1.right = false;
  if (k === 'w' || (isCpu && k === 'arrowup')) p1.up = false;
  if (k === 's' || (isCpu && k === 'arrowdown')) p1.down = false;
  if (!isCpu) {
    if (k === 'arrowleft') p2.left = false;
    if (k === 'arrowright') p2.right = false;
    if (k === 'arrowup') p2.up = false;
    if (k === 'arrowdown') p2.down = false;
  }
});

// Clickable desktop Special Power Orbs
['s1', 's2', 's3', 'ult'].forEach((sl) => {
  const el = $(`sp-orb-${sl}`);
  if (!el) return;
  el.addEventListener('click', () => {
    sfx.ensureContext();
    const p1 = engine.inputs.p1;
    if (sl === 's1') p1.s1Pressed = true;
    else if (sl === 's2') p1.s2Pressed = true;
    else if (sl === 's3') p1.s3Pressed = true;
    else p1.superPressed = true;
  });
});

// ====== VIRTUAL THUMB JOYSTICK (LEFT SIDE) ======
const joyZone = $('joy-zone');
const joyBase = $('joy-base');
const joyKnob = $('joy-knob');
const joyInd = {
  up: $('joy-ind-up'),
  down: $('joy-ind-down'),
  left: $('joy-ind-left'),
  right: $('joy-ind-right'),
};
let joyPointerId = null;

function setJoyState(dx, dy, maxR) {
  const dist = Math.hypot(dx, dy);
  const clamped = dist > maxR ? maxR / dist : 1;
  const cx = dx * clamped;
  const cy = dy * clamped;
  const nx = maxR > 0 ? cx / maxR : 0;
  const ny = maxR > 0 ? cy / maxR : 0;
  if (joyKnob) joyKnob.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;

  const p1 = engine.inputs.p1;
  const left = nx < -0.22;
  const right = nx > 0.22;
  const up = ny < -0.45;
  const down = ny > 0.35;
  const holdValues = typeof activeTouchPointers !== 'undefined' ? Array.from(activeTouchPointers.values()) : [];
  const jumpBtnHeld = holdValues.some((r) => r.act === 'jump');
  if (left && !p1.left) engine.registerTapDirection('p1', -1);
  if (right && !p1.right) engine.registerTapDirection('p1', 1);
  p1.left = left;
  p1.right = right;
  p1.up = up || jumpBtnHeld;
  p1.down = down;

  joyInd.left?.classList.toggle('active', left);
  joyInd.right?.classList.toggle('active', right);
  joyInd.up?.classList.toggle('active', up);
  joyInd.down?.classList.toggle('active', down);
}

function resetJoystick() {
  joyPointerId = null;
  if (joyKnob) {
    joyKnob.classList.remove('dragging');
    joyKnob.style.transform = 'translate(0px, 0px)';
  }
  const p1 = engine.inputs.p1;
  const holdValues = typeof activeTouchPointers !== 'undefined' ? Array.from(activeTouchPointers.values()) : [];
  const blockBackLeft = holdValues.some((r) => r.act === 'block' && r.backKey === 'left');
  const blockBackRight = holdValues.some((r) => r.act === 'block' && r.backKey === 'right');
  const jumpBtnHeld = holdValues.some((r) => r.act === 'jump');
  p1.left = blockBackLeft;
  p1.right = blockBackRight;
  p1.up = jumpBtnHeld;
  p1.down = false;
  Object.values(joyInd).forEach((el) => el?.classList.remove('active'));
}

function handleJoyMove(e) {
  if (!joyBase) return;
  const rect = joyBase.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const maxR = rect.width * 0.36;
  setJoyState(e.clientX - centerX, e.clientY - centerY, maxR);
}

if (joyZone) {
  joyZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sfx.ensureContext();
    if (isPhoneLike() && !getFullscreenElement() && canUseFullscreen()) enterFullscreenAndLandscape();
    joyPointerId = e.pointerId;
    try { joyZone.setPointerCapture(e.pointerId); } catch {}
    joyKnob?.classList.add('dragging');
    handleJoyMove(e);
  });
  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    handleJoyMove(e);
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => {
    joyZone.addEventListener(ev, (e) => {
      if (e.pointerId !== joyPointerId) return;
      resetJoystick();
    });
  });
}

// Multi-Touch Safe Controls (supports simultaneous joystick + jump + attack + specials + block!)
const activeTouchPointers = new Map();
const touchControlsEl = $('touch-controls');
touchControlsEl?.addEventListener('contextmenu', (e) => e.preventDefault());

function applyTouchHold(act, val, record = null) {
  const p1 = engine.inputs.p1;
  if (act === 'left') p1.left = val;
  else if (act === 'right') p1.right = val;
  else if (act === 'jump') p1.up = val;
  else if (act === 'crouch') p1.down = val;
  else if (act === 'block') {
    if (val) {
      const f1 = engine.fighters[0];
      const backKey = f1 && f1.facing === -1 ? 'right' : 'left';
      if (record) record.backKey = backKey;
      p1[backKey] = true;
    } else if (record?.backKey) {
      p1[record.backKey] = false;
    }
  }
}

function releaseTouchPointer(e, btn) {
  const rec = activeTouchPointers.get(e.pointerId);
  if (!rec) return;
  activeTouchPointers.delete(e.pointerId);
  btn.classList.remove('pressed');
  // Only release directional hold if no other active pointer is holding the same action
  const stillHeld = Array.from(activeTouchPointers.values()).some((r) => r.act === rec.act);
  if (!stillHeld) applyTouchHold(rec.act, false, rec);
}

document.querySelectorAll('#touch-controls .t-btn').forEach((btn) => {
  const act = btn.dataset.action;
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sfx.ensureContext();
    if (isPhoneLike() && !getFullscreenElement() && canUseFullscreen()) enterFullscreenAndLandscape();
    try { btn.setPointerCapture(e.pointerId); } catch {}
    const rec = { act, backKey: null };
    activeTouchPointers.set(e.pointerId, rec);
    btn.classList.add('pressed');
    const p1 = engine.inputs.p1;
    applyTouchHold(act, true, rec);
    if (act === 'punch') p1.punchPressed = true;
    else if (act === 'kick') p1.kickPressed = true;
    else if (act === 'grab') p1.grabPressed = true;
    else if (act === 's1') p1.s1Pressed = true;
    else if (act === 's2') p1.s2Pressed = true;
    else if (act === 's3') p1.s3Pressed = true;
    else if (act === 'super') p1.superPressed = true;
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) =>
    btn.addEventListener(ev, (e) => releaseTouchPointer(e, btn))
  );
});

// React to rotation, viewport changes (address bar hide/show), and fullscreen transitions
window.addEventListener('resize', () => applyOrientationState(false));
window.addEventListener('orientationchange', () => setTimeout(() => applyOrientationState(true), 120));
window.visualViewport?.addEventListener('resize', scheduleResize);
document.addEventListener('fullscreenchange', () => { updateFullscreenUI(); scheduleResize(); });
document.addEventListener('webkitfullscreenchange', () => { updateFullscreenUI(); scheduleResize(); });
if (window.matchMedia) {
  const orientMQ = window.matchMedia('(orientation: landscape)');
  const onOrientChange = () => applyOrientationState(true);
  if (orientMQ.addEventListener) orientMQ.addEventListener('change', onOrientChange);
  else if (orientMQ.addListener) orientMQ.addListener(onOrientChange);
}

let prevTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  engine.update((now - prevTime) / 1000);
  prevTime = now;
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
applyOrientationState(false);
