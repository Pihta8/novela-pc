/* audio.js — звук для «Первого запуска». Без аудиофайлов: всё синтезируется Web Audio API.
   Подключать в index.html ПЕРЕД scene.js. Интерфейс: window.Sound. */
(() => {
'use strict';
const AC = window.AudioContext || window.webkitAudioContext;
const MUSIC = .45, SFX = 1;                 // уровни музыки и эффектов — крутить здесь
const KEY = 'first-launch-sound';
const prefs = {muted: false, volume: .7};
try { Object.assign(prefs, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch {}
if (!(prefs.volume >= 0 && prefs.volume <= 1)) prefs.volume = .7;
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} };
const level = () => prefs.muted ? 0 : prefs.volume ** 2;
const mtof = m => 440 * 2 ** ((m - 69) / 12);
const pick = a => a[Math.random() * a.length | 0];
let ctx, master, music, sfx, echo, noise, track, voiceBus, wanted = 'street';

function init() {
  if (ctx || !AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  master = ctx.createGain(); master.gain.value = level();
  master.connect(comp); comp.connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = MUSIC; music.connect(master);
  sfx = ctx.createGain(); sfx.gain.value = SFX; sfx.connect(master);
  echo = ctx.createGain();                  // общее эхо для музыки
  const dl = ctx.createDelay(1), lp = ctx.createBiquadFilter(), fb = ctx.createGain();
  dl.delayTime.value = .375; lp.frequency.value = 2200; fb.gain.value = .35;
  echo.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(music);
  noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

/* ---------- кирпичики ---------- */
function note(o, t, f, d, p = {}) {         // одна нота
  const {type = 'sine', vol = .2, a = .005, r = .1, detune = 0, slide = 0, sus = 0, lp = 0} = p;
  const osc = ctx.createOscillator(), g = ctx.createGain(), hold = Math.max(d, a + .001), end = t + hold + r;
  osc.type = type; osc.detune.value = detune; osc.frequency.setValueAtTime(f, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + hold);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + a);
  if (sus) g.gain.setValueAtTime(vol, t + hold);
  g.gain.exponentialRampToValueAtTime(.0001, end);
  osc.connect(g);
  let out = g;
  if (lp) { out = ctx.createBiquadFilter(); out.frequency.value = lp; g.connect(out); }
  out.connect(o); osc.start(t); osc.stop(end + .05);
}
function burst(o, t, d, p = {}) {           // короткий шум: щелчки, хэты, снейр
  const {vol = .2, type = 'highpass', freq = 4000, q = .7, slide = 0} = p;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
  if (slide) f.frequency.exponentialRampToValueAtTime(slide, t + d);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.004, d / 2));
  g.gain.exponentialRampToValueAtTime(.0001, t + d);
  s.connect(f); f.connect(g); g.connect(o); s.start(t, Math.random() * 3); s.stop(t + d + .05);
}
function loop(o, p = {}) {                  // бесконечный фон (улица, гул, шипение); вернёт stop()
  const {type = 'lowpass', freq = 300, q = .7, vol = .05, lfo} = p;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); let l;
  s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(o);
  if (lfo) { l = ctx.createOscillator(); const k = ctx.createGain(); l.frequency.value = lfo[0]; k.gain.value = lfo[1]; l.connect(k); k.connect(g.gain); l.start(); }
  s.start(0, Math.random() * 3);
  return () => { try { s.stop(); l?.stop(); } catch {} };
}

/* ---------- инструменты ---------- */
const inst = {
  keys(o, t, m, d, v = .1) { const f = mtof(m);
    note(o, t, f, d, {vol: v, r: .5}); note(o, t, f * 2, d / 2, {vol: v * .3, r: .2});
    note(o, t, f, d, {type: 'triangle', vol: v * .3, detune: -7, r: .4}); },
  pad(o, t, ms, d, v = .035) { for (const m of ms) for (const dt of [-7, 7])
    note(o, t, mtof(m), d, {type: 'sawtooth', vol: v, a: 1.2, r: 1.5, sus: 1, lp: 800, detune: dt}); },
  pluck(o, t, m, v = .07) { note(o, t, mtof(m), .5, {type: 'triangle', vol: v, a: .003, r: .3, lp: 2600}); },
  bass(o, t, m, d, v = .2) { note(o, t, mtof(m), d, {vol: v, sus: 1, r: .15}); },
  kick(o, t, v = 1) { note(o, t, 130, .2, {vol: .55 * v, a: .002, r: .05, slide: 42}); },
  snare(o, t) { burst(o, t, .14, {type: 'bandpass', freq: 1700, q: .8, vol: .25}); note(o, t, 190, .08, {type: 'triangle', vol: .1}); },
  hat(o, t, v = 1, open) { burst(o, t, open ? .12 : .035, {freq: 7500, vol: .08 * v}); },
  chirp(o, t) { const f = 3200 + Math.random() * 1500;
    for (let i = 0; i < 3; i++) note(o, t + i * .09, f, .06, {vol: .014, a: .005, r: .02, slide: f * 1.3}); }
};

/* ---------- музыка: по одной дорожке на локацию ---------- */
const tracks = {
  street: {bpm: 72, echo: .4, fade: 3,      // улица: воздушные аккорды, шум города, птицы
    chords: [{b: 41, p: [53,57,60,64]}, {b: 40, p: [52,55,59,62]}, {b: 38, p: [50,57,60,64]}, {b: 48, p: [55,59,60,64]}],
    setup(bus, stop) {
      stop(loop(bus, {freq: 260, vol: .05, lfo: [.07, .02]}));
      stop(loop(bus, {type: 'bandpass', freq: 3200, q: .6, vol: .008, lfo: [.13, .006]}));
    },
    step({bus, t, s, c, d}) {
      if (!s) { inst.pad(bus, t, c.p, d * 16); inst.bass(bus, t, c.b, d * 14, .09); }
      const k = [0,3,6,8,11,14].indexOf(s);
      if (k >= 0 && Math.random() < .8) inst.pluck(bus, t, c.p[[0,2,1,3,2,1][k]] + 12);
      if (Math.random() < .035) inst.chirp(bus, t);
    }},
  shop: {bpm: 78, swing: .2, echo: .3, fade: 2.5,   // магазин: лоу-фай бит, электропиано
    chords: [{b: 38, p: [53,57,60,64]}, {b: 43, p: [59,62,64,65]}, {b: 48, p: [55,59,62,64]}, {b: 45, p: [55,59,60,64]}],
    setup(bus, stop) {
      stop(loop(bus, {type: 'bandpass', freq: 5000, q: .4, vol: .006}));
      stop(loop(bus, {freq: 140, vol: .02}));
    },
    step({bus, drums, t, s, c, d, mem}) {
      if (!s || (s === 10 && Math.random() < .7)) c.p.forEach((m, i) => inst.keys(bus, t + i * .012, m, d * (s ? 3 : 6), s ? .05 : .07));
      if (!s) inst.bass(bus, t, c.b, d * 7);
      if (s === 10 && Math.random() < .6) inst.bass(bus, t, c.b + 7, d * 3, .14);
      if (!s || s === 10 || (s === 7 && Math.random() < .3)) inst.kick(drums, t, s ? .8 : 1);
      if (s === 4 || s === 12) inst.snare(drums, t);
      if (s % 2 === 0) inst.hat(drums, t, s % 4 ? .5 : 1);
      if (s === 14 && Math.random() < .4) inst.hat(drums, t, 1, true);
      if (s % 2 === 0 && Math.random() < .28) {
        mem.i = Math.min(7, Math.max(0, (mem.i ?? 3) + pick([-2,-1,-1,1,1,2])));
        inst.keys(bus, t, [74,76,77,79,81,83,84,86][mem.i], d * 3, .045);
      }
      if (Math.random() < .12) burst(bus, t, .008, {freq: 2500, vol: .05});   // треск винила
    }},
  end: {bpm: 64, echo: .4, fade: 3,         // финал у верстака: арпеджио и гул вентиляторов
    chords: [{b: 48, p: [55,59,64,67]}, {b: 45, p: [57,60,64,67]}, {b: 41, p: [53,57,60,64]}, {b: 43, p: [59,62,64,69]}],
    setup(bus, stop) {
      stop(loop(bus, {type: 'bandpass', freq: 400, q: 1.5, vol: .03}));
      stop(loop(bus, {freq: 100, vol: .03}));
    },
    step({bus, t, s, c, d}) {
      if (!s) { inst.pad(bus, t, c.p, d * 16, .04); inst.bass(bus, t, c.b, d * 14, .12); }
      if (s % 2 === 0 && Math.random() < .85) inst.keys(bus, t, c.p[s / 2 % 4] + 12, d * 4, .05);
    }}
};
function run(name) {
  const def = tracks[name];
  const bus = ctx.createGain(), drums = ctx.createBiquadFilter(), send = ctx.createGain(), stops = [], mem = {};
  const now = ctx.currentTime, d = 60 / def.bpm / 4;
  drums.type = 'lowpass'; drums.frequency.value = 5200; drums.connect(bus);
  send.gain.value = def.echo; bus.connect(send); send.connect(echo); bus.connect(music);
  bus.gain.setValueAtTime(.0001, now); bus.gain.linearRampToValueAtTime(1, now + def.fade);
  def.setup(bus, f => stops.push(f));
  let next = now + .1, n = 0;
  const timer = setInterval(() => {         // планировщик: расставляем ноты на 0.2 с вперёд
    if (next < ctx.currentTime - .5) next = ctx.currentTime + .05;
    while (next < ctx.currentTime + .2) {
      const s = n & 15;
      def.step({bus, drums, t: next + (s & 1 ? d * (def.swing || 0) : 0), s, d, mem, c: def.chords[(n >> 4) % def.chords.length]});
      next += d; n++;
    }
  }, 40);
  return {name, stop(fade = 2) {
    clearInterval(timer);
    const t = ctx.currentTime;
    bus.gain.cancelScheduledValues(t); bus.gain.setValueAtTime(Math.max(bus.gain.value, .0001), t);
    bus.gain.linearRampToValueAtTime(.0001, t + fade);
    setTimeout(() => { stops.forEach(f => f()); bus.disconnect(); send.disconnect(); }, fade * 1000 + 300);
  }};
}
function apply() {                          // включить дорожку под текущую локацию
  if (!ctx || prefs.muted) return;
  const name = {street: 'street', shop: 'shop', bench: 'end'}[wanted];
  if (track?.name === name) return;
  track?.stop(2); track = run(name);
}

/* ---------- эффекты ---------- */
const beep = (t, f, d, v = .1) => note(sfx, t, f, d, {type: 'square', vol: v, a: .002, r: .02, sus: 1, lp: 3000});
const bell = (t, f, v) => [[1, 1], [2.76, .5], [5.4, .25]].forEach(([k, a]) => note(sfx, t, f * k, 1.1, {vol: v * a, a: .002, r: .4}));
const fx = {
  start(t) { [72,76,79,84].forEach((m, i) => note(sfx, t + i * .07, mtof(m), .25, {type: 'triangle', vol: .16, r: .25, lp: 4000}));
    burst(sfx, t, .25, {type: 'bandpass', freq: 300, slide: 2400, q: 1.2, vol: .1}); },
  next(t) { note(sfx, t, 720, .05, {type: 'triangle', vol: .12, slide: 560, lp: 3500, r: .03}); },
  select(t) { note(sfx, t, 880, .06, {vol: .12, r: .04}); note(sfx, t + .04, 1320, .06, {vol: .07, r: .04}); },
  confirm(t) { [72,76,79].forEach((m, i) => note(sfx, t + i * .055, mtof(m), .12, {vol: .14, r: .2})); },
  add(t) { burst(sfx, t, .03, {type: 'bandpass', freq: 2600, q: 2, vol: .25});      // щелчок детали в слоте + «дзынь»
    note(sfx, t + .03, mtof(83), .12, {type: 'triangle', vol: .16, r: .18, lp: 5000});
    note(sfx, t + .1, mtof(88), .18, {type: 'triangle', vol: .16, r: .3, lp: 5000}); },
  warn(t) { [0, .2].forEach(o => note(sfx, t + o, 170, .16, {type: 'sawtooth', vol: .14, slide: 120, lp: 800, r: .05})); },
  over(t) { note(sfx, t, mtof(72), .14, {type: 'triangle', vol: .16, r: .15}); note(sfx, t + .13, mtof(65), .25, {type: 'triangle', vol: .16, r: .3}); },
  back(t) { note(sfx, t, 520, .07, {type: 'triangle', vol: .11, slide: 380, lp: 3000, r: .04}); },
  click(t) { burst(sfx, t, .02, {type: 'bandpass', freq: 3000, q: 1.5, vol: .18}); },
  door(t) { burst(sfx, t, .18, {type: 'lowpass', freq: 700, q: .5, vol: .18}); bell(t + .05, 2093, .1); bell(t + .38, 1568, .09); }
};
const jingle = {                            // финалы: писк БИОС-а «POST» + мелодия по результату
  perfect(t) { beep(t, 1000, .12);
    burst(sfx, t + .2, 1, {type: 'bandpass', freq: 200, slide: 1100, q: 1, vol: .07});
    [60,64,67,71,74,79].forEach((m, i) => note(sfx, t + .7 + i * .1, mtof(m), .5, {type: 'triangle', vol: .14, r: .9, lp: 5000}));
    inst.pad(sfx, t + 1.2, [60,67,72,76], 3.5, .05); },
  compromise(t) { beep(t, 1000, .12); [65,69,72].forEach((m, i) => note(sfx, t + .5 + i * .12, mtof(m), .4, {type: 'triangle', vol: .13, r: .6, lp: 4000})); },
  over: t => fx.over(t),
  fault(t) { beep(t, 440, .45); beep(t + .6, 440, .12); beep(t + .85, 440, .12); }
};

/* ---------- публичный интерфейс ---------- */
const VOICES = {'Мира': [520, 'triangle'], 'Артём': [250, 'square'], 'Ты': [340, 'triangle']};
const api = window.Sound = {
  play(name) { if (ctx && !prefs.muted && fx[name]) fx[name](ctx.currentTime + .005); },
  location(loc) {                           // 'street' | 'shop' | 'bench'
    const prev = wanted; wanted = loc;
    if (prev === 'street' && loc === 'shop') api.play('door');
    apply();
  },
  voice(who, text) {                        // «бормотание» персонажа: по писку на слово, рассказчик молчит
    if (voiceBus) { voiceBus.gain.setTargetAtTime(0, ctx.currentTime, .02); voiceBus = null; }
    const v = VOICES[who];
    if (!ctx || prefs.muted || !v) return;
    const bus = voiceBus = ctx.createGain(); bus.connect(sfx);
    const n = Math.min(16, Math.max(4, Math.round(text.split(/\s+/).length * .7)));
    let t = ctx.currentTime + .06;
    for (let i = 0; i < n; i++, t += .065 + Math.random() * .04) {
      const f = v[0] * 2 ** (pick([-3, -1, 0, 2, 4]) / 12);
      note(bus, t, f, .05, {type: v[1], vol: v[1] === 'square' ? .035 : .06, a: .003, r: .03, lp: 1800, slide: f * 1.06});
    }
  },
  ending(kind) {
    if (!ctx || prefs.muted) return;
    const n = ctx.currentTime;              // на время джингла приглушаем музыку
    music.gain.cancelScheduledValues(n);
    music.gain.setTargetAtTime(MUSIC * .25, n, .05); music.gain.setTargetAtTime(MUSIC, n + 3.5, .5);
    (jingle[kind] || jingle.perfect)(n + .2);
  }
};

/* ---------- кнопка звука, запуск, пауза ---------- */
const btn = document.getElementById('sound'), vol = document.getElementById('volume');
function sync() {
  if (btn) { btn.dataset.muted = prefs.muted; btn.setAttribute('aria-label', prefs.muted ? 'Включить звук' : 'Выключить звук'); }
  if (vol) vol.value = Math.round(prefs.volume * 100);
}
function setMuted(m) {
  prefs.muted = m; save(); sync();
  if (!ctx) return;
  const n = ctx.currentTime;
  master.gain.cancelScheduledValues(n); master.gain.setTargetAtTime(level(), n, .05);
  if (m) { track?.stop(.25); track = null; setTimeout(() => prefs.muted && ctx.suspend(), 500); }
  else { ctx.resume(); apply(); }
}
sync();
btn?.addEventListener('click', () => setMuted(!prefs.muted));
vol?.addEventListener('input', () => { prefs.volume = vol.value / 100; save(); if (ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, .03); });
vol?.addEventListener('change', () => api.play('select'));
addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey) setMuted(!prefs.muted); });
document.addEventListener('click', e => { if (e.target.closest?.('#cart summary, .choice-card a')) api.play('click'); });
// браузеры не дают звучать до первого действия пользователя — запускаемся на нём
const unlock = () => { init(); if (!ctx || prefs.muted) return; if (ctx.state !== 'running') ctx.resume(); apply(); };
['pointerup', 'click', 'keydown'].forEach(e => addEventListener(e, unlock, true));
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else if (!prefs.muted) ctx.resume();
});
})();
