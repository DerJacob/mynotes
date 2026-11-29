// =====================================================================
// Inselsiedler – Töne. Alles wird live mit der Web Audio API erzeugt (keine Sounddateien).
// =====================================================================
const RES_PITCH = { wood: 523.25, brick: 587.33, sheep: 659.25, wheat: 783.99, ore: 880 };

export function createAudio() {
  let ac = null, master = null, noiseBuf = null, on = true, vol = 0.6, lastSoft = 0;

  function ensure() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ac = new AC(); } catch (_) { return null; }
      master = ac.createGain(); master.gain.value = vol; master.connect(ac.destination);
      const len = Math.floor(ac.sampleRate * 1.5);
      noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === "suspended") ac.resume().catch(() => {});
    return ac;
  }

  /** Ton: Frequenz f, Dauer (s), Optionen */
  function tone(f, dur, o = {}) {
    const t = ac.currentTime + (o.delay || 0);
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type || "sine";
    osc.frequency.setValueAtTime(f, t);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + dur);
    const v = (o.vol == null ? 0.3 : o.vol);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.lp) { const flt = ac.createBiquadFilter(); flt.type = "lowpass"; flt.frequency.value = o.lp; osc.connect(flt); node = flt; }
    node.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }
  /** Rauschen mit Filter */
  function noise(dur, o = {}) {
    const t = ac.currentTime + (o.delay || 0);
    const src = ac.createBufferSource(), g = ac.createGain(), flt = ac.createBiquadFilter();
    src.buffer = noiseBuf;
    flt.type = o.filter || "bandpass";
    flt.frequency.setValueAtTime(o.f || 1500, t);
    if (o.sweep) flt.frequency.exponentialRampToValueAtTime(o.sweep, t + dur);
    flt.Q.value = o.q || 1;
    const v = o.vol == null ? 0.3 : o.vol;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }
  const knock = (delay = 0, f = 160) => { noise(0.07, { f: 700, q: 2, vol: 0.35, delay }); tone(f, 0.12, { slide: f * 0.6, vol: 0.35, delay }); };

  const S = {
    click() { tone(1200, 0.04, { vol: 0.08, type: "triangle" }); },
    roll() {
      let t = 0;
      for (let i = 0; i < 7; i++) { t += 0.035 + Math.random() * 0.05; noise(0.05, { f: 2200 + Math.random() * 1500, q: 3, vol: 0.22, delay: t }); }
      knock(t + 0.08, 220); knock(t + 0.16, 200);
    },
    gain(r) { const f = RES_PITCH[r] || 660; tone(f, 0.28, { vol: 0.22 }); tone(f * 2, 0.18, { vol: 0.06, type: "triangle" }); },
    soft() { const now = performance.now(); if (now - lastSoft < 70) return; lastSoft = now; tone(1320, 0.06, { vol: 0.05, type: "triangle" }); },
    road() { knock(0, 170); knock(0.1, 150); },
    ship() { noise(0.45, { filter: "lowpass", f: 1200, sweep: 300, vol: 0.25 }); tone(140, 0.3, { slide: 110, vol: 0.12, type: "triangle", delay: 0.08 }); },
    settlement() { knock(0, 150); tone(659, 0.3, { vol: 0.15, delay: 0.1 }); tone(988, 0.35, { vol: 0.1, delay: 0.16 }); },
    city() { knock(0, 130); [523, 659, 784].forEach((f, i) => tone(f, 0.45, { vol: 0.14, type: "triangle", delay: 0.08 + i * 0.07 })); },
    robber() { tone(95, 0.6, { slide: 45, vol: 0.45 }); noise(0.35, { filter: "lowpass", f: 400, vol: 0.25 }); },
    pirate() { tone(110, 0.5, { type: "triangle", slide: 70, vol: 0.3 }); noise(0.5, { filter: "lowpass", f: 900, sweep: 250, vol: 0.25 }); },
    steal() { noise(0.35, { f: 300, sweep: 3500, q: 2, vol: 0.28 }); },
    coins() { [2093, 2637, 3136].forEach((f, i) => tone(f, 0.12, { vol: 0.08, type: "triangle", delay: i * 0.06 })); },
    dev() { noise(0.08, { filter: "highpass", f: 3000, vol: 0.2 }); noise(0.1, { filter: "highpass", f: 2500, vol: 0.15, delay: 0.09 }); },
    knight() { tone(880, 0.35, { type: "square", vol: 0.07, lp: 3000 }); tone(1320, 0.3, { type: "square", vol: 0.05, lp: 3000 }); noise(0.15, { f: 4000, q: 4, vol: 0.18 }); },
    discard() { noise(0.12, { filter: "highpass", f: 2000, vol: 0.18 }); },
    seven() { tone(196, 0.7, { type: "sawtooth", vol: 0.08, lp: 900 }); tone(233, 0.7, { type: "sawtooth", vol: 0.07, lp: 900 }); },
    horn() { tone(392, 0.25, { type: "sawtooth", vol: 0.1, lp: 1500 }); tone(523, 0.45, { type: "sawtooth", vol: 0.11, lp: 1500, delay: 0.2 }); },
    island() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.3, { vol: 0.13, type: "triangle", delay: i * 0.09 })); },
    capture() { S.knight(); noise(0.3, { f: 500, sweep: 2500, q: 2, vol: 0.2, delay: 0.1 }); },
    turn() { tone(880, 0.6, { vol: 0.12 }); tone(1760, 0.4, { vol: 0.04, delay: 0.01 }); },
    offer() { tone(784, 0.18, { vol: 0.14 }); tone(1047, 0.3, { vol: 0.14, delay: 0.12 }); },
    error() { tone(150, 0.18, { type: "square", vol: 0.06, lp: 800 }); },
    tile() { noise(0.09, { filter: "lowpass", f: 900, vol: 0.4 }); tone(120, 0.14, { slide: 80, vol: 0.35 }); },
    rotate() { tone(1600, 0.03, { vol: 0.07, type: "triangle" }); noise(0.03, { f: 4000, q: 3, vol: 0.06 }); },
    meeple() { tone(420, 0.09, { slide: 620, vol: 0.18, type: "triangle" }); noise(0.05, { filter: "lowpass", f: 1500, vol: 0.15, delay: 0.05 }); },
    bell() { [988, 1319].forEach((f, i) => tone(f, 0.9, { vol: 0.12, delay: i * 0.02 })); tone(494, 1.1, { vol: 0.06 }); },
    draw() { noise(0.14, { filter: "bandpass", f: 2500, sweep: 900, q: 1.5, vol: 0.12 }); },
    magic() { [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone(f, 0.35, { vol: 0.07, type: "triangle", delay: i * 0.05 })); noise(0.4, { filter: "highpass", f: 6000, vol: 0.06 }); },
    whoosh() { noise(0.55, { filter: "bandpass", f: 400, sweep: 2600, q: 1.2, vol: 0.22 }); },
    oink() { tone(330, 0.12, { type: "square", slide: 220, vol: 0.06, lp: 900 }); tone(300, 0.14, { type: "square", slide: 200, vol: 0.06, lp: 900, delay: 0.16 }); },
    scroll() { noise(0.1, { filter: "bandpass", f: 1800, q: 1.5, vol: 0.16 }); noise(0.12, { filter: "bandpass", f: 1400, q: 1.5, vol: 0.14, delay: 0.12 }); tone(660, 0.25, { vol: 0.08, delay: 0.22, type: "triangle" }); },
    chug() { const now = performance.now(); if (now - lastSoft < 60) return; lastSoft = now; noise(0.06, { filter: "lowpass", f: 700, vol: 0.32 }); tone(105, 0.1, { slide: 70, vol: 0.3 }); noise(0.04, { f: 3200, q: 4, vol: 0.08, delay: 0.05 }); },
    whistle() {
      const vib = (f, d) => { tone(f, 0.75, { type: "sawtooth", vol: 0.06, lp: 2200, attack: 0.06, delay: d }); tone(f * 1.26, 0.75, { type: "sawtooth", vol: 0.045, lp: 2400, attack: 0.06, delay: d }); };
      vib(587, 0); vib(587, 0.85); noise(0.7, { filter: "bandpass", f: 2600, q: 0.8, vol: 0.06, attack: 0.05 }); noise(0.7, { filter: "bandpass", f: 2600, q: 0.8, vol: 0.06, attack: 0.05, delay: 0.85 });
    },
    rumble() { noise(1.1, { filter: "lowpass", f: 260, sweep: 120, vol: 0.5, attack: 0.15 }); tone(55, 1.0, { slide: 42, vol: 0.25, attack: 0.1 }); },
    shuffle() { for (let i = 0; i < 9; i++) noise(0.05, { filter: "bandpass", f: 2400 + Math.random() * 1200, q: 1.4, vol: 0.12, delay: i * 0.045 }); },
    ticket() { noise(0.12, { filter: "bandpass", f: 1600, q: 1.2, vol: 0.14 }); tone(740, 0.22, { vol: 0.08, type: "triangle", delay: 0.08 }); },
    // Monopoly
    hop() { const now = performance.now(); if (now - lastSoft < 60) return; lastSoft = now; tone(900 + Math.random() * 120, 0.05, { vol: 0.06, type: "triangle" }); noise(0.03, { filter: "lowpass", f: 1600, vol: 0.1 }); },
    cash() { noise(0.05, { filter: "highpass", f: 3500, vol: 0.12 }); [1568, 2093].forEach((f, i) => tone(f, 0.5, { vol: 0.1, type: "triangle", delay: 0.06 + i * 0.07 })); tone(3136, 0.35, { vol: 0.04, delay: 0.13 }); },
    gavel() { knock(0, 210); knock(0.18, 190); noise(0.12, { filter: "lowpass", f: 1100, vol: 0.3, delay: 0.18 }); },
    jail() { [0, 0.12].forEach(d => { tone(220, 0.35, { type: "square", vol: 0.05, lp: 1400, delay: d }); noise(0.08, { f: 3200, q: 6, vol: 0.2, delay: d }); }); tone(110, 0.5, { slide: 80, vol: 0.2, delay: 0.25 }); },
    build() { knock(0, 190); tone(1047, 0.25, { vol: 0.1, type: "triangle", delay: 0.09 }); },
    hotel() { knock(0, 150); knock(0.09, 140); [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.4, { vol: 0.11, type: "triangle", delay: 0.12 + i * 0.06 })); },
    // Denkspiele
    row() { noise(0.35, { filter: "bandpass", f: 900, sweep: 400, q: 0.8, vol: 0.14, attack: 0.08 }); tone(180, 0.12, { slide: 140, vol: 0.06, delay: 0.05 }); },
    splash() { noise(0.25, { filter: "highpass", f: 1800, vol: 0.16 }); noise(0.4, { filter: "lowpass", f: 900, vol: 0.12, delay: 0.03 }); },
    step() { const now = performance.now(); if (now - lastSoft < 90) return; lastSoft = now; noise(0.05, { filter: "lowpass", f: 500 + Math.random() * 300, vol: 0.18 }); tone(140, 0.05, { vol: 0.05 }); },
    pour() { noise(0.7, { filter: "bandpass", f: 1400, sweep: 2600, q: 1.6, vol: 0.12, attack: 0.06 }); for (let k = 0; k < 5; k++) tone(700 + Math.random() * 900, 0.05, { vol: 0.025, type: "sine", delay: 0.08 + k * 0.11 }); },
    chomp() { knock(0, 120); knock(0.14, 110); tone(220, 0.35, { slide: 90, type: "sawtooth", vol: 0.08, lp: 900, delay: 0.25 }); },
    pop() { tone(620, 0.08, { slide: 900, vol: 0.09, type: "triangle" }); },
    lampOut() { tone(330, 0.5, { slide: 80, type: "triangle", vol: 0.12 }); noise(0.2, { f: 3000, q: 3, vol: 0.06 }); },
    broke() { [392, 349, 311, 262].forEach((f, i) => tone(f, 0.32, { type: "sawtooth", vol: 0.07, lp: 1200, delay: i * 0.17 })); tone(80, 0.9, { slide: 50, vol: 0.25, delay: 0.6 }); },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { type: "triangle", vol: 0.16, delay: i * 0.13 }));
      [523, 659, 784, 1047].forEach(f => tone(f, 1.1, { type: "triangle", vol: 0.1, delay: 0.6 }));
    }
  };

  return {
    play(name, arg) {
      if (!on || document.hidden) return;
      if (!ensure() || !S[name]) return;
      try { S[name](arg); } catch (_) {}
    },
    unlock() { if (on) ensure(); },
    set(o) {
      if (o.on != null) on = !!o.on;
      if (o.vol != null) { vol = Math.max(0, Math.min(1, o.vol)); if (master) master.gain.value = vol; }
    },
    close() { if (ac) { try { ac.close(); } catch (_) {} ac = null; } }
  };
}
