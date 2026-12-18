/* KOSATKA — input: keyboard + touch */
const Input = (() => {
  const keys = {};
  const pressed = {};
  let touchEnabled = false;
  let joyActive = false, joyId = null, joyX = 0, joyBase = null;
  let jumpTouch = false, jumpTouchPressed = false;
  let dashTouch = false, dashTouchPressed = false;
  let shadowTouch = false, shadowTouchPressed = false;
  let echoTouch = false, echoTouchPressed = false;
  let sens = 1;
  let touchQueue = [];
  let state = { left: false, right: false, up: false, down: false, jump: false, jumpPressed: false, dashPressed: false, shadowPressed: false, echoPressed: false, run: false };

  function keyDown(e) {
    const k = e.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'spacebar'].includes(k) || k === 'w' || k === 'a' || k === 's' || k === 'd' || k === 'shift' || k === 'q' || k === 'e' || k === 'j' || k === 'f') {
      if (e.preventDefault) e.preventDefault();
    }
    if (!keys[k]) {
      if (k === ' ' || k === 'arrowup' || k === 'w') pressed.jump = true;
      if (k === 'shift' || k === 'j') pressed.dash = true;
      if (k === 'q' || k === 'e') pressed.shadow = true;
      if (k === 'f') pressed.echo = true;
    }
    keys[k] = true;
  }
  function keyUp(e) {
    keys[e.key.toLowerCase()] = false;
  }
  function initTouch() {
    const pad = document.getElementById('touchpad');
    if (!pad) return;
    const zone = document.getElementById('t-zone');
    const jumpBtn = document.getElementById('t-jump');
    if (!zone || !jumpBtn) return;

    const extra = document.createElement('div');
    extra.className = 'touch-extra';
    extra.innerHTML = '<button class="touch-btn small" id="t-dash">⇢</button><button class="touch-btn small" id="t-shadow">◐</button><button class="touch-btn small" id="t-echo">♪</button>';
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

    zone.addEventListener('touchstart', e => {
      e.preventDefault();
      const t = e.changedTouches[0];
      joyId = t.identifier; joyBase = { x: t.clientX, y: t.clientY }; joyActive = true; joyX = 0;
    }, { passive: false });
    zone.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === joyId && joyBase) {
          const dx = t.clientX - joyBase.x;
          const r = 46;
          joyX = Math.max(-1, Math.min(1, dx / r)) * sens;
          joyX = Math.max(-1, Math.min(1, joyX));
        }
      }
    }, { passive: false });
    const endJoy = e => {
      for (const t of e.changedTouches) if (t.identifier === joyId) { joyActive = false; joyId = null; joyX = 0; }
    };
    zone.addEventListener('touchend', endJoy, { passive: false });
    zone.addEventListener('touchcancel', endJoy, { passive: false });

    zone.addEventListener('mousedown', e => {
      e.preventDefault();
      joyBase = { x: e.clientX, y: e.clientY }; joyActive = true; joyX = 0;
      const mm = ev => { joyX = Math.max(-1, Math.min(1, (ev.clientX - joyBase.x) / 46)); };
      const mu = () => { joyActive = false; joyX = 0; window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
      window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
    });
  }
  function enableTouch(show) {
    touchEnabled = show;
    const pad = document.getElementById('touchpad');
    if (pad) pad.classList.toggle('show', show);
  }
  function update() {
    const left = keys['arrowleft'] || keys['a'] || (joyActive && joyX < -0.25);
    const right = keys['arrowright'] || keys['d'] || (joyActive && joyX > 0.25);
    const up = keys['arrowup'] || keys['w'] || (joyActive && joyX < -0.6 && false);
    const down = keys['arrowdown'] || keys['s'];
    const jump = keys[' '] || keys['arrowup'] || keys['w'] || jumpTouch;
    state.left = left; state.right = right; state.up = up; state.down = down;
    state.jump = jump;
    state.jumpPressed = !!(pressed.jump || jumpTouchPressed);
    state.dashPressed = !!(pressed.dash || dashTouchPressed);
    state.shadowPressed = !!(pressed.shadow || shadowTouchPressed);
    state.echoPressed = !!(pressed.echo || echoTouchPressed);
    state.run = keys['shift'] || keys['j'];
    // consume
    pressed.jump = false; pressed.dash = false; pressed.shadow = false; pressed.echo = false;
    jumpTouchPressed = false; dashTouchPressed = false; shadowTouchPressed = false; echoTouchPressed = false;
  }
  function setSensitivity(s) { sens = s; }
  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  return { initTouch, enableTouch, update, state, setSensitivity, get touch() { return touchEnabled; } };
})();