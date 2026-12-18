/* KOSATKA — player: physics, mechanics, procedural cat animation */
const Player = (() => {
  const W = 22, H = 28, CH = 16;
  const GRAV = 1500, MAXFALL = 820;
  const ACCEL = 820, AIR_ACCEL = 620, FRICTION = 1500;
  const SPEED = 200, CROUCH_SPEED = 80;
  const JUMP = 565, DJUMP = 505, WJ_X = 260, WJ_Y = 545;
  const DASH_SPEED = 620, DASH_TIME = 0.16, DASH_CD = 0.42;
  function approach(v, target, step) {
    if (v < target) return Math.min(target, v + step);
    if (v > target) return Math.max(target, v - step);
    return v;
  }
  const SHADOW_TIME = 5.0, SHADOW_CD = 1.0;

  function make(x, y) {
    return {
      x, y, w: W, h: H, vx: 0, vy: 0, facing: 1,
      grounded: false, groundObj: null, wallDir: 0, wallSliding: false,
      jumps: 1, coyote: 0, jumpBuf: 0, controlLock: 0,
      dashT: 0, dashCd: 0, dashDir: 1, airDash: true, dashing: false,
      shadowCd: 0, climbLock: 0,
      gravDir: 1, crouching: false, sticky: false, climbing: false,
      state: 'idle', prevState: 'idle', animT: 0, stateT: 0,
      alive: true, victory: false, victoryT: 0, deathT: 0,
      spin: 0, landT: 0, stepT: 0, slideT: 0, trail: [], blinkT: 1.5 + Math.random() * 2,
      look: 1
    };
  }

  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }
  function overlapExp(a, b, e) {
    return a.x < b.x + b.w + e && a.x + a.w > b.x - e && a.y < b.y + b.h + e && a.y + a.h > b.y - e;
  }

  /* --------------- mechanics API --------------- */
  function setState(p, s) {
    if (p.state !== s) { p.prevState = p.state; p.state = s; p.stateT = 0; }
  }

  function sound(game, p, kind) {
    if (game.onSound) game.onSound(p.x + p.w / 2, p.y + p.h / 2, kind);
  }

  function kill(p, game) {
    if (!p.alive || p.victory) return;
    p.alive = false; p.vx = 0; p.vy = 0; p.deathT = 0;
    if (game.onDeath) game.onDeath();
  }

  function respawn(p, sx, sy) {
    p.x = sx; p.y = sy; p.vx = 0; p.vy = 0;
    p.alive = true; p.victory = false; p.victoryT = 0; p.deathT = 0;
    p.grounded = false; p.groundObj = null; p.gravDir = 1;
    p.h = H; p.crouching = false; p.wallSliding = false; p.sticky = false; p.climbing = false;
    p.jumps = 1; p.coyote = 0; p.jumpBuf = 0; p.dashT = 0; p.dashCd = 0; p.dashing = false;
    p.airDash = true; p.shadowCd = 0; p.controlLock = 0; p.spin = 0; p.landT = 0; p.trail = [];
    p.state = 'idle'; p.animT = 0; p.stateT = 0;
  }

  /* --------------- physics --------------- */
  function collideX(p, lvl, dt) {
    p.x += p.vx * dt;
    for (const s of lvl.solids) {
      if (!overlap(p, s)) continue;
      if (p.vx > 0) p.x = s.x - p.w;
      else if (p.vx < 0) p.x = s.x + s.w;
      p.vx = 0;
    }
  }
  function collideY(p, lvl, dt) {
    p.y += p.vy * dt;
    for (const s of lvl.solids) {
      if (!overlap(p, s)) continue;
      if (p.vy > 0) {
        p.y = s.y - p.h;
        if (p.gravDir === 1) { p.grounded = true; p.groundObj = s; }
        p.vy = 0;
      } else if (p.vy < 0) {
        p.y = s.y + s.h;
        if (p.gravDir === -1) { p.grounded = true; p.groundObj = s; }
        p.vy = 0;
      } else { p.vx = 0; }
    }
  }
  function probeWall(p, lvl) {
    const dirs = [-1, 1];
    for (const d of dirs) {
      const probe = { x: p.x + (d > 0 ? p.w : -3), y: p.y + 3, w: 3, h: p.h - 6 };
      for (const s of lvl.solids) {
        if (overlap(probe, s)) {
          // count as wall only if it's not the floor beneath (vertical overlap substantial)
          return d;
        }
      }
    }
    return 0;
  }

  /* --------------- update --------------- */
  function update(p, dt, inp, lvl, game) {
    p.animT += dt; p.stateT += dt; p.blinkT -= dt;
    if (p.blinkT < -0.12) p.blinkT = 1.8 + Math.random() * 2.6;
    if (p.spin > 0) p.spin -= dt * 7;
    if (p.landT > 0) p.landT -= dt;
    if (p.dashCd > 0) p.dashCd -= dt;
    if (p.shadowCd > 0) p.shadowCd -= dt;
    if (p.climbLock > 0) p.climbLock -= dt;
    if (p.controlLock > 0) p.controlLock -= dt;

    if (!p.alive) {
      p.deathT += dt;
      p.vy += GRAV * 0.4 * dt; p.y += p.vy * dt;
      return;
    }
    if (p.victory) {
      p.victoryT += dt;
      if (p.victoryT > 0.25 && p.grounded) { p.vy = -260; p.grounded = false; }
      p.vy += GRAV * dt; collideY(p, lvl, dt);
      p.vx *= 0.9;
      return;
    }

    // ---- gravity zones ----
    let g = 1;
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    for (const z of lvl.gravZones) {
      if (cx > z.x && cx < z.x + z.w && cy > z.y && cy < z.y + z.h) { g = z.dir; break; }
    }
    if (g !== p.gravDir) {
      p.gravDir = g;
      if (game.sfx) game.sfx('gravity');
      if (game.particles) Particles.burst(p.x + p.w / 2, p.y + p.h, 12, { color: 'rgba(190,205,225,', speed: 90, life: 0.45, gravity: 340, vy: 20 });
      p.coyote = 0;
    }

    // ---- coyote & jump buffer ----
    if (p.grounded) p.coyote = 0.1; else p.coyote -= dt;
    if (inp.jumpPressed) p.jumpBuf = 0.13; else p.jumpBuf -= dt;

    // ---- sticky surfaces ----
    let st = null;
    for (const s of lvl.sticky) if (overlapExp(p, s, 5)) { st = s; break; }
    const wasSticky = p.sticky;
    p.sticky = !!st && !p.grounded && p.climbLock <= 0;

    // ---- crouch ----
    const wantCrouch = inp.down && p.grounded && !p.dashing;
    if (wantCrouch && !p.crouching) {
      p.crouching = true; p.y += H - CH; p.h = CH;
    } else if (!wantCrouch && p.crouching) {
      const test = { x: p.x, y: p.y - (H - CH), w: p.w, h: H };
      let blocked = false;
      for (const s of lvl.solids) if (overlap(test, s)) { blocked = true; break; }
      if (!blocked) { p.y -= H - CH; p.h = H; p.crouching = false; }
    }

    // ---- sticky climbing ----
    p.climbing = false;
    if (p.sticky) {
      const dirX = st.x + st.w / 2 - (p.x + p.w / 2);
      p.climbing = true;
      p.vy = 0; p.vx = 0;
      if (inp.up) p.vy = -120;
      else if (inp.down) p.vy = 120;
      if (p.climbing && p.vy !== 0) p.y += p.vy * dt;
      // resolve collisions after climb move
      if (p.vy !== 0) {
        for (const s of lvl.solids) {
          if (!overlap(p, s)) continue;
          if (p.vy > 0) p.y = s.y - p.h; else p.y = s.y + s.h;
          p.vy = 0;
        }
      }
      // occasionally emit dust on climb
      if (p.vy !== 0 && game.particles && Math.random() < 0.25) {
        Particles.dust(p.x + p.w / 2 + Math.sign(dirX) * 4, p.y + p.h, 0);
      }
    } else if (wasSticky && p.climbLock <= 0) {
      p.vy = 0;
    }

    // ---- dash ----
    if (inp.dashPressed && p.dashCd <= 0 && !p.dashing && (p.grounded || p.airDash)) {
      p.dashDir = inp.left ? -1 : inp.right ? 1 : p.facing;
      if (inp.up) p.dashDir = p.facing;
      p.facing = p.dashDir;
      p.dashing = true; p.dashT = DASH_TIME; p.dashCd = DASH_CD;
      if (!p.grounded) p.airDash = false;
      if (game.sfx) game.sfx('dash');
      sound(game, p, 'dash');
      if (game.particles) Particles.burst(p.x + p.w / 2, p.y + p.h, 10, { color: 'rgba(230,230,240,', speed: 80, life: 0.32, gravity: 280, vy: 20 });
    }
    if (p.dashing) {
      p.dashT -= dt;
      p.vx = p.dashDir * DASH_SPEED;
      p.vy = 0;
      p.trail.push({ x: p.x, y: p.y, facing: p.facing, life: 0.22 });
      if (p.dashT <= 0) { p.dashing = false; p.vx = p.dashDir * SPEED * 0.7; }
    } else if (!p.climbing) {
      // ---- horizontal movement: плавный разгон с ограничением скорости ----
      const dirX = (inp.left ? -1 : 0) + (inp.right ? 1 : 0);
      if (p.controlLock <= 0) {
        const maxSp = p.crouching ? CROUCH_SPEED : SPEED;
        if (dirX !== 0) {
          p.facing = Math.sign(dirX);
          const acc = p.grounded ? ACCEL : AIR_ACCEL;
          p.vx = approach(p.vx, dirX * maxSp, acc * dt);
        } else {
          p.vx = approach(p.vx, 0, (p.grounded ? FRICTION : 420) * dt);
        }
      }
      // ---- gravity ----
      if (!p.climbing) p.vy += GRAV * p.gravDir * dt;
      if (p.grounded && p.gravDir === 1) { p.airDash = true; p.jumps = 1; }
      if (p.grounded && p.gravDir === -1) { p.airDash = true; p.jumps = 1; }
    }

    // ---- wall detection & sliding ----
    p.wallDir = p.grounded ? 0 : probeWall(p, lvl);
    p.wallSliding = false;
    if (!p.grounded && p.wallDir !== 0 && !p.climbing && !p.dashing) {
      const pushing = (p.wallDir < 0 && inp.left) || (p.wallDir > 0 && inp.right);
      if (pushing && p.vy * p.gravDir > 0) {
        p.wallSliding = true;
        const cap = 150 * p.gravDir;
        if (Math.abs(p.vy) > 150) p.vy = cap;
        p.slideT -= dt;
        if (p.slideT <= 0) { p.slideT = 0.22; if (game.sfx) game.sfx('wallSlide'); if (game.particles) Particles.dust(p.x + (p.wallDir > 0 ? p.w : 0), p.y + p.h - 6, 0); }
      }
    }

    // ---- jumping ----
    if (p.jumpBuf > 0) {
      if (p.coyote > 0 && !p.climbing) {
        p.vy = -JUMP * p.gravDir;
        p.grounded = false; p.coyote = 0; p.jumpBuf = 0;
        if (game.sfx) game.sfx('jump');
        sound(game, p, 'jump');
        if (game.particles) Particles.dust(p.x + p.w / 2, p.y + p.h, 0);
      } else if (p.climbing || (p.wallDir !== 0 && !p.grounded)) {
        let jd;
        if (p.climbing && st) {
          if (inp.right) jd = 1;
          else if (inp.left) jd = -1;
          else jd = (p.x + p.w / 2) > (st.x + st.w / 2) ? 1 : -1;
        } else if (p.wallDir !== 0) jd = -p.wallDir;
        else jd = p.facing;
        p.vx = jd * WJ_X; p.facing = jd;
        p.vy = -WJ_Y * p.gravDir;
        p.controlLock = 0.16; p.jumpBuf = 0; p.climbing = false; p.wallSliding = false; p.climbLock = 0.3; p.sticky = false;
        if (game.sfx) game.sfx('wallJump');
        sound(game, p, 'walljump');
        if (game.particles) Particles.burst(p.x + p.w / 2, p.y + p.h, 8, { color: 'rgba(214,214,223,', speed: 70, life: 0.32, gravity: 280 });
      } else if (p.jumps > 0) {
        p.vy = -DJUMP * p.gravDir;
        p.jumps--; p.jumpBuf = 0; p.spin = 1;
        if (game.sfx) game.sfx('doubleJump');
        sound(game, p, 'doublejump');
        if (game.particles) Particles.burst(p.x + p.w / 2, p.y + p.h, 12, { color: 'rgba(230,230,240,', speed: 80, life: 0.36, gravity: 260, glow: true });
      }
    }
    // variable jump height
    if (!inp.jump && p.jumpBuf <= 0 && p.vy * p.gravDir < -240) p.vy = -240 * p.gravDir;

    // ---- shadow copy ----
    if (inp.shadowPressed && p.shadowCd <= 0) {
      p.shadowCd = SHADOW_CD;
      if (game.spawnShadow) game.spawnShadow(p);
      if (game.sfx) game.sfx('shadow');
    }

    // ---- integrate & collide ----
    if (!p.climbing && !p.dashing) {
      p.vy = Math.max(-MAXFALL, Math.min(MAXFALL, p.vy));
    }
    const wasGrounded = p.grounded;
    const fallSpeed = p.vy;
    p.grounded = false; p.groundObj = null;
    collideX(p, lvl, dt);
    collideY(p, lvl, dt);

    // landing
    if (!wasGrounded && p.grounded) {
      if (Math.abs(fallSpeed) > 220) {
        p.landT = 0.18;
        if (game.sfx) game.sfx('land');
        sound(game, p, 'land');
        if (game.particles) Particles.burst(p.x + p.w / 2, p.y + p.h, 8, { color: 'rgba(214,214,223,', speed: 55, life: 0.34, gravity: 420, vx: 0, vy: 80 });
      }
    }
    // footsteps
    if (p.grounded && Math.abs(p.vx) > 40) {
      p.stepT -= dt;
      if (p.stepT <= 0) {
        p.stepT = 0.26;
        if (game.sfx) game.sfx('step');
        if (game.particles && Math.random() < 0.5) Particles.dust(p.x + p.w / 2, p.y + p.h, -Math.sign(p.vx));
      }
    }
    // trail fade
    for (let i = p.trail.length - 1; i >= 0; i--) {
      p.trail[i].life -= dt;
      if (p.trail[i].life <= 0) p.trail.splice(i, 1);
    }

    // ---- hazards / falls ----
    const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
    for (const s of lvl.spikes) {
      const hb = { x: p.x + 3, y: p.y + 4, w: p.w - 6, h: p.h - 8 };
      if (overlap(hb, s)) { kill(p, game); return; }
    }
    if (p.y > lvl.hPx + 60 || p.y < -200) { kill(p, game); return; }

    // ---- state animation ----
    let s = 'idle';
    if (p.dashing) s = 'dash';
    else if (p.climbing) s = 'climb';
    else if (!p.grounded) {
      if (p.wallSliding) s = 'wallslide';
      else if (p.spin > 0 && p.vy * p.gravDir < 0) s = 'doublejump';
      else if (p.vy * p.gravDir < -40) s = 'jump';
      else s = 'fall';
    } else if (p.crouching) s = 'crouch';
    else if (Math.abs(p.vx) > 150) s = 'run';
    else if (Math.abs(p.vx) > 25) s = 'walk';
    setState(p, s);
  }

  /* --------------- drawing --------------- */
  function ellipse(ctx, x, y, rx, ry, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, 6.2832);
 }

  function drawLeg(ctx, x, topY, phase, color, len) {
    const sw = Math.sin(phase) * 4.2;
    const lift = Math.max(0, Math.cos(phase)) * 3.2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x + sw, topY + (len || 8) / 2 - lift / 2, 2.7, (len || 8) / 2, 0, 0, 6.2832);
    ctx.fill();
    // paw
    ctx.beginPath();
    ctx.ellipse(x + sw + 1, topY + (len || 8) - lift, 3.2, 2, 0, 0, 6.2832);
    ctx.fill();
  }

  function drawCat(ctx, p, t) {
    const st = p.state;
    const cx = p.x + p.w / 2;
    const feet = p.y + p.h;
    const facing = p.facing;
    const run = st === 'run', walk = st === 'walk';
    const phase = t * (run ? 15 : walk ? 9 : 0);
    const bob = run ? Math.abs(Math.sin(phase)) * 2 : walk ? Math.abs(Math.sin(phase)) * 1.2 : Math.sin(t * 2.1) * 1.1;
    const crouch = st === 'crouch' || p.crouching;

    ctx.save();
    ctx.translate(cx, feet);
    if (p.gravDir < 0) ctx.scale(1, -1);
    ctx.scale(facing, 1);

    // ground contact shadow
    ctx.fillStyle = 'rgba(0,0,0,.38)';
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 3.4, 0, 0, 6.2832); ctx.fill();

    // squash on landing
    let sq = 1, stX = 1;
    if (p.landT > 0) { const k = p.landT / 0.18; sq = 1 - 0.16 * k; stX = 1 + 0.12 * k; }
    if (crouch) { sq *= 0.78; stX *= 1.06; }
    if (st === 'jump' || st === 'doublejump') { sq = 1.08; stX = 0.94; }
    if (st === 'fall') { sq = 1.04; stX = 0.97; }
    if (st === 'dash') { sq = 0.9; stX = 1.16; }

    // spin for double jump
    if (p.spin > 0 && st === 'doublejump') {
      ctx.translate(0, -16);
      ctx.rotate(-p.spin * Math.PI * 1.15);
      ctx.translate(0, 16);
    }
    if (st === 'wallslide') ctx.rotate(-0.12);
    if (st === 'dash') ctx.rotate(-0.08);
    if (p.victory) {
      const vt = p.victoryT;
      ctx.translate(0, -Math.abs(Math.sin(vt * 9)) * 10);
    }

    ctx.scale(stX, sq);
    ctx.translate(0, -bob * 0.6);

    // soft aura behind cat for readability (centered on body, below head)
    const aura = ctx.createRadialGradient(-1, -18, 2, -1, -18, 24);
    aura.addColorStop(0, 'rgba(190,190,210,.09)'); aura.addColorStop(1, 'rgba(190,190,210,0)');
    ctx.fillStyle = aura; ctx.beginPath(); ctx.arc(-1, -18, 24, 0, 6.2832); ctx.fill();

    // ---------- TAIL ----------
    let tailSway = Math.sin(t * 2.6) * 5;
    if (run) tailSway = Math.sin(t * 13) * 3;
    if (st === 'jump') tailSway = 10; if (st === 'fall') tailSway = 14;
    if (p.victory) tailSway = Math.sin(t * 12) * 9;
    if (st === 'wallslide' || st === 'climb') tailSway = -4;
    const tx0 = crouch ? -15 : -14, ty0 = crouch ? -12 : -19;
    const tx1 = crouch ? -25 : -25, ty1 = crouch ? -18 : -27 + tailSway * 0.3;
    const tx2 = crouch ? -27 : -28, ty2 = crouch ? -30 : -40 + tailSway;
    ctx.strokeStyle = '#101014'; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tx0, ty0);
    ctx.quadraticCurveTo(tx1, ty1, tx2, ty2); ctx.stroke();
    // tail tip highlight
    ctx.strokeStyle = '#2a2a35'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo((tx1 + tx2) / 2, (ty1 + ty2) / 2); ctx.quadraticCurveTo(tx2 - 1, ty2 + 2, tx2 + 1, ty2 - 2); ctx.stroke();

    // ---------- LEGS ----------
    const legY = crouch ? -8 : -10;
    let fLegsPhase = phase, bLegsPhase = phase + Math.PI;
    if (st === 'jump' || st === 'doublejump') { fLegsPhase = 1.2; bLegsPhase = 0.6; }
    if (st === 'fall') { fLegsPhase = 0.9; bLegsPhase = 0.4; }
    if (st === 'wallslide' || st === 'climb') { fLegsPhase = 1.4; bLegsPhase = 1.0; }
    const legColor = '#0c0c10';
    // back legs
    if (run || walk) {
      drawLeg(ctx, -12, legY - 2, bLegsPhase, legColor, 9);
      drawLeg(ctx, 6, legY - 2, fLegsPhase, legColor, 9);
    } else {
      drawLeg(ctx, -12, legY - 2, 0.2, legColor, 9);
      drawLeg(ctx, 6, legY - 2, 0.3, legColor, 9);
    }

    // ---------- BODY ----------
    const bodyCY = (crouch ? -14 : -19) - bob * 0.2;
    const bodyGrad = ctx.createRadialGradient(4, bodyCY - 7, 2, -2, bodyCY, 22);
    bodyGrad.addColorStop(0, '#3a3a48');
    bodyGrad.addColorStop(0.45, '#1c1c24');
    bodyGrad.addColorStop(1, '#0a0a0e');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(-1, bodyCY, 15.5, crouch ? 10 : 11.5, -0.06, 0, 6.2832);
    ctx.fill();
    // rim light on back
    ctx.strokeStyle = 'rgba(190,190,215,.22)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(-1, bodyCY, 15.5, crouch ? 10 : 11.5, -0.06, Math.PI * 1.05, Math.PI * 1.85); ctx.stroke();

    // front legs
    if (run || walk) drawLeg(ctx, 10, legY - 2, fLegsPhase + Math.PI * 0.5, legColor, 9);

    // ---------- HEAD ----------
    const headX = crouch ? 12 : 13;
    const headY = (crouch ? -24 : -31) - bob * 0.3;
    const headR = 10.2;
    const hg = ctx.createRadialGradient(headX + 3, headY - 5, 2, headX, headY, 16);
    hg.addColorStop(0, '#363644');
    hg.addColorStop(0.55, '#191921');
    hg.addColorStop(1, '#0a0a0e');
    // ears
    ctx.fillStyle = '#101016';
    // back ear
    ctx.beginPath(); ctx.moveTo(headX - 8, headY - 6); ctx.lineTo(headX - 9, headY - 18); ctx.lineTo(headX - 1, headY - 11); ctx.closePath(); ctx.fill();
    // front ear
    ctx.beginPath(); ctx.moveTo(headX + 1, headY - 10); ctx.lineTo(headX + 6, headY - 21); ctx.lineTo(headX + 11, headY - 8); ctx.closePath(); ctx.fill();
    // inner ears
    ctx.fillStyle = 'rgba(110,100,115,.5)';
    ctx.beginPath(); ctx.moveTo(headX - 7, headY - 8); ctx.lineTo(headX - 8, headY - 15.5); ctx.lineTo(headX - 3, headY - 11); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(headX + 3, headY - 10); ctx.lineTo(headX + 6, headY - 17.5); ctx.lineTo(headX + 9, headY - 9); ctx.closePath(); ctx.fill();
    // head
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(headX, headY, headR, 0, 6.2832); ctx.fill();
    // muzzle
    ctx.fillStyle = '#262630';
    ctx.beginPath(); ctx.ellipse(headX + 7, headY + 3.5, 4.4, 3.2, 0.1, 0, 6.2832); ctx.fill();
    // nose
    ctx.fillStyle = '#5b5b6b';
    ctx.beginPath(); ctx.ellipse(headX + 10, headY + 2.2, 1.4, 1.1, 0, 0, 6.2832); ctx.fill();
    // whiskers
    ctx.strokeStyle = 'rgba(220,220,235,.4)'; ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(headX + 9, headY + 4); ctx.lineTo(headX + 19, headY + 2.5);
    ctx.moveTo(headX + 9, headY + 5); ctx.lineTo(headX + 19, headY + 5.5);
    ctx.moveTo(headX + 8, headY + 6); ctx.lineTo(headX + 17, headY + 9);
    ctx.stroke();

    // ---------- EYES ----------
    const blink = p.blinkT < 0 ? 0.12 : 1;
    const dead = !p.alive;
    const happy = p.victory;
    function eye(ex, ey, er, er2) {
      if (dead) {
        ctx.strokeStyle = '#d6d6df'; ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ex - 2.4, ey - 2.4); ctx.lineTo(ex + 2.4, ey + 2.4);
        ctx.moveTo(ex + 2.4, ey - 2.4); ctx.lineTo(ex - 2.4, ey + 2.4);
        ctx.stroke();
        return;
      }
      if (happy) {
        ctx.strokeStyle = '#f2f0e6'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(ex, ey + 1, 2.6, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        return;
      }
      ctx.save();
      ctx.shadowColor = 'rgba(242,240,230,.9)'; ctx.shadowBlur = 7;
      ctx.fillStyle = '#f2f0e6';
      ctx.beginPath(); ctx.ellipse(ex, ey, er, er2 * blink, 0, 0, 6.2832); ctx.fill();
      ctx.restore();
      if (blink > 0.5) {
        ctx.fillStyle = '#0a0a0e';
        const look = (p.facing < 0 ? 0.4 : -0.4);
        ctx.beginPath(); ctx.ellipse(ex + 0.6, ey + look * 0.3, er * 0.45, er2 * 0.72, 0, 0, 6.2832); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.85)';
        ctx.beginPath(); ctx.arc(ex + er * 0.25, ey - er2 * 0.3, 0.7, 0, 6.2832); ctx.fill();
      }
    }
    // far eye
    eye(headX + 3.6, headY - 2.6, 2.5, 3.2);
    // near eye
    eye(headX + 9.4, headY - 2.4, 3.0, 3.8);

    ctx.restore();
  }

  // simplified silhouette for shadow clone and dash trails
  function drawShadowClone(ctx, x, y, w, h, facing, alpha, t) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x + w / 2, y + h);
    ctx.scale(facing, 1);
    ctx.fillStyle = '#16161d';
    ctx.beginPath(); ctx.ellipse(-1, -19, 15.5, 11.5, -0.06, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(13, -31, 10.2, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.moveTo(5, -37); ctx.lineTo(6, -48); ctx.lineTo(12, -40); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(14, -40); ctx.lineTo(19, -50); ctx.lineTo(23, -36); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#16161d'; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14, -19); ctx.quadraticCurveTo(-25, -27, -28, -40 + Math.sin(t * 2.6) * 4); ctx.stroke();
    ctx.restore();
    // glowing eyes
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha * 1.4);
    ctx.shadowColor = 'rgba(240,240,230,.9)'; ctx.shadowBlur = 8;
    ctx.fillStyle = '#e8e8de';
    ctx.beginPath(); ctx.ellipse(x + w / 2 + 4 * facing, y + 10, 1.8, 2.4, 0, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + w / 2 + 9.5 * facing, y + 10, 2, 2.6, 0, 0, 6.2832); ctx.fill();
    ctx.restore();
  }

  function draw(ctx, p, t) {
    // dash afterimages
    for (const tr of p.trail) {
      const a = Math.max(0, tr.life / 0.22) * 0.35;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = '#d6d6df';
      ctx.beginPath(); ctx.ellipse(tr.x + p.w / 2, tr.y + p.h - 18, 13, 10, 0, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(tr.x + p.w / 2 + 11 * tr.facing, tr.y + 14, 9, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
    drawCat(ctx, p, t);
  }

  return { make, update, draw, drawShadowClone, kill, respawn, overlap, overlapExp, W, H, DASH_CD, SHADOW_TIME };
})();