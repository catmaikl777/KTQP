/* KOSATKA — audio: WebAudio synthesized sfx + per-world ambient music */
const AudioMan = (() => {
  let ctx = null, master = null, limiter = null, sfxBus = null, musicBus = null;
  let sfxVol = 0.8, musicVol = 0.7;
  let musicTimer = null, musicStep = 0, musicWorld = -1, musicOn = false;
  let liveNodes = 0;
  const noiseCache = Object.create(null);

  const SCALES = {
    0: [220, 246.94, 293.66, 329.63, 392, 440],        // garden — A minor pentatonic-ish
    1: [174.61, 196, 220, 261.63, 293.66, 349.23],      // attic — darker
    2: [196, 233.08, 261.63, 311.13, 349.23, 392],      // clockwork — mechanical
    3: [146.83, 164.81, 196, 220, 261.63, 293.66],      // pale moon — low
    4: [164.81, 185, 220, 246.94, 293.66, 329.63, 440]  // last dream — ethereal
  };
  const TEMPOS = { 0: 900, 1: 780, 2: 560, 3: 1100, 4: 820 };

  function init() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      // soft limiter so overlapping sounds never clip into crackle
      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.knee.value = 18;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.18;
      limiter.connect(ctx.destination);
      master = ctx.createGain(); master.gain.value = 0.78; master.connect(limiter);
      sfxBus = ctx.createGain(); sfxBus.gain.value = sfxVol; sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = musicVol; musicBus.connect(master);
    } catch (e) { ctx = null; }
  }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  function release(nodes) {
    liveNodes = Math.max(0, liveNodes - 1);
    for (let i = 0; i < nodes.length; i++) {
      try { nodes[i].disconnect(); } catch (e) { /* ignore */ }
    }
  }

  function tone(freq, dur, type, gain, bus, glide) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    const now = ctx.currentTime;
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, now);
    if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, glide), now + dur);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain || 0.2), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(bus || sfxBus);
    liveNodes++;
    let done = false;
    const cleanup = () => { if (done) return; done = true; release([o, g]); };
    o.onended = cleanup;
    o.start(now); o.stop(now + dur + 0.03);
    setTimeout(cleanup, Math.ceil((dur + 0.12) * 1000));
  }

  function getNoiseBuffer(dur) {
    const key = Math.round(dur * 1000);
    if (noiseCache[key]) return noiseCache[key];
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    noiseCache[key] = buf;
    return buf;
  }

  function noise(dur, gain, filterFreq) {
    if (!ctx) return;
    const src = ctx.createBufferSource(); src.buffer = getNoiseBuffer(dur);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq || 1200;
    const g = ctx.createGain(); g.gain.value = gain || 0.15;
    src.connect(f); f.connect(g); g.connect(sfxBus);
    liveNodes++;
    let done = false;
    const cleanup = () => { if (done) return; done = true; release([src, f, g]); };
    src.onended = cleanup;
    src.start(0, 0, dur);
    setTimeout(cleanup, Math.ceil(dur * 1000) + 120);
  }

  const sfx = {
    step() { noise(0.06, 0.05, 1800); },
    jump() { tone(480, 0.16, 'sine', 0.18, sfxBus, 760); },
    doubleJump() { tone(620, 0.18, 'sine', 0.16, sfxBus, 980); },
    land() { noise(0.12, 0.12, 700); tone(110, 0.1, 'sine', 0.12, sfxBus, 70); },
    dash() { noise(0.18, 0.15, 2600); tone(900, 0.14, 'sawtooth', 0.07, sfxBus, 300); },
    wallSlide() { noise(0.08, 0.03, 900); },
    wallJump() { tone(400, 0.15, 'triangle', 0.15, sfxBus, 720); },
    death() { tone(320, 0.5, 'sawtooth', 0.15, sfxBus, 60); noise(0.3, 0.1, 500); },
    fish() {
      tone(660, 0.15, 'sine', 0.18); setTimeout(() => tone(880, 0.18, 'sine', 0.18), 110);
      setTimeout(() => tone(1320, 0.4, 'sine', 0.16), 230);
    },
    star() { tone(1100, 0.12, 'sine', 0.14); setTimeout(() => tone(1460, 0.18, 'sine', 0.12), 70); },
    break() { noise(0.22, 0.18, 900); tone(160, 0.15, 'triangle', 0.1, sfxBus, 60); },
    plate() { tone(300, 0.1, 'square', 0.08); tone(450, 0.1, 'square', 0.06); },
    echo() { tone(500, 0.5, 'sine', 0.12, sfxBus, 500); },
    shadow() { tone(240, 0.4, 'triangle', 0.12, sfxBus, 180); },
    click() { tone(700, 0.05, 'square', 0.05); },
    gate() { tone(180, 0.3, 'sawtooth', 0.08, sfxBus, 120); },
    gravity() { tone(120, 0.5, 'sine', 0.12, sfxBus, 300); }
  };

  function play(name) {
    init(); resume();
    if (!ctx) return;
    if (sfx[name]) sfx[name]();
  }

  function scheduleMusic() {
    if (!musicOn || !ctx) return;
    const scale = SCALES[musicWorld] || SCALES[0];
    const tempo = TEMPOS[musicWorld] || 900;
    const idx = (musicStep * 3 + (musicStep % 4)) % scale.length;
    const freq = scale[idx] * (musicStep % 8 === 5 ? 2 : 1);
    if (musicStep % 3 !== 2) {
      tone(freq, tempo / 1000 * 2.6, 'sine', 0.045, musicBus);
      tone(freq * 1.5, tempo / 1000 * 1.4, 'triangle', 0.015, musicBus);
    }
    if (musicStep % 4 === 0) tone(scale[0] / 2, tempo / 1000 * 3.5, 'sine', 0.05, musicBus);
    if (musicWorld === 2 && musicStep % 2 === 0) tone(1200 + (musicStep % 3) * 300, 0.04, 'square', 0.01, musicBus);
    musicStep++;
    musicTimer = setTimeout(scheduleMusic, tempo);
  }
  function startMusic(world) {
    init(); resume();
    if (musicWorld === world && musicOn) return;
    stopMusic();
    musicWorld = world; musicStep = 0; musicOn = true;
    scheduleMusic();
  }
  function stopMusic() {
    musicOn = false;
    if (musicTimer) { clearTimeout(musicTimer); musicTimer = null; }
  }
  function setVolumes(sfxV, musV) {
    sfxVol = sfxV; musicVol = musV;
    if (sfxBus) sfxBus.gain.value = sfxVol;
    if (musicBus) musicBus.gain.value = musicVol;
  }
  return {
    init, resume, play, startMusic, stopMusic, setVolumes,
    get debug() { return { nodes: liveNodes, state: ctx ? ctx.state : 'none' }; }
  };
})();