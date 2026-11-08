(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const t = (key, params) => window.SnapResI18N.t(key, params);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const keyOf = (w, h) => `${w}x${h}`;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const splash = $('splashOverlay');
  setTimeout(() => {
    splash.classList.add('hide');
    setTimeout(() => splash.classList.add('done'), reduceMotion ? 0 : 850);
  }, reduceMotion ? 350 : 1900);

  const bridge = window.snapres || null;
  if (!bridge) console.info('[SnapRes] No native bridge found on window.snapres, running in demo mode. Buttons will animate but will not touch your actual display.');

  const demo = {
    driver: 'enabled',
    available: new Set(['1920x1080', '2560x1440', '3840x2160', '1440x1080']),
    listeners: new Set(),
  };

  let toastTimer;
  function showToast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  async function callBridge(fn, fallback) {
    try {
      return await fn();
    } catch (err) {
      console.error('[SnapRes] Bridge call failed:', err);
      showToast(t('bridge_error_toast'));
      return fallback;
    }
  }

  const Bridge = {
    applyResolution: (w, h) =>
      callBridge(
        () => (bridge ? bridge.applyResolution(w, h) : wait(120).then(() => ({ ok: demo.available.has(keyOf(w, h)) }))),
        { ok: false }
      ),
    getAvailability: () =>
      callBridge(
        () => (bridge ? bridge.getDisplayContext() : Promise.resolve({ ok: true, available: [...demo.available] })),
        { ok: false, available: [] }
      ),
    addResolution: (w, h) =>
      callBridge(
        () => (bridge ? bridge.addResolution(w, h) : demoAdd(w, h)),
        { status: 'error' }
      ),
    fixScaling: () => callBridge(() => (bridge ? bridge.fixScaling() : demoFixScaling()), 'error'),
    removeResolution: (w, h) =>
      callBridge(
        () => (bridge ? bridge.removeResolution(w, h) : demoRemove(w, h)),
        { status: 'error' }
      ),
    onAddProgress: (cb) => {
      if (bridge) return bridge.onAddProgress(cb);
      demo.listeners.add(cb);
      return () => demo.listeners.delete(cb);
    },
    checkDriverStatus: () =>
      callBridge(() => (bridge ? bridge.checkDriverStatus() : wait(450).then(() => demo.driver)), 'not_found'),
    disableDriver: () =>
      callBridge(
        () => (bridge ? bridge.disableDriver() : wait(800).then(() => ((demo.driver = 'disabled'), 'disabled'))),
        demo.driver
      ),
    enableDriver: () =>
      callBridge(
        () => (bridge ? bridge.enableDriver() : wait(800).then(() => ((demo.driver = 'enabled'), 'enabled'))),
        demo.driver
      ),
  };

  async function demoAdd(w, h) {
    demo.listeners.forEach((cb) => cb('granted'));
    await wait(1800);
    demo.listeners.forEach((cb) => cb('verifying'));
    await wait(900);
    demo.available.add(keyOf(w, h));
    return { status: 'added', available: [...demo.available] };
  }

  async function demoFixScaling() {
    await wait(1400);
    return 'fixed';
  }

  async function demoRemove(w, h) {
    if (!demo.available.has(keyOf(w, h))) return { status: 'not_added' };
    demo.listeners.forEach((cb) => cb('granted'));
    await wait(1800);
    demo.listeners.forEach((cb) => cb('verifying'));
    await wait(900);
    demo.available.delete(keyOf(w, h));
    return { status: 'removed', available: [...demo.available] };
  }

  const root = document.documentElement;
  $('themeToggle').addEventListener('click', (e) => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try {
      localStorage.setItem('snapres-theme', next);
    } catch (_) {}
    if (reduceMotion) return;

    const rect = document.body.getBoundingClientRect();
    const x = e.clientX;
    const y = e.clientY;
    const endRadius = Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y)) * 1.15;
    const flash = document.createElement('div');
    flash.className = 'snap-flash';
    flash.style.setProperty('--flash-blend', next === 'dark' ? 'multiply' : 'screen');
    document.body.appendChild(flash);
    flash
      .animate(
        [
          { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: 0.55 },
          { clipPath: `circle(${endRadius}px at ${x}px ${y}px)`, opacity: 0 },
        ],
        { duration: 520, easing: 'cubic-bezier(.16,1,.3,1)' }
      )
      .finished.then(() => flash.remove(), () => flash.remove());
  });

  function flashMsg(boxId, textId, text, ok) {
    const box = $(boxId);
    $(textId).textContent = text;
    box.classList.remove('ok', 'bad');
    box.classList.add(ok ? 'ok' : 'bad');
    box.classList.add('show');
    clearTimeout(box._t);
    box._t = setTimeout(() => box.classList.remove('show'), 2600);
  }

  const STRETCH_LIST = [['1920x1440', 1920, 1440], ['1440x1080', 1440, 1080], ['1600x1080', 1600, 1080], ['1280x1080', 1280, 1080], ['1280x1024', 1280, 1024], ['1280x960', 1280, 960], ['1568x1080', 1568, 1080]];
  const REVERT_LIST = [['1920x1080', 1920, 1080], ['2560x1440', 2560, 1440], ['3840x2160', 3840, 2160]];

  const RING = '<span class="ring"><svg viewBox="0 0 40 40"><rect class="bar" x="17" y="2" width="6" height="12" rx="3"/><rect class="bar" x="17" y="26" width="6" height="12" rx="3"/><rect class="bar" x="2" y="17" width="12" height="6" rx="3"/><rect class="bar" x="26" y="17" width="12" height="6" rx="3"/></svg></span>';
  const ICON_PATHS = { yes: 'M20 6 9 17l-5-5', no: 'M18 6 6 18M6 6l12 12', checking: 'M21 12a9 9 0 1 1-6.2-8.55', unknown: '' };
  const BADGE_KEYS = { yes: 'res_available', no: 'res_unavailable', checking: 'res_checking', unknown: '' };

  function resButton(label, w, h, extraClass) {
    return (
      `<button class="res-btn${extraClass || ''}" data-key="${keyOf(w, h)}" data-w="${w}" data-h="${h}" data-avail="unknown">` +
      `<span class="wave"></span>${RING}<span class="label">${label}</span>` +
      `<span class="add-hint" data-i18n="res_add_to_windows">${t('res_add_to_windows')}</span>` +
      '<span class="res-info" role="button" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M12 11v6M12 7.5v.01"/></svg></span>' +
      '<span class="res-badge"><svg viewBox="0 0 24 24"><path d=""/></svg><span class="res-badge-text"></span></span></button>'
    );
  }

  let availableSet = null;
  const pendingKeys = new Set();

  function stateFor(key) {
    if (pendingKeys.has(key)) return 'checking';
    if (!availableSet) return 'unknown';
    return availableSet.has(key) ? 'yes' : 'no';
  }

  function paintButton(btn) {
    const state = stateFor(btn.dataset.key);
    const stamp = state + '|' + window.SnapResI18N.currentLang();
    if (btn._stamp === stamp) return;
    btn._stamp = stamp;
    btn.dataset.avail = state;
    btn.querySelector('.res-badge path').setAttribute('d', ICON_PATHS[state]);
    const info = btn.querySelector('.res-info');
    const infoLabel = t('res_info_label');
    info.setAttribute('title', infoLabel);
    info.setAttribute('aria-label', infoLabel);
    btn.querySelector('.res-badge-text').textContent = BADGE_KEYS[state] ? t(BADGE_KEYS[state]) : '';
  }

  function paintAll() {
    document.querySelectorAll('.res-btn').forEach(paintButton);
  }

  async function refreshAvailability() {
    const result = await Bridge.getAvailability();
    if (!result || !result.ok) return;
    availableSet = new Set(result.available);
    paintAll();
  }

  const stretchGrid = $('stretchGrid');
  const revertGrid = $('revertGrid');
  const profilesGrid = $('profilesGrid');
  stretchGrid.innerHTML = STRETCH_LIST.map(([label, w, h]) => resButton(label, w, h)).join('');
  revertGrid.innerHTML = REVERT_LIST.map(([label, w, h]) => resButton(label, w, h)).join('');

  function clearActive() {
    document.querySelectorAll('#stretchGrid .res-btn.active, #revertGrid .res-btn.active').forEach((b) => b.classList.remove('active'));
  }

  function restartSnap(el) {
    el.classList.remove('snap');
    void el.offsetWidth;
    el.classList.add('snap');
  }

  async function applyAndReveal({ btn, statusBox, statusText, w, h, onSuccess }) {
    if (btn) btn.classList.add('pending');
    const result = await Bridge.applyResolution(w, h);
    if (btn) btn.classList.remove('pending');

    if (!result || !result.ok) {
      flashMsg(statusBox, statusText, t('resolution_error'), false);
      showToast(t('toast_switch_failed'));
      return false;
    }

    if (btn) restartSnap(btn);
    if (onSuccess) onSuccess();
    flashMsg(statusBox, statusText, t('resolution_success', { w, h }), true);
    showToast(t('toast_switched', { w, h }));
    return true;
  }

  function pickResolution(btn, w, h) {
    return applyAndReveal({
      btn,
      statusBox: 'mainStatus',
      statusText: 'mainStatusText',
      w,
      h,
      onSuccess: () => {
        clearActive();
        if (btn.closest('#stretchGrid, #revertGrid')) btn.classList.add('active');
      },
    });
  }

  const dialogOverlay = $('dialogOverlay');
  const dialog = $('dialog');
  const dialogTitle = $('dialogTitle');
  const dialogText = $('dialogText');
  const dialogOk = $('dialogOk');
  let dialogOpen = false;

  function syncPaused() {
    document.body.classList.toggle('paused', dialogOpen || document.hidden || !document.hasFocus());
  }

  function openDialog(state, title, text) {
    dialog.dataset.state = state;
    dialogTitle.textContent = title;
    dialogText.textContent = text;
    dialogOpen = true;
    dialogOverlay.classList.add('open');
    syncPaused();
    if (state !== 'loading') dialogOk.focus({ preventScroll: true });
  }

  function closeDialog() {
    dialogOpen = false;
    dialogOverlay.classList.remove('open');
    syncPaused();
  }

  function dismissDialog() {
    if (dialogOpen && dialog.dataset.state !== 'loading') closeDialog();
  }

  dialogOk.addEventListener('click', dismissDialog);
  window.addEventListener('blur', syncPaused);
  window.addEventListener('focus', syncPaused);
  document.addEventListener('visibilitychange', syncPaused);

  const ADD_ERRORS = {
    out_of_range: 'add_error_out_of_range',
    no_edid: 'add_error_no_edid',
    no_space: 'add_error_no_space',
    not_applied: 'add_error_not_applied',
  };

  let addBusy = false;

  async function startAdd(w, h) {
    addBusy = true;
    const key = keyOf(w, h);
    pendingKeys.add(key);
    paintAll();

    const stopListening = Bridge.onAddProgress((stage) => {
      if (stage === 'granted') {
        openDialog('loading', t('add_busy_title'), t('add_busy_sub'));
      } else if (stage === 'verifying') {
        dialogText.textContent = t('add_checking_sub');
      }
    });

    const result = (await Bridge.addResolution(w, h)) || { status: 'error' };
    stopListening();
    pendingKeys.delete(key);

    if (result.available) {
      availableSet = new Set(result.available);
    } else if (result.status !== 'denied' && result.status !== 'busy') {
      await refreshAvailability();
    }
    paintAll();

    if (result.status === 'added') {
      openDialog('success', t('add_success_title'), t('add_success_body', { w, h }));
    } else if (result.status === 'denied') {
      closeDialog();
      showToast(t('toast_admin_cancelled'));
    } else if (result.status === 'busy') {
      closeDialog();
    } else {
      openDialog('error', t('add_error_title'), t(ADD_ERRORS[result.status] || 'add_error_generic', { w, h }));
    }

    addBusy = false;
    setTimeout(refreshAvailability, 1500);
  }

  const REMOVE_ERRORS = {
    not_added: 'remove_error_not_added',
    no_edid: 'add_error_no_edid',
    not_applied: 'remove_error_not_applied',
  };

  async function startRemove(w, h) {
    addBusy = true;
    const key = keyOf(w, h);
    pendingKeys.add(key);
    paintAll();

    const stopListening = Bridge.onAddProgress((stage) => {
      if (stage === 'granted') {
        openDialog('loading', t('remove_busy_title'), t('add_busy_sub'));
      } else if (stage === 'verifying') {
        dialogText.textContent = t('add_checking_sub');
      }
    });

    const result = (await Bridge.removeResolution(w, h)) || { status: 'error' };
    stopListening();
    pendingKeys.delete(key);

    if (result.available) {
      availableSet = new Set(result.available);
    } else if (result.status !== 'denied' && result.status !== 'busy') {
      await refreshAvailability();
    }
    paintAll();

    if (result.status === 'removed') {
      const btn = document.querySelector(`.res-btn.active[data-key="${key}"]`);
      if (btn) btn.classList.remove('active');
      openDialog('success', t('remove_success_title'), t('remove_success_body', { w, h }));
    } else if (result.status === 'denied') {
      closeDialog();
      showToast(t('toast_admin_cancelled'));
    } else if (result.status === 'busy') {
      closeDialog();
    } else {
      openDialog('error', t('remove_error_title'), t(REMOVE_ERRORS[result.status] || 'add_error_generic', { w, h }));
    }

    addBusy = false;
    setTimeout(refreshAvailability, 1500);
  }

  const resMenu = $('resMenu');
  const resMenuRemove = $('resMenuRemove');
  let menuTarget = null;

  function closeResMenu() {
    resMenu.classList.remove('open');
    menuTarget = null;
  }

  $('scrollArea').addEventListener('contextmenu', (e) => {
    const btn = e.target.closest('.res-btn');
    if (!btn) return;
    e.preventDefault();
    if (addBusy || dialogOpen || btn.dataset.avail !== 'yes' || (btn.closest('#profilesGrid') && selectMode)) {
      closeResMenu();
      return;
    }
    menuTarget = btn;
    const width = resMenu.offsetWidth;
    const height = resMenu.offsetHeight;
    resMenu.style.left = Math.max(8, Math.min(e.clientX, window.innerWidth - width - 8)) + 'px';
    resMenu.style.top = Math.max(8, Math.min(e.clientY, window.innerHeight - height - 8)) + 'px';
    resMenu.classList.add('open');
  });

  resMenuRemove.addEventListener('click', () => {
    const btn = menuTarget;
    closeResMenu();
    if (btn && !addBusy) startRemove(+btn.dataset.w, +btn.dataset.h);
  });

  document.addEventListener('pointerdown', (e) => {
    if (resMenu.classList.contains('open') && !resMenu.contains(e.target)) closeResMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeResMenu();
  });
  window.addEventListener('blur', closeResMenu);
  $('scrollArea').addEventListener('scroll', closeResMenu, { passive: true });

  window.addEventListener('focus', () => {
    document.body.style.pointerEvents = 'none';
    requestAnimationFrame(() => {
      document.body.style.pointerEvents = '';
    });
  });

  function onResClick(btn, e) {
    btn.blur();
    if (addBusy) return;

    const w = +btn.dataset.w;
    const h = +btn.dataset.h;

    if (btn.closest('#profilesGrid') && selectMode) {
      const key = btn.dataset.key;
      if (selectedKeys.has(key)) selectedKeys.delete(key);
      else selectedKeys.add(key);
      btn.classList.toggle('selected', selectedKeys.has(key));
      renderHeadRight();
      return;
    }

    if (btn.dataset.avail === 'no') {
      startAdd(w, h);
      return;
    }

    const rect = btn.getBoundingClientRect();
    btn.style.setProperty('--wx', ((e.clientX - rect.left) / rect.width) * 100 + '%');
    btn.style.setProperty('--wy', ((e.clientY - rect.top) / rect.height) * 100 + '%');

    if (btn.closest('#profilesGrid')) {
      applyAndReveal({ btn, statusBox: 'customStatus', statusText: 'customStatusText', w, h, onSuccess: clearActive });
    } else {
      pickResolution(btn, w, h);
    }
  }

  $('scrollArea').addEventListener('click', (e) => {
    if (e.target.closest('.res-info')) {
      e.stopPropagation();
      const holder = e.target.closest('.res-btn');
      if (holder) holder.blur();
      if (!addBusy && !dialogOpen) openDialog('info', t('res_info_title'), t('res_info_body'));
      return;
    }
    const btn = e.target.closest('.res-btn');
    if (btn) onResClick(btn, e);
  });

  const customInput = $('customInput');
  const saveProfileBtn = $('saveProfileBtn');
  const applyBtn = $('applyBtn');
  const customError = $('customError');
  const customErrorText = $('customErrorText');

  window.addEventListener('keydown', (e) => {
    if (dialogOpen) {
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        dismissDialog();
      }
      return;
    }
    if (document.querySelector('.overlay.open')) return;
    if (document.activeElement === customInput) return;
    const n = parseInt(e.key, 10);
    if (!(n >= 1 && n <= STRETCH_LIST.length)) return;
    const btn = stretchGrid.children[n - 1];
    if (btn.dataset.avail === 'no') {
      flashMsg('mainStatus', 'mainStatusText', t('shortcut_unavailable', { w: btn.dataset.w, h: btn.dataset.h }), false);
      return;
    }
    btn.click();
  });

  let profiles = [];
  let selectMode = false;
  let selectedKeys = new Set();

  async function loadProfiles() {
    if (bridge && bridge.getProfiles) {
      try {
        return await bridge.getProfiles();
      } catch (_) {
        return [];
      }
    }
    try {
      return JSON.parse(localStorage.getItem('snapres-profiles') || '[]');
    } catch (_) {
      return [];
    }
  }

  async function persistProfiles() {
    if (bridge && bridge.saveProfiles) {
      try {
        await bridge.saveProfiles(profiles);
      } catch (_) {}
      return;
    }
    try {
      localStorage.setItem('snapres-profiles', JSON.stringify(profiles));
    } catch (_) {}
  }

  let customErrorTimer = null;
  function hideCustomError() {
    customError.classList.remove('show');
    clearTimeout(customErrorTimer);
    customErrorTimer = null;
  }
  function showCustomError(text) {
    customErrorText.textContent = text;
    customError.classList.add('show');
    clearTimeout(customErrorTimer);
    customErrorTimer = setTimeout(hideCustomError, 3500);
  }

  function parseCustom(text) {
    const m = text.trim().match(/^(\d{2,5})\s*[x, ]\s*(\d{2,5})$/);
    return m ? [parseInt(m[1], 10), parseInt(m[2], 10)] : null;
  }

  customInput.addEventListener('input', () => {
    if (customInput.value.trim()) {
      saveProfileBtn.classList.remove('hidden');
    } else {
      saveProfileBtn.classList.add('hidden');
      hideCustomError();
    }
  });
  customInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') applyCustom();
  });

  async function applyCustom() {
    if (addBusy) return;
    const parsed = parseCustom(customInput.value);
    if (!parsed) {
      flashMsg('customStatus', 'customStatusText', t('custom_error_full_res'), false);
      return;
    }
    const [w, h] = parsed;
    if (availableSet && !availableSet.has(keyOf(w, h))) {
      flashMsg('customStatus', 'customStatusText', t('custom_not_available', { w, h }), false);
      return;
    }
    await applyAndReveal({ btn: applyBtn, statusBox: 'customStatus', statusText: 'customStatusText', w, h, onSuccess: clearActive });
  }
  applyBtn.addEventListener('click', applyCustom);

  function saveProfile() {
    const parsed = parseCustom(customInput.value);
    if (!parsed) {
      showCustomError(t('save_profile_error_full_res'));
      return;
    }
    const [w, h] = parsed;
    const sw = window.screen.width;
    const sh = window.screen.height;
    if (w > sw * 2 || h > sh * 2) {
      showCustomError(t('save_profile_error_too_large', { w: sw, h: sh }));
      return;
    }
    if (profiles.some((p) => p.width === w && p.height === h)) {
      showCustomError(t('save_profile_error_duplicate'));
      return;
    }
    restartSnap(saveProfileBtn);
    const newKey = keyOf(w, h);
    profiles.push({ label: newKey, width: w, height: h });
    hideCustomError();
    renderProfiles(newKey);
    persistProfiles();
  }
  saveProfileBtn.addEventListener('click', saveProfile);

  const profilesPanel = $('profilesPanel');
  const profilesHeadRight = $('profilesHeadRight');

  function renderProfiles(enteringKey) {
    profilesGrid.classList.toggle('selecting', selectMode);
    profilesGrid.innerHTML = profiles
      .map((p) => {
        const key = keyOf(p.width, p.height);
        let cls = selectedKeys.has(key) ? ' selected' : '';
        if (key === enteringKey) cls += ' tile-in';
        return resButton(p.label, p.width, p.height, cls);
      })
      .join('');
    profilesPanel.classList.toggle('show', profiles.length > 0);
    paintAll();
  }

  function removeProfilesThenRender(keys) {
    const leaving = [...profilesGrid.querySelectorAll('.res-btn')].filter((b) => keys.has(b.dataset.key));
    profiles = profiles.filter((p) => !keys.has(keyOf(p.width, p.height)));
    persistProfiles();
    if (!leaving.length) {
      renderProfiles();
      return;
    }
    leaving.forEach((b) => b.classList.add('tile-out'));
    setTimeout(() => renderProfiles(), 220);
  }

  const TRASH_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6"/></svg>';

  function renderHeadRight() {
    if (selectMode) {
      profilesHeadRight.innerHTML =
        `<span class="text-link" style="cursor:default;color:var(--text-3)">${t('selected_count', { n: selectedKeys.size })}</span>` +
        `<span class="text-link" id="cancelSelect">${t('cancel')}</span>` +
        `<div class="done-btn" id="doneSelect">${t('done')}</div>`;
    } else {
      profilesHeadRight.innerHTML = `<div class="clear-trigger" id="clearTrigger">${TRASH_ICON}<span>${t('clear')}</span></div>`;
    }
  }

  profilesHeadRight.addEventListener('click', (e) => {
    const target = e.target.closest('#cancelSelect, #doneSelect, #clearTrigger');
    if (!target) return;
    if (target.id === 'cancelSelect') exitSelectMode();
    else if (target.id === 'doneSelect') confirmDeleteSelected();
    else toggleClearPopup();
  });

  const clearPopup = $('clearPopup');

  function positionClearPopup() {
    const trigger = $('clearTrigger');
    if (!trigger) return;
    const r = trigger.getBoundingClientRect();
    clearPopup.style.top = r.bottom + 8 + 'px';
    clearPopup.style.left = r.right - clearPopup.offsetWidth + 'px';
  }
  function toggleClearPopup() {
    const opening = !clearPopup.classList.contains('open');
    if (opening) positionClearPopup();
    clearPopup.classList.toggle('open', opening);
  }
  function enterSelectMode() {
    clearPopup.classList.remove('open');
    selectMode = true;
    selectedKeys = new Set();
    renderHeadRight();
    renderProfiles();
  }
  function exitSelectMode() {
    selectMode = false;
    selectedKeys = new Set();
    renderHeadRight();
    renderProfiles();
  }
  function confirmDeleteSelected() {
    const keys = selectedKeys;
    selectMode = false;
    selectedKeys = new Set();
    renderHeadRight();
    removeProfilesThenRender(keys);
  }
  function clearAll() {
    clearPopup.classList.remove('open');
    removeProfilesThenRender(new Set(profiles.map((p) => keyOf(p.width, p.height))));
  }

  $('selectToDeleteBtn').addEventListener('click', enterSelectMode);
  $('clearAllBtn').addEventListener('click', clearAll);
  document.addEventListener('click', (e) => {
    if (!clearPopup.classList.contains('open')) return;
    const trigger = $('clearTrigger');
    if (!clearPopup.contains(e.target) && !(trigger && trigger.contains(e.target))) clearPopup.classList.remove('open');
  });
  $('scrollArea').addEventListener('scroll', () => clearPopup.classList.remove('open'), { passive: true });

  renderHeadRight();
  renderProfiles();
  loadProfiles().then((saved) => {
    profiles = Array.isArray(saved) ? saved : [];
    renderProfiles();
  });

  const driverCard = $('driverCard');
  const driverTitle = $('driverTitle');
  const driverSub = $('driverSub');
  const driverAction = $('driverAction');
  const driverBadgeIcon = $('driverBadgeIcon');
  const CHECK_PATH = 'M20 6 9 17l-5-5';
  const CROSS_PATH = 'M18 6 6 18M6 6l12 12';

  function crossfadeText(el, text) {
    clearTimeout(el._fadeTimer);
    el.style.opacity = '0';
    el._fadeTimer = setTimeout(() => {
      el.textContent = text;
      el.style.opacity = '';
    }, 160);
  }
  function crossfadeBadge(pathD) {
    clearTimeout(driverBadgeIcon._fadeTimer);
    driverBadgeIcon.style.opacity = '0';
    driverBadgeIcon._fadeTimer = setTimeout(() => {
      driverBadgeIcon.innerHTML = pathD ? `<path d="${pathD}"/>` : '';
      driverBadgeIcon.style.opacity = '';
    }, 160);
  }

  const DRIVER_VIEWS = {
    checking: { key: 'checking', badge: null, enabled: false },
    disabled: { key: 'disabled', badge: CHECK_PATH, enabled: true },
    not_found: { key: 'not_found', badge: CROSS_PATH, enabled: true },
    enabled: { key: 'enabled', badge: CROSS_PATH, enabled: true },
  };

  function renderDriverState(status) {
    const view = DRIVER_VIEWS[status] || DRIVER_VIEWS.enabled;
    driverCard.dataset.status = status;
    if (view.enabled) driverAction.removeAttribute('disabled');
    else driverAction.setAttribute('disabled', '');
    crossfadeText(driverTitle, t(`driver_${view.key}_title`));
    crossfadeText(driverSub, t(`driver_${view.key}_sub`));
    crossfadeText(driverAction, t(`driver_${view.key}_action`));
    crossfadeBadge(view.badge);
  }

  async function refreshDriverStatus() {
    renderDriverState('checking');
    renderDriverState(await Bridge.checkDriverStatus());
  }

  driverAction.addEventListener('click', async () => {
    const current = driverCard.dataset.status;
    restartSnapPress(driverAction);
    if (current !== 'enabled' && current !== 'disabled') {
      refreshDriverStatus();
      return;
    }
    driverAction.setAttribute('disabled', '');
    crossfadeText(driverAction, t('driver_requesting_admin'));
    const turningOff = current === 'enabled';
    const result = await (turningOff ? Bridge.disableDriver() : Bridge.enableDriver());
    if (result === 'enabled' || result === 'disabled') {
      renderDriverState(result);
      showToast(t(turningOff ? 'toast_driver_off' : 'toast_driver_on'));
    } else {
      const failure = turningOff ? 'toast_could_not_turn_off' : 'toast_could_not_turn_on';
      showToast(t(result === 'denied' ? 'toast_admin_cancelled' : failure));
      renderDriverState(current);
    }
  });

  function restartSnapPress(el) {
    el.classList.remove('press');
    void el.offsetWidth;
    el.classList.add('press');
  }

  const SETUP_ACTIONS = {
    '01': { type: 'goto', target: 'stretchSection' },
    '02': { type: 'fix-scaling' },
    '03': { type: 'goto', target: 'driverCard' },
  };

  let glowTimer = null;

  const GLOW_PAD = {
    driverCard: { top: 6, right: 14, bottom: 14, left: 14 },
  };

  function showSetupGlow(el) {
    const glow = $('setupGlow');
    const scroller = $('scrollArea');
    const pad = GLOW_PAD[el.id] || { top: 16, right: 16, bottom: 16, left: 16 };
    const elRect = el.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    glow.style.left = elRect.left - scrollerRect.left + scroller.scrollLeft - pad.left + 'px';
    glow.style.top = elRect.top - scrollerRect.top + scroller.scrollTop - pad.top + 'px';
    glow.style.width = elRect.width + pad.left + pad.right + 'px';
    glow.style.height = elRect.height + pad.top + pad.bottom + 'px';
    glow.classList.remove('show');
    void glow.offsetWidth;
    glow.classList.add('show');
    clearTimeout(glowTimer);
    glowTimer = setTimeout(() => glow.classList.remove('show'), 1800);
  }

  function scrollAndHighlight(targetId) {
    $('overlay-setup').classList.remove('open');
    const el = $(targetId);
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => showSetupGlow(el), 420);
    });
  }

  async function runFixScaling(btn) {
    if (addBusy || dialogOpen) return;
    addBusy = true;
    if (btn) btn.setAttribute('disabled', '');
    openDialog('loading', t('scaling_fix_busy_title'), t('scaling_fix_busy_sub'));

    const result = await Bridge.fixScaling();
    addBusy = false;
    if (btn) btn.removeAttribute('disabled');

    if (result === 'fixed') {
      openDialog('success', t('scaling_fix_success_title'), t('scaling_fix_success_body'));
    } else if (result === 'denied') {
      closeDialog();
      showToast(t('toast_admin_cancelled'));
    } else {
      openDialog('error', t('scaling_fix_error_title'), t('scaling_fix_error_body'));
    }
  }

  function renderGpuBody(text) {
    const lines = text.split('\n');
    const intro = lines.shift();
    const blocks = lines
      .map((line) => {
        const parts = line.split('|');
        const vendor = parts.shift();
        const steps = parts.map((step) => `<li>${step}</li>`).join('');
        return `<div class="gpu-block" data-gpu="${vendor.toLowerCase()}"><div class="gpu-name">${vendor}</div><ol class="gpu-steps">${steps}</ol></div>`;
      })
      .join('');
    return `<p>${intro}</p><div class="gpu-blocks">${blocks}</div>`;
  }

  function renderSetupNotes() {
    const setupGroups = [
      { label: t('setup_group_windows'), steps: ['01', '02', '03'] },
      { label: t('setup_group_ingame'), steps: ['04', '05'] },
    ];
    $('setupNotes').innerHTML = setupGroups
      .map(
        (group) =>
          `<div class="note-group"><div class="note-group-label">${group.label}</div>` +
          group.steps
            .map((n) => {
              const action = SETUP_ACTIONS[n];
              const button = !action
                ? ''
                : action.type === 'goto'
                ? `<button class="note-action" data-step="${n}">${t('setup_action_go')}</button>`
                : `<button class="note-action" data-step="${n}">${t('setup_action_fix')}</button>`;
              return `<div class="note-card"><div class="num">${n}</div><h4>${t('setup_' + n + '_title')}</h4>${n === '02' ? renderGpuBody(t('setup_02_body')) : `<p>${t('setup_' + n + '_body')}</p>`}${button}</div>`;
            })
            .join('') +
          `</div>`
      )
      .join('');

    $('setupNotes')
      .querySelectorAll('.note-action')
      .forEach((btn) => {
        const action = SETUP_ACTIONS[btn.dataset.step];
        if (!action) return;
        btn.addEventListener('click', () => {
          if (action.type === 'goto') scrollAndHighlight(action.target);
          else if (action.type === 'fix-scaling') runFixScaling(btn);
        });
      });
  }

  function renderAboutBody() {
    $('aboutBody').innerHTML = ['01', '02', '03']
      .map((n) => `<div class="about-block"><h4>${t('about_' + n + '_title')}</h4><p>${t('about_' + n + '_body')}</p></div>`)
      .join('');
  }

  const modalOverlays = document.querySelectorAll('.overlay:not(#dialogOverlay)');
  document.querySelectorAll('[data-modal]').forEach((el) => el.addEventListener('click', () => $('overlay-' + el.dataset.modal).classList.add('open')));
  document.querySelectorAll('[data-close]').forEach((el) => el.addEventListener('click', () => $('overlay-' + el.dataset.close).classList.remove('open')));
  modalOverlays.forEach((ov) =>
    ov.addEventListener('click', (e) => {
      if (e.target === ov) ov.classList.remove('open');
    })
  );

  const YOUTUBE_URL = 'https://www.youtube.com/@bkuu12';
  const DISCORD_URL = 'https://discord.gg/MzX9wJ6Tyf';
  const GITHUB_URL = 'https://github.com/bkuwu';
  const PAYPAL_EMAIL = 'saywhatevl@Gmail.com';

  function openLink(url) {
    if (bridge && bridge.openExternal) bridge.openExternal(url);
    else window.open(url, '_blank', 'noopener');
  }

  $('ghBtn2').addEventListener('click', () => openLink(GITHUB_URL));
  $('dcBtn2').addEventListener('click', () => openLink(DISCORD_URL));
  $('ytBtn2').addEventListener('click', () => openLink(YOUTUBE_URL));
  $('creditLink').addEventListener('click', () => openLink(YOUTUBE_URL));
  $('emailChip').addEventListener('click', () => {
    if (navigator.clipboard) navigator.clipboard.writeText(PAYPAL_EMAIL).catch(() => {});
    showToast(t('email_copied'));
  });

  function applyLang() {
    const { currentLang } = window.SnapResI18N;
    const lang = currentLang();
    root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    root.setAttribute('lang', lang);
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    renderSetupNotes();
    renderAboutBody();
    renderHeadRight();
    if (driverCard.dataset.status) renderDriverState(driverCard.dataset.status);
    paintAll();
    document.querySelectorAll('.lang-opt').forEach((opt) => opt.classList.toggle('is-active', opt.dataset.code === lang));
  }

  const langSelect = $('langSelect');
  const langMenu = $('langMenu');
  langMenu.innerHTML = window.SnapResI18N.LANGS.map(
    (l) => `<button class="lang-opt${l.code === window.SnapResI18N.currentLang() ? ' is-active' : ''}" data-code="${l.code}">${l.label}</button>`
  ).join('');
  langMenu.addEventListener('click', (e) => {
    const opt = e.target.closest('.lang-opt');
    if (!opt) return;
    window.SnapResI18N.setLang(opt.dataset.code);
    applyLang();
    langSelect.classList.remove('open');
  });
  $('langToggle').addEventListener('click', (e) => {
    e.stopPropagation();
    langSelect.classList.toggle('open');
  });
  document.addEventListener('click', (e) => {
    if (langSelect.classList.contains('open') && !langSelect.contains(e.target)) langSelect.classList.remove('open');
  });

  let lastRefresh = 0;
  window.addEventListener('focus', () => {
    const now = Date.now();
    if (addBusy || now - lastRefresh < 3000) return;
    lastRefresh = now;
    refreshAvailability();
  });

  applyLang();
  syncPaused();
  refreshDriverStatus();
  refreshAvailability();
})();
