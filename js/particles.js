/* KOSATKA — particle system */
const Particles = (() => {
  let list = [];
  const MAX = 600;

  function add(p) {
    if (list.length >= MAX) list.shift();
    list.push({
      x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0,
      life: p.life || 1, max: p.life || 1,
      size: p.size || 3, color: p.color || 'rgba(242,240,232,',
      gravity: p.gravity === undefined ? 0 : p.gravity,
      drag: p.drag === undefined ? 0.98 : p.drag,
      shape: p.shape || 'circle', rot: p.rot || 0, vr: p.vr || 0,
      glow: p.glow || false, fade: p.fade === undefined ? true : p.fade
    });
  }
  function burst(x, y, count, opt = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opt.speed || 120) * (0.3 + Math.random() * 0.9);
      add({
        x, y,
        vx: Math.cos(a) * sp + (opt.vx || 0),
        vy: Math.sin(a) * sp + (opt.vy || 0),
        life: (opt.life || 0.6) * (0.6 + Math.random() * 0.7),
        size: (opt.size || 3) * (0.5 + Math.random() * 0.8),
        color: opt.color || 'rgba(242,240,232,',
        gravity: opt.gravity === undefined ? 300 : opt.gravity,
        drag: opt.drag,
        shape: opt.shape || 'circle',
        glow: opt.glow,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 8
      });
    }
  }
  function dust(x, y, dir) {
    add({
      x: x + (Math.random() - 0.5) * 10, y: y + 2,
      vx: (dir || 0) * 16 + (Math.random() - 0.5) * 26, vy: 6 + Math.random() * 20,
      life: 0.32 + Math.random() * 0.28, size: 1.4 + Math.random() * 1.8,
      color: 'rgba(214,214,223,', gravity: 80, drag: 0.93, shape: 'circle'
    });
  }
  function trail(x, y, color) {
    add({
      x, y, vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.5) * 14,
      life: 0.35, size: 2 + Math.random() * 1.5,
      color: color || 'rgba(242,240,232,', gravity: 0, drag: 0.94, shape: 'circle'
    });
  }
  function ring(x, y, color, speed, life) {
    const n = 22, sp = speed || 190, lf = life || 0.5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      add({
        x: x + Math.cos(a) * 10, y: y + Math.sin(a) * 10,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: lf, size: 3, color: color || 'rgba(170,205,240,',
        gravity: 0, drag: 0.92, glow: true, shape: 'circle'
      });
    }
  }
  function update(dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) { list.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
  }
  function draw(ctx, cam) {
    for (const p of list) {
      const a = Math.max(0, p.life / p.max);
      const alpha = p.fade ? a : 1;
      // ctx уже в мировых координатах (камера применена) — рисуем напрямую
      const sx = p.x, sy = p.y;
      if (cam && (sx < cam.x - 40 || sy < cam.y - 40 || sx > cam.x + cam.viewW + 40 || sy > cam.y + cam.viewH + 40)) continue;
      ctx.save();
      if (p.glow) { ctx.shadowColor = p.color + alpha + ')'; ctx.shadowBlur = 10; }
      ctx.fillStyle = p.color + (alpha * 0.9) + ')';
      if (p.shape === 'square') {
        ctx.translate(sx, sy); ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else if (p.shape === 'line') {
        ctx.strokeStyle = p.color + (alpha * 0.9) + ')';
        ctx.lineWidth = Math.max(1, p.size * 0.4);
        ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.lineTo(sx - p.vx * 0.05, sy - p.vy * 0.05); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(sx, sy, Math.max(0.4, p.size * (0.5 + a * 0.5)), 0, 6.283); ctx.fill();
      }
      ctx.restore();
    }
  }
  function clear() { list = []; }
  return { add, burst, dust, trail, ring, update, draw, clear, get count() { return list.length; }, get list() { return list; } };
})();