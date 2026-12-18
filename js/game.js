/* KOSATKA — game: loop, level runtime, mechanics, camera */
const Game = (() => {
  const T = 32;
  const FIXED = 1 / 60;
  let canvas, ctx, cb = {};

  let W = 0, H = 0, dpr = 1;
  let state = 'menu'; // menu | play | dying | dead | win | paused
  let rt = null, player = null, levelIdx = 0;
  let globalT = 0, levelTime = 0;
  let acc = 0, lastTs = 0;
  let deathT = 0, winT = 0, victoryDone = false;
  let shadowClone = null;
  let echoCd = 0;
  let starCount = 0;
  let cam = { x: 0, y: 0, zoom: 2, viewW: 600, viewH: 400, shake: 0, sx: 0, sy: 0 };
  let lastHudKey = '';

  /* ---------------- level runtime builder ---------------- */
  function buildRuntime(def) {
    const r = {
      def, world: def.world, wTiles: def.w, hTiles: def.h,
      wPx: def.w * T, hPx: def.h * T, solids: [],
      plats: def.plats.map(p => ({ x: p.x * T, y: p.y * T, w: p.w * T, h: p.h * T, type: p.type })),
      movers: def.movers.map(m => {
        const o = { x: m.x * T, y: m.y * T, w: m.w * T, h: m.h * T, type: m.type || 'metal',
          ox: m.x * T, oy: m.y * T, dx: m.dx * T, dy: m.dy * T, speed: m.speed, phase: m.phase || 0,
          curX: m.x * T, curY: m.y * T, dxFrame: 0, dyFrame: 0 };
        return o;
      }),
      crumbles: def.crumbles.map(c => ({ x: c.x * T, y: c.y * T, w: c.w * T, h: c.h * T, type: 'crumb',
        delay: c.delay || 0.55, state: 'idle', t: 0, respawn: 0 })),
      falls: def.falls.map(f => ({ x: f.x * T, y: f.y * T, w: f.w * T, h: f.h * T, type: 'wood',
        state: 'idle', t: 0, respawn: 0, vy: 0, baseY: f.y * T })),
      spikes: def.spikes.map(s => ({ x: s.x * T, y: s.y * T, w: s.w * T, h: s.h * T, dir: s.dir || 'up' })),
      moons: def.moons.map(m => ({ x: m.x * T, y: m.y * T, w: m.w * T, h: m.h * T, lit: false })),
      lights: def.lights.map(l => ({ x: l.x * T, y: l.y * T, r: l.r * T, on: l.on !== false })),
      switches: def.switches.map(s => ({ x: s.x * T, y: s.y * T, light: s.light, cd: 0 })),
      plates: def.plates.map(p => ({ x: p.x * T, y: p.y * T, w: p.w * T, h: p.h * T, gate: p.gate, pressed: false })),
      gates: def.gates.map(g => ({ x: g.x * T, y: g.y * T, w: g.w * T, h: g.h * T, open: false })),
      echoPads: def.echoPads.map(e => ({ x: e.x * T, y: e.y * T, r: e.r * T, gate: e.gate, pulse: 0, cd: 0 })),
      echoGates: def.echoGates.map(g => ({ x: g.x * T, y: g.y * T, w: g.w * T, h: g.h * T, timer: 0, open: false })),
      gravZones: def.gravZones.map(z => ({ x: z.x * T, y: z.y * T, w: z.w * T, h: z.h * T, dir: z.dir })),
      sticky: def.sticky.map(s => ({ x: s.x * T, y: s.y * T, w: s.w * T, h: s.h * T })),
      fragiles: def.fragiles.map(f => ({ x: f.x * T, y: f.y * T, w: f.w * T, h: f.h * T,
        state: 'idle', t: 0, respawn: 0 })),
      stars: def.stars.map(s => ({ x: (s[0] + 0.5) * T, y: (s[1] + 0.5) * T, got: false })),
      secret: def.secret ? { x: (def.secret[0] + 0.5) * T, y: (def.secret[1] + 0.5) * T, got: false } : null,
      fish: { x: (def.fish[0] + 0.5) * T, y: (def.fish[1] + 0.5) * T, got: false },
      spawnX: def.spawn[0] * T, spawnY: def.spawn[1] * T
    };
    return r;
  }

  /* ---------------- lifecycle ---------------- */
  function startLevel(idx) {
    levelIdx = Math.max(0, Math.min(LEVELS.length - 1, idx));
    const def = LEVELS[levelIdx];
    rt = buildRuntime(def);
    player = Player.make(rt.spawnX, rt.spawnY);
    shadowClone = null;
    echoCd = 0;
    Particles.clear();
    levelTime = 0; winT = 0; victoryDone = false; deathT = 0;
    starCount = 0; acc = 0; lastTs = 0;
    // initial mover positions
    for (const m of rt.movers) { m.curX = m.ox; m.curY = m.oy; }
    // camera init
    cam.zoom = computeZoom();
    cam.viewW = W / cam.zoom; cam.viewH = H / cam.zoom;
    cam.x = clampCam(player.x + player.w / 2 - cam.viewW / 2, rt.wPx - cam.viewW);
    cam.y = clampCam(player.y - cam.viewH * 0.55, rt.hPx - cam.viewH);
    cam.shake = 0;
    state = 'play';
    updateMoons(0);
    rebuildSolids();
    AudioMan.startMusic(def.world);
    pushHud(true);
  }

  function restart() { startLevel(levelIdx); }

  function computeZoom() {
    return Math.max(0.8, Math.min(W / 400, H / 380, 6));
  }
  function clampCam(v, max) {
    if (max <= 0) return max / 2;
    return Math.max(0, Math.min(max, v));
  }

  /* ---------------- mechanics ---------------- */
  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function updateMoons(dt) {
    for (const m of rt.moons) {
      const mx = m.x + m.w / 2, my = m.y + m.h / 2;
      let lit = false;
      for (const l of rt.lights) {
        if (!l.on) continue;
        const dx = mx - l.x, dy = my - l.y;
        if (dx * dx + dy * dy <= l.r * l.r) { lit = true; break; }
      }
      m.lit = lit;
    }
  }

  function updateMovers() {
    for (const m of rt.movers) {
      const f = 0.5 - 0.5 * Math.cos(levelTime * m.speed + m.phase * Math.PI * 2);
      const nx = m.ox + m.dx * f, ny = m.oy + m.dy * f;
      m.dxFrame = nx - m.curX; m.dyFrame = ny - m.curY;
      m.curX = nx; m.curY = ny;
    }
  }

  function updateCrumbles(dt) {
    const go = player.groundObj;
    for (const c of rt.crumbles) {
      if (c.state === 'idle') {
        if (go && go.kind === 'crumb' && go.ref === c) { c.state = 'shake'; c.t = c.delay; }
      } else if (c.state === 'shake') {
        c.t -= dt;
        if (c.t <= 0) {
          c.state = 'gone'; c.respawn = 3.0;
          AudioMan.play('break');
          Particles.burst(c.x + c.w / 2, c.y + c.h / 2, 12, { color: 'rgba(190,170,140,', speed: 130, life: 0.6, gravity: 420, shape: 'square', size: 5 });
        }
      } else if (c.state === 'gone') {
        c.respawn -= dt;
        if (c.respawn <= 0) c.state = 'idle';
      }
    }
    for (const f of rt.falls) {
      if (f.state === 'idle') {
        if (go && go.kind === 'fall' && go.ref === f) { f.state = 'shake'; f.t = 0.14; }
      } else if (f.state === 'shake') {
        f.t -= dt;
        if (f.t <= 0) { f.state = 'fall'; f.vy = 40; }
      } else if (f.state === 'fall') {
        f.vy += 1500 * dt; f.y += f.vy * dt;
        if (f.y > f.baseY + 320) { f.state = 'gone'; f.respawn = 3.0; f.y = f.baseY; }
      } else if (f.state === 'gone') {
        f.respawn -= dt;
        if (f.respawn <= 0) f.state = 'idle';
      }
    }
    for (const f of rt.fragiles) {
      if (f.state === 'idle') {
        if (player.alive && rectsOverlap({ x: player.x - 2, y: player.y - 2, w: player.w + 4, h: player.h + 4 }, f)) {
          f.state = 'break'; f.t = 0.34;
        }
      } else if (f.state === 'break') {
        f.t -= dt;
        if (f.t <= 0) {
          f.state = 'gone'; f.respawn = 3.5;
          AudioMan.play('break');
          Particles.burst(f.x + f.w / 2, f.y + f.h / 2, 10, { color: 'rgba(200,190,230,', speed: 120, life: 0.55, gravity: 380, shape: 'square', size: 4 });
        }
      } else if (f.state === 'gone') {
        f.respawn -= dt;
        if (f.respawn <= 0) f.state = 'idle';
      }
    }
  }

  function updatePlatesAndGates(dt) {
    for (const p of rt.plates) {
      let pressed = player.alive && !player.victory && rectsOverlap(player, p);
      if (!pressed && shadowClone) pressed = rectsOverlap(shadowClone, p);
      if (pressed !== p.pressed) {
        p.pressed = pressed;
        AudioMan.play('plate');
        Particles.burst(p.x + p.w / 2, p.y, 6, { color: 'rgba(201,176,114,', speed: 60, life: 0.4, gravity: -20 });
      }
    }
    for (let i = 0; i < rt.gates.length; i++) {
      const open = rt.plates.some(p => p.gate === i && p.pressed);
      if (open !== rt.gates[i].open) {
        rt.gates[i].open = open;
        AudioMan.play('gate');
        const g = rt.gates[i];
        Particles.burst(g.x + g.w / 2, g.y + g.h / 2, 8, { color: 'rgba(201,176,114,', speed: 90, life: 0.45, gravity: 0 });
      }
    }
    for (const g of rt.echoGates) {
      if (g.timer > 0) {
        g.timer -= dt;
        if (g.timer <= 0) { g.timer = 0; g.open = false; AudioMan.play('gate'); }
        else g.open = true;
      }
    }
    for (const pad of rt.echoPads) {
      if (pad.pulse > 0) pad.pulse -= dt * 1.8;
      if (pad.cd > 0) pad.cd -= dt;
    }
    for (const s of rt.switches) {
      if (s.cd > 0) s.cd -= dt;
      const sx = s.x + T / 2, sy = s.y + T / 2;
      const dx = (player.x + player.w / 2) - sx, dy = (player.y + player.h / 2) - sy;
      if (s.cd <= 0 && dx * dx + dy * dy < 44 * 44) toggleSwitch(s);
    }
    // shadow clone life
    if (shadowClone) {
      shadowClone.life -= dt;
      if (shadowClone.life <= 0) shadowClone = null;
    }
  }

  /* ---------------- echo pulse (кнопка «эхо») ---------------- */
  function toggleSwitch(s) {
    if (s.cd > 0) return;
    s.cd = 0.7;
    const l = rt.lights[s.light];
    if (!l) return;
    l.on = !l.on;
    const sx = s.x + T / 2, sy = s.y + T / 2;
    AudioMan.play('plate');
    Particles.burst(sx, sy, 12, { color: l.on ? 'rgba(210,225,245,' : 'rgba(120,130,150,', speed: 90, life: 0.5, gravity: -30, glow: true });
  }
  function doEchoPulse() {
    if (!rt || !player) return;
    const px = player.x + player.w / 2, py = player.y + player.h / 2;
    AudioMan.play('echo');
    Particles.ring(px, py, 'rgba(170,205,240,', 190, 0.5);
    for (const pad of rt.echoPads) {
      const dx = px - pad.x, dy = py - pad.y;
      const rr = Math.max(pad.r, 280);
      if (dx * dx + dy * dy <= rr * rr) {
        const g = rt.echoGates[pad.gate];
        if (g) { g.timer = 5; g.open = true; }
        pad.pulse = 1;
      }
    }
    for (const s of rt.switches) {
      const sx = s.x + T / 2, sy = s.y + T / 2;
      const dx = px - sx, dy = py - sy;
      if (dx * dx + dy * dy < 130 * 130) toggleSwitch(s);
    }
    cam.shake = Math.max(cam.shake, 0.12);
  }

  function rebuildSolids() {
    const s = [];
    for (const p of rt.plats) s.push({ x: p.x, y: p.y, w: p.w, h: p.h, kind: 'plat', ref: p });
    for (const m of rt.movers) s.push({ x: m.curX, y: m.curY, w: m.w, h: m.h, kind: 'mover', ref: m });
    for (const c of rt.crumbles) if (c.state !== 'gone') s.push({ x: c.x, y: c.y, w: c.w, h: c.h, kind: 'crumb', ref: c });
    for (const f of rt.falls) if (f.state === 'idle' || f.state === 'shake') s.push({ x: f.x, y: f.y, w: f.w, h: f.h, kind: 'fall', ref: f });
    for (const g of rt.gates) if (!g.open) s.push({ x: g.x, y: g.y, w: g.w, h: g.h, kind: 'gate', ref: g });
    for (const g of rt.echoGates) if (g.timer <= 0) s.push({ x: g.x, y: g.y, w: g.w, h: g.h, kind: 'egate', ref: g });
    for (const m of rt.moons) if (m.lit) s.push({ x: m.x, y: m.y, w: m.w, h: m.h, kind: 'moon', ref: m });
    for (const f of rt.fragiles) if (f.state !== 'gone') s.push({ x: f.x, y: f.y, w: f.w, h: f.h, kind: 'fragile', ref: f });
    for (const st of rt.sticky) s.push({ x: st.x, y: st.y, w: st.w, h: st.h, kind: 'sticky', ref: st });
    rt.solids = s;
  }

  /* ---------------- sound events (echo) ---------------- */
  function onSound(x, y, kind) {
    if (!rt) return;
    for (const pad of rt.echoPads) {
      const dx = x - pad.x, dy = y - pad.y;
      if (dx * dx + dy * dy <= pad.r * pad.r) {
        const g = rt.echoGates[pad.gate];
        if (g) {
          g.timer = 5;
          if (!g.open) { g.open = true; AudioMan.play('echo'); }
        }
        pad.pulse = 1;
      }
    }
  }

  function spawnShadow(p) {
    shadowClone = { x: p.x, y: p.y + p.h - 28, w: 22, h: 28, life: 9, max: 9 };
    Particles.burst(p.x + p.w / 2, p.y + p.h, 10, { color: 'rgba(180,180,200,', speed: 70, life: 0.4, gravity: 200, glow: true });
  }

  function onPlayerDeath() {
    if (state !== 'play') return;
    state = 'dying'; deathT = 0;
    AudioMan.play('death');
    cam.shake = 1;
    if (player) Particles.burst(player.x + player.w / 2, player.y + player.h, 16, { color: 'rgba(200,200,215,', speed: 120, life: 0.7, gravity: 320 });
  }

  const api = {
    sfx: (n) => AudioMan.play(n),
    particles: Particles,
    onSound,
    onDeath: onPlayerDeath,
    spawnShadow
  };

  /* ---------------- stats / hud ---------------- */
  function stats() {
    return {
      time: levelTime,
      stars: starCount,
      total: rt.stars.length,
      secret: !!(rt.secret && rt.secret.got),
      rating: 1 + (rt.stars.length > 0 && starCount >= rt.stars.length ? 1 : 0) + (rt.secret && rt.secret.got ? 1 : 0)
    };
  }
  function pushHud(force) {
    if (!cb.onHud || !rt) return;
    const key = levelIdx + ':' + starCount + '/' + rt.stars.length + ':' + (rt.secret && rt.secret.got ? 1 : 0) + ':' + (Input.getBindings().jump || '') + ':' + (Input.getBindings().dash || '');
    if (!force && key === lastHudKey) return;
    lastHudKey = key;
    cb.onHud({ level: levelIdx, stars: starCount, total: rt.stars.length, secret: !!(rt.secret && rt.secret.got), world: rt.world });
  }

  /* ---------------- update ---------------- */
  function updateGame(dt) {
    if (!rt || !player) return;
    if (state === 'play' || state === 'dying') levelTime += dt;

    // кнопка «эхо»: видимая волна + активация эхо-площадок и переключателей рядом
    if (echoCd > 0) echoCd -= dt;
    if (state === 'play' && echoCd <= 0 && Input.state.echoPressed && player.alive && !player.victory) {
      echoCd = 0.45;
      doEchoPulse();
    }

    // timers & switching mechanics (солиды обновляем ДО физики игрока)
    updateCrumbles(dt);
    updatePlatesAndGates(dt);
    updateMoons(dt);
    updateMovers();

    // переносим игрока вместе с платформой, на которой он стоял в прошлом кадре
    if (player.groundObj && player.groundObj.kind === 'mover' && !player.dashing && !player.climbing) {
      const m = player.groundObj.ref;
      player.x += m.dxFrame; player.y += m.dyFrame;
    }
    rebuildSolids();

    // player physics
    if (state === 'play' || state === 'dying') {
      Player.update(player, dt, state === 'play' ? Input.state : EMPTY_INPUT, rt, api);
    } else if (state === 'win') {
      Player.update(player, dt, EMPTY_INPUT, rt, api);
    }
    rebuildSolids();

    // collectibles
    if (player.alive && state === 'play' && !player.victory) {
      const pcx = player.x + player.w / 2, pcy = player.y + player.h / 2;
      for (const st of rt.stars) {
        if (st.got) continue;
        const dx = pcx - st.x, dy = pcy - st.y;
        if (dx * dx + dy * dy < 26 * 26) {
          st.got = true; starCount++;
          AudioMan.play('star');
          Particles.burst(st.x, st.y, 10, { color: 'rgba(230,230,240,', speed: 90, life: 0.5, gravity: 0, glow: true });
          pushHud();
        }
      }
      if (rt.secret && !rt.secret.got) {
        const dx = pcx - rt.secret.x, dy = pcy - rt.secret.y;
        if (dx * dx + dy * dy < 28 * 28) {
          rt.secret.got = true;
          AudioMan.play('fish');
          Particles.burst(rt.secret.x, rt.secret.y, 18, { color: 'rgba(210,190,130,', speed: 130, life: 0.7, gravity: 0, glow: true });
          pushHud();
        }
      }
      if (!rt.fish.got) {
        const dx = pcx - rt.fish.x, dy = pcy - rt.fish.y;
        if (dx * dx + dy * dy < 30 * 30) {
          rt.fish.got = true;
          player.victory = true; player.victoryT = 0; player.vy = -320; player.grounded = false;
          AudioMan.play('fish');
          cam.shake = 0.5;
          Particles.burst(rt.fish.x, rt.fish.y, 26, { color: 'rgba(220,200,140,', speed: 160, life: 0.9, gravity: -40, glow: true });
          winT = 0;
        }
      }
    }

    // win sequence
    if (player.victory && state === 'play') {
      winT += dt;
      if (winT > 0.95) {
        state = 'win';
        AudioMan.stopMusic();
        if (cb.onWin) cb.onWin(levelIdx, stats());
      }
    }
    // dying sequence
    if (state === 'dying') {
      deathT += dt;
      if (deathT > 0.85) {
        state = 'dead';
        if (cb.onDefeat) cb.onDefeat();
      }
    }

    Particles.update(dt);

    // camera
    updateCamera(dt);
  }
  const EMPTY_INPUT = { left: false, right: false, up: false, down: false, jump: false, jumpPressed: false, dashPressed: false, shadowPressed: false, echoPressed: false, run: false };

  function updateCamera(dt) {
    if (!rt) return;
    const z = computeZoom();
    cam.zoom += (z - cam.zoom) * Math.min(1, dt * 5);
    cam.viewW = W / cam.zoom; cam.viewH = H / cam.zoom;
    let tx, ty;
    if (state === 'menu') {
      tx = cam.x; ty = cam.y;
    } else if (player) {
      tx = player.x + player.w / 2 - cam.viewW / 2 + player.vx * 0.16;
      ty = player.y + player.h / 2 - cam.viewH * 0.56 + player.vy * 0.05;
    } else { tx = cam.x; ty = cam.y; }
    const k = Math.min(1, dt * 6.5);
    cam.x += (clampCam(tx, rt.wPx - cam.viewW) - cam.x) * k;
    cam.y += (clampCam(ty, rt.hPx - cam.viewH) - cam.y) * k;
    if (cam.shake > 0) {
      cam.shake = Math.max(0, cam.shake - dt * 2.4);
      cam.sx = (Math.random() - 0.5) * cam.shake * 16;
      cam.sy = (Math.random() - 0.5) * cam.shake * 16;
    } else { cam.sx = 0; cam.sy = 0; }
  }

  /* ---------------- public control ---------------- */
  function pause() { if (state === 'play') { state = 'paused'; } }
  function resume() { if (state === 'paused') { state = 'play'; lastTs = 0; } }
  function stop() { state = 'menu'; AudioMan.stopMusic(); }
  function currentLevel() { return levelIdx; }
  function getState() { return state; }

  /* ---------------- rendering ---------------- */
  function drawGate(ctx, g, open, accent, t) {
    ctx.save();
    if (open) {
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = accent; ctx.setLineDash([5, 5]); ctx.lineWidth = 2;
      Render.roundedRect(ctx, g.x + 2, g.y + 2, g.w - 4, g.h - 4, 3); ctx.stroke();
      ctx.restore(); return;
    }
    const grd = ctx.createLinearGradient(g.x, g.y, g.x + g.w, g.y);
    grd.addColorStop(0, '#101419'); grd.addColorStop(0.5, '#2b3540'); grd.addColorStop(1, '#101419');
    ctx.fillStyle = grd;
    Render.roundedRect(ctx, g.x, g.y, g.w, g.h, 3); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = accent;
    for (let yy = g.y + 16; yy < g.y + g.h - 10; yy += 24) {
      const a = 0.45 + 0.4 * Math.sin(t * 3 + yy * 0.05);
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(g.x + g.w / 2, yy, 3, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  function drawWorld(ctx) {
    if (!rt) return;
    const t = globalT, world = rt.world;

    // ambient light glows
    for (const l of rt.lights) {
      if (!l.on) continue;
      ctx.save();
      const grd = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, l.r * 1.15);
      grd.addColorStop(0, 'rgba(200,220,246,.30)');
      grd.addColorStop(0.4, 'rgba(160,185,225,.12)');
      grd.addColorStop(1, 'rgba(120,150,200,0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(l.x, l.y, l.r * 1.15, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(190,210,240,.05)';
      ctx.beginPath(); ctx.moveTo(l.x - 6, l.y); ctx.lineTo(l.x + 6, l.y);
      ctx.lineTo(l.x + l.r * 0.75, l.y + l.r * 1.6); ctx.lineTo(l.x - l.r * 0.75, l.y + l.r * 1.6); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // fragile blocks
    for (const f of rt.fragiles) {
      if (f.state === 'gone') continue;
      const jit = f.state === 'break' ? (Math.random() - 0.5) * 3 : 0;
      Render.drawPlatform(ctx, { x: f.x + jit, y: f.y, w: f.w, h: f.h, type: 'dream' }, world, t, 'crumb');
      Render.drawCrumbCracks(ctx, { x: f.x + jit, y: f.y, w: f.w, h: f.h }, t);
      ctx.strokeStyle = 'rgba(210,190,255,.35)'; ctx.lineWidth = 1;
      ctx.strokeRect(f.x + 3, f.y + 3, f.w - 6, f.h - 6);
    }
    // crumbles
    for (const c of rt.crumbles) {
      if (c.state === 'gone') continue;
      const shx = c.state === 'shake' ? Math.sin(t * 70 + c.x) * 2 : 0;
      Render.drawPlatform(ctx, { x: c.x + shx, y: c.y, w: c.w, h: c.h, type: 'crumb' }, world, t, 'crumb');
      Render.drawCrumbCracks(ctx, { x: c.x + shx, y: c.y, w: c.w, h: c.h }, t);
    }
    // falling planks
    for (const f of rt.falls) {
      if (f.state === 'gone') continue;
      const shx = f.state === 'shake' ? Math.sin(t * 80) * 2.5 : 0;
      Render.drawPlatform(ctx, { x: f.x + shx, y: f.y, w: f.w, h: f.h, type: 'wood' }, world, t);
      ctx.strokeStyle = 'rgba(15,10,8,.6)'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(f.x + f.w * 0.25, f.y + 3); ctx.lineTo(f.x + f.w * 0.4, f.y + f.h - 3);
      ctx.moveTo(f.x + f.w * 0.7, f.y + 3); ctx.lineTo(f.x + f.w * 0.6, f.y + f.h - 3);
      ctx.stroke();
    }
    // moving platforms
    for (const m of rt.movers) {
      Render.drawPlatform(ctx, { x: m.curX, y: m.curY, w: m.w, h: m.h, type: m.type }, world, t);
      ctx.fillStyle = 'rgba(201,176,114,.55)';
      ctx.beginPath(); ctx.arc(m.curX + 10, m.curY + m.h / 2, 2.2, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(m.curX + m.w - 10, m.curY + m.h / 2, 2.2, 0, 6.2832); ctx.fill();
    }
    // static platforms
    for (const p of rt.plats) Render.drawPlatform(ctx, p, world, t);
    // sticky walls
    for (const s of rt.sticky) {
      const grd = ctx.createLinearGradient(s.x, s.y, s.x + s.w, s.y);
      grd.addColorStop(0, '#15151c'); grd.addColorStop(0.5, '#2b2b38'); grd.addColorStop(1, '#111117');
      ctx.fillStyle = grd;
      Render.roundedRect(ctx, s.x, s.y, s.w, s.h, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(214,214,223,.25)'; ctx.lineWidth = 1.2;
      for (let yy = s.y + 10; yy < s.y + s.h - 4; yy += 16) {
        ctx.beginPath();
        ctx.moveTo(s.x + 4, yy); ctx.lineTo(s.x + s.w / 2, yy + 5); ctx.lineTo(s.x + s.w - 4, yy);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(214,214,223,.18)';
      ctx.strokeRect(s.x + 1.5, s.y + 1.5, s.w - 3, s.h - 3);
    }
    // moon platforms
    for (const m of rt.moons) {
      if (m.lit) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        Render.glow(ctx, m.x + m.w / 2, m.y + m.h / 2, m.w * 0.8, '190,210,245', 0.16);
        ctx.restore();
        Render.drawPlatform(ctx, m, world, t, 'moon');
      } else {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.strokeStyle = 'rgba(190,205,235,.8)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1.3;
        Render.roundedRect(ctx, m.x + 1, m.y + 1, m.w - 2, m.h - 2, 3); ctx.stroke();
        ctx.restore();
      }
    }
    // gates
    for (const g of rt.gates) drawGate(ctx, g, g.open, 'rgba(201,176,114,.9)', t);
    for (const g of rt.echoGates) drawGate(ctx, g, g.timer > 0, 'rgba(159,180,201,.95)', t);
    // spikes
    for (const s of rt.spikes) Render.drawSpikes(ctx, s, t);
    // plates
    for (const p of rt.plates) {
      const press = p.pressed ? 4 : 0;
      ctx.save();
      if (p.pressed) Render.glow(ctx, p.x + p.w / 2, p.y + p.h - 4, 46, '201,176,114', 0.3);
      ctx.fillStyle = p.pressed ? '#d9c184' : '#6e717d';
      Render.roundedRect(ctx, p.x + 4, p.y + p.h - 9 + press, p.w - 8, 9 - press, 2); ctx.fill();
      ctx.fillStyle = p.pressed ? 'rgba(255,240,200,.8)' : 'rgba(214,214,223,.35)';
      Render.roundedRect(ctx, p.x + 8, p.y + p.h - 8 + press, p.w - 16, 3, 1.5); ctx.fill();
      ctx.restore();
    }
    // switches
    for (const s of rt.switches) {
      const l = rt.lights[s.light];
      const on = l ? l.on : false;
      const sx = s.x + T / 2, sy = s.y + T / 2;
      ctx.save();
      if (on) Render.glow(ctx, sx, sy, 44, '201,176,114', 0.28);
      ctx.fillStyle = '#2a2d36';
      Render.roundedRect(ctx, sx - 7, sy + 2, 14, 14, 3); ctx.fill();
      ctx.fillStyle = on ? '#e2c684' : '#555a68';
      ctx.beginPath(); ctx.arc(sx, sy - 2, 6, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(242,240,232,.3)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }
    // echo pads
    for (const pad of rt.echoPads) {
      ctx.save();
      const active = pad.pulse > 0;
      ctx.strokeStyle = active ? 'rgba(159,195,225,.95)' : 'rgba(130,150,175,.5)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pad.x, pad.y, 10, 0, 6.2832); ctx.stroke();
      ctx.beginPath(); ctx.arc(pad.x, pad.y, 4, 0, 6.2832); ctx.fillStyle = active ? '#cfe2f5' : 'rgba(130,150,175,.45)'; ctx.fill();
      if (pad.pulse > 0) {
        const pr = 10 + (1 - pad.pulse) * 60;
        ctx.globalAlpha = Math.max(0, pad.pulse);
        ctx.strokeStyle = 'rgba(180,215,245,.9)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(pad.x, pad.y, pr, 0, 6.2832); ctx.stroke();
      }
      ctx.restore();
    }
    // stars
    for (const st of rt.stars) if (!st.got) Render.drawStar(ctx, st.x, st.y, t, false);
    // secret fish
    if (rt.secret && !rt.secret.got) Render.drawFish(ctx, rt.secret.x, rt.secret.y, t + 2.4, 0.72);
    // goal fish
    if (!rt.fish.got) Render.drawFish(ctx, rt.fish.x, rt.fish.y, t, 1.1);
    // shadow clone
    if (shadowClone) {
      const a = Math.min(1, shadowClone.life / 1.2) * 0.75;
      Player.drawShadowClone(ctx, shadowClone.x, shadowClone.y, shadowClone.w, shadowClone.h, 1, a, t);
      ctx.save();
      ctx.strokeStyle = 'rgba(200,200,220,.5)'; ctx.lineWidth = 2;
      const frac = Math.max(0, shadowClone.life / shadowClone.max);
      ctx.beginPath(); ctx.arc(shadowClone.x + 11, shadowClone.y - 10, 6, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    // player
    if (player) Player.draw(ctx, player, t);
    // particles
    Particles.draw(ctx, cam);
    // additive spot glows
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (!rt.fish.got) Render.glow(ctx, rt.fish.x, rt.fish.y, 70, '212,190,130', 0.12);
    for (const l of rt.lights) if (l.on) Render.glow(ctx, l.x, l.y, l.r * 0.55, '180,205,240', 0.08);
    ctx.restore();
  }

  function render() {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (!rt || state === 'menu') {
      const drift = globalT * 26;
      Render.drawBackground(ctx, W, H, { x: drift * 0.35, y: 0, viewW: W, viewH: H }, 0, globalT);
      Render.drawVignette(ctx, W, H);
      Render.drawGrain(ctx, W, H);
      return;
    }
    Render.drawBackground(ctx, W, H, { x: cam.x * cam.zoom, y: cam.y * cam.zoom, viewW: W, viewH: H }, rt.world, globalT);
    ctx.setTransform(cam.zoom, 0, 0, cam.zoom, -cam.x * cam.zoom + cam.sx * cam.zoom, -cam.y * cam.zoom + cam.sy * cam.zoom);
    drawWorld(ctx);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    Render.drawVignette(ctx, W, H);
    Render.drawGrain(ctx, W, H);
  }

  /* ---------------- loop & init ---------------- */
  let started = false;

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000; lastTs = ts;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    globalT += dt;
    Input.update();
    if (state === 'play' || state === 'dying') {
      acc += dt;
      let steps = 0;
      while (acc >= FIXED && steps < 6) {
        updateGame(FIXED);
        if (state !== 'play' && state !== 'dying') break;
        acc -= FIXED; steps++;
      }
      if (steps >= 6) acc = 0;
    } else if (state === 'win') {
      acc += dt;
      let steps = 0;
      while (acc >= FIXED && steps < 4) {
        Player.update(player, FIXED, EMPTY_INPUT, rt, api);
        rebuildSolids();
        Particles.update(FIXED);
        updateCamera(FIXED);
        acc -= FIXED; steps++;
      }
      if (steps >= 4) acc = 0;
    } else if (state === 'menu' || state === 'dead' || state === 'paused' || state === 'win') {
      if (state === 'dead') { Particles.update(Math.min(dt, 0.05)); updateCamera(dt); }
    }
    render();
  }

  function resize() {
    if (!canvas) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.width = Math.max(1, Math.floor((canvas.clientWidth || window.innerWidth) * dpr));
    H = canvas.height = Math.max(1, Math.floor((canvas.clientHeight || window.innerHeight) * dpr));
    ctx = canvas.getContext('2d');
    cam.zoom = computeZoom();
    cam.viewW = W / cam.zoom; cam.viewH = H / cam.zoom;
    ctx.imageSmoothingEnabled = true;
  }

  function init(canvasEl, callbacks) {
    canvas = canvasEl;
    cb = callbacks || {};
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => setTimeout(resize, 200));
    if (!started) { started = true; requestAnimationFrame(frame); }
  }

  function _step(n) { for (let i = 0; i < (n || 1); i++) updateGame(FIXED); }

  return { init, startLevel, restart, pause, resume, stop, currentLevel, getState, resize, _step, get rt() { return rt; }, get player() { return player; } };
})();