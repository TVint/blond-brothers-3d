/**
 * Micro Sound Design & Soft Ambient Electronic Music Engine
 * Pure Web Audio API (zero external audio files).
 * Audio is ON by default and unlocks cleanly on first user gesture.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.started = false;

    this.masterGain = null;
    this.musicBus = null;
    this.sfxBus = null;

    this.noiseNode = null;
    this.whooshFilter = null;
    this.whooshGain = null;

    this.schedulerTimer = null;
    this.stepIndex = 0;
    this.nextStepTime = 0;

    // 4-bar chill electronic progression (Em9 -> Cmaj9 -> Am9 -> D6/9)
    this.chords = [
      { bass: 82.41, pad: [164.81, 196.0, 246.94, 293.66, 369.99], arp: [329.63, 392.0, 493.88, 587.33, 739.99] },
      { bass: 65.41, pad: [130.81, 164.81, 196.0, 246.94, 293.66], arp: [261.63, 329.63, 392.0, 493.88, 587.33] },
      { bass: 110.0, pad: [110.0, 164.81, 196.0, 246.94, 329.63], arp: [220.0, 293.66, 329.63, 493.88, 659.25] },
      { bass: 73.42, pad: [146.83, 185.0, 220.0, 246.94, 329.63], arp: [293.66, 369.99, 440.0, 493.88, 659.25] },
    ];
  }

  _initContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Music bus with gentle warm lowpass + stereo delay
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = 0.55;

    const delay = this.ctx.createDelay(1.0);
    delay.delayTime.value = 0.34;
    const delayFeedback = this.ctx.createGain();
    delayFeedback.gain.value = 0.32;
    const delayFilter = this.ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1800;

    this.musicBus.connect(this.masterGain);
    this.musicBus.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delay);
    delayFilter.connect(this.masterGain);

    // SFX bus
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = 0.85;
    this.sfxBus.connect(this.masterGain);

    // Continuous subtle air-whoosh bed (modulated by carousel scroll velocity)
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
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
    this.whooshGain.connect(this.sfxBus);
    this.noiseNode.start();
  }

  /**
   * Call on first user interaction to unlock Web Audio if enabled by default.
   */
  ensureStarted() {
    if (!this.enabled) return;
    this._initContext();
    if (!this.ctx) return;

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.started) {
      this.started = true;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.65, now, 0.75);
      this._startMusicSequencer();
    }
  }

  _startMusicSequencer() {
    if (this.schedulerTimer || !this.ctx) return;
    const stepDuration = 60 / 92 / 2; // 92 BPM, 8th-note steps (~0.326s)
    this.nextStepTime = this.ctx.currentTime + 0.08;

    const schedule = () => {
      if (!this.ctx || !this.enabled) return;
      while (this.nextStepTime < this.ctx.currentTime + 0.25) {
        this._scheduleStep(this.stepIndex, this.nextStepTime, stepDuration);
        this.nextStepTime += stepDuration;
        this.stepIndex = (this.stepIndex + 1) % 64; // 4 bars of 16 8th-notes
      }
    };

    this.schedulerTimer = setInterval(schedule, 80);
  }

  _scheduleStep(step, time, stepDur) {
    const bar = Math.floor(step / 16); // 0..3
    const stepInBar = step % 16;
    const chord = this.chords[bar];

    // 1. Warm ambient pad on the start of each bar
    if (stepInBar === 0) {
      const padDur = stepDur * 16;
      chord.pad.forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, time);
        // Very subtle analog detune
        osc.detune.setValueAtTime((idx - 2) * 3.5, time);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, time);
        filter.frequency.linearRampToValueAtTime(980, time + padDur * 0.45);
        filter.frequency.linearRampToValueAtTime(420, time + padDur);

        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.linearRampToValueAtTime(0.026, time + 1.1);
        gain.gain.setValueAtTime(0.022, time + padDur - 1.2);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + padDur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicBus);

        osc.start(time);
        osc.stop(time + padDur + 0.05);
      });
    }

    // 2. Soft sub-bass pulse on beats 0 and 6 (chill downtempo groove)
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
      const bassDur = stepDur * (stepInBar === 0 ? 5.5 : 3.5);
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(chord.bass, time);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(190, time);

      const peak = stepInBar === 0 ? 0.11 : 0.065;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peak, time + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + bassDur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);

      osc.start(time);
      osc.stop(time + bassDur + 0.04);
    }

    // 3. Delicate electronic pluck arpeggio (sparse & dreamy)
    const arpPattern = [0, -1, 2, 4, -1, 3, 1, -1, 2, -1, 4, 3, -1, 1, 2, -1];
    const arpNoteIdx = arpPattern[stepInBar];
    if (arpNoteIdx !== -1) {
      const freq = chord.arp[arpNoteIdx % chord.arp.length];
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, time);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, time);
      filter.frequency.exponentialRampToValueAtTime(520, time + 0.45);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.032, time + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.55);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicBus);

      osc.start(time);
      osc.stop(time + 0.58);
    }

    // 4. Feather-light soft electronic tick on off-beats
    if (stepInBar % 4 === 2) {
      const dur = 0.045;
      const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;

      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(6400, time);
      bp.Q.setValueAtTime(2.5, time);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.012, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.musicBus);

      src.start(time);
      src.stop(time + dur + 0.01);
    }
  }

  toggle() {
    this._initContext();
    if (!this.ctx) return false;

    this.enabled = !this.enabled;
    if (this.enabled) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (!this.started) {
        this.started = true;
      }
      this._startMusicSequencer();
      this.nextStepTime = this.ctx.currentTime + 0.05;
    } else if (this.schedulerTimer) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(this.enabled ? 0.65 : 0.0, now, 0.14);
    return this.enabled;
  }

  updateScrollWhoosh(angularVelocity) {
    if (!this.enabled || !this.ctx || !this.whooshGain) return;
    const speed = Math.min(1, Math.abs(angularVelocity) * 6.5);
    const now = this.ctx.currentTime;
    const targetGain = speed > 0.015 ? speed * 0.12 : 0.0;
    const targetFreq = 260 + speed * 720;

    this.whooshGain.gain.setTargetAtTime(targetGain, now, 0.07);
    this.whooshFilter.frequency.setTargetAtTime(targetFreq, now, 0.07);
  }

  /**
   * Subtle crystalline glass clink on bottle select
   */
  playBottleSelect() {
    this.ensureStarted();
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    const freqs = [2680, 4210];
    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.992, now + 0.35);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(idx === 0 ? 0.075 : 0.038, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (idx === 0 ? 0.38 : 0.24));

      osc.connect(gain);
      gain.connect(this.sfxBus);
      osc.start(now);
      osc.stop(now + 0.42);
    });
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
    gain.gain.linearRampToValueAtTime(0.055, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.22);
  }
}

export const soundEngine = new SoundEngine();
