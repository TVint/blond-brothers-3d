/**
 * Micro Sound Design Engine (Pure Web Audio API, zero external files)
 * Audio is OFF by default until explicitly enabled by the user.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.noiseNode = null;
    this.whooshFilter = null;
    this.whooshGain = null;
    this.masterGain = null;
  }

  _initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Continuous subtle air-whoosh bed (modulated by carousel scroll velocity)
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      // Soft pink-ish filtered noise
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.8;
    }

    this.noiseNode = this.ctx.createBufferSource();
    this.noiseNode.buffer = noiseBuffer;
    this.noiseNode.loop = true;

    this.whooshFilter = this.ctx.createBiquadFilter();
    this.whooshFilter.type = 'bandpass';
    this.whooshFilter.frequency.value = 340;
    this.whooshFilter.Q.value = 1.6;

    this.whooshGain = this.ctx.createGain();
    this.whooshGain.gain.value = 0.0;

    this.noiseNode.connect(this.whooshFilter);
    this.whooshFilter.connect(this.whooshGain);
    this.whooshGain.connect(this.masterGain);
    this.noiseNode.start();
  }

  toggle() {
    this._initContext();
    if (!this.ctx) return false;

    this.enabled = !this.enabled;
    if (this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.65 : 0.0, now, 0.08);
    return this.enabled;
  }

  updateScrollWhoosh(angularVelocity) {
    if (!this.enabled || !this.ctx || !this.whooshGain) return;
    const speed = Math.min(1, Math.abs(angularVelocity) * 6.5);
    const now = this.ctx.currentTime;
    const targetGain = speed > 0.015 ? speed * 0.14 : 0.0;
    const targetFreq = 260 + speed * 720;

    this.whooshGain.gain.setTargetAtTime(targetGain, now, 0.07);
    this.whooshFilter.frequency.setTargetAtTime(targetFreq, now, 0.07);
  }

  /**
   * Subtle crystalline glass clink + delicate cold freshness "psst"
   */
  playBottleSelect() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 1. Crystalline glass clink (two delicate harmonic partials)
    const freqs = [2680, 4210];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, now + 0.35);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.09 : 0.045, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (idx === 0 ? 0.38 : 0.24));

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.42);
    });

    // 2. Delicate cold freshness "psst" (highpass filtered short air burst)
    const dur = 0.22;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      ch[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, now + 0.03);
    hp.frequency.exponentialRampToValueAtTime(7500, now + 0.24);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, now + 0.03);
    env.gain.linearRampToValueAtTime(0.055, now + 0.055);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    src.connect(hp);
    hp.connect(env);
    env.connect(this.masterGain);
    src.start(now + 0.03);
    src.stop(now + 0.26);
  }

  /**
   * Soft low resonant return click
   */
  playReturn() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.18);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }
}

export const soundEngine = new SoundEngine();
