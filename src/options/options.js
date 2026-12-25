/* Extension settings interface. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const HOME_SECTION_IDS = ['stats', 'active', 'frequency', 'newTimer', 'today', 'recent'];
  const DEFAULT_HOME_ORDER = HOME_SECTION_IDS.slice();
  let toastTimer = null;
  let savedFrequencyMetric = 'hours';
  let frequencySettingsPreviousFocus = null;
  function setStatus(msg, kind) {
    const n = $('ke-opt-toast');
    clearTimeout(toastTimer);
    if (!msg) {
      n.hidden = true;
      n.classList.remove('ke-show');
      return;
    }
    n.textContent = msg;
    n.dataset.kind = kind || '';
    n.hidden = false;
    requestAnimationFrame(() => n.classList.add('ke-show'));
    toastTimer = setTimeout(() => {
      n.classList.remove('ke-show');
      n.hidden = true;
    }, 5000);
  }

  async function refreshAccess(base) {
    const state = $('ke-opt-access-state');
    const grantBtn = $('ke-opt-grant');
    const revokeBtn = $('ke-opt-revoke');
    if (!KE.normalizeBaseUrl(base)) {
      state.textContent = KE.uiText('ui.validUrlRequired');
      state.dataset.kind = '';
      grantBtn.disabled = true;
      revokeBtn.disabled = true;
      return false;
    }
    grantBtn.disabled = false;
    const ok = await KE.hasOriginAccess(base);
    state.textContent = KE.uiText(ok ? 'ui.accessAuthorized' : 'ui.accessMissing', { origin: KE.originOf(base) });
    state.dataset.kind = ok ? 'ok' : 'warn';
    revokeBtn.disabled = !ok;
    return ok;
  }

  function readShortcuts() {
    return {
      startDefault: $('ke-opt-sc-default').value.trim(),
      stop: $('ke-opt-sc-stop').value.trim(),
    };
  }

  function fillShortcuts(map) {
    const eff = Object.assign({}, KE.DEFAULT_SHORTCUTS, map || {});
    $('ke-opt-sc-default').value = eff.startDefault || '';
    $('ke-opt-sc-stop').value = eff.stop || '';
    ['ke-opt-sc-default', 'ke-opt-sc-stop'].forEach((id) => { $(id).dataset.prev = $(id).value; });
  }

  function armShortcutCapture(input) {
    let pending = '';
    input.addEventListener('focus', () => {
      input.value = '';
      input.placeholder = '…';
      pending = '';
    });
    input.addEventListener('blur', () => {
      input.placeholder = KE.uiText('ui.shortcutCaptureHint');
      if (!input.value && input.dataset.prev !== undefined) input.value = input.dataset.prev;
      pending = '';
    });
    input.addEventListener('keydown', (ev) => {
      ev.preventDefault();
      if (ev.repeat) return;
      if (ev.key === 'Escape') {
        input.value = input.dataset.prev || '';
        pending = '';
        input.blur();
        return;
      }
      if (ev.key === 'Backspace' || ev.key === 'Delete') {
        input.dataset.prev = '';
        input.value = '';
        pending = '';
        input.blur();
        return;
      }
      if (!(ev.ctrlKey || ev.altKey || ev.shiftKey || ev.metaKey)) return;
      if (['Alt', 'Control', 'Shift', 'Meta'].indexOf(ev.key) >= 0) return;
      pending = KE.describeKeyEvent(ev);
      input.value = pending;
    });
    input.addEventListener('keyup', () => {
      if (!pending) return;
      input.dataset.prev = pending;
      input.value = pending;
      pending = '';
      input.blur();
    });
  }

  async function refreshTokenState() {
    const s = await KE.localGet(['keApiToken']);
    const has = !!(s && s.keApiToken);
    $('ke-opt-token-state').textContent = KE.uiText(has ? 'ui.savedApiKey' : 'ui.noApiKey');
    $('ke-opt-token-state').dataset.kind = has ? 'ok' : 'warn';
    $('ke-opt-token').placeholder = has ? '••••••••••' : KE.uiText('ui.apiKeyPlaceholder');
    $('ke-opt-test').textContent = KE.uiText(has ? 'ui.testConnection' : 'ui.connect');
    $('ke-opt-disconnect').hidden = !has;
    $('ke-opt-autoconnect').hidden = has;
    await refreshTokenLink();
  }

  async function refreshTokenLink() {
    const link = $('ke-opt-token-url');
    const base = KE.normalizeBaseUrl($('ke-opt-url').value);
    const settings = await KE.getSettings();
    if (base && settings.keUsername) {
      const url = KE.apiTokenUrl(base, $('ke-opt-locale').value, settings.keUsername);
      link.textContent = url;
      link.href = url;
    } else {
      link.textContent = KE.uiText('ui.tokenLinkHint');
      link.href = '#';
    }
  }

  async function refreshCacheState() {
    const all = await KE.localGet(null);
    const keys = Object.keys(all || {}).filter((k) => k.indexOf('keCache') === 0);
    $('ke-opt-cache-state').textContent = keys.length
      ? KE.uiText('ui.cacheCount', { count: keys.length })
      : KE.uiText('ui.cacheEmpty');
    $('ke-opt-cache-state').dataset.kind = '';
  }

  function normalizeHomeOrder(value) {
    const saved = Array.isArray(value) ? value : [];
    return saved.filter((id, index) => HOME_SECTION_IDS.includes(id) && saved.indexOf(id) === index)
      .concat(HOME_SECTION_IDS.filter((id) => !saved.includes(id)));
  }

  function updateHomeOrderButtons() {
    const container = $('ke-opt-home-sections');
    const rows = Array.from(container.children || []);
    rows.forEach((row, index) => {
      row.querySelectorAll('[data-move]').forEach((btn) => {
        const direction = btn.getAttribute('data-move');
        btn.disabled = direction === 'up' ? index === 0 : index === rows.length - 1;
      });
    });
  }

  function fillPopupHomeOptions(settings) {
    const container = $('ke-opt-home-sections');
    const rows = Array.from(container.querySelectorAll('.ke-opt-home-row'));
    const byId = new Map(rows.map((row) => [row.dataset.homeSection, row]));
    normalizeHomeOrder(settings.popupHomeOrder || DEFAULT_HOME_ORDER).forEach((id) => {
      const row = byId.get(id);
      if (row) container.appendChild(row);
    });
    const saved = settings.popupHomeVisibility;
    const visible = {
      stats: true,
      active: true,
      frequency: false,
      newTimer: true,
      today: settings.hideContinueToday !== true,
      recent: settings.hideRecents !== true,
    };
    if (saved && typeof saved === 'object') {
      HOME_SECTION_IDS.forEach((id) => {
        if (Object.prototype.hasOwnProperty.call(saved, id)) visible[id] = saved[id] !== false;
      });
    }
    visible.active = true;
    visible.newTimer = true;
    const checkboxIds = {
      stats: 'ke-opt-home-stats',
      active: 'ke-opt-home-active',
      frequency: 'ke-opt-home-frequency',
      newTimer: 'ke-opt-home-new-timer',
      today: 'ke-opt-home-today',
      recent: 'ke-opt-home-recent',
    };
    HOME_SECTION_IDS.forEach((id) => { $(checkboxIds[id]).checked = !!visible[id]; });
    $('ke-opt-home-active').disabled = true;
    $('ke-opt-home-new-timer').disabled = true;
    savedFrequencyMetric = settings.frequencyMetric === 'diversity' ? 'diversity' : 'hours';
    $('ke-opt-frequency-metric').value = savedFrequencyMetric;
    container.querySelectorAll('[data-move]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const row = btn.closest('.ke-opt-home-row');
        const items = Array.from(container.children || []);
        const index = items.indexOf(row);
        const direction = btn.getAttribute('data-move');
        if (!row || (direction === 'up' && index <= 0) ||
            (direction === 'down' && index < 0) || index >= items.length - 1 && direction === 'down') return;
        if (direction === 'up') container.insertBefore(row, items[index - 1]);
        else container.insertBefore(items[index + 1], row);
        updateHomeOrderButtons();
        setStatus(KE.uiText('ui.saveToApply'), '');
      });
    });
    updateHomeOrderButtons();
  }

  function closeFrequencySettings(discard) {
    const dialog = $('ke-opt-frequency-dialog');
    if (!dialog || dialog.hidden) return;
    if (discard) $('ke-opt-frequency-metric').value = savedFrequencyMetric;
    dialog.hidden = true;
    dialog.onkeydown = null;
    if (frequencySettingsPreviousFocus && typeof frequencySettingsPreviousFocus.focus === 'function') {
      frequencySettingsPreviousFocus.focus();
    }
    frequencySettingsPreviousFocus = null;
  }

  function wireFrequencySettings() {
    const dialog = $('ke-opt-frequency-dialog');
    const open = $('ke-opt-frequency-settings-open');
    const metric = $('ke-opt-frequency-metric');
    const cancel = $('ke-opt-frequency-settings-cancel');
    const save = $('ke-opt-frequency-settings-save');
    open.onclick = () => {
      frequencySettingsPreviousFocus = document.activeElement;
      metric.value = savedFrequencyMetric;
      dialog.hidden = false;
      dialog.onkeydown = (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          closeFrequencySettings(true);
        } else if (ev.key === 'Tab') {
          const focusables = [metric, cancel, save];
          const index = focusables.indexOf(document.activeElement);
          const next = ev.shiftKey
            ? (index <= 0 ? focusables.length - 1 : index - 1)
            : (index < 0 || index === focusables.length - 1 ? 0 : index + 1);
          ev.preventDefault();
          focusables[next].focus();
        }
      };
      metric.focus();
    };
    cancel.onclick = () => closeFrequencySettings(true);
    dialog.onclick = (ev) => {
      if (ev.target === dialog) closeFrequencySettings(true);
    };
    save.onclick = async () => {
      const value = metric.value === 'diversity' ? 'diversity' : 'hours';
      await KE.saveSettings({ frequencyMetric: value });
      savedFrequencyMetric = value;
      metric.value = value;
      closeFrequencySettings(false);
      setStatus(KE.uiText('ui.settingsSaved'), 'ok');
    };
  }

  function readPopupHomeVisibility() {
    return {
      stats: $('ke-opt-home-stats').checked,
      active: true,
      frequency: $('ke-opt-home-frequency').checked,
      newTimer: true,
      today: $('ke-opt-home-today').checked,
      recent: $('ke-opt-home-recent').checked,
    };
  }

  function readPopupHomeOrder() {
    const order = Array.from($('ke-opt-home-sections').children || []).map((row) => row.dataset.homeSection);
    return order.length === HOME_SECTION_IDS.length ? order : DEFAULT_HOME_ORDER.slice();
  }

  function renderExtensionInfo() {
    let info = {};
    try {
      const runtime = KE.ext().runtime;
      if (runtime && typeof runtime.getManifest === 'function') info = runtime.getManifest() || {};
    } catch (e) {}
    const github = info.homepage_url || 'https://github.com/mblithium/companion-for-kimai';
    $('ke-opt-about-name').textContent = info.name || 'Companion for Kimai';
    $('ke-opt-about-version').textContent = info.version ? 'v' + info.version : '—';
    $('ke-opt-about-author').textContent = info.author || '—';
    $('ke-opt-about-description').textContent = KE.uiText('ui.aboutDescription');
    $('ke-opt-about-github').href = github;
    $('ke-opt-about-github').textContent = github.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  }
  async function effectiveConfig() {
    const base = KE.normalizeBaseUrl($('ke-opt-url').value);
    const typed = $('ke-opt-token').value.trim();
    let token = typed;
    if (!token) {
      const s = await KE.localGet(['keApiToken']);
      token = (s && s.keApiToken) || '';
    }
    return { base, token };
  }

  function openUrl(url) {
    try {
      const t = KE.ext().tabs;
      if (t && typeof t.create === 'function') {
        const p = t.create({ url: url });
        if (p && typeof p.catch === 'function') p.catch(() => {});
        return;
      }
    } catch (e) {}
    try {
      window.open(url, '_blank', 'noopener');
    } catch (e) {}
  }

  function applyConfig(cfg) {
    KE.apiBaseUrl = cfg.base;
    KE.authToken = cfg.token || '';
    KE.apiCredentials = 'omit';
  }

  async function boot() {
    await KE.applyLocale();
    KE.translatePage(document);
    await KE.applyTheme();
    renderExtensionInfo();
    $('ke-opt-toast').addEventListener('click', () => setStatus('', ''));
    const settings = await KE.getSettings();
    let persistedBase = KE.normalizeBaseUrl(settings.kimaiBaseUrl || '');
    $('ke-opt-url').value = settings.kimaiBaseUrl || '';
    const themeSel = $('ke-opt-theme');
    themeSel.replaceChildren();
    KE.THEMES.forEach((t) => {
      const o = document.createElement('option');
      o.value = t.id;
      o.textContent = KE.themeLabel(t.id);
      themeSel.appendChild(o);
    });
    themeSel.value = await KE.currentTheme();
    const refreshThemeLabels = () => {
      const selectedTheme = themeSel.value;
      themeSel.replaceChildren();
      KE.THEMES.forEach((theme) => {
        const option = document.createElement('option');
        option.value = theme.id;
        option.textContent = KE.themeLabel(theme.id);
        themeSel.appendChild(option);
      });
      themeSel.value = selectedTheme;
    };
    const localeSel = $('ke-opt-locale');
    const fillLocales = (current) => {
      localeSel.replaceChildren();
      const vals = KE.SUPPORTED_LOCALES.slice();
      if (current && vals.indexOf(current) < 0) vals.unshift(current);
      vals.forEach((v) => {
        const o = document.createElement('option');
        o.value = v;
        o.textContent = v;
        localeSel.appendChild(o);
      });
      localeSel.value = current || 'en';
    };
    fillLocales(settings.keLocale);
    const draftEnabledBox = $('ke-opt-draft-enabled');
    const draftForm = $('ke-opt-draft-form');
    draftEnabledBox.checked = settings.draftEnabled === true;
    draftForm.hidden = !draftEnabledBox.checked;
    draftEnabledBox.addEventListener('change', () => {
      draftForm.hidden = !draftEnabledBox.checked;
      setStatus(KE.uiText('ui.saveToApply'), '');
    });
    const defCustomer = KE.createCombo({ searchPlaceholder: KE.T.searchCustomer, emptyLabel: KE.T.allCustomers, allowEmpty: true });
    const defProject = KE.createCombo({ searchPlaceholder: KE.T.searchProject, allowEmpty: false });
    const defActivity = KE.createCombo({ searchPlaceholder: KE.T.searchActivity, allowEmpty: false });
    const defTags = KE.createMultiCombo({ searchPlaceholder: KE.T.tagsPh });
    $('ke-opt-def-customer').replaceChildren();
    $('ke-opt-def-project').replaceChildren();
    $('ke-opt-def-activity').replaceChildren();
    $('ke-opt-def-tags').replaceChildren();
    $('ke-opt-def-customer').appendChild(defCustomer.root);
    $('ke-opt-def-project').appendChild(defProject.root);
    $('ke-opt-def-activity').appendChild(defActivity.root);
    $('ke-opt-def-tags').appendChild(defTags.root);
    const savedDefault = settings.defaultTimer || {};
    defCustomer.onSelect = () => { loadDefaultProjects(defCustomer.getValue()); };
    defProject.onSelect = () => { loadDefaultActivities(defProject.getValue()); };
    let catalogCfg = null;
    async function catalogGet(path) {
      if (catalogCfg) applyConfig(catalogCfg);
      return KE.apiGet(path);
    }
    async function loadDefaultProjects(customerId, selectedProject) {
      defProject.setLoading(true);
      try {
        let url = '/api/projects?visible=1&ignoreDates=1&size=1000';
        if (customerId) url += '&customers%5B%5D=' + encodeURIComponent(customerId);
        KE.applyProjects(await catalogGet(url));
        defProject.setLoading(false);
        defProject.setItems(KE.state.projects.map((p) => ({ value: String(p.id), label: KE.projectLabel(p) })), selectedProject || '');
      } catch (e) {
        defProject.setLoading(false);
      }
    }
    async function loadDefaultActivities(projectId, selectedActivity) {
      defActivity.setLoading(true);
      try {
        let list = [];
        if (projectId) {
          const filtered = KE.asArray(await catalogGet('/api/activities?visible=1&size=1000&projects%5B%5D=' + encodeURIComponent(projectId)));
          const globals = KE.asArray(await catalogGet('/api/activities?visible=1&size=1000&globals=true'));
          const seen = new Set();
          list = filtered.concat(globals).filter((a) => {
            const k = String(a.id);
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        } else {
          list = KE.asArray(await catalogGet('/api/activities?visible=1&size=1000&globals=true'));
        }
        list.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
        KE.applyActivities(list);
        defActivity.setLoading(false);
        defActivity.setItems(KE.state.activities.map((a) => ({ value: String(a.id), label: a.name || ('#' + a.id) })), selectedActivity || '');
      } catch (e) {
        defActivity.setLoading(false);
      }
    }
    async function loadDefaultCatalogs() {
      const cfg = await effectiveConfig();
      if (!cfg.base || !cfg.token || !(await KE.hasOriginAccess(cfg.base))) {
        $('ke-opt-def-state').textContent = KE.uiText('ui.catalogUnavailable');
        return false;
      }
      catalogCfg = cfg;
      applyConfig(cfg);
      try {
        KE.applyCustomers(await catalogGet('/api/customers?visible=1&size=1000'));
        defCustomer.setLoading(false);
        defCustomer.setItems(KE.state.customers.map((c) => ({ value: String(c.id), label: c.name || ('#' + c.id) })), savedDefault.customer || '');
        await loadDefaultProjects(defCustomer.getValue() || savedDefault.customer || '', savedDefault.project || '');
        await loadDefaultActivities(defProject.getValue() || savedDefault.project || '', savedDefault.activity || '');
        const rawTags = KE.asArray(await catalogGet('/api/tags?visible=1&size=1000'));
        KE.state.tags = rawTags.map((t) => {
          if (typeof t === 'string') return { value: t, label: t };
          return { value: String((t && (t.name || t.id)) || ''), label: (t && t.name) || String((t && t.id) || '') };
        }).filter((t) => t.value);
        KE.state.tags.sort((a, b) => a.label.localeCompare(b.label));
        defTags.setLoading(false);
        defTags.setItems(KE.state.tags);
        defTags.setValues(savedDefault.tags || []);
        $('ke-opt-def-state').textContent = '';
        return true;
      } catch (e) {
        $('ke-opt-def-state').textContent = KE.uiText('ui.catalogUnavailable');
        return false;
      } finally {
        KE.apiBaseUrl = '';
        KE.authToken = '';
        KE.apiCredentials = 'same-origin';
      }
    }
    loadDefaultCatalogs().catch(() => {});
    const readDefaultTimer = () => ({
      customer: defCustomer.getValue() || '',
      project: defProject.getValue() || '',
      activity: defActivity.getValue() || '',
      tags: defTags.getValues(),
    });
    const uiLocaleSel = $('ke-opt-ui-locale');
    uiLocaleSel.value = KE.uiLocale;
    uiLocaleSel.addEventListener('change', async () => {
      await KE.setLocale(uiLocaleSel.value);
      KE.translatePage(document);
      refreshThemeLabels();
      await refreshAccess($('ke-opt-url').value);
      await refreshTokenState();
      await refreshCacheState();
    });
    localeSel.addEventListener('change', () => syncOpen());
    (async () => {
      try {
        const cfg = await effectiveConfig();
        if (!cfg.base || !cfg.token) return;
        if (!(await KE.hasOriginAccess(cfg.base))) return;
        applyConfig(cfg);
        const me = await KE.fetchCurrentUser();
        if (me.language) {
          fillLocales(me.language);
          await KE.saveSettings({ keLocale: me.language });
        }
        if (me.username) await KE.saveSettings({ keUsername: me.username });
      } catch (e) {}
      finally {
        KE.apiBaseUrl = '';
        KE.authToken = '';
        KE.apiCredentials = 'same-origin';
      }
      syncOpen();
      await refreshTokenState();
    })();
    $('ke-opt-hide-navigation').checked = !!(settings.hideNavigation || settings.hideSidebar || settings.hideHeader);
    $('ke-opt-hide-actionbar').checked = !!settings.hideActionBar;
    fillPopupHomeOptions(settings);
    wireFrequencySettings();
    fillShortcuts(settings.shortcuts);
    $('ke-opt-sc-enabled').checked = !settings || settings.shortcutsEnabled !== false;
    ['ke-opt-sc-default', 'ke-opt-sc-stop'].forEach((id) => {
      armShortcutCapture($(id));
    });
    $('ke-opt-sc-reset').addEventListener('click', () => {
      fillShortcuts(KE.DEFAULT_SHORTCUTS);
      setStatus(KE.uiText('ui.restoreShortcutsMessage'), '');
    });
    const open = $('ke-opt-open');
    const syncOpen = () => {
      const base = KE.normalizeBaseUrl($('ke-opt-url').value);
      open.href = base ? KE.timesheetPath(base, $('ke-opt-locale').value) : '#';
      open.style.opacity = base ? '' : '0.4';
    };
    syncOpen();
    await refreshAccess($('ke-opt-url').value);
    await refreshTokenState();

    $('ke-opt-url').addEventListener('input', () => {
      syncOpen();
      refreshAccess($('ke-opt-url').value);
      refreshTokenLink();
    });
    localeSel.addEventListener('change', () => {
      syncOpen();
      refreshTokenLink();
    });

    $('ke-opt-test').addEventListener('click', async () => {
      const cfg = await effectiveConfig();
      if (!cfg.base) {
        setStatus(KE.uiText('ui.invalidUrl'), 'err');
        return;
      }
      const saved = await KE.localGet(['keApiToken']);
      if (!(saved && saved.keApiToken) && !cfg.token) {
        const settings = await KE.getSettings();
        if (settings.keUsername) {
          openUrl(KE.apiTokenUrl(cfg.base, $('ke-opt-locale').value, settings.keUsername));
        } else {
          setStatus(KE.uiText('ui.fillUrlGrantSave'), 'err');
          $('ke-opt-url').focus();
        }
        return;
      }
      applyConfig(cfg);
      setStatus(KE.uiText('ui.connecting'), '');
      try {
        const active = KE.asArray(await KE.apiGet('/api/timesheets/active'));
        setStatus(KE.uiText('ui.connectionOk', { count: active.length }), 'ok');
        $('ke-opt-autoconnect').hidden = true;
        const typed = $('ke-opt-token').value.trim();
        if (typed) {
          await KE.localSet({ keApiToken: typed });
          $('ke-opt-token').value = '';
          await refreshTokenState();
        }
      } catch (e) {
        const detail = String((e && e.serverMessage) || '').trim();
        setStatus(KE.uiText('ui.connectionFailed') + (e && e.status ? ' (HTTP ' + e.status + ')' : '') +
          (detail ? ': ' + detail.slice(0, 160) : KE.uiText('ui.connectionFallback')), 'err');
        $('ke-opt-autoconnect').hidden = false;
      } finally {
        KE.apiBaseUrl = '';
        KE.authToken = '';
        KE.apiCredentials = 'same-origin';
      }
    });
    themeSel.addEventListener('change', () => {
    document.documentElement.dataset.keTheme = themeSel.value;
  });

    $('ke-opt-autoconnect').addEventListener('click', async () => {
      const btn = $('ke-opt-autoconnect');
      const base = KE.normalizeBaseUrl($('ke-opt-url').value);
      if (!base) {
        setStatus(KE.uiText('ui.invalidUrl'), 'err');
        return;
      }
      if (!(await KE.hasOriginAccess(base))) {
        setStatus(KE.uiText('ui.accessMissing', { origin: KE.originOf(base) }), 'err');
        return;
      }
      btn.disabled = true;
      const original = btn.textContent;
      btn.textContent = KE.T.connecting;
      try {
        KE.apiBaseUrl = base;
        KE.authToken = '';
        KE.apiCredentials = 'include';
        let me = null;
        try {
          me = await KE.fetchCurrentUser();
        } finally {
          KE.apiBaseUrl = '';
          KE.authToken = '';
          KE.apiCredentials = 'same-origin';
        }
        if (!me || !me.username) {
          setStatus(KE.T.needLogin, 'err');
          return;
        }
        const locale = $('ke-opt-locale').value || me.language || 'en';
        const created = await KE.autoConnectKimai({
          locale: locale, username: me.username, name: 'Companion for Kimai', baseUrl: base, credentials: 'include',
        });
        await KE.localSet({ keApiToken: created.token });
        await KE.saveSettings({ kimaiBaseUrl: base, keUsername: me.username, keLocale: locale });
        await refreshTokenState();
        setStatus(KE.T.connectedOk, 'ok');
      } catch (e) {
        if (e && (e.status === 401 || e.status === 403)) setStatus(KE.T.needLogin, 'err');
        else setStatus(KE.T.connectFail + (e && e.status ? ' (HTTP ' + e.status + ')' : ''), 'err');
      } finally {
        btn.disabled = false;
        btn.textContent = original;
      }
    });

  $('ke-opt-save').onclick = async () => {
    const base = KE.normalizeBaseUrl($('ke-opt-url').value);
    if (!base) {
      setStatus(KE.uiText('ui.invalidUrl'), 'err');
      return;
    }
    const previousBase = persistedBase;
    const typed = $('ke-opt-token').value.trim();
    if (typed) {
      await KE.localSet({ keApiToken: typed });
      $('ke-opt-token').value = '';
    }
    const defaultTimer = readDefaultTimer();
    const draftEnabled = draftEnabledBox.checked;
    if (draftEnabled && !(defaultTimer.project && defaultTimer.activity)) {
      setStatus(KE.uiText('ui.needDefaultTimer'), 'err');
      return;
    }
    await KE.saveSettings({
      kimaiBaseUrl: base,
      theme: themeSel.value,
      uiLocale: uiLocaleSel.value,
      draftEnabled,
      defaultTimer,
      shortcuts: readShortcuts(),
      shortcutsEnabled: $('ke-opt-sc-enabled').checked,
      hideNavigation: $('ke-opt-hide-navigation').checked,
      hideSidebar: false,
      hideActionBar: $('ke-opt-hide-actionbar').checked,
      hideHeader: false,
      hideRecents: !readPopupHomeVisibility().recent,
      hideContinueToday: !readPopupHomeVisibility().today,
      popupHomeOrder: readPopupHomeOrder(),
      popupHomeVisibility: readPopupHomeVisibility(),
      frequencyMetric: $('ke-opt-frequency-metric').value === 'diversity' ? 'diversity' : 'hours',
      keLocale: localeSel.value,
    });
    await KE.setLocale(uiLocaleSel.value);
    KE.translatePage(document);
    document.documentElement.dataset.keTheme = themeSel.value;
    $('ke-opt-url').value = base;
    syncOpen();
    await refreshAccess(base);
    await refreshTokenState();
    await refreshCacheState();
    setStatus(KE.uiText('ui.settingsSaved'), 'ok');
    if (previousBase && previousBase !== base) await KE.reloadKimaiTabs(previousBase);
    await KE.reloadKimaiTabs(base);
    persistedBase = base;
  };

    open.addEventListener('click', (ev) => {
      if (open.href === '#' || open.getAttribute('href') === '#') ev.preventDefault();
    });

    $('ke-opt-grant').addEventListener('click', async () => {
      const base = KE.normalizeBaseUrl($('ke-opt-url').value);
      if (!base) {
        setStatus(KE.uiText('ui.validUrlRequired'), 'err');
        return;
      }
      if (await KE.requestOriginAccess(base)) {
        await refreshAccess(base);
        setStatus(KE.uiText('ui.accessGranted'), 'ok');
      } else {
        setStatus(KE.uiText('ui.accessDenied'), 'err');
      }
    });

    $('ke-opt-revoke').addEventListener('click', async () => {
      const base = KE.normalizeBaseUrl($('ke-opt-url').value);
      if (!base) {
        setStatus(KE.uiText('ui.removeAccessUrlRequired'), 'err');
        return;
      }
      const removed = await KE.removeOriginAccess(base);
      const stillThere = await KE.hasOriginAccess(base);
      await refreshAccess($('ke-opt-url').value);
      if (!stillThere) {
        setStatus(KE.uiText('ui.accessRemoved', { origin: KE.originOf(base) }), 'ok');
      } else {
        setStatus(KE.uiText('ui.removeAccessFailed', { result: removed }), 'err');
      }
    });

    $('ke-opt-cache-refresh').addEventListener('click', async () => {
      const btn = $('ke-opt-cache-refresh');
      btn.disabled = true;
      setStatus(KE.uiText('ui.updatingCache'), '');
      try {
        const cfg = await effectiveConfig();
        if (!cfg.base) {
          setStatus(KE.uiText('ui.invalidUrl'), 'err');
          return;
        }
        if (!cfg.token) {
          setStatus(KE.uiText('ui.tokenRequired'), 'err');
          return;
        }
        applyConfig(cfg);
        await KE.getCustomersCached(true);
        await KE.getProjectsCached('', true);
        await refreshCacheState();
        setStatus(KE.uiText('ui.cacheUpdated'), 'ok');
      } catch (e) {
        setStatus(KE.uiText('ui.cacheUpdateFailed'), 'err');
      } finally {
        btn.disabled = false;
      }
    });

    $('ke-opt-cache-clear').addEventListener('click', async () => {
      const n = await KE.cacheClear();
      await refreshCacheState();
      setStatus(n ? KE.uiText('ui.cacheCleared', { count: n }) : KE.uiText('ui.cacheAlreadyEmpty'), 'ok');
    });

    await refreshCacheState();

    $('ke-opt-disconnect').addEventListener('click', async () => {
      const saved = await KE.localGet(['keApiToken']);
      if (!(saved && saved.keApiToken)) {
        setStatus(KE.uiText('ui.nothingToDisconnect'), '');
        return;
      }
      if (!confirm(KE.uiText('ui.confirmDisconnect'))) return;
      await KE.localRemove(['keApiToken']);
      $('ke-opt-token').value = '';
      await refreshTokenState();
      setStatus(KE.uiText('ui.disconnected'), 'ok');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
