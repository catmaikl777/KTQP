/* KOSATKA — UI: screens, save, settings, touch */
const UI = (() => {
  const KEY = 'kosatka_save_v1';
  const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
  const WORLD_BG = [
    'linear-gradient(135deg,#18211c,#0a100d)',
    'linear-gradient(135deg,#2a211b,#100c0a)',
    'linear-gradient(135deg,#202830,#0b0f13)',
    'linear-gradient(135deg,#1b2438,#090e18)',
    'linear-gradient(135deg,#211a31,#0c0915)'
  ];
  let save = null, touchMode = false, hintTimer = null, currentWorld = 0, lastLevel = 0;

  const $ = id => document.getElementById(id);

  function defaultSave() {
    return { completed: {}, settings: { sfx: 80, music: 70, sens: 100, bindings: null, touch: 'auto' } };
  }
  function loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.completed) {
        return { completed: s.completed, settings: Object.assign({ sfx: 80, music: 70, sens: 100, bindings: null, touch: 'auto' }, s.settings || {}) };
      }
    } catch (e) { /* ignore */ }
    return defaultSave();
  }
  function autoTouch() {
    return ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }
  function computeTouchMode() {
    const m = save.settings.touch || 'auto';
    if (m === 'on') return true;
    if (m === 'off') return false;
    return autoTouch();
  }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
  function completedCount() { return Object.keys(save.completed).length; }
  function isUnlocked(idx) { return idx === 0 || !!save.completed[idx - 1] || !!save.completed[idx]; }
  function nextLevel() {
    for (let i = 0; i < LEVELS.length; i++) if (!save.completed[i] && isUnlocked(i)) return i;
    return -1;
  }

  function showScreen(id) {
    for (const el of document.querySelectorAll('.screen')) el.classList.toggle('active', el.id === id);
    const playing = id === null;
    $('hud').classList.toggle('hidden', !playing);
    $('level-buttons').classList.toggle('show', playing);
    Input.enableTouch(playing && touchMode);
  }

  function showHint(text) {
    const el = $('hint-toast');
    if (!el) return;
    clearTimeout(hintTimer);
    if (!text) { el.classList.remove('show'); return; }
    el.textContent = text;
    el.classList.add('show');
    hintTimer = setTimeout(() => el.classList.remove('show'), 4200);
  }

  /* ---------------- menu ---------------- */
  function refreshMenu() {
    const done = completedCount();
    $('btn-continue').style.display = 'none';
    $('btn-collection').style.display = done > 0 ? '' : 'none';
    $('btn-play').textContent = 'играть';
  }

  function openWorlds() {
    const grid = $('world-grid');
    grid.innerHTML = '';
    const done = completedCount();
    WORLDS.forEach(w => {
      const unlocked = done >= w.lockReq;
      let wdone = 0;
      for (let i = 0; i < 10; i++) if (save.completed[w.id * 10 + i]) wdone++;
      const card = document.createElement('div');
      card.className = 'world-card' + (unlocked ? '' : ' locked');
      card.innerHTML =
        '<div class="wc-bg" style="background:' + WORLD_BG[w.id] + '"></div>' +
        '<div class="wc-num">МИР ' + ROMAN[w.id] + '</div>' +
        '<div class="wc-name">' + w.ru + '</div>' +
        '<div class="wc-sub">' + (unlocked ? w.sub : 'нужно пройти ' + w.lockReq + ' уровней') + '</div>' +
        '<div class="wc-prog"><i style="width:' + (wdone * 10) + '%"></i></div>' +
        (unlocked ? '' : '<div class="wc-lock">×</div>');
      if (unlocked) card.addEventListener('click', () => { AudioMan.play('click'); openLevels(w.id); });
      grid.appendChild(card);
    });
  }

  function openLevels(w) {
    currentWorld = w;
    $('lv-title').textContent = 'мир ' + ROMAN[w] + ' · ' + WORLDS[w].ru;
    const grid = $('level-grid');
    grid.innerHTML = '';
    for (let i = 0; i < 10; i++) {
      const idx = w * 10 + i;
      const unlocked = isUnlocked(idx);
      const comp = save.completed[idx];
      const b = document.createElement('button');
      b.className = 'lv-btn' + (unlocked ? '' : ' locked') + (comp ? ' done' : '');
      const rate = comp ? Math.max(1, comp.rating || 1) : 0;
      b.innerHTML = '<span class="lv-n">' + (i + 1) + '</span>' +
        '<span class="lv-st">' + (comp ? '★'.repeat(rate) + '☆'.repeat(3 - rate) : (unlocked ? '·' : '×')) + '</span>' +
        (comp && comp.secret ? '<span class="lv-star">✦</span>' : '');
      if (unlocked) b.addEventListener('click', () => startLevel(idx));
      grid.appendChild(b);
    }
    showScreen('scr-levels');
  }

  function startLevel(idx) {
    AudioMan.init(); AudioMan.resume();
    lastLevel = idx;
    showScreen(null);
    Game.startLevel(idx);
    showHint(LEVELS[idx].hint || '');
  }

  function pauseGame() {
    if (Game.getState() !== 'play') return;
    Game.pause();
    showScreen('scr-pause');
    showHint('');
  }
  function resumeGame() {
    showScreen(null);
    Game.resume();
  }
  function restartLevel() {
    showScreen(null);
    Game.restart();
    showHint(LEVELS[Game.currentLevel()].hint || '');
  }
  function toMenu() {
    Game.stop();
    showScreen('scr-menu');
    refreshMenu();
    showHint('');
  }

  /* ---------------- callbacks from game ---------------- */
  function updateHud(h) {
    const def = LEVELS[h.level];
    $('hud-level').textContent = 'мир ' + ROMAN[def.world] + ' · уровень ' + def.num + '/10 · ' + def.name;
    $('hud-collect').textContent = '✦ ' + h.stars + '/' + h.total + (h.secret ? ' · ✦ секрет' : '');
  }

  function handleWin(idx, stats) {
    const prev = save.completed[idx] || {};
    const rec = {
      rating: Math.max(prev.rating || 0, stats.rating),
      stars: Math.max(prev.stars || 0, stats.stars),
      total: stats.total,
      time: Math.min(prev.time === undefined ? Infinity : prev.time, stats.time),
      secret: !!(prev.secret || stats.secret)
    };
    save.completed[idx] = rec;
    persist();
    $('win-stars').textContent = '★'.repeat(stats.rating) + '☆'.repeat(Math.max(0, 3 - stats.rating));
    const t = stats.time;
    const mm = Math.floor(t / 60), ss = Math.floor(t % 60);
    $('win-time').textContent = 'время ' + mm + ':' + (ss < 10 ? '0' : '') + ss +
      ' · звёзды ' + stats.stars + '/' + stats.total + (stats.secret ? ' · секрет найден' : '');
    const nextBtn = $('btn-next');
    if (idx + 1 < LEVELS.length) { nextBtn.style.display = ''; nextBtn.textContent = 'дальше'; }
    else { nextBtn.style.display = 'none'; }
    showScreen('scr-win');
  }
  function handleDefeat() {
    showScreen('scr-defeat');
  }

  /* ---------------- settings ---------------- */
  const KEY_ACTIONS = [
    { id: 'left', label: 'влево' },
    { id: 'right', label: 'вправо' },
    { id: 'up', label: 'вверх' },
    { id: 'down', label: 'вниз / присесть' },
    { id: 'jump', label: 'прыжок' },
    { id: 'dash', label: 'рывок' },
    { id: 'shadow', label: 'тень-копия' },
    { id: 'echo', label: 'эхо' }
  ];
  let capturingAction = null, capturingBtn = null;

  function keyName(k) {
    if (k === ' ') return 'Пробел';
    if (k === 'shift') return 'Shift';
    if (k === 'control') return 'Ctrl';
    if (k === 'alt') return 'Alt';
    if (k === 'arrowleft') return '←';
    if (k === 'arrowright') return '→';
    if (k === 'arrowup') return '↑';
    if (k === 'arrowdown') return '↓';
    if (k === 'enter') return 'Enter';
    if (k === 'tab') return 'Tab';
    if (k === 'backspace') return 'Backspace';
    if (!k) return '—';
    if (k.length === 1) return k.toUpperCase();
    return k.charAt(0).toUpperCase() + k.slice(1);
  }

  function buildKeyRows() {
    const grid = $('keys-grid');
    if (!grid) return;
    grid.innerHTML = '';
    const b = Input.getBindings();
    for (const a of KEY_ACTIONS) {
      const row = document.createElement('div');
      row.className = 'key-row';
      const lab = document.createElement('span');
      lab.textContent = a.label;
      const btn = document.createElement('button');
      btn.className = 'key-btn';
      btn.dataset.action = a.id;
      btn.textContent = keyName(b[a.id]);
      btn.addEventListener('click', () => startCapture(a.id, btn));
      row.appendChild(lab); row.appendChild(btn);
      grid.appendChild(row);
    }
  }
  function startCapture(action, btn) {
    capturingAction = action; capturingBtn = btn;
    Input.setCapture(true);
    btn.classList.add('capturing');
    btn.textContent = 'нажми…';
  }
  function stopCapture() {
    capturingAction = null; capturingBtn = null;
    Input.setCapture(false);
    buildKeyRows();
  }
  function onCaptureKey(e) {
    if (!capturingAction) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { stopCapture(); return; }
    Input.setKey(capturingAction, e.key);
    if (!save.settings.bindings) save.settings.bindings = {};
    save.settings.bindings = Input.getBindings();
    persist();
    stopCapture();
  }

  function applySettings() {
    AudioMan.setVolumes(save.settings.sfx / 100, save.settings.music / 100);
    Input.setSensitivity(save.settings.sens / 100);
    Input.setBindings(save.settings.bindings || null);
    const s1 = $('set-sfx'), s2 = $('set-music'), s3 = $('set-sens');
    if (s1) s1.value = save.settings.sfx;
    if (s2) s2.value = save.settings.music;
    if (s3) s3.value = save.settings.sens;
    const tSel = $('set-touch');
    if (tSel) tSel.value = save.settings.touch || 'auto';
    touchMode = computeTouchMode();
    buildKeyRows();
  }

  /* ---------------- collection ---------------- */
  function openCollection() {
    let stars = 0, total = 0, secrets = 0;
    for (let i = 0; i < LEVELS.length; i++) {
      const c = save.completed[i];
      total += LEVELS[i].stars.length;
      if (c) { stars += c.stars || 0; if (c.secret) secrets++; }
    }
    $('coll-stats').textContent = 'пройдено ' + completedCount() + ' / 50 · звёзды ' + stars + ' / ' + total + ' · секреты ' + secrets;
    const grid = $('coll-grid');
    grid.innerHTML = '';
    for (let i = 0; i < LEVELS.length; i++) {
      const c = save.completed[i];
      const it = document.createElement('div');
      it.className = 'coll-item' + (c ? ' got' : '');
      it.innerHTML = '<div class="ci-ic">' + (c ? '✦' : '·') + '</div><div>' + (i + 1) + '</div>' +
        (c ? '<div>' + '★'.repeat(Math.max(1, c.rating || 1)) + '</div>' : '');
      grid.appendChild(it);
    }
    showScreen('scr-collection');
  }

  /* ---------------- init ---------------- */
  function init() {
    save = loadSave();
    applySettings();
    touchMode = computeTouchMode();
    Input.initTouch();
    Input.enableTouch(false);

    // hint toast element
    const toast = document.createElement('div');
    toast.id = 'hint-toast';
    $('g-root').appendChild(toast);

    $('btn-play').addEventListener('click', () => {
      AudioMan.play('click');
      const n = nextLevel();
      if (n < 0) { openWorlds(); showScreen('scr-worlds'); }
      else startLevel(n);
    });
    $('btn-continue').addEventListener('click', () => { AudioMan.play('click'); const n = nextLevel(); if (n >= 0) startLevel(n); });
    $('btn-worlds').addEventListener('click', () => { AudioMan.play('click'); openWorlds(); showScreen('scr-worlds'); });
    $('btn-collection').addEventListener('click', () => { AudioMan.play('click'); openCollection(); });
    $('btn-settings').addEventListener('click', () => { AudioMan.play('click'); buildKeyRows(); showScreen('scr-settings'); });

    window.addEventListener('keydown', onCaptureKey, true);
    const keysReset = $('btn-keys-reset');
    if (keysReset) keysReset.addEventListener('click', () => {
      AudioMan.play('click');
      save.settings.bindings = null; persist();
      Input.setBindings(null); buildKeyRows();
    });

    for (const b of document.querySelectorAll('.btn.back, [data-back]')) {
      b.addEventListener('click', () => {
        AudioMan.play('click');
        const target = b.getAttribute('data-back') || 'scr-menu';
        showScreen(target);
        if (target === 'scr-menu') refreshMenu();
        if (target === 'scr-worlds') openWorlds();
      });
    }

    $('btn-resume').addEventListener('click', () => { AudioMan.play('click'); resumeGame(); });
    $('btn-restart').addEventListener('click', () => { AudioMan.play('click'); restartLevel(); });
    $('btn-pause-menu').addEventListener('click', () => { AudioMan.play('click'); toMenu(); });
    $('btn-restart-level').addEventListener('click', () => { AudioMan.play('click'); restartLevel(); });
    $('btn-pause').addEventListener('click', () => { AudioMan.play('click'); pauseGame(); });
    $('btn-back-level').addEventListener('click', () => {
      AudioMan.play('click');
      const def = LEVELS[Game.currentLevel()];
      Game.stop();
      openLevels(def.world);
    });

    $('btn-next').addEventListener('click', () => {
      AudioMan.play('click');
      const n = Game.currentLevel() + 1;
      if (n < LEVELS.length) startLevel(n); else toMenu();
    });
    $('btn-win-menu').addEventListener('click', () => { AudioMan.play('click'); toMenu(); });
    $('btn-retry').addEventListener('click', () => { AudioMan.play('click'); restartLevel(); });
    $('btn-defeat-menu').addEventListener('click', () => { AudioMan.play('click'); toMenu(); });

    const s1 = $('set-sfx'), s2 = $('set-music'), s3 = $('set-sens');
    s1.addEventListener('input', () => { save.settings.sfx = +s1.value; persist(); applySettings(); });
    s2.addEventListener('input', () => { save.settings.music = +s2.value; persist(); applySettings(); });
    s3.addEventListener('input', () => { save.settings.sens = +s3.value; persist(); applySettings(); });
    const tSel = $('set-touch');
    if (tSel) tSel.addEventListener('change', () => {
      save.settings.touch = tSel.value; persist(); applySettings();
      AudioMan.play('click');
    });
    $('btn-reset').addEventListener('click', () => {
      if (window.confirm('Сбросить весь прогресс?')) {
        save = defaultSave(); persist(); applySettings(); refreshMenu(); showScreen('scr-menu');
      }
    });

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      const st = Game.getState();
      if (k === 'escape' || k === 'p') {
        if (st === 'play') pauseGame();
        else if (st === 'paused' && $('scr-pause').classList.contains('active')) resumeGame();
      }
      if (k === 'r' && (st === 'play' || st === 'dying' || st === 'dead')) restartLevel();
    });

    refreshMenu();
    showScreen('scr-menu');
  }

  return { init, handleWin, handleDefeat, updateHud, showScreen };
})();