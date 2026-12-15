/* Offroad Adventure — Motor-Sound-Synthese (Web Audio API)
 * Echtzeit-Motoren: Tonhöhe folgt der Drehzahl, Last (Gas) verändert Lautstärke & Klang.
 * Buggy  = brummiger Boxer-Motor (tieffrequent, sägezahnig, Auspuff-Raspeln)
 * Motorrad = hochdrehender Einzylinder (höher, knattert, Putter-LFO im Leerlauf)
 */
class EngineAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.ready = false;
    this.type = 'buggy';
    this._rpm = 0;
    this._throttle = 0;
  }

  // Muss von einer Nutzer-Eingabe (Klick/Touch) aufgerufen werden!
  start() {
    if (this.ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume();

    // Master
    this.master = ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(ctx.destination);

    // ---- Motorklang ----
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;

    this.lowpass = ctx.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.frequency.value = 800;
    this.lowpass.Q.value = 0.8;

    this.shaper = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {          // sanfte Sättigung -> "abgerundeter" Motorklang
      const x = i / 128 - 1;
      curve[i] = Math.tanh(2.2 * x);
    }
    this.shaper.curve = curve;

    // Oszillatoren
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';  // Grundton
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'square';    // Zündpulse
    this.sub  = ctx.createOscillator(); this.sub.type  = 'sine';      // Sub-Bass

    this.g1 = ctx.createGain(); this.g1.gain.value = 0.5;
    this.g2 = ctx.createGain(); this.g2.gain.value = 0.25;
    this.g3 = ctx.createGain(); this.g3.gain.value = 0.4;

    this.osc1.connect(this.g1).connect(this.shaper);
    this.osc2.connect(this.g2).connect(this.shaper);
    this.sub.connect(this.g3).connect(this.shaper);
    this.shaper.connect(this.lowpass).connect(this.engineGain).connect(this.master);

    // Putter-LFO (Motorrad-Knattern im Leerlauf)
    this.lfo = ctx.createOscillator(); this.lfo.type = 'triangle';
    this.lfoGain = ctx.createGain(); this.lfoGain.gain.value = 0;
    this.lfo.connect(this.lfoGain).connect(this.engineGain.gain);

    // ---- Auspuff-Rauschen ----
    this.noiseGain = ctx.createGain(); this.noiseGain.gain.value = 0;
    this.bandpass = ctx.createBiquadFilter();
    this.bandpass.type = 'bandpass';
    this.bandpass.frequency.value = 750;
    this.bandpass.Q.value = 0.9;
    this.noise = ctx.createBufferSource();
    const nBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = nBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noise.buffer = nBuf;
    this.noise.loop = true;
    this.noise.connect(this.bandpass).connect(this.noiseGain).connect(this.master);

    this.osc1.start(); this.osc2.start(); this.sub.start();
    this.lfo.start(); this.noise.start();
    this.ready = true;
  }

  setVehicle(type) {
    this.type = type;
  }

  // rpm 0..1, throttle 0..1 — jeden Frame aufrufen
  update(rpm, throttle) {
    if (!this.ready || !this.enabled) return;
    const t = this.ctx.currentTime;
    const bike = this.type === 'bike';
    this._rpm = rpm; this._throttle = throttle;

    // Grundfrequenz: Buggy tief & brummig, Bike höher & schneller drehend
    const base = bike ? 72 + rpm * 210 : 34 + rpm * 110;
    this.osc1.frequency.setTargetAtTime(base, t, 0.04);
    this.osc2.frequency.setTargetAtTime(bike ? base * 1.5 : base * 0.5, t, 0.04);
    this.sub.frequency.setTargetAtTime(base * 0.5, t, 0.05);

    // Zündimpulse (Square) gegenphasig: lastabhängiger "Klangkörper"
    this.g2.gain.setTargetAtTime(bike ? 0.12 + throttle * 0.2 : 0.18 + throttle * 0.22, t, 0.08);
    // Lowpass öffnet sich mit Drehzahl -> klingt "freier" beim Beschleunigen
    this.lowpass.frequency.setTargetAtTime(450 + rpm * (bike ? 3200 : 2200) + throttle * 500, t, 0.06);

    // Gesamtlautstärke: Leerlauf leise, Vollgas laut
    const load = 0.12 + throttle * 0.5 * (0.35 + 0.65 * rpm);
    this.engineGain.gain.setTargetAtTime(load * (bike ? 0.9 : 1.0), t, 0.07);

    // Putter: beim Bike im Leerlauf knattern, bei Drehzahl gleichmäßiger
    const putterRate = bike ? 16 + rpm * 55 : 9 + rpm * 20;
    this.lfo.frequency.setTargetAtTime(putterRate, t, 0.1);
    this.lfoGain.gain.setTargetAtTime((bike ? 0.5 : 0.25) * (1 - rpm * 0.8) * load, t, 0.1);

    // Auspuff-Rauschen: mit Gas & Drehzahl
    this.bandpass.frequency.setTargetAtTime(600 + rpm * 1400, t, 0.08);
    this.noiseGain.gain.setTargetAtTime(throttle * (bike ? 0.10 : 0.14) * (0.4 + rpm * 0.6), t, 0.09);
  }

  // Anlasser: kurzes orgelndes Hochziehen
  starter() {
    if (!this.ready || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1200;
    o.frequency.setValueAtTime(45, t);
    o.frequency.linearRampToValueAtTime(90, t + 0.45);
    o.frequency.linearRampToValueAtTime(70, t + 0.6);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.08);
    g.gain.setValueAtTime(0.35, t + 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
    o.connect(f).connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.7);
  }

  // Landung nach Sprung: dumpfer Schlag
  thud(strength) {
    if (!this.ready || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = Math.min(1, strength || 0.6);
    // Körper: tiefer Sinus-Impuls
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5 * s, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.25);
    // Fahrwerk: Rausch-Kick
    const src = ctx.createBufferSource();
    src.buffer = this.noise.buffer;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.3 * s, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    src.connect(f).connect(ng).connect(this.master);
    src.start(t); src.stop(t + 0.2);
  }

  // Kollision (Baum/Felsen): Crash-Geräusch
  crash() {
    if (!this.ready || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise.buffer;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass';
    f.frequency.setValueAtTime(2500, t);
    f.frequency.exponentialRampToValueAtTime(200, t + 0.3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + 0.4);
    this.thud(0.9);
  }

  // Sammel-Effekt (Checkpoint/Stern): fröhliches Ding
  ding(pitch) {
    if (!this.ready || !this.enabled) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const p = pitch || 880;
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(p, t);
    o.frequency.linearRampToValueAtTime(p * 1.5, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.32);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.ready) {
      if (this.enabled) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
      } else {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        this.noiseGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
    }
    return this.enabled;
  }
}

window.EngineAudio = EngineAudio;
