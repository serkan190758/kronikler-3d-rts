// ============================================================================
// audio.js — Harici Ses Dosyası Gerektirmeyen Web Audio API Ortaçağ Ses Motoru
// Kılıç çarpışması, ok vızıltısı, top gürlemesi, odun kesme, maden, teslimat, çan, Wololo!
// ============================================================================

export class SoundEngine {
    constructor() {
        this.ctx = null;
        this.muted = false;
        this._lastPlay = {};
    }

    _ensureCtx() {
        if (this.muted) return null;
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    _throttle(key, minMs = 90) {
        const now = performance.now();
        if (this._lastPlay[key] && now - this._lastPlay[key] < minMs) return false;
        this._lastPlay[key] = now;
        return true;
    }

    toggleMute() {
        this.muted = !this.muted;
        return this.muted;
    }

    playTone(freq, endFreq, duration, type = 'triangle', vol = 0.08) {
        const ctx = this._ensureCtx();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        const now = ctx.currentTime;
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + duration);
    }

    playNoise(duration, vol = 0.09, cutoff = 1200) {
        const ctx = this._ensureCtx();
        if (!ctx) return;
        const sr = ctx.sampleRate;
        const buf = ctx.createBuffer(1, Math.floor(sr * duration), sr);
        const data = buf.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = cutoff;
        const gain = ctx.createGain();
        gain.gain.value = vol;
        src.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        src.start();
    }

    playChop() { if (this._throttle('chop', 180)) { this.playTone(170, 65, 0.09, 'triangle', 0.07); this.playNoise(0.06, 0.06, 900); } }
    playMine() { if (this._throttle('mine', 180)) { this.playTone(1450, 920, 0.08, 'sine', 0.05); } }
    playDeposit() { if (this._throttle('dep', 120)) { this.playTone(520, 780, 0.11, 'sine', 0.06); } }
    playSword() { if (this._throttle('sword', 120)) { this.playTone(1100, 420, 0.11, 'sawtooth', 0.045); this.playNoise(0.07, 0.05, 2400); } }
    playArrow() { if (this._throttle('arrow', 100)) { this.playTone(720, 260, 0.08, 'triangle', 0.04); } }
    playMusket() { if (this._throttle('musket', 95)) { this.playTone(260, 55, 0.16, 'sawtooth', 0.11); this.playNoise(0.18, 0.12, 1800); } }
    playCannon() { if (this._throttle('cannon', 180)) { this.playTone(115, 32, 0.35, 'sine', 0.16); this.playNoise(0.32, 0.14, 480); } }
    playSplash() { if (this._throttle('splash', 160)) { this.playNoise(0.22, 0.07, 1400); } }
    playBuild() { if (this._throttle('build', 200)) { this.playTone(210, 95, 0.07, 'square', 0.035); } }
    playBell() { this.playTone(680, 660, 0.55, 'sine', 0.10); this.playTone(1020, 990, 0.45, 'triangle', 0.05); }
    playWololo() { this.playTone(390, 470, 0.25, 'sine', 0.08); setTimeout(() => this.playTone(470, 390, 0.28, 'sine', 0.08), 240); }
    playFanfare() {
        const notes = [330, 440, 554, 659];
        notes.forEach((f, idx) => setTimeout(() => this.playTone(f, f * 1.01, 0.28, 'triangle', 0.09), idx * 140));
    }
}
