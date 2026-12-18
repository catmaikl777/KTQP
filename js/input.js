/* KOSATKA — input: keyboard (customizable bindings) + touch */
const Input = (() => {
  const DEFAULT_BINDINGS = {
    left: 'a', right: 'd', up: 'w', down: 's',
    jump: ' ', dash: 'shift', shadow: 'q', echo: 'f'
  };
  const ACTION_ORDER = ['left', 'right', 'up', 'down', 'jump', 'dash', 'shadow', 'echo'];
  const FALLBACK = {
    left: ['arrowleft'], right: ['arrowright'], up: ['arrowup'], down: ['arrowdown'],
    jump: ['arrowup'], dash: [], shadow: [], echo: []
  };
  let bindings = Object.assign({}, DEFAULT_BINDINGS);
  let captureMode = false;

  const keys = {};
  const pressed = {};
  let touchEnabled = false;
  let joyActive = false, joyId = null, joyX = 0, joyY = 0, joyBase = null;
  let joyEl = null, knobEl = null;
  let jumpTouch = false, jumpTouchPressed = false;
  let dashTouchPressed = false, shadowTouchPressed = false, echoTouchPressed = false;
  let sens = 1;
  let state = { left: false, right: false, up: false, down: false, jump: false, jumpPressed: false, dashPressed: false, shadowPressed: false, echoPressed: false, run: false };

  const IC = {
    dash: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6l6 6-6 6M12 6l6 6-6 6"/></svg>',
    shadow: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4a8 8 0 1 0 5 14 7 7 0 0 1-5-14z"/></svg>',
    echo: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.3"/><path d="M9.5 8.5a5 5 0 0 1 0 7M12.5 6a8.5 8.5 0 0 1 0 12M15.5 3.5a12 12 0 0 1 0 17"/></svg>'
  };

  function norm(k) {
    k = String(k || '').toLowerCase();
    if (k === 'spacebar' || k === 'space') return ' ';
    return k;
  }
  function isBoundKey(k) {
    for (const a of ACTION_ORDER) {
      if (bindings[a] === k) return true;
      if ((FALLBACK[a] || []).indexOf(k) !== -1) return true;
    }
    return false;
  }
  function matchDown(action, k) {
    return bindings[action] === k || (FALLBACK[action] || []).indexOf(k) !== -1;
  }

  function keyDown(e) {
    if (captureMode) return;
    const k = norm(e.key);
    if (!k) return;
    if (isBoundKey(k) && e.preventDefault) e.preventDefault();
    if (!keys[k]) {
      if (matchDown('jump', k)) pressed.jump = true;
      if (matchDown('dash', k)) pressed.dash = true;
      if (matchDown('shadow', k)) pressed.shadow = true;
      if (matchDown('echo', k)) pressed.echo = true;
    }
    keys[k] = true;
  }
  function keyUp(e) {
    keys[norm(e.key)] = false;
  }
  function clearKeys() { for (const k in keys) keys[k] = false; }

  function initTouch() {
    const pad = document.getElementById('touchpad');
    if (!pad) return;
    const zone = document.getElementById('t-zone');
    const jumpBtn = document.getElementById('t-jump');
    if (!zone || !jumpBtn || document.getElementById('t-dash')) return;

    const extra = document.createElement('div');
    extra.className = 'touch-extra';
    extra.innerHTML =
      '<button class="touch-btn small" id="t-dash" aria-label="рывок">' + IC.dash + '</button>' +
      '<button class="touch-btn small" id="t-shadow" aria-label="тень-копия">' + IC.shadow + '</button>' +
      '<button class="touch-btn small" id="t-echo" aria-label="эхо">' + IC.echo + '</button>';
    pad.appendChild(extra);
    const dashBtn = document.getElementById('t-dash');
    const shadowBtn = document.getElementById('t-shadow');
    const echoBtn = document.getElementById('t-echo');

    function bindHold(el, on, off) {
      el.addEventListener('touchstart', e => { e.preventDefault(); on(); }, { passive: false });
      el.addEventListener('touchend', e => { e.preventDefault(); off && off(); }, { passive: false });
      el.addEventListener('touchcancel', e => { e.preventDefault(); off && off(); }, { passive: false });
      el.addEventListener('mousedown', e => { e.preventDefault(); on(); });
      el.addEventListener('mouseup', e => { e.preventDefault(); off && off(); });
    }
    bindHold(jumpBtn, () => { if (!jumpTouch) jumpTouchPressed = true; jumpTouch = true; }, () => { jumpTouch = false; });
    bindHold(dashBtn, () => { dashTouchPressed = true; }, null);
    bindHold(shadowBtn, () => { shadowTouchPressed = true; }, null);
    bindHold(echoBtn, () => { echoTouchPressed = true; }, null);

    joyEl = document.getElementById('t-joy');
    knobEl = document.getElementById('t-knob');

    function joySet(dx, dy) {
      const r = 44;
      joyX = Math.max(-1, Math.min(1, (dx / r) * sens));
      joyY = Math.max(-1, Math.min(1, (dy / r) * sens));
    }

    zone.addEventListener('touchstart', e => {
      e.preventDefault();
      const t = e.changedTouches[0];
      joyId = t.identifier; joyBase = { x: t.clientX, y: t.clientY }; joyActive = true; joyX = 0; joyY = 0;
    }, { passive: false });
    zone.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joyId && joyBase) joySet(t.clientX - joyBase.x, t.clientY - joyBase.y);
      }
    }, { passive: false });
    const endJoy = e => {
      for (const t of e.changedTouches) if (t.identifier === joyId) { joyActive = false; joyId = null; joyX = 0; joyY = 0; }
    };
    zone.addEventListener('touchend', endJoy, { passive: false });
    zone.addEventListener('touchcancel', endJoy, { passive: false });

    zone.addEventListener('mousedown', e => {
      e.preventDefault();
      joyBase = { x: e.clientX, y: e.clientY }; joyActive = true; joyX = 0; joyY = 0;
      const mm = ev => joySet(ev.clientX - joyBase.x, ev.clientY - joyBase.y);
      const mu = () => { joyActive = false; joyX = 0; joyY = 0; window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
      window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
    });
  }
  function enableTouch(show) {
    touchEnabled = show;
    const pad = document.getElementById('touchpad');
    if (pad) pad.classList.toggle('show', show);
    if (document.body) document.body.classList.toggle('touch-mode', !!show);
  }
  function update() {
    const kb = a => !!keys[bindings[a]] || (FALLBACK[a] || []).some(k => keys[k]);
    state.left = kb('left') || (joyActive && joyX < -0.3);
    state.right = kb('right') || (joyActive && joyX > 0.3);
    state.up = kb('up') || (joyActive && joyY < -0.5);
    state.down = kb('down') || (joyActive && joyY > 0.5);
    state.jump = kb('jump') || jumpTouch;
    state.jumpPressed = !!(pressed.jump || jumpTouchPressed);
    state.dashPressed = !!(pressed.dash || dashTouchPressed);
    state.shadowPressed = !!(pressed.shadow || shadowTouchPressed);
    state.echoPressed = !!(pressed.echo || echoTouchPressed);
    state.run = kb('dash');
    // consume
    pressed.jump = false; pressed.dash = false; pressed.shadow = false; pressed.echo = false;
    jumpTouchPressed = false; dashTouchPressed = false; shadowTouchPressed = false; echoTouchPressed = false;
    // visual joystick knob
    if (knobEl) knobEl.style.transform = 'translate(' + (joyX * 30).toFixed(1) + 'px,' + (joyY * 30).toFixed(1) + 'px)';
    if (joyEl) joyEl.classList.toggle('active', joyActive);
  }
  function setSensitivity(s) { sens = s; }

  /* ---------- key bindings ---------- */
  function setBindings(obj) {
    bindings = Object.assign({}, DEFAULT_BINDINGS);
    if (obj && typeof obj === 'object') {
      for (const a of ACTION_ORDER) {
        if (typeof obj[a] === 'string' && obj[a].length) bindings[a] = norm(obj[a]);
      }
    }
  }
  function getBindings() { return Object.assign({}, bindings); }
  function setKey(action, key) {
    if (ACTION_ORDER.indexOf(action) === -1) return;
    const k = norm(key);
    if (!k) return;
    for (const a of ACTION_ORDER) {
      if (a !== action && bindings[a] === k) {
        const prev = bindings[action];
        bindings[a] = prev;
      }
    }
    bindings[action] = k;
  }
  function setCapture(on) {
    captureMode = !!on;
    if (captureMode) clearKeys();
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', clearKeys);
  return {
    initTouch, enableTouch, update, state, setSensitivity,
    setBindings, getBindings, setKey, setCapture, ACTION_ORDER, DEFAULT_BINDINGS,
    get touch() { return touchEnabled; }
  };
})();