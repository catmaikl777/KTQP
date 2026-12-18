/* KOSATKA — procedural renderer: backgrounds, platforms, lights, post-fx */
const Render = (() => {
  let grain = null;
  function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
  function h2(x, y) { return hash(x * 12.9898 + y * 78.233); }

  const PAL = [
    { // 0 — silent garden
      bgTop: '#141a17', bgBot: '#0a0f0d', far: '#1c2520', mid: '#131a16', near: '#0b100d',
      plat: '#2a332c', platTop: '#8e9a87', platHi: '#b9c3ae', detail: '#4b584c', accent: '#c9b072', mist: 'rgba(190,205,190,.05)'
    },
    { // 1 — forgotten attic
      bgTop: '#1a1512', bgBot: '#0c0908', far: '#2a211b', mid: '#1d1712', near: '#100c0a',
      plat: '#3a2c22', platTop: '#9c8470', platHi: '#c4aa8e', detail: '#5c4736', accent: '#c9b072', mist: 'rgba(210,188,150,.045)'
    },
    { // 2 — hollow clockwork
      bgTop: '#13171c', bgBot: '#090b0e', far: '#202830', mid: '#161c22', near: '#0b0f13',
      plat: '#343d45', platTop: '#93a1ac', platHi: '#c0ccd6', detail: '#4e5c68', accent: '#c9b072', mist: 'rgba(160,185,205,.05)'
    },
    { // 3 — pale moon
      bgTop: '#10141e', bgBot: '#070a12', far: '#1b2438', mid: '#121a2a', near: '#090e18',
      plat: '#2c3447', platTop: '#8d9bb5', platHi: '#c3cfe4', detail: '#48557a', accent: '#d8e2f0', mist: 'rgba(170,195,240,.06)'
    },
    { // 4 — last dream
      bgTop: '#15111c', bgBot: '#090711', far: '#211a31', mid: '#181227', near: '#0c0915',
      plat: '#312a44', platTop: '#a79bc2', platHi: '#d6cbea', detail: '#51466b', accent: '#d9c07a', mist: 'rgba(200,175,240,.06)'
    }
  ];

  function makeGrain() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256;
    const x = c.getContext('2d');
    const img = x.createImageData(256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.random() * 26;
    }
    x.putImageData(img, 0, 0);
    // paper fibers
    x.globalAlpha = 0.05; x.strokeStyle = '#fff';
    for (let i = 0; i < 60; i++) {
      x.beginPath(); x.moveTo(Math.random() * 256, Math.random() * 256);
      x.lineTo(Math.random() * 256, Math.random() * 256); x.stroke();
    }
    return c;
  }

  function roundedRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------------- BACKGROUNDS ---------------- */
  function drawBackground(ctx, cw, ch, cam, world, time) {
    const pal = PAL[world] || PAL[0];
    const t = time;
    // sky gradient
    const g = ctx.createLinearGradient(0, 0, 0, ch);
    g.addColorStop(0, pal.bgTop); g.addColorStop(1, pal.bgBot);
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);

    const px = cam.x, py = cam.y;
    ctx.save();
    if (world === 0) bgGarden(ctx, cw, ch, px, py, t, pal);
    else if (world === 1) bgAttic(ctx, cw, ch, px, py, t, pal);
    else if (world === 2) bgClockwork(ctx, cw, ch, px, py, t, pal);
    else if (world === 3) bgMoon(ctx, cw, ch, px, py, t, pal);
    else bgDream(ctx, cw, ch, px, py, t, pal);
    ctx.restore();
  }

  function bgGarden(ctx, cw, ch, px, py, t, pal) {
    // distant fog hills
    const par = 0.12;
    for (let l = 0; l < 2; l++) {
      ctx.fillStyle = l === 0 ? pal.far : pal.mid;
      ctx.beginPath(); ctx.moveTo(0, ch);
      const off = -(px * par * (l + 1)) % 520;
      for (let x = -520 + (off < 0 ? off : off - 520); x < cw + 520; x += 40) {
        const y = ch * (0.62 - l * 0.06) + Math.sin((x + px * par * (l + 1) * 0.5) * 0.008 + l) * ch * 0.05 + Math.sin(x * 0.021 + l * 3) * ch * 0.02;
        if (x === -520 + (off < 0 ? off : off - 520)) ctx.lineTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(cw + 520, ch); ctx.closePath(); ctx.fill();
    }
    // stars
    for (let i = 0; i < 70; i++) {
      const sx = hash(i * 3.1) * cw, sy = hash(i * 7.7) * ch * 0.55;
      const a = 0.15 + 0.25 * Math.abs(Math.sin(t * 0.7 + i));
      ctx.fillStyle = 'rgba(230,230,220,' + a + ')';
      ctx.fillRect(sx - px * 0.03 % cw, sy, 1.5, 1.5);
    }
    // tree silhouettes (parallax)
    const off = -(px * 0.3) % 360;
    for (let i = -1; i < cw / 360 + 2; i++) {
      const bx = i * 360 + off;
      treeSilhouette(ctx, bx + 80, ch * 0.98, 260 + hash(i * 9.1) * 80, pal.near, t, i);
      treeSilhouette(ctx, bx + 300, ch * 0.96, 200 + hash(i * 5.3) * 70, pal.near, t + 1, i + 7);
    }
    // mist band
    ctx.fillStyle = pal.mist; ctx.fillRect(0, ch * 0.72, cw, ch * 0.28);
  }
  function treeSilhouette(ctx, x, baseY, h, color, t, seed) {
    ctx.save();
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = 10;
    const sway = Math.sin(t * 0.5 + seed) * 6;
    ctx.beginPath(); ctx.moveTo(x, baseY);
    ctx.quadraticCurveTo(x + sway * 0.5, baseY - h * 0.5, x + sway, baseY - h);
    ctx.stroke();
    ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      const by = baseY - h * (0.35 + i * 0.13);
      const dir = (i % 2 ? 1 : -1);
      ctx.beginPath(); ctx.moveTo(x + sway * 0.3, by);
      ctx.quadraticCurveTo(x + dir * 36, by - 18, x + dir * (54 + hash(seed + i) * 26), by - 46 - hash(seed + i * 2) * 20);
      ctx.stroke();
      // foliage blob
      ctx.beginPath();
      ctx.ellipse(x + dir * 58 + sway * 0.6, by - 54, 34, 20, dir * 0.4 + Math.sin(t * 0.6 + i) * 0.08, 0, 6.28);
      ctx.fill();
    }
    ctx.restore();
  }

  function bgAttic(ctx, cw, ch, px, py, t, pal) {
    // big round window with moon
    const wx = cw * 0.68 - (px * 0.06) % 60, wy = ch * 0.26, wr = Math.min(cw, ch) * 0.17;
    ctx.save();
    const mg = ctx.createRadialGradient(wx, wy, wr * 0.2, wx, wy, wr * 2.4);
    mg.addColorStop(0, 'rgba(210,200,170,.16)'); mg.addColorStop(1, 'rgba(210,200,170,0)');
    ctx.fillStyle = mg; ctx.fillRect(wx - wr * 3, wy - wr * 3, wr * 6, wr * 6);
    ctx.fillStyle = '#1a1a22'; ctx.beginPath(); ctx.arc(wx, wy, wr, 0, 6.28); ctx.fill();
    ctx.fillStyle = 'rgba(235,230,210,.22)'; ctx.beginPath(); ctx.arc(wx + wr * 0.2, wy - wr * 0.15, wr * 0.62, 0, 6.28); ctx.fill();
    ctx.strokeStyle = '#0c0a08'; ctx.lineWidth = Math.max(4, wr * 0.07);
    ctx.beginPath(); ctx.arc(wx, wy, wr, 0, 6.28); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx - wr, wy); ctx.lineTo(wx + wr, wy); ctx.moveTo(wx, wy - wr); ctx.lineTo(wx, wy + wr); ctx.stroke();
    ctx.restore();

    // wooden beams
    ctx.save();
    ctx.fillStyle = pal.far;
    const off = -(px * 0.18) % 420;
    for (let i = -1; i < cw / 420 + 2; i++) {
      const bx = i * 420 + off;
      ctx.fillRect(bx, 0, 26, ch);
      // diagonal brace
      ctx.beginPath(); ctx.moveTo(bx + 26, ch * 0.16); ctx.lineTo(bx + 150, ch * 0.02); ctx.lineTo(bx + 150, ch * 0.06); ctx.lineTo(bx + 26, ch * 0.20); ctx.fill();
    }
    ctx.fillStyle = pal.mid;
    ctx.fillRect(0, ch * 0.12, cw, 16);
    // hanging ropes with lamps
    ctx.strokeStyle = pal.far; ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      const lx = (i * 317 + 90) - (px * 0.22) % 317;
      const ly = ch * 0.12 + 70 + Math.sin(t * 0.9 + i * 2) * 8;
      ctx.beginPath(); ctx.moveTo(lx, ch * 0.12); ctx.lineTo(lx, ly); ctx.stroke();
      const lg = ctx.createRadialGradient(lx, ly + 8, 2, lx, ly + 8, 54);
      lg.addColorStop(0, 'rgba(214,190,130,.22)'); lg.addColorStop(1, 'rgba(214,190,130,0)');
      ctx.fillStyle = lg; ctx.fillRect(lx - 60, ly - 52, 120, 120);
      ctx.fillStyle = 'rgba(220,200,150,.7)'; ctx.beginPath(); ctx.arc(lx, ly + 8, 5, 0, 6.28); ctx.fill();
    }
    // stacked boxes silhouettes
    ctx.fillStyle = pal.near;
    const boff = -(px * 0.4) % 500;
    for (let i = -1; i < cw / 500 + 2; i++) {
      const bx = i * 500 + boff;
      ctx.fillRect(bx + 40, ch * 0.86, 120, 90);
      ctx.fillRect(bx + 70, ch * 0.78, 80, 70);
      ctx.fillRect(bx + 300, ch * 0.88, 150, 80);
    }
    // dust shafts
    const sg = ctx.createLinearGradient(cw * 0.5, 0, cw * 0.62, ch);
    sg.addColorStop(0, 'rgba(230,220,190,.09)'); sg.addColorStop(1, 'rgba(230,220,190,0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.moveTo(cw * 0.58, 0); ctx.lineTo(cw * 0.64, 0); ctx.lineTo(cw * 0.78, ch); ctx.lineTo(cw * 0.68, ch); ctx.fill();
  }

  function bgClockwork(ctx, cw, ch, px, py, t, pal) {
    // big gears rotating in the depth
    const gears = [
      { x: 0.2, y: 0.42, r: 150, par: 0.1, sp: 0.12 },
      { x: 0.75, y: 0.3, r: 200, par: 0.08, sp: -0.09 },
      { x: 0.52, y: 0.78, r: 260, par: 0.16, sp: 0.07 },
      { x: 0.95, y: 0.75, r: 130, par: 0.2, sp: -0.15 }
    ];
    for (const gr of gears) {
      const gx = cw * gr.x - px * gr.par % cw, gy = ch * gr.y;
      gear(ctx, gx, gy, gr.r, t * gr.sp + gr.x * 9, pal.far, pal.mid);
    }
    // pipes
    ctx.strokeStyle = pal.mid; ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, ch * 0.16);
    ctx.lineTo(cw * 0.3, ch * 0.16);
    ctx.quadraticCurveTo(cw * 0.36, ch * 0.16, cw * 0.36, ch * 0.22);
    ctx.lineTo(cw * 0.36, ch * 0.4);
    ctx.stroke();
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(cw * 0.72, 0); ctx.lineTo(cw * 0.72, ch * 0.5); ctx.stroke();
    // steam puffs
    for (let i = 0; i < 6; i++) {
      const sx = cw * 0.36 - px * 0.05 % cw;
      const s = (t * 20 + i * 34) % 160;
      ctx.fillStyle = 'rgba(180,200,215,' + (0.05 * (1 - s / 160)) + ')';
      ctx.beginPath(); ctx.arc(sx + Math.sin(t + i) * 10, ch * 0.4 - s, 14 + s * 0.25, 0, 6.28); ctx.fill();
    }
    // floor glow line
    ctx.fillStyle = pal.mist; ctx.fillRect(0, ch * 0.86, cw, ch * 0.14);
  }
  function gear(ctx, x, y, r, rot, color, holeColor) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.beginPath();
    const teeth = 12;
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const rr = i % 2 === 0 ? r : r * 0.86;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = holeColor;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, 6.28); ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55, r * 0.13, 0, 6.28); ctx.fill();
    }
    ctx.restore();
  }

  function bgMoon(ctx, cw, ch, px, py, t, pal) {
    // stars
    for (let i = 0; i < 120; i++) {
      const sx = (hash(i * 2.7) * cw * 1.2 - px * 0.02 % cw + cw) % cw;
      const sy = hash(i * 8.3) * ch * 0.8;
      const a = 0.12 + 0.35 * Math.abs(Math.sin(t * 0.6 + i * 1.7));
      ctx.fillStyle = 'rgba(225,232,245,' + a + ')';
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    // the pale moon
    const mx = cw * 0.72 - (px * 0.03) % cw, my = ch * 0.24, mr = Math.min(cw, ch) * 0.15;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.3, mx, my, mr * 3.2);
    mg.addColorStop(0, 'rgba(210,220,240,.18)'); mg.addColorStop(1, 'rgba(210,220,240,0)');
    ctx.fillStyle = mg; ctx.fillRect(mx - mr * 3.4, my - mr * 3.4, mr * 6.8, mr * 6.8);
    ctx.fillStyle = 'rgba(225,232,245,.85)'; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.28); ctx.fill();
    ctx.fillStyle = 'rgba(180,192,214,.35)';
    ctx.beginPath(); ctx.arc(mx - mr * 0.3, my - mr * 0.15, mr * 0.22, 0, 6.28); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.28, my + mr * 0.3, mr * 0.15, 0, 6.28); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.1, my - mr * 0.42, mr * 0.1, 0, 6.28); ctx.fill();

    // layered floating islands
    const off = -(px * 0.18) % 540;
    for (let i = -1; i < cw / 540 + 2; i++) {
      const ix = i * 540 + off;
      ctx.fillStyle = pal.far;
      ctx.beginPath();
      ctx.moveTo(ix + 60, ch * 0.78);
      ctx.quadraticCurveTo(ix + 250, ch * 0.66 + Math.sin(t * 0.5 + i) * 6, ix + 440, ch * 0.76);
      ctx.quadraticCurveTo(ix + 380, ch * 0.84, ix + 260, ch * 0.82);
      ctx.quadraticCurveTo(ix + 140, ch * 0.9, ix + 60, ch * 0.78);
      ctx.fill();
      ctx.fillStyle = pal.mid;
      ctx.beginPath(); ctx.ellipse(ix + 250, ch * 0.745, 120, 18, 0, 0, 6.28); ctx.fill();
    }
    // drifting cloud wisps
    ctx.fillStyle = 'rgba(170,185,215,.06)';
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 400 + t * 12 - px * 0.1) % (cw + 400) + cw + 400) % (cw + 400) - 200;
      ctx.beginPath(); ctx.ellipse(cx, ch * (0.35 + i * 0.1), 160, 16, 0, 0, 6.28); ctx.fill();
    }
  }

  function bgDream(ctx, cw, ch, px, py, t, pal) {
    // aurora ribbons
    for (let l = 0; l < 4; l++) {
      const grad = ctx.createLinearGradient(0, ch * 0.1, 0, ch * 0.75);
      grad.addColorStop(0, 'rgba(170,150,220,0)');
      grad.addColorStop(0.45, 'rgba(' + (150 + l * 14) + ',' + (130 + l * 10) + ',' + (210 + l * 6) + ',.07)');
      grad.addColorStop(1, 'rgba(170,150,220,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      const off = t * (8 + l * 4) - px * (0.03 + l * 0.015);
      ctx.moveTo(0, ch * 0.5);
      for (let x = 0; x <= cw; x += 24) {
        const y = ch * (0.28 + l * 0.08) + Math.sin((x + off) * 0.006 + l * 1.7) * ch * 0.09 + Math.sin((x + off) * 0.017 + l) * 20;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(cw, ch * 0.85); ctx.lineTo(0, ch * 0.85); ctx.closePath(); ctx.fill();
    }
    // floating islands
    const off = -(px * 0.2) % 480;
    for (let i = -1; i < cw / 480 + 2; i++) {
      const ix = i * 480 + off;
      const fy = ch * (0.55 + hash(i * 3.3) * 0.2) + Math.sin(t * 0.6 + i * 2) * 10;
      ctx.fillStyle = pal.far;
      ctx.beginPath();
      ctx.moveTo(ix + 90, fy); ctx.lineTo(ix + 300, fy);
      ctx.quadraticCurveTo(ix + 240, fy + 66, ix + 195, fy + 90);
      ctx.quadraticCurveTo(ix + 150, fy + 50, ix + 90, fy);
      ctx.fill();
      ctx.fillStyle = pal.mid;
      ctx.beginPath(); ctx.ellipse(ix + 195, fy, 108, 12, 0, 0, 6.28); ctx.fill();
      // little glowing tree
      ctx.strokeStyle = 'rgba(180,160,220,.25)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(ix + 195, fy); ctx.lineTo(ix + 195, fy - 40); ctx.stroke();
      const gl = ctx.createRadialGradient(ix + 195, fy - 48, 2, ix + 195, fy - 48, 34);
      gl.addColorStop(0, 'rgba(210,190,240,.2)'); gl.addColorStop(1, 'rgba(210,190,240,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(ix + 195, fy - 48, 34, 0, 6.28); ctx.fill();
    }
    // drifting motes
    for (let i = 0; i < 40; i++) {
      const mx = (hash(i * 5.1) * cw + t * (6 + i % 5) - px * 0.06 + cw * 2) % cw;
      const my = (hash(i * 9.7) * ch + Math.sin(t * 0.5 + i) * 20 + ch) % ch;
      ctx.fillStyle = 'rgba(215,195,245,' + (0.08 + 0.1 * Math.abs(Math.sin(t + i))) + ')';
      ctx.beginPath(); ctx.arc(mx, my, 1.5 + (i % 3) * 0.6, 0, 6.28); ctx.fill();
    }
  }

  /* ---------------- PLATFORMS ---------------- */
  function drawPlatform(ctx, p, world, time, kind) {
    const pal = PAL[world] || PAL[0];
    const type = p.type || 'ground';
    const x = p.x, y = p.y, w = p.w, h = p.h;
    ctx.save();
    if (kind === 'moon') {
      // moon platform: only visible/solid in light — drawn with soft luminous slab
      ctx.globalAlpha = 0.92;
      const grd = ctx.createLinearGradient(x, y, x, y + h);
      grd.addColorStop(0, 'rgba(214,226,244,.92)'); grd.addColorStop(1, 'rgba(130,148,178,.55)');
      ctx.fillStyle = grd;
      roundedRect(ctx, x, y, w, h, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(240,246,255,.85)'; ctx.lineWidth = 1.5; ctx.stroke();
      // sparkle dots
      for (let i = 0; i < Math.max(2, w / 40); i++) {
        const sx = x + 8 + hash(x * 0.1 + i * 3.7) * (w - 16);
        const sy = y + 4 + hash(y * 0.2 + i * 1.9) * Math.max(2, h - 8);
        ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + 0.4 * Math.sin(time * 3 + i)) + ')';
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.restore(); return;
    }
    if (kind === 'crumb') {
      ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 8;
    }
    // body gradient
    const grd = ctx.createLinearGradient(x, y, x, y + h);
    let c1 = pal.plat, c2 = shade(pal.plat, -18);
    if (type === 'wood') { c1 = '#3d2f24'; c2 = '#231a13'; }
    else if (type === 'metal') { c1 = '#3a434c'; c2 = '#1c2227'; }
    else if (type === 'stone') { c1 = '#2f3746'; c2 = '#171d29'; }
    else if (type === 'moss') { c1 = '#26332b'; c2 = '#131c17'; }
    else if (type === 'dream') { c1 = '#38304d'; c2 = '#1a1528'; }
    else if (type === 'ruin') { c1 = '#2e3138'; c2 = '#15171c'; }
    else if (type === 'crumb') { c1 = '#3a3026'; c2 = '#1d1711'; }
    grd.addColorStop(0, c1); grd.addColorStop(1, c2);
    ctx.fillStyle = grd;
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = kind === 'crumb' ? 8 : 12; ctx.shadowOffsetY = 4;
    roundedRect(ctx, x, y, w, h, Math.min(6, h / 2, w / 2)); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

    // top edge highlight
    const topCol = type === 'wood' ? '#a08568' : type === 'metal' ? '#9fb0bd' : type === 'stone' ? '#93a3ba' : type === 'moon' ? '#e8eefb' : type === 'dream' ? '#b3a4d0' : type === 'moss' ? '#8fa287' : '#9aa69a';
    ctx.fillStyle = topCol;
    ctx.globalAlpha = 0.85;
    roundedRect(ctx, x + 2, y + 1, w - 4, Math.min(3, h * 0.2), 2); ctx.fill();
    ctx.globalAlpha = 1;

    // texture details
    const seed = Math.floor(x * 0.37 + y * 0.73);
    if (type === 'wood') {
      ctx.strokeStyle = 'rgba(20,14,10,.55)'; ctx.lineWidth = 1;
      for (let i = 1; i < w / 34; i++) {
        const lx = x + i * 34;
        ctx.beginPath(); ctx.moveTo(lx, y + 2); ctx.lineTo(lx, y + h - 2); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(200,180,150,.25)';
      for (let i = 0; i < w / 68; i++) {
        ctx.beginPath(); ctx.arc(x + 12 + i * 68, y + h * 0.35, 1.5, 0, 6.28); ctx.fill();
      }
    } else if (type === 'metal') {
      ctx.fillStyle = 'rgba(200,215,228,.2)';
      for (let i = 0; i < Math.max(1, w / 44); i++) {
        ctx.beginPath(); ctx.arc(x + 12 + i * 44, y + h * 0.5, 2, 0, 6.28); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(10,14,18,.4)'; ctx.lineWidth = 1;
      const mid = x + w * 0.5;
      ctx.beginPath(); ctx.moveTo(mid, y + 2); ctx.lineTo(mid, y + h - 2); ctx.stroke();
    } else if (type === 'stone' || type === 'ruin') {
      ctx.strokeStyle = 'rgba(8,10,14,.45)'; ctx.lineWidth = 1;
      for (let i = 0; i < Math.max(1, w / 52); i++) {
        const cx = x + 20 + i * 52 + hash(seed + i) * 16;
        ctx.beginPath(); ctx.moveTo(cx, y + 3);
        ctx.lineTo(cx + 6 + hash(seed + i * 2) * 8, y + h * 0.5);
        ctx.lineTo(cx - 3 + hash(seed + i * 3) * 10, y + h - 3); ctx.stroke();
      }
      for (let i = 0; i < w / 60; i++) {
        ctx.fillStyle = 'rgba(200,210,225,.10)';
        ctx.fillRect(x + 14 + i * 60, y + 8 + hash(seed + i * 7) * (h - 14), 18, 2);
      }
    } else if (type === 'moss' || type === 'grass' || type === 'ground') {
      // grass tufts swaying
      ctx.strokeStyle = '#7f927c'; ctx.lineWidth = 1.4;
      for (let i = 0; i < w / 14; i++) {
        const gx = x + 6 + i * 14 + hash(seed + i) * 6;
        const gy = y + 1;
        const sway = Math.sin(time * 1.6 + gx * 0.05) * 3;
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + sway * 0.5, gy - 6, gx + sway, gy - 9 - hash(seed + i * 3) * 5); ctx.stroke();
      }
    } else if (type === 'dream') {
      ctx.strokeStyle = 'rgba(200,185,240,.22)'; ctx.lineWidth = 1;
      for (let i = 0; i < w / 46; i++) {
        ctx.beginPath();
        ctx.arc(x + 24 + i * 46, y + h * 0.5, 7 + hash(seed + i) * 5, 0, Math.PI); ctx.stroke();
      }
    }
    // faint top rim light
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    ctx.fillRect(x + 4, y + 1, w - 8, 1);
    ctx.restore();
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
    r = Math.max(0, Math.min(255, r)); g = Math.max(0, Math.min(255, g)); b = Math.max(0, Math.min(255, b));
    return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
  }

  function drawCrumbCracks(ctx, p, time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.5;
    const x = p.x, y = p.y, w = p.w, h = p.h;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.3, y + 2); ctx.lineTo(x + w * 0.42, y + h * 0.5); ctx.lineTo(x + w * 0.32, y + h - 2);
    ctx.moveTo(x + w * 0.7, y + 2); ctx.lineTo(x + w * 0.62, y + h * 0.6); ctx.lineTo(x + w * 0.74, y + h - 2);
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------- LIGHTS & FX ---------------- */
  function glow(ctx, x, y, r, rgb, a) {
    const g = ctx.createRadialGradient(x, y, r * 0.05, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    g.addColorStop(0.5, 'rgba(' + rgb + ',' + a * 0.35 + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.28); ctx.fill();
  }

  function drawFish(ctx, x, y, t, scale) {
    const s = scale || 1;
    ctx.save();
    ctx.translate(x, y + Math.sin(t * 2.2) * 4);
    glow(ctx, 0, 0, 46 * s, '212,190,130', 0.35);
    ctx.scale(s, s);
    // fish body
    const grd = ctx.createLinearGradient(-14, -8, 14, 8);
    grd.addColorStop(0, '#f4e7bd'); grd.addColorStop(1, '#c9a84f');
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.quadraticCurveTo(-4, -12, 10, -5);
    ctx.quadraticCurveTo(2, 0, 10, 5);
    ctx.quadraticCurveTo(-4, 12, -14, 0);
    ctx.fill();
    // tail
    ctx.beginPath();
    ctx.moveTo(-12, 0); ctx.lineTo(-22, -8 + Math.sin(t * 5) * 2); ctx.lineTo(-19, 0); ctx.lineTo(-22, 8 + Math.sin(t * 5) * 2); ctx.closePath(); ctx.fill();
    // eye
    ctx.fillStyle = '#191510'; ctx.beginPath(); ctx.arc(5, -2, 1.8, 0, 6.28); ctx.fill();
    // fin
    ctx.strokeStyle = 'rgba(120,95,40,.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-2, 0); ctx.quadraticCurveTo(-4, 5, -8, 6); ctx.stroke();
    ctx.restore();
  }

  function drawStar(ctx, x, y, t, got) {
    ctx.save(); ctx.translate(x, y + Math.sin(t * 2 + x * 0.01) * 3);
    const a = got ? 0.15 : 0.75 + 0.2 * Math.sin(t * 3 + y * 0.01);
    glow(ctx, 0, 0, 22, '214,214,223', got ? 0.05 : 0.22);
    ctx.fillStyle = 'rgba(228,228,238,' + a + ')';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? 9 : 3.5;
      const ang = (i / 8) * Math.PI * 2 - Math.PI / 2 + t * 0.4;
      ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawSpikes(ctx, s, t) {
    const x = s.x, y = s.y, w = s.w, h = s.h, dir = s.dir || 'up';
    ctx.save();
    ctx.fillStyle = '#8a8f9c'; ctx.strokeStyle = 'rgba(15,15,20,.8)'; ctx.lineWidth = 1;
    const n = Math.max(2, Math.round(w / 14));
    const step = w / n;
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      if (dir === 'up') { ctx.moveTo(x + i * step, y + h); ctx.lineTo(x + i * step + step / 2, y - 2); ctx.lineTo(x + (i + 1) * step, y + h); }
      else if (dir === 'down') { ctx.moveTo(x + i * step, y); ctx.lineTo(x + i * step + step / 2, y + h + 2); ctx.lineTo(x + (i + 1) * step, y); }
      else if (dir === 'left') { ctx.moveTo(x + w, y + i * step); ctx.lineTo(x - 2, y + i * step + step / 2); ctx.lineTo(x + w, y + (i + 1) * step); }
      else { ctx.moveTo(x, y + i * step); ctx.lineTo(x + w + 2, y + i * step + step / 2); ctx.lineTo(x, y + (i + 1) * step); }
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawVignette(ctx, cw, ch) {
    const g = ctx.createRadialGradient(cw / 2, ch / 2, Math.min(cw, ch) * 0.42, cw / 2, ch / 2, Math.max(cw, ch) * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.52)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
  }
  function drawGrain(ctx, cw, ch) {
    if (!grain) grain = makeGrain();
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = ctx.createPattern(grain, 'repeat');
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }

  return { PAL, hash, h2, roundedRect, drawBackground, drawPlatform, drawCrumbCracks, glow, drawFish, drawStar, drawSpikes, drawVignette, drawGrain };
})();