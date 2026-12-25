/* Toolbar popup interface. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let ui = {};
  let tick = null;
  let tickToday = null;
  let statsTick = null;
  let toastTimer = null;
  let confirmCloser = null;
  let popupMainHeightHeld = false;
  let popupMainPreviousMinHeight = '';
  const HOME_SECTION_IDS = ['stats', 'active', 'frequency', 'newTimer', 'today', 'recent'];
  const DEFAULT_HOME_ORDER = HOME_SECTION_IDS.slice();
  const FREQUENCY_PAGE_SIZE = 1000;
  let homeCollapsedSettings = {};
  let homeCollapseSave = Promise.resolve();
  let frequencyMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let frequencyLoadSequence = 0;
  let renderedFrequencyMonthKey = '';

  function holdPopupHeight() {
    if (popupMainHeightHeld || !ui.main || ui.main.hidden ||
        typeof ui.main.getBoundingClientRect !== 'function') return;
    const height = Math.ceil(ui.main.getBoundingClientRect().height || 0);
    if (!height) return;
    popupMainPreviousMinHeight = ui.main.style.minHeight || '';
    ui.main.style.minHeight = height + 'px';
    popupMainHeightHeld = true;
  }

  function releasePopupHeight() {
    if (!popupMainHeightHeld || !ui.main) return;
    ui.main.style.minHeight = popupMainPreviousMinHeight;
    popupMainPreviousMinHeight = '';
    popupMainHeightHeld = false;
  }

  function setStatus(msg, kind) {
    if (ui.status) {
      ui.status.textContent = '';
      ui.status.dataset.kind = '';
    }
    showToast(msg, kind);
  }
  function showToast(msg, kind) {
    if (!ui.toast) return;
    clearTimeout(toastTimer);
    if (!msg) {
      ui.toast.hidden = true;
      ui.toast.classList.remove('ke-show');
      return;
    }
    ui.toast.textContent = msg;
    ui.toast.dataset.kind = kind || '';
    ui.toast.hidden = false;
    requestAnimationFrame(() => ui.toast.classList.add('ke-show'));
    toastTimer = setTimeout(() => {
      ui.toast.classList.remove('ke-show');
      ui.toast.hidden = true;
    }, 2000);
  }
  function showConfirm(title, message, acceptLabel) {
    if (confirmCloser) confirmCloser(false);
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const finish = (accepted) => {
        if (confirmCloser !== finish) return;
        confirmCloser = null;
        ui.confirmDialog.hidden = true;
        ui.confirmCancel.onclick = null;
        ui.confirmAccept.onclick = null;
        ui.confirmBackdrop.onclick = null;
        ui.confirmDialog.onkeydown = null;
        if (!accepted && previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus();
        resolve(accepted);
      };

      confirmCloser = finish;
      ui.confirmTitle.textContent = title;
      ui.confirmMessage.textContent = message;
      ui.confirmCancel.textContent = KE.T.cancel;
      ui.confirmAccept.textContent = acceptLabel;
      ui.confirmDialog.hidden = false;
      ui.confirmCancel.onclick = () => finish(false);
      ui.confirmAccept.onclick = () => finish(true);
      ui.confirmBackdrop.onclick = () => finish(false);
      ui.confirmDialog.onkeydown = (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          finish(false);
        } else if (ev.key === 'Tab') {
          ev.preventDefault();
          if (document.activeElement === ui.confirmCancel) ui.confirmAccept.focus();
          else ui.confirmCancel.focus();
        }
      };
      ui.confirmCancel.focus();
    });
  }
  function popError(e, fallback) {
    const detail = String((e && e.serverMessage) || '').trim();
    if (detail) return fallback + ' ' + detail.slice(0, 160);
    return fallback + (e && e.status ? ' (HTTP ' + e.status + ')' : '');
  }

  function isAuthError(e) {
    return !!e && (e.status === 401 || e.status === 403);
  }

  function show(view) {
    ui.loading.hidden = view !== 'loading';
    ui.setup.hidden = view !== 'setup';
    ui.error.hidden = view !== 'error';
    ui.main.hidden = view !== 'main';
  }

  function setButtonLoading(button, loading) {
    if (!button) return;
    button.classList.toggle('ke-pop-btn-loading', loading);
    if (loading) button.setAttribute('aria-busy', 'true');
    else if (typeof button.removeAttribute === 'function') button.removeAttribute('aria-busy');
  }

  function showError(msg) {
    ui.errorMsg.textContent = msg;
    show('error');
  }

  async function openFocusWindow() {
    const extension = KE.ext();
    const url = extension.runtime.getURL('src/popup/focus.html');
    if (extension.windows && typeof extension.windows.create === 'function') {
      return extension.windows.create({ url, type: 'popup', width: 430, height: 190, focused: true });
    }
    if (extension.tabs && typeof extension.tabs.create === 'function') return extension.tabs.create({ url });
    throw new Error('Floating windows are not supported by this browser.');
  }

  async function openDraftSettings() {
    const extension = KE.ext();
    try {
      const url = extension.runtime.getURL('src/options/options.html') + '#ke-opt-draft-card';
      if (extension.tabs && typeof extension.tabs.create === 'function') {
        await extension.tabs.create({ url });
        return;
      }
    } catch (e) {}
    KE.openOptions();
  }

  async function openShortcutsSettings() {
    const extension = KE.ext();
    try {
      const url = extension.runtime.getURL('src/options/options.html') + '#ke-opt-shortcuts-card';
      if (extension.tabs && typeof extension.tabs.create === 'function') {
        await extension.tabs.create({ url });
        return;
      }
    } catch (e) {}
    KE.openOptions();
  }

  function renderFootTips() {
    if (!ui.foot) return;
    ui.foot.replaceChildren();
    ui.foot.appendChild(document.createTextNode(KE.uiText('ui.popupOpenHint')));
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'ke-pop-link';
    more.textContent = KE.uiText('ui.moreShortcuts');
    more.onclick = () => { openShortcutsSettings().catch(() => {}); };
    ui.foot.appendChild(more);
    ui.foot.appendChild(document.createTextNode(')'));
  }

  function connectionMessage(base, e) {
    if (isAuthError(e)) return KE.T.authDenied + ' ' + KE.uiText('ui.popupConnectionAuth');
    const detail = String((e && e.serverMessage) || '').trim();
    const why = detail ? detail.slice(0, 160) + '. ' : (e && e.status ? '(HTTP ' + e.status + ') ' : '');
    return KE.uiText('ui.popupConnectionStart', { origin: KE.originOf(base), why });
  }

  function elapsed(beginStr) {
    return KE.elapsedSince(beginStr);
  }

  function tickDurations() {
    document.querySelectorAll('[data-begin]').forEach((n) => {
      if (n.dataset.begin) n.textContent = elapsed(n.dataset.begin);
    });
  }

  function customerItems() {
    return KE.state.customers.map((c) => ({ value: String(c.id), label: c.name || ('#' + c.id) }));
  }

  function projectItems() {
    return KE.state.projects.map((p) => ({ value: String(p.id), label: KE.projectLabel(p) }));
  }

  function activityItems() {
    return KE.state.activities.map((a) => ({ value: String(a.id), label: a.name || ('#' + a.id) }));
  }

  async function refreshActive() {
    KE.state.active = await KE.fetchActiveTimesheets();
    ui.active.replaceChildren();
    if (!KE.state.active.length) {
      const empty = document.createElement('div');
      empty.className = 'ke-pop-empty';
      empty.textContent = KE.T.noActive;
      ui.active.appendChild(empty);
      return;
    }
    KE.state.active.forEach((t) => {
      const row = document.createElement('div');
      row.className = 'ke-pop-timer';
      const dot = document.createElement('span');
      dot.className = 'ke-pop-dot';
      const info = document.createElement('div');
      info.className = 'ke-pop-timer-info';
      const title = document.createElement('div');
      title.className = 'ke-pop-timer-title';
      title.textContent = KE.describeProjectRef(t.project);
      const act = KE.describeActivityRef(t.activity);
      if (act) title.textContent += ' · ' + act;
      const sub = document.createElement('div');
      sub.className = 'ke-pop-timer-sub';
      const timing = document.createElement('div');
      timing.className = 'ke-pop-timer-timing';
      timing.appendChild(document.createTextNode(KE.T.begin + ': ' + KE.timeValue(t.begin) + ' · '));
      const dur = document.createElement('span');
      dur.className = 'ke-pop-dur';
      dur.dataset.begin = t.begin;
      dur.textContent = elapsed(t.begin);
      timing.appendChild(dur);
      const description = document.createElement('div');
      description.className = 'ke-pop-timer-description';
      description.textContent = t.description || KE.T.activeNow;
      sub.appendChild(timing);
      sub.appendChild(description);
      info.appendChild(title);
      info.appendChild(sub);
      const stop = document.createElement('button');
      stop.className = 'ke-pop-btn ke-pop-btn-stop';
      stop.type = 'button';
      stop.textContent = '■';
      stop.title = KE.T.stop;
      stop.setAttribute('aria-label', KE.T.stop);
      stop.addEventListener('click', async () => {
        stop.disabled = true;
        setButtonLoading(stop, true);
        try {
          await KE.apiPatch('/api/timesheets/' + encodeURIComponent(t.id) + '/stop');
          setStatus(KE.T.stoppedOk, 'ok');
          await invalidateFrequencyMonth(t.begin);
          await refresh();
          await KE.reloadKimaiTabs(kimaiBase);
        } catch (e) {
          setStatus(popError(e, KE.T.stopFail), 'err');
        } finally {
          stop.disabled = false;
          setButtonLoading(stop, false);
        }
      });
      const edit = document.createElement('button');
      edit.className = 'ke-pop-btn ke-pop-btn-edit';
      edit.type = 'button';
      edit.textContent = '✎';
      edit.title = KE.T.edit;
      edit.setAttribute('aria-label', KE.T.edit);
      edit.addEventListener('click', () => {
        openTimesheetEdit(row, t, async () => refreshActive(), async () => {
          await invalidateFrequencyMonth(t.begin);
          await KE.localRemove(['keCacheToday', 'keCacheRecent']);
          await refresh();
          await KE.reloadKimaiTabs(kimaiBase);
        }).catch(() => {});
      });
      row.appendChild(dot);
      row.appendChild(info);
      row.appendChild(edit);
      row.appendChild(stop);
      ui.active.appendChild(row);
    });
  }

  async function openTimesheetEdit(row, t, afterCancel, afterSave) {
    if (!t) return;
    const projId = KE.entityId(t.project);
    const actId = KE.entityId(t.activity);
    row.replaceChildren();
    const form = document.createElement('div');
    form.className = 'ke-pop-edit-form';
    const projectCombo = KE.createCombo({ searchPlaceholder: KE.T.searchProject, allowEmpty: false });
    const actCombo = KE.createCombo({ searchPlaceholder: KE.T.searchActivity, allowEmpty: false });
    const descInput = document.createElement('input');
    descInput.className = 'ke-pop-input';
    descInput.type = 'text';
    descInput.placeholder = KE.T.descriptionPh;
    descInput.setAttribute('maxlength', '255');
    descInput.value = t.description || '';
    const beginInput = document.createElement('input');
    beginInput.className = 'ke-pop-input';
    beginInput.type = 'time';
    beginInput.setAttribute('aria-label', KE.T.begin);
    beginInput.value = KE.timeValue(t.begin);
    const endInput = document.createElement('input');
    endInput.className = 'ke-pop-input';
    endInput.type = 'time';
    endInput.setAttribute('aria-label', KE.T.end);
    endInput.value = t.end ? KE.timeValue(t.end) : '';
    const tagsCombo = KE.createMultiCombo({ searchPlaceholder: KE.T.tagsPh });
    const errBox = document.createElement('div');
    errBox.className = 'ke-pop-edit-error';
    errBox.hidden = true;
    const actions = document.createElement('div');
    actions.className = 'ke-pop-edit-actions';
    const saveBtn = document.createElement('button');
    saveBtn.className = 'ke-pop-btn ke-pop-btn-primary ke-pop-edit-save';
    saveBtn.type = 'button';
    saveBtn.textContent = KE.T.save;
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'ke-pop-btn ke-pop-edit-cancel';
    cancelBtn.type = 'button';
    cancelBtn.textContent = KE.T.cancel;
    actions.appendChild(saveBtn);
    actions.appendChild(cancelBtn);
    form.appendChild(actions);
    row.appendChild(form);
    const labeled = (labelText, node) => {
      const wrap = document.createElement('div');
      wrap.className = 'ke-pop-edit-field';
      const lab = document.createElement('span');
      lab.className = 'ke-pop-label';
      lab.textContent = labelText;
      wrap.appendChild(lab);
      wrap.appendChild(node);
      return wrap;
    };
    form.replaceChildren();
    form.appendChild(labeled(KE.T.project, projectCombo.root));
    form.appendChild(labeled(KE.T.activity, actCombo.root));
    form.appendChild(labeled(KE.T.description, descInput));
    form.appendChild(labeled(KE.T.begin, beginInput));
    if (t.end) form.appendChild(labeled(KE.T.end, endInput));
    form.appendChild(labeled(KE.T.tags, tagsCombo.root));
    form.appendChild(errBox);
    form.appendChild(actions);
    const showError = (msg) => {
      errBox.textContent = msg;
      errBox.hidden = false;
    };

    const doSave = async () => {
      projectCombo.flush(true);
      actCombo.flush(true);
      const project = projectCombo.getValue();
      const activity = actCombo.getValue();
      if (!project || !activity) {
        showError(KE.T.needProject);
        return;
      }
      const beginApi = KE.timeToApi(t.begin, beginInput.value);
      if (!beginApi || Number.isNaN(new Date(beginApi).getTime()) || new Date(beginApi).getTime() > Date.now()) {
        showError(KE.T.invalidBegin);
        return;
      }
      let endApi = '';
      if (t.end) {
        endApi = KE.timeToApi(t.end, endInput.value);
        if (!endApi || Number.isNaN(new Date(endApi).getTime()) ||
            new Date(endApi).getTime() <= new Date(beginApi).getTime() ||
            new Date(endApi).getTime() > Date.now()) {
          showError(KE.T.invalidTimeRange);
          return;
        }
      }
      tagsCombo.flush();
      const tagNames = await KE.ensureTags(tagsCombo.getValues());
      const payload = {
        project: Number(project),
        activity: Number(activity),
        description: descInput.value.trim(),
        tags: tagNames.join(','),
      };
      if (KE.timeValue(t.begin) !== beginInput.value) payload.begin = beginApi;
      if (t.end && KE.timeValue(t.end) !== endInput.value) payload.end = endApi;
      saveBtn.disabled = true;
      setButtonLoading(saveBtn, true);
      try {
        await KE.apiPatch('/api/timesheets/' + encodeURIComponent(t.id), payload);
        setStatus('', '');
        showToast(KE.T.updatedOk, 'ok');
        if (typeof afterSave === 'function') await afterSave();
      } catch (e) {
        showError(popError(e, KE.T.updateFail));
      } finally {
        saveBtn.disabled = false;
        setButtonLoading(saveBtn, false);
      }
    };
    saveBtn.addEventListener('click', () => { doSave().catch(() => {}); });
    const cancelEdit = () => {
      if (typeof afterCancel === 'function') afterCancel().catch(() => {});
    };
    cancelBtn.addEventListener('click', cancelEdit);
    descInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); doSave().catch(() => {}); }
      else if (ev.key === 'Escape') cancelEdit();
    });
    beginInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); doSave().catch(() => {}); }
      else if (ev.key === 'Escape') cancelEdit();
    });
    endInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); doSave().catch(() => {}); }
      else if (ev.key === 'Escape') cancelEdit();
    });

    projectCombo.setLoading(true);
    actCombo.setLoading(true);
    tagsCombo.setLoading(true);
    try {
      await KE.getProjectsCached('', false);
      projectCombo.setLoading(false);
      projectCombo.setItems(KE.state.projects.map((p) => ({ value: String(p.id), label: KE.projectLabel(p) })), projId);
      await KE.getActivitiesCached(projId, false);
      actCombo.setLoading(false);
      actCombo.setItems(activityItems(), actId);
      await KE.loadTags();
      tagsCombo.setLoading(false);
      tagsCombo.setItems(KE.state.tags);
      tagsCombo.setValues(KE.tagNames(t.tags));
    } catch (e) {
      projectCombo.setLoading(false);
      actCombo.setLoading(false);
      tagsCombo.setLoading(false);
      showError(KE.T.refreshFail);
      return;
    }
    projectCombo.onSelect = async (v) => {
      actCombo.setLoading(true);
      try {
        await KE.getActivitiesCached(v || '', false);
        actCombo.setLoading(false);
        actCombo.setItems(activityItems());
      } catch (e) {
        actCombo.setLoading(false);
        showError(KE.T.refreshFail);
      }
    };
  }

  function setNewTimerCollapsed(collapsed) {
    if (!ui || !ui.newTimerBody || !ui.newTimerToggle) return;
    ui.newTimerBody.hidden = collapsed;
    ui.newTimerToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    const label = KE.uiText(collapsed ? 'ui.expandSection' : 'ui.collapseSection');
    ui.newTimerToggle.setAttribute('aria-label', label);
    ui.newTimerToggle.title = label;
  }

  function setSectionCollapsed(toggle, body, collapsed) {
    if (!toggle || !body) return;
    body.hidden = collapsed;
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    const label = KE.uiText(collapsed ? 'ui.expandSection' : 'ui.collapseSection');
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
  }

  function toggleSection(toggle, body) {
    if (!toggle || !body) return;
    setSectionCollapsed(toggle, body, !body.hidden);
  }

  function getHomeCollapsed(section, fallback) {
    return Object.prototype.hasOwnProperty.call(homeCollapsedSettings, section)
      ? homeCollapsedSettings[section] : fallback;
  }

  function saveHomeCollapsed(section, collapsed) {
    homeCollapsedSettings[section] = !!collapsed;
    const snapshot = Object.assign({}, homeCollapsedSettings);
    homeCollapseSave = homeCollapseSave.catch(() => {}).then(() =>
      KE.saveSettings({ popupHomeCollapsed: snapshot })).catch(() => {});
  }

  function toggleHomeSection(section, toggle, body) {
    toggleSection(toggle, body);
    saveHomeCollapsed(section, body.hidden);
  }

  function applyHomeCollapsedSettings() {
    const collapsed = {
      stats: getHomeCollapsed('stats', false),
      active: getHomeCollapsed('active', false),
      frequency: getHomeCollapsed('frequency', false),
      newTimer: getHomeCollapsed('newTimer', KE.state.active.length > 0),
      today: getHomeCollapsed('today', true),
      recent: getHomeCollapsed('recent', true),
    };
    setSectionCollapsed(ui.statsToggle, ui.statsBody, collapsed.stats);
    setSectionCollapsed(ui.activeToggle, ui.activeBody, collapsed.active);
    setSectionCollapsed(ui.frequencyToggle, ui.frequencyBody, collapsed.frequency);
    setNewTimerCollapsed(collapsed.newTimer);
    setSectionCollapsed(ui.todayToggle, ui.today, collapsed.today);
    setSectionCollapsed(ui.recentToggle, ui.recent, collapsed.recent);
  }

  function normalizedHomeOrder(value) {
    const saved = Array.isArray(value) ? value : [];
    return saved.filter((id, index) => HOME_SECTION_IDS.includes(id) && saved.indexOf(id) === index)
      .concat(HOME_SECTION_IDS.filter((id) => !saved.includes(id)));
  }

  function applyHomeLayout(settings) {
    const sections = {
      stats: ui.statsSec,
      active: ui.activeSec,
      frequency: ui.frequencySec,
      newTimer: ui.newTimerSec,
      today: ui.todaySec,
      recent: ui.recentSec,
    };
    normalizedHomeOrder(settings.popupHomeOrder).forEach((id) => {
      if (sections[id]) ui.homeLayout.appendChild(sections[id]);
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
    Object.keys(sections).forEach((id) => {
      sections[id].hidden = !visible[id];
    });
    ui.frequencyMetric = settings.frequencyMetric === 'diversity' ? 'diversity' : 'hours';
  }

  let groupMode = true;

  function paintGroupToggle() {
    ui.groupToggle.textContent = KE.T.groupTasks;
    ui.groupToggle.classList.toggle('ke-on', groupMode);
    ui.groupToggle.setAttribute('aria-pressed', groupMode ? 'true' : 'false');
  }

  async function loadGroupMode() {
    try {
      const s = await KE.getSettings();
      groupMode = !s || s.groupTasks !== false;
    } catch (e) {
      groupMode = true;
    }
    paintGroupToggle();
  }

  function buildTodayRow(t, opts) {
    const row = document.createElement('div');
    row.className = 'ke-pop-today-row';
    const info = document.createElement('div');
    info.className = 'ke-pop-timer-info';
    const title = document.createElement('div');
    title.className = 'ke-pop-timer-title';
    title.textContent = KE.describeProjectRef(t.project);
    const act = KE.describeActivityRef(t.activity);
    if (act) title.textContent += ' · ' + act;
    const sub = document.createElement('div');
    sub.className = 'ke-pop-timer-sub';
    const begin = String(t.begin || '');
    const hm = begin.slice(11, 16);
    const when = (opts && opts.date)
      ? (begin.slice(8, 10) + '/' + begin.slice(5, 7) + (hm ? ' ' + hm : ''))
      : hm;
    sub.textContent = (when ? when + ' · ' : '') + KE.formatDuration(t.duration) + (t.description ? ' — ' + t.description : '');
    info.appendChild(title);
    info.appendChild(sub);
    const go = document.createElement('button');
    go.className = 'ke-pop-btn ke-pop-btn-go';
    go.type = 'button';
    go.textContent = '▶';
    go.title = KE.T.start;
    go.setAttribute('aria-label', KE.T.start);
    go.addEventListener('click', () => continueTimer(t, go));
    row.appendChild(info);
    row.appendChild(go);
    return row;
  }

  function renderGroups(list) {
    const groups = KE.groupByTask(list, 8);
    groups.forEach((g) => {
      const box = document.createElement('div');
      box.className = 'ke-pop-group';
      const head = document.createElement('div');
      head.className = 'ke-pop-group-head';
      const exp = document.createElement('button');
      exp.className = 'ke-pop-expand';
      exp.type = 'button';
      exp.textContent = '▸';
      exp.setAttribute('aria-expanded', 'false');
      const info = document.createElement('div');
      info.className = 'ke-pop-timer-info';
      const title = document.createElement('div');
      title.className = 'ke-pop-timer-title';
      title.textContent = KE.describeProjectRef(g.project);
      const act = KE.describeActivityRef(g.activity);
      if (act) title.textContent += ' · ' + act;
      const sub = document.createElement('div');
      sub.className = 'ke-pop-timer-sub';
      sub.textContent = KE.nRecords(g.entries.length) + ' · ' + KE.formatDuration(g.totalDuration);
      info.appendChild(title);
      info.appendChild(sub);
      const go = document.createElement('button');
      go.className = 'ke-pop-btn ke-pop-btn-go';
      go.type = 'button';
      go.textContent = '▶';
      go.title = KE.T.start;
      go.setAttribute('aria-label', KE.T.start);
      go.addEventListener('click', () => continueTimer(g.entries[0], go));
      const kids = document.createElement('div');
      kids.className = 'ke-pop-group-kids';
      kids.hidden = true;
      g.entries.forEach((t) => kids.appendChild(buildTodayRow(t)));
      const toggle = () => {
        kids.hidden = !kids.hidden;
        exp.textContent = kids.hidden ? '▸' : '▾';
        exp.setAttribute('aria-expanded', kids.hidden ? 'false' : 'true');
      };
      exp.addEventListener('click', toggle);
      head.appendChild(exp);
      head.appendChild(info);
      head.appendChild(go);
      box.appendChild(head);
      box.appendChild(kids);
      ui.today.appendChild(box);
    });
  }

  async function refreshToday(force, silent) {
    if (ui.todaySec && ui.todaySec.hidden) return true;
    ui.today.replaceChildren();
    let entries = [];
    try {
      entries = (await KE.getTodayCached(force)).entries;
    } catch (e) {
      if (silent) return false;
      const err = document.createElement('div');
      err.className = 'ke-pop-empty';
      err.textContent = isAuthError(e) ? KE.T.authDenied : KE.T.refreshFail;
      ui.today.appendChild(err);
      return false;
    }
    if (groupMode) {
      const list = KE.filterToday(entries);
      if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'ke-pop-empty';
        empty.textContent = KE.T.noToday;
        ui.today.appendChild(empty);
        return true;
      }
      renderGroups(list);
      return true;
    }
    const recents = KE.todayRecents(entries, 8);
    if (!recents.length) {
      const empty = document.createElement('div');
      empty.className = 'ke-pop-empty';
      empty.textContent = KE.T.noToday;
      ui.today.appendChild(empty);
      return true;
    }
    recents.forEach((t) => ui.today.appendChild(buildTodayRow(t)));
    return true;
  }

  let dayEntries = [];
  let dayPage = 0;
  let dayEditRow = null;
  let dayHasNext = false;
  let dayPageLoading = false;
  let dayFetchSequence = 0;
  const dayPageCache = new Map();
  let dayPeriod = 'day';
  const DAY_PAGE_SIZE = 10;

  function currentPeriodRange(period) {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let end = new Date(start);
    if (period === 'year') {
      start.setMonth(0, 1);
      end = new Date(now.getFullYear(), 11, 31);
    } else if (period === 'week') {
      start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
      end = new Date(start);
      end.setDate(end.getDate() + 6);
    } else if (period === 'month') {
      start.setDate(1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    }
    return { begin: KE.todayKey(start), end: KE.todayKey(end) };
  }

  function updateDayTitle() {
    const key = dayPeriod === 'week' ? 'ui.weekEntriesTitle'
      : dayPeriod === 'month' ? 'ui.monthEntriesTitle'
        : dayPeriod === 'year' ? 'ui.yearEntriesTitle' : 'ui.todayEntriesTitle';
    ui.dayTitle.textContent = KE.uiText(key);
  }

  function formatDayHeading(dayKey) {
    const date = new Date(String(dayKey || '') + 'T12:00:00');
    if (Number.isNaN(date.getTime())) return String(dayKey || '');
    const locale = KE.uiLocale || undefined;
    const dateLabel = date.toLocaleDateString(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const weekday = date.toLocaleDateString(locale, {
      weekday: 'long',
    });
    return dateLabel + ' - ' + weekday;
  }

  function renderDayPage() {
    dayEditRow = null;
    dayPage = Math.max(0, dayPage);
    ui.dayList.replaceChildren();
    let lastDay = '';
    dayEntries.forEach((entry) => {
      const entryDay = KE.beginDayKey(entry.begin);
      if (entryDay !== lastDay) {
        const heading = document.createElement('h3');
        heading.className = 'ke-pop-day-heading';
        heading.textContent = formatDayHeading(entryDay);
        ui.dayList.appendChild(heading);
        lastDay = entryDay;
      }
      ui.dayList.appendChild(renderDayEntry(entry));
    });
    ui.dayPagination.hidden = dayPage === 0 && !dayHasNext;
    ui.dayPrev.disabled = dayPage <= 0;
    ui.dayNext.disabled = !dayHasNext || dayPageLoading;
    ui.dayPageInfo.textContent = KE.uiText('ui.dayPageInfo', { page: dayPage + 1 });
  }

  function renderDayEntry(t) {
    const row = document.createElement('div');
    row.className = 'ke-pop-today-row ke-pop-day-row';
    row.dataset.timesheetId = String(t.id);
    const info = document.createElement('div');
    info.className = 'ke-pop-timer-info';
    const title = document.createElement('div');
    title.className = 'ke-pop-timer-title';
    title.textContent = KE.describeProjectRef(t.project);
    const activity = KE.describeActivityRef(t.activity);
    if (activity) title.textContent += ' · ' + activity;
    const sub = document.createElement('div');
    sub.className = 'ke-pop-timer-sub';
    const begin = KE.timeValue(t.begin);
    const end = t.end ? KE.timeValue(t.end) : KE.T.activeNow;
    const duration = t.end
      ? KE.formatDuration(t.duration)
      : KE.elapsedSince(t.begin);
    const datePrefix = dayPeriod === 'day' ? '' :
      new Date(t.begin).toLocaleDateString(KE.uiLocale || undefined, { day: '2-digit', month: '2-digit' }) + ' ';
    sub.textContent = datePrefix + begin + '–' + end + ' · ' + duration +
      (t.description ? ' — ' + t.description : '');
    info.appendChild(title);
    info.appendChild(sub);
    if (t.end) {
      const resume = document.createElement('button');
      resume.className = 'ke-pop-btn ke-pop-btn-go';
      resume.type = 'button';
      resume.textContent = '▶';
      resume.title = KE.T.trackerResume;
      resume.setAttribute('aria-label', KE.T.trackerResume);
      resume.addEventListener('click', () => continueTimer(t, resume));
      row.appendChild(info);
      row.appendChild(resume);
    } else {
      row.appendChild(info);
    }
    const edit = document.createElement('button');
    edit.className = 'ke-pop-btn ke-pop-btn-edit';
    edit.type = 'button';
    edit.textContent = '✎';
    edit.title = KE.T.edit;
    edit.setAttribute('aria-label', KE.T.edit);
    edit.addEventListener('click', async () => {
      let editTarget = row;
      if (dayEditRow) {
        renderDayPage();
        editTarget = Array.from(ui.dayList.querySelectorAll('.ke-pop-day-row'))
          .find((candidate) => candidate.dataset.timesheetId === String(t.id));
      }
      if (!editTarget) return;
      dayEditRow = editTarget;
      await openTimesheetEdit(editTarget, t, async () => {
        if (dayEditRow === editTarget) dayEditRow = null;
        renderDayPage();
      }, async () => {
        if (dayEditRow === editTarget) dayEditRow = null;
        await invalidateFrequencyMonth(t.begin);
        dayPageCache.clear();
        await KE.localRemove(['keCacheToday', 'keCacheRecent']);
        await refreshDayEntries(true);
        await refreshStats();
        await KE.reloadKimaiTabs(kimaiBase);
      }).catch(() => {});
    });
    const remove = document.createElement('button');
    remove.className = 'ke-pop-btn ke-pop-btn-delete';
    remove.type = 'button';
    remove.textContent = '🗑';
    remove.title = KE.T.deleteEntry;
    remove.setAttribute('aria-label', KE.T.deleteEntry);
    remove.addEventListener('click', () => { deleteDayEntry(t, remove).catch(() => {}); });
    row.appendChild(edit);
    row.appendChild(remove);
    return row;
  }

  async function deleteDayEntry(entry, button) {
    if (!await showConfirm(KE.T.deleteEntry, KE.T.confirmDeleteEntry, KE.T.deleteEntry)) return;
    button.disabled = true;
    setButtonLoading(button, true);
    try {
      await KE.api('/api/timesheets/' + encodeURIComponent(entry.id), { method: 'DELETE' });
      await invalidateFrequencyMonth(entry.begin);
      dayPageCache.clear();
      await KE.localRemove(['keCacheToday', 'keCacheRecent']);
      await refreshDayEntries(true);
      if (!dayEntries.length && dayPage > 0) {
        dayPage--;
        await refreshDayEntries(true);
      }
      await refreshActive();
      await refreshToday(true, true);
      await refreshRecent(true, true);
      await refreshStats();
      await KE.reloadKimaiTabs(kimaiBase);
      showToast(KE.T.deleteEntryOk, 'ok');
    } catch (e) {
      showToast(popError(e, KE.T.deleteEntryFail), 'err');
    } finally {
      button.disabled = false;
      setButtonLoading(button, false);
    }
  }

  async function fetchPeriodPage(range, page) {
    const begin = range.begin + 'T00:00:00';
    const end = range.end + 'T23:59:59';
    const query = '?begin=' + encodeURIComponent(begin) +
      '&end=' + encodeURIComponent(end) + '&size=' + DAY_PAGE_SIZE + '&page=' + page;
    let payload;
    try {
      payload = await KE.apiGet('/api/timesheets' + query);
    } catch (e) {
      if (page > 1 && e && e.status === 404) return null;
      throw e;
    }
    const batch = KE.asArray(payload);
    const entries = batch.filter((entry) => {
      const entryDay = entry && KE.beginDayKey(entry.begin);
      return entryDay && entryDay >= range.begin && entryDay <= range.end;
    }).sort((a, b) => String(b.begin || '').localeCompare(String(a.begin || '')));
    return { entries, hasNext: batch.length === DAY_PAGE_SIZE };
  }

  async function refreshDayEntries(force) {
    if (!ui.dayList) return;
    const sequence = ++dayFetchSequence;
    const requestedPage = dayPage + 1;
    const range = currentPeriodRange(dayPeriod);
    const cacheKey = range.begin + '|' + range.end + '|' + requestedPage;
    if (force) dayPageCache.delete(cacheKey);
    holdPopupHeight();
    ui.dayList.replaceChildren();
    ui.dayPagination.hidden = true;
    dayPageLoading = true;
    const loading = document.createElement('div');
    loading.className = 'ke-pop-loading';
    loading.setAttribute('role', 'status');
    loading.setAttribute('aria-live', 'polite');
    const spinner = document.createElement('span');
    spinner.className = 'ke-pop-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = KE.T.loading;
    loading.appendChild(spinner);
    loading.appendChild(label);
    ui.dayList.appendChild(loading);
    try {
      let result = dayPageCache.get(cacheKey);
      if (!result || (!result.entries.length && requestedPage > 1)) {
        result = await fetchPeriodPage(range, requestedPage);
        if (result) dayPageCache.set(cacheKey, result);
      }
      if (sequence !== dayFetchSequence) return false;
      if (!result) {
        dayPage = Math.max(0, dayPage - 1);
        dayHasNext = false;
        dayPageLoading = false;
        renderDayPage();
        releasePopupHeight();
        return true;
      }
      dayEntries = result.entries;
      dayHasNext = result.hasNext;
    } catch (e) {
      if (sequence !== dayFetchSequence) return false;
      dayPageLoading = false;
      const message = isAuthError(e) ? KE.T.authDenied : popError(e, KE.T.refreshFail);
      if (requestedPage > 1) {
        dayPage = Math.max(0, dayPage - 1);
        dayHasNext = true;
        renderDayPage();
        showToast(message, 'err');
        releasePopupHeight();
        return false;
      }
      ui.dayList.replaceChildren();
      ui.dayPagination.hidden = true;
      const error = document.createElement('div');
      error.className = 'ke-pop-empty';
      error.textContent = message;
      ui.dayList.appendChild(error);
      releasePopupHeight();
      return false;
    }
    if (sequence !== dayFetchSequence) return false;
    dayPageLoading = false;
    if (!dayEntries.length) {
      ui.dayList.replaceChildren();
      ui.dayPagination.hidden = true;
      const empty = document.createElement('div');
      empty.className = 'ke-pop-empty';
      empty.textContent = KE.uiText('ui.noPeriodEntries');
      ui.dayList.appendChild(empty);
      releasePopupHeight();
      return true;
    }
    renderDayPage();
    releasePopupHeight();
    return true;
  }

  async function showDayEntries() {
    holdPopupHeight();
    ui.homeView.hidden = true;
    ui.dayView.hidden = false;
    ui.foot.hidden = true;
    dayPeriod = 'day';
    ui.dayPeriod.value = dayPeriod;
    updateDayTitle();
    dayPage = 0;
    dayHasNext = false;
    dayPageCache.clear();
    await refreshDayEntries();
  }

  function showHome() {
    dayFetchSequence++;
    dayPageLoading = false;
    releasePopupHeight();
    ui.dayView.hidden = true;
    ui.homeView.hidden = false;
    ui.foot.hidden = false;
    refreshFrequency(false).catch(() => {});
  }

  async function refreshRecent(force, silent) {
    if (ui.recentSec && ui.recentSec.hidden) return true;
    ui.recent.replaceChildren();
    let entries = [];
    try {
      entries = (await KE.getRecentCached(force)).entries;
    } catch (e) {
      if (silent) return false;
      const err = document.createElement('div');
      err.className = 'ke-pop-empty';
      err.textContent = isAuthError(e) ? KE.T.authDenied : KE.T.refreshFail;
      ui.recent.appendChild(err);
      return false;
    }
    const recents = KE.recentOthers(entries, 8);
    if (!recents.length) {
      const empty = document.createElement('div');
      empty.className = 'ke-pop-empty';
      empty.textContent = KE.T.noRecent;
      ui.recent.appendChild(empty);
      return true;
    }
    recents.forEach((t) => ui.recent.appendChild(buildTodayRow(t, { date: true })));
    return true;
  }

  async function continueTimer(t, btn) {
    btn.disabled = true;
    setButtonLoading(btn, true);
    try {
      const projectId = KE.entityId(t.project);
      const activityId = KE.entityId(t.activity);
      if (!projectId || !activityId) {
        setStatus(KE.T.needProject, 'err');
        return;
      }
      const tagNames = await KE.ensureTags(KE.tagNames(t.tags));
      const payload = {
        begin: KE.nowLocal(),
        project: Number(projectId),
        activity: Number(activityId),
      };
      if (t.description) payload.description = t.description;
      if (tagNames.length) payload.tags = tagNames.join(',');
      await KE.apiPost('/api/timesheets', payload);
      await KE.storageSet({
        keProject: String(payload.project),
        keActivity: String(payload.activity),
      });
      setStatus(KE.T.startedOk, 'ok');
      await refresh();
      await KE.reloadKimaiTabs(kimaiBase);
    } catch (e) {
      setStatus(popError(e, KE.T.startFail), 'err');
    } finally {
      btn.disabled = false;
      setButtonLoading(btn, false);
    }
  }

  let kimaiBase = '';

  async function startNew() {
    hideDescSuggest();
    ui.project.flush(true);
    ui.activity.flush(true);
    ui.tags.flush();
    const projectId = ui.project.getValue();
    const activityId = ui.activity.getValue();
    if (!projectId || !activityId) {
      setStatus(KE.T.needProject, 'err');
      return;
    }
    const description = ui.desc.value.trim();
    ui.start.disabled = true;
    setButtonLoading(ui.start, true);
    try {
      const tagNames = await KE.ensureTags(ui.tags.getValues());
      const payload = { begin: KE.nowLocal(), project: Number(projectId), activity: Number(activityId) };
      if (description) payload.description = description;
      if (tagNames.length) payload.tags = tagNames.join(',');
      await KE.apiPost('/api/timesheets', payload);
      await KE.storageSet({ keCustomer: ui.customer.getValue() || '', keProject: projectId, keActivity: activityId });
      ui.desc.value = '';
      setStatus(KE.T.startedOk, 'ok');
      await refresh();
      await KE.reloadKimaiTabs(kimaiBase);
    } catch (e) {
      setStatus(popError(e, KE.T.startFail), 'err');
    } finally {
      ui.start.disabled = false;
      setButtonLoading(ui.start, false);
    }
  }
  function projectsForCustomer(customerId) {
    const all = KE.state.projects;
    if (!customerId) return all;
    const cust = KE.state.customers.find((c) => String(c.id) === String(customerId));
    const cname = cust ? cust.name : '';
    return all.filter((p) =>
      String(p.customer) === String(customerId) ||
      (cname !== '' && p.parentTitle === cname));
  }

  function projectItemsFiltered() {
    return projectsForCustomer(ui.customer ? ui.customer.getValue() : '').map((p) => ({ value: String(p.id), label: KE.projectLabel(p) }));
  }

  async function handleCustomerChange() {
    ui.project.setLoading(true);
    ui.activity.setLoading(true);
    try {
      await KE.getProjectsCached('', false);
      ui.project.setLoading(false);
      ui.project.setItems(projectItemsFiltered());
      const saved = await KE.storageGet(['keProject']);
      const keep = saved.keProject && projectsForCustomer(ui.customer.getValue()).some((p) => String(p.id) === String(saved.keProject))
        ? String(saved.keProject) : '';
      if (keep) ui.project.setItems(projectItemsFiltered(), keep);
      await handleProjectChange();
    } catch (e) {
      ui.project.setLoading(false);
      ui.activity.setLoading(false);
    }
  }

  async function handleProjectChange() {
    ui.activity.setLoading(true);
    try {
      await KE.getActivitiesCached(ui.project.getValue() || '', false);
      ui.activity.setLoading(false);
      ui.activity.setItems(activityItems());
      const saved = await KE.storageGet(['keActivity']);
      if (saved.keActivity && KE.state.activityById.has(String(saved.keActivity))) {
        ui.activity.setItems(activityItems(), String(saved.keActivity));
      }
    } catch (e) {
      ui.activity.setLoading(false);
    }
  }

  async function loadNewForm(force) {
    ui.customer.setLoading(true);
    ui.project.setLoading(true);
    ui.activity.setLoading(true);
    ui.tags.setLoading(true);
    try {
      await KE.getCustomersCached(force);
      ui.customer.setLoading(false);
      ui.customer.setItems(customerItems());
      const saved = await KE.storageGet(['keCustomer', 'keProject', 'keActivity']);
      if (saved.keCustomer && KE.state.customers.some((c) => String(c.id) === String(saved.keCustomer))) {
        ui.customer.setItems(customerItems(), String(saved.keCustomer));
      }
      await KE.getProjectsCached('', force);
      ui.project.setLoading(false);
      ui.project.setItems(projectItemsFiltered());
      if (saved.keProject && projectsForCustomer(ui.customer.getValue()).some((p) => String(p.id) === String(saved.keProject))) {
        ui.project.setItems(projectItemsFiltered(), String(saved.keProject));
      }
      await KE.getActivitiesCached(ui.project.getValue() || '', force);
      ui.activity.setLoading(false);
      ui.activity.setItems(activityItems());
      if (saved.keActivity && KE.state.activityById.has(String(saved.keActivity))) {
        ui.activity.setItems(activityItems(), String(saved.keActivity));
      }
      await KE.loadTags();
      ui.tags.setLoading(false);
      ui.tags.setItems(KE.state.tags);
      return null;
    } catch (e) {
      ui.customer.setLoading(false);
      ui.project.setLoading(false);
      ui.activity.setLoading(false);
      ui.tags.setLoading(false);
      return e;
    }
  }

  let draftSnapshot = null;

  function setDraftLocked(locked) {
    [ui.customer, ui.project, ui.activity, ui.tags].forEach((combo) => {
      if (combo && typeof combo.setEnabled === 'function') combo.setEnabled(!locked);
    });
    ui.newTimerBody.classList.toggle('ke-draft-locked', locked);
  }

  let suggestItems = [];
  let suggestActive = -1;
  let suggestSeq = 0;

  function hideDescSuggest() {
    suggestSeq++;
    suggestItems = [];
    suggestActive = -1;
    if (ui && ui.suggest) ui.suggest.hidden = true;
    if (ui && ui.desc) ui.desc.setAttribute('aria-expanded', 'false');
  }

  function paintDescSuggest() {
    if (!ui.suggest) return;
    ui.suggest.replaceChildren();
    suggestItems.forEach((t, idx) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'ke-pop-suggest-item' + (idx === suggestActive ? ' ke-active' : '');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', idx === suggestActive ? 'true' : 'false');
      const useLabel = KE.uiText('ui.useSuggestion');
      item.title = useLabel;
      item.setAttribute('aria-label', String(t.description || '') + ' — ' + useLabel);
      const name = document.createElement('span');
      name.className = 'ke-pop-suggest-title';
      name.textContent = t.description || '';
      const sub = document.createElement('span');
      sub.className = 'ke-pop-suggest-sub';
      const proj = KE.describeProjectRef(t.project);
      const act = KE.describeActivityRef(t.activity);
      sub.textContent = act ? proj + ' · ' + act : proj;
      item.appendChild(name);
      item.appendChild(sub);
      item.onclick = () => { applyDescSuggestion(t).catch(() => {}); };
      ui.suggest.appendChild(item);
    });
    ui.suggest.hidden = suggestItems.length === 0;
    ui.desc.setAttribute('aria-expanded', suggestItems.length ? 'true' : 'false');
  }

  async function updateDescSuggest() {
    const my = ++suggestSeq;
    suggestItems = [];
    suggestActive = -1;
    if (!ui.suggest || !ui.desc || (ui.draftCheck && ui.draftCheck.checked)) {
      hideDescSuggest();
      return;
    }
    const query = KE.norm(ui.desc.value.trim());
    if (query.length < 2) {
      hideDescSuggest();
      return;
    }
    let pool = [];
    try {
      const results = await Promise.all([KE.getTodayCached(false), KE.getRecentCached(false)]);
      results.forEach((r) => { pool = pool.concat((r && r.entries) || []); });
    } catch (e) {
      hideDescSuggest();
      return;
    }
    if (my !== suggestSeq) return;
    const seen = new Set();
    suggestItems = [];
    for (const t of pool) {
      const desc = String((t && t.description) || '').trim();
      if (!desc || seen.has(desc)) continue;
      if (KE.norm(desc).indexOf(query) < 0) continue;
      seen.add(desc);
      suggestItems.push(t);
      if (suggestItems.length >= 5) break;
    }
    paintDescSuggest();
  }

  function customerIdForProject(t, projId) {
    const direct = KE.entityId(t && t.project && t.project.customer);
    if (direct) return direct;
    const found = (KE.state.projects || []).find((p) => String(p.id) === String(projId));
    if (found) {
      const viaId = KE.entityId(found.customer);
      if (viaId) return viaId;
      if (found.parentTitle) {
        const cust = (KE.state.customers || []).find((c) => String(c.name) === String(found.parentTitle));
        if (cust) return String(cust.id);
      }
    }
    return '';
  }

  async function applyDescSuggestion(t, advanceFocus) {
    if (!t) return;
    hideDescSuggest();
    const projId = KE.entityId(t.project);
    const actId = KE.entityId(t.activity);
    ui.customer.setItems(customerItems(), customerIdForProject(t, projId));
    await KE.getProjectsCached('', false);
    ui.project.setItems(projectItemsFiltered(), projId);
    await KE.getActivitiesCached(projId, false);
    ui.activity.setItems(activityItems(), actId);
    await KE.loadTags();
    ui.tags.setItems(KE.state.tags);
    ui.tags.setValues(KE.tagNames(t.tags));
    ui.desc.value = t.description || '';
    try {
      if (advanceFocus) KE.focusNextField(ui.desc);
      else ui.desc.focus();
    } catch (e) {}
  }

  async function toggleDraftMode(checked) {
    if (!checked) {
      ui.draftCheck.checked = false;
      if (draftSnapshot) {
        ui.customer.setItems(customerItems(), draftSnapshot.customer);
        await KE.getProjectsCached('', false);
        ui.project.setItems(projectItemsFiltered(), draftSnapshot.project);
        await KE.getActivitiesCached(draftSnapshot.project, false);
        ui.activity.setItems(activityItems(), draftSnapshot.activity);
        await KE.loadTags();
        ui.tags.setItems(KE.state.tags);
        ui.tags.setValues(draftSnapshot.tags);
        draftSnapshot = null;
      }
      setDraftLocked(false);
      return;
    }
    const settings = await KE.getSettings();
    const def = (settings && settings.defaultTimer) || {};
    if (!def.project || !def.activity) {
      ui.draftCheck.checked = false;
      setStatus(KE.uiText('ui.needDefaultTimer'), 'err');
      return;
    }
    draftSnapshot = {
      customer: ui.customer.getValue(),
      project: ui.project.getValue(),
      activity: ui.activity.getValue(),
      tags: ui.tags.getValues(),
    };
    ui.customer.setItems(customerItems(), def.customer || '');
    await KE.getProjectsCached('', false);
    ui.project.setItems(projectItemsFiltered(), def.project || '');
    await KE.getActivitiesCached(def.project || '', false);
    ui.activity.setItems(activityItems(), def.activity || '');
    await KE.loadTags();
    ui.tags.setItems(KE.state.tags);
    ui.tags.setValues(def.tags || []);
    setDraftLocked(true);
  }

  async function refresh() {
    await refreshActive();
    await refreshToday();
    await refreshRecent();
    await refreshStats();
    await refreshFrequency(false);
  }

  async function refreshStats() {
    if (!ui.statsToday || !ui.statsWeek) return;
    let pool = [];
    try {
      const results = await Promise.all([KE.getTodayCached(false), KE.getRecentCached(false)]);
      results.forEach((r) => { pool = pool.concat((r && r.entries) || []); });
      pool = pool.concat(KE.state.active || []);
    } catch (e) {
      return;
    }
    const seen = new Set();
    const nowMs = Date.now();
    const day = KE.todayKey();
    const week = KE.isoWeekKey(day);
    let todaySec = 0;
    let weekSec = 0;
    for (const t of pool) {
      if (!t) continue;
      const id = t.id != null ? String(t.id) : '';
      if (id) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      let secs = 0;
      if (t.end) {
        secs = Math.max(0, Math.floor(Number(t.duration) || 0));
      } else {
        const beginMs = new Date(t.begin).getTime();
        if (Number.isNaN(beginMs)) continue;
        secs = Math.max(0, Math.floor((nowMs - beginMs) / 1000));
      }
      const d = KE.beginDayKey(t.begin);
      if (d === day) todaySec += secs;
      if (d && KE.isoWeekKey(d) === week) weekSec += secs;
    }
    ui.statsToday.textContent = KE.formatHms(todaySec);
    ui.statsWeek.textContent = KE.formatHms(weekSec);
  }

  function frequencyCacheKey(date) {
    return 'keCacheFrequency_' + date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
  }

  async function invalidateFrequencyMonth(begin) {
    const date = begin ? new Date(begin) : new Date();
    if (Number.isNaN(date.getTime())) return;
    await KE.localRemove([frequencyCacheKey(date)]);
  }

  function frequencyTaskKey(entry) {
    const project = KE.entityId(entry && entry.project) || KE.norm(KE.describeProjectRef(entry && entry.project));
    const activity = KE.entityId(entry && entry.activity) || KE.norm(KE.describeActivityRef(entry && entry.activity));
    const description = KE.norm(String((entry && entry.description) || '').trim());
    return [project, activity, description].join('|');
  }

  function storedEntryDuration(entry) {
    if (entry && entry.duration != null && Number.isFinite(Number(entry.duration))) {
      return Math.max(0, Math.floor(Number(entry.duration)));
    }
    const begin = new Date(entry && entry.begin).getTime();
    const end = new Date(entry && entry.end).getTime();
    return Number.isFinite(begin) && Number.isFinite(end) ? Math.max(0, Math.floor((end - begin) / 1000)) : 0;
  }

  async function fetchFrequencyMonth(date) {
    const year = date.getFullYear();
    const month = date.getMonth();
    const begin = KE.todayKey(new Date(year, month, 1));
    const end = KE.todayKey(new Date(year, month + 1, 0));
    const days = {};
    const seen = new Set();
    let page = 1;
    while (true) {
      const query = '?begin=' + encodeURIComponent(begin + 'T00:00:00') +
        '&end=' + encodeURIComponent(end + 'T23:59:59') +
        '&size=' + FREQUENCY_PAGE_SIZE + '&page=' + page;
      const batch = KE.asArray(await KE.apiGet('/api/timesheets' + query));
      let added = 0;
      batch.forEach((entry) => {
        const key = String(entry && entry.id != null ? entry.id :
          [entry && entry.begin, entry && entry.project, entry && entry.activity, entry && entry.description].join('|'));
        if (!entry || seen.has(key)) return;
        seen.add(key);
        added++;
        const day = KE.beginDayKey(entry.begin);
        if (!entry.end || day < begin || day > end) return;
        const value = days[day] || (days[day] = { seconds: 0, tasks: [] });
        value.seconds += storedEntryDuration(entry);
        const task = frequencyTaskKey(entry);
        if (task && !value.tasks.includes(task)) value.tasks.push(task);
      });
      if (batch.length < FREQUENCY_PAGE_SIZE || added === 0) break;
      page++;
    }
    return { days: days };
  }

  async function getFrequencyMonth(date, force) {
    const key = frequencyCacheKey(date);
    if (!force) {
      const cached = await KE.cacheGet(key);
      if (cached && KE.cacheFresh(cached, KE.CACHE_TTL.frequency) && cached.data) return cached.data;
    }
    const data = await fetchFrequencyMonth(date);
    await KE.cacheSet(key, data);
    return data;
  }

  function frequencyIntensity(value, metric) {
    if (!(value > 0)) return 0;
    if (metric === 'diversity') return Math.min(4, Math.floor(value));
    if (value >= 7 * 3600) return 4;
    if (value >= 5 * 3600) return 3;
    if (value >= 3 * 3600) return 2;
    return 1;
  }

  function formatFrequencyDate(dayKey) {
    const date = new Date(dayKey + 'T12:00:00');
    return date.toLocaleDateString(KE.uiLocale || undefined, {
      day: 'numeric', month: 'long', year: 'numeric',
    });
  }

  function frequencyFirstWeekday() {
    const localeTag = KE.uiLocale || 'en';
    try {
      const locale = new Intl.Locale(localeTag);
      const info = locale.weekInfo || (typeof locale.getWeekInfo === 'function' && locale.getWeekInfo());
      if (info && info.firstDay) return info.firstDay % 7;
    } catch (e) {}
    return /^(en|ja)(-|$)/i.test(localeTag) ? 0 : 1;
  }

  function renderFrequencyCalendar(data, date) {
    const year = date.getFullYear();
    const month = date.getMonth();
    renderedFrequencyMonthKey = frequencyCacheKey(date);
    ui.frequencyMonth.textContent = date.toLocaleDateString(KE.uiLocale || undefined, {
      month: 'long', year: 'numeric',
    });
    const firstWeekday = frequencyFirstWeekday();
    const weekdays = [];
    const monday = new Date(2024, 0, 1);
    for (let i = 0; i < 7; i++) {
      const day = new Date(monday);
      day.setDate(monday.getDate() + ((firstWeekday + i + 6) % 7));
      weekdays.push(day.toLocaleDateString(KE.uiLocale || undefined, { weekday: 'short' }).slice(0, 1));
    }
    ui.frequencyWeekdays.replaceChildren();
    weekdays.forEach((label) => {
      const cell = document.createElement('span');
      cell.textContent = label;
      ui.frequencyWeekdays.appendChild(cell);
    });

    const first = new Date(year, month, 1);
    const offset = (first.getDay() - firstWeekday + 7) % 7;
    const numberOfDays = new Date(year, month + 1, 0).getDate();
    const cellCount = Math.ceil((offset + numberOfDays) / 7) * 7;
    const todayKey = KE.todayKey();
    const selectedMetric = ui.frequencyMetric;
    const totals = data.days || {};
    const activeByDay = {};
    const currentMonth = year === new Date().getFullYear() && month === new Date().getMonth();
    if (currentMonth) {
      (KE.state.active || []).forEach((entry) => {
        const day = KE.beginDayKey(entry.begin);
        if (!day || day.slice(0, 7) !== beginMonthKey(year, month)) return;
        const value = activeByDay[day] || (activeByDay[day] = { seconds: 0, tasks: new Set() });
        const beginMs = new Date(entry.begin).getTime();
        if (!Number.isNaN(beginMs)) value.seconds += Math.max(0, Math.floor((Date.now() - beginMs) / 1000));
        value.tasks.add(frequencyTaskKey(entry));
      });
    }
    ui.frequencyGrid.replaceChildren();
    for (let index = 0; index < cellCount; index++) {
      const dayNumber = index - offset + 1;
      if (dayNumber < 1 || dayNumber > numberOfDays) {
        const blank = document.createElement('span');
        blank.className = 'ke-pop-frequency-empty';
        blank.setAttribute('aria-hidden', 'true');
        ui.frequencyGrid.appendChild(blank);
        continue;
      }
      const dayKey = KE.todayKey(new Date(year, month, dayNumber));
      const cached = totals[dayKey] || { seconds: 0, tasks: [] };
      const active = activeByDay[dayKey];
      const seconds = Math.max(0, Number(cached.seconds) || 0) + (active ? active.seconds : 0);
      const taskSet = new Set(cached.tasks || []);
      if (active) active.tasks.forEach((task) => taskSet.add(task));
      const value = selectedMetric === 'diversity' ? taskSet.size : seconds;
      const level = frequencyIntensity(value, selectedMetric);
      const cell = document.createElement('div');
      cell.className = 'ke-pop-frequency-day' + (dayKey === todayKey ? ' ke-today' : '');
      cell.dataset.level = String(level);
      cell.dataset.day = dayKey;
      cell.setAttribute('role', 'listitem');
      let metricLabel;
      if (selectedMetric === 'diversity') {
        metricLabel = value + ' ' + KE.uiText('ui.frequencyTasksUnit');
      } else {
        const hours = new Intl.NumberFormat(KE.uiLocale || undefined, { maximumFractionDigits: 1 }).format(value / 3600);
        metricLabel = hours + ' ' + KE.uiText('ui.frequencyHoursUnit');
      }
      const label = formatFrequencyDate(dayKey) + ' · ' + metricLabel;
      cell.title = label;
      cell.setAttribute('aria-label', label);
      cell.appendChild(KE.el('span', '', String(dayNumber)));
      ui.frequencyGrid.appendChild(cell);
    }
  }

  function beginMonthKey(year, month) {
    return year + '-' + String(month + 1).padStart(2, '0');
  }

  async function refreshFrequency(force) {
    if (!ui.frequencySec || ui.frequencySec.hidden) return true;
    const sequence = ++frequencyLoadSequence;
    const requestedMonth = new Date(frequencyMonth);
    const requestedMonthKey = frequencyCacheKey(requestedMonth);
    const keepExistingCalendar = renderedFrequencyMonthKey === requestedMonthKey;
    ui.frequencyMonth.textContent = requestedMonth.toLocaleDateString(KE.uiLocale || undefined, {
      month: 'long', year: 'numeric',
    });
    if (!keepExistingCalendar) {
      ui.frequencyGrid.replaceChildren();
      const loading = document.createElement('div');
      loading.className = 'ke-pop-frequency-loading';
      const spinner = document.createElement('span');
      spinner.className = 'ke-pop-spinner';
      spinner.setAttribute('aria-hidden', 'true');
      const loadingLabel = document.createElement('span');
      loadingLabel.textContent = KE.T.loading;
      loading.appendChild(spinner);
      loading.appendChild(loadingLabel);
      ui.frequencyGrid.appendChild(loading);
    }
    try {
      const data = await getFrequencyMonth(requestedMonth, !!force);
      if (sequence !== frequencyLoadSequence) return false;
      renderFrequencyCalendar(data, requestedMonth);
      return true;
    } catch (e) {
      if (sequence !== frequencyLoadSequence) return false;
      if (keepExistingCalendar) return false;
      ui.frequencyGrid.replaceChildren();
      const error = document.createElement('div');
      error.className = 'ke-pop-empty';
      error.textContent = popError(e, KE.T.refreshFail);
      ui.frequencyGrid.appendChild(error);
      return false;
    }
  }

  function moveFrequencyMonth(delta) {
    frequencyMonth = new Date(frequencyMonth.getFullYear(), frequencyMonth.getMonth() + delta, 1);
    refreshFrequency(false).catch(() => {});
  }

  async function boot() {
    ui = {
      loading: $('ke-pop-loading'),
      setup: $('ke-pop-setup'), setupMsg: $('ke-pop-setup-msg'), setupBtn: $('ke-pop-setup-btn'),
       error: $('ke-pop-error'), errorMsg: $('ke-pop-error-msg'),
       main: $('ke-pop-main'), active: $('ke-pop-active'), today: $('ke-pop-today'),
       toast: $('ke-pop-toast'),
       confirmDialog: $('ke-pop-confirm'), confirmBackdrop: $('ke-pop-confirm-backdrop'),
       confirmTitle: $('ke-pop-confirm-title'), confirmMessage: $('ke-pop-confirm-message'),
       confirmCancel: $('ke-pop-confirm-cancel'), confirmAccept: $('ke-pop-confirm-accept'),
       homeView: $('ke-pop-home-view'), dayView: $('ke-pop-day-view'), dayList: $('ke-pop-day-list'),
       homeLayout: $('ke-pop-home-layout'),
       statsToggle: $('ke-pop-stats-toggle'), statsBody: $('ke-pop-stats-body'),
       activeToggle: $('ke-pop-active-toggle'), activeBody: $('ke-pop-active-body'),
       frequencyToggle: $('ke-pop-frequency-toggle'), frequencyBody: $('ke-pop-frequency-body'),
       dayTitle: $('ke-pop-day-title'), dayPeriod: $('ke-pop-day-period'),
       dayPagination: $('ke-pop-day-pagination'), dayPrev: $('ke-pop-day-prev'),
       dayNext: $('ke-pop-day-next'), dayPageInfo: $('ke-pop-day-page-info'),
       statsToday: $('ke-pop-stats-today'), statsWeek: $('ke-pop-stats-week'),
       statsSec: $('ke-pop-stats-sec'), activeSec: $('ke-pop-active-sec'),
       frequencySec: $('ke-pop-frequency-sec'), frequencyMonth: $('ke-pop-frequency-month'),
       frequencyGrid: $('ke-pop-frequency-grid'), frequencyWeekdays: $('ke-pop-frequency-weekdays'),
       newTimerToggle: $('ke-pop-new-toggle'), newTimerBody: $('ke-pop-new-body'),
       newTimerSec: $('ke-pop-new-sec'),
      recent: $('ke-pop-recent'),
      todayToggle: $('ke-pop-today-toggle'), recentToggle: $('ke-pop-recent-toggle'),
      todaySec: $('ke-pop-today-sec'), recentSec: $('ke-pop-recent-sec'),
      desc: $('ke-pop-new-desc'), start: $('ke-pop-start'), status: $('ke-pop-status'),
      foot: $('ke-pop-foot'),
      suggest: $('ke-pop-desc-suggest'),
      groupToggle: $('ke-pop-group-toggle'),
      draftRow: $('ke-pop-draft-row'), draftCheck: $('ke-pop-draft'),
    };
    show('loading');
    await KE.applyLocale();
    KE.translatePage(document);
    await KE.applyTheme();
    $('ke-pop-label-desc').textContent = KE.T.description;
    $('ke-pop-label-customer').textContent = KE.T.customer;
    $('ke-pop-label-project').textContent = KE.T.project;
    $('ke-pop-label-activity').textContent = KE.T.activity;
    $('ke-pop-label-tags').textContent = KE.T.tags;
    $('ke-pop-settings').onclick = () => KE.openOptions();
     $('ke-pop-focus').onclick = async () => {
      try {
        await openFocusWindow();
      } catch (e) {
        setStatus(KE.uiText('ui.popupOpenTrackerFailed'), 'err');
      }
    };
    $('ke-pop-day-open').onclick = () => { showDayEntries().catch(() => {}); };
    $('ke-pop-day-back').onclick = showHome;
    ui.dayPeriod.addEventListener('change', () => {
      dayPeriod = ['week', 'month', 'year'].includes(ui.dayPeriod.value) ? ui.dayPeriod.value : 'day';
      ui.dayPeriod.value = dayPeriod;
      dayPage = 0;
      dayHasNext = false;
      updateDayTitle();
      refreshDayEntries().catch(() => {});
    });
    ui.dayPrev.onclick = () => {
      if (dayPage > 0 && !dayPageLoading) {
        dayPage--;
        refreshDayEntries().catch(() => {});
      }
    };
    ui.dayNext.onclick = () => {
      if (dayHasNext && !dayPageLoading) {
        dayPage++;
        refreshDayEntries().catch(() => {});
      }
    };
    $('ke-pop-frequency-prev').onclick = () => moveFrequencyMonth(-1);
    $('ke-pop-frequency-next').onclick = () => moveFrequencyMonth(1);
    $('ke-pop-frequency-refresh').onclick = async () => {
      const btn = $('ke-pop-frequency-refresh');
      btn.disabled = true;
      try {
        const ok = await refreshFrequency(true);
        showToast(ok ? KE.T.listsUpdated : KE.T.refreshFail, ok ? 'ok' : 'err');
      } finally {
        btn.disabled = false;
      }
    };
    $('ke-pop-day-refresh').onclick = async () => {
      const btn = $('ke-pop-day-refresh');
      btn.disabled = true;
      try {
        dayPageCache.clear();
        const ok = await refreshDayEntries(true);
        showToast(ok ? KE.T.listsUpdated : KE.T.refreshFail, ok ? 'ok' : 'err');
      } finally {
        btn.disabled = false;
      }
    };
    ui.newTimerToggle.onclick = () => {
      setNewTimerCollapsed(!ui.newTimerBody.hidden);
      saveHomeCollapsed('newTimer', ui.newTimerBody.hidden);
    };
    ui.statsToggle.onclick = () => toggleHomeSection('stats', ui.statsToggle, ui.statsBody);
    ui.activeToggle.onclick = () => toggleHomeSection('active', ui.activeToggle, ui.activeBody);
    ui.frequencyToggle.onclick = () => toggleHomeSection('frequency', ui.frequencyToggle, ui.frequencyBody);
    ui.todayToggle.onclick = () => toggleHomeSection('today', ui.todayToggle, ui.today);
    ui.recentToggle.onclick = () => toggleHomeSection('recent', ui.recentToggle, ui.recent);
    ui.draftCheck.onchange = () => { toggleDraftMode(ui.draftCheck.checked).catch(() => {}); };
    $('ke-pop-draft-config').onclick = () => { openDraftSettings().catch(() => {}); };
    $('ke-pop-open').onclick = async () => {
      const s = await KE.getSettings();
      KE.openKimai(s.kimaiBaseUrl, s.keLocale);
    };
    ui.setupBtn.onclick = () => KE.openOptions();
    $('ke-pop-error-settings').onclick = () => KE.openOptions();
    $('ke-pop-error-retry').onclick = () => boot();
    $('ke-pop-new-customer').replaceChildren();
    $('ke-pop-new-project').replaceChildren();
    $('ke-pop-new-activity').replaceChildren();
    $('ke-pop-new-tags').replaceChildren();
    setStatus('', '');
    ui.toast.addEventListener('click', () => showToast('', ''));

    try {
      const settings = await KE.getSettings();
      applyHomeLayout(settings);
      homeCollapsedSettings = settings.popupHomeCollapsed && typeof settings.popupHomeCollapsed === 'object'
        ? Object.keys(settings.popupHomeCollapsed).reduce((out, key) => {
          if (HOME_SECTION_IDS.includes(key) && typeof settings.popupHomeCollapsed[key] === 'boolean') {
            out[key] = settings.popupHomeCollapsed[key];
          }
          return out;
        }, {})
        : {};
      const base = KE.normalizeBaseUrl(settings.kimaiBaseUrl || '');
      if (!base) {
        ui.setupMsg.textContent = KE.uiText('ui.popupSetupNoBase');
        show('setup');
        return;
      }
      const saved = await KE.localGet(['keApiToken']);
      const token = (saved && saved.keApiToken) || '';
      if (!token) {
        ui.setupMsg.textContent = KE.uiText('ui.popupSetupNoToken');
        show('setup');
        return;
      }
      if (!(await KE.hasOriginAccess(base))) {
        ui.setupMsg.textContent = KE.uiText('ui.accessMissing', { origin: KE.originOf(base) });
        ui.setupBtn.textContent = KE.uiText('ui.popupAuthorize');
        ui.setupBtn.onclick = async () => {
          if (await KE.requestOriginAccess(base)) boot();
          else setStatus(KE.uiText('ui.accessDenied'), 'err');
        };
        show('setup');
        return;
      }

      KE.apiBaseUrl = base;
      KE.authToken = token;
      KE.apiCredentials = 'omit';
      kimaiBase = base;

      ui.customer = KE.createCombo({ searchPlaceholder: KE.T.searchCustomer, emptyLabel: KE.T.allCustomers, allowEmpty: true });
      ui.project = KE.createCombo({ searchPlaceholder: KE.T.searchProject, allowEmpty: false });
      ui.activity = KE.createCombo({ searchPlaceholder: KE.T.searchActivity, allowEmpty: false });
      ui.tags = KE.createMultiCombo({
        searchPlaceholder: KE.T.tagsPh,
        onEnterEmpty: () => startNew(),
      });
      $('ke-pop-new-customer').appendChild(ui.customer.root);
      $('ke-pop-new-project').appendChild(ui.project.root);
      $('ke-pop-new-activity').appendChild(ui.activity.root);
      $('ke-pop-new-tags').appendChild(ui.tags.root);
      ui.customer.onSelect = () => { handleCustomerChange(); };
      ui.project.onSelect = () => { handleProjectChange(); };
      ui.start.onclick = () => { startNew().catch(() => {}); };
      ui.desc.oninput = () => { updateDescSuggest().catch(() => {}); };
      ui.desc.onblur = () => { setTimeout(hideDescSuggest, 150); };
      ui.desc.onkeydown = (ev) => {
        if (ev.key === 'Escape' && ui.suggest && !ui.suggest.hidden) {
          ev.preventDefault();
          hideDescSuggest();
          return;
        }
        if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && ui.suggest && !ui.suggest.hidden && suggestItems.length) {
          ev.preventDefault();
          const n = suggestItems.length;
          suggestActive = ev.key === 'ArrowDown' ? (suggestActive + 1) % n : (suggestActive - 1 + n) % n;
          paintDescSuggest();
          return;
        }
        if (ev.key === 'Tab' && !ev.shiftKey && ui.suggest && !ui.suggest.hidden && suggestItems.length) {
          ev.preventDefault();
          applyDescSuggestion(suggestItems[suggestActive >= 0 ? suggestActive : 0], true).catch(() => {});
          return;
        }
        if (ev.key === 'Enter') {
          ev.preventDefault();
          if (ui.suggest && !ui.suggest.hidden && suggestItems.length) {
            applyDescSuggestion(suggestItems[suggestActive >= 0 ? suggestActive : 0], true).catch(() => {});
          } else {
            startNew().catch(() => {});
          }
        }
      };
      ui.groupToggle.onclick = async () => {
        groupMode = !groupMode;
        paintGroupToggle();
        try {
          await KE.saveSettings({ groupTasks: groupMode });
        } catch (e) {}
        await refreshToday(false, true);
      };
      $('ke-pop-refresh-catalog').onclick = async () => {
        const btn = $('ke-pop-refresh-catalog');
        btn.disabled = true;
        try {
          const err = await loadNewForm(true);
          showToast(err ? popError(err, KE.T.refreshFail) : KE.T.listsUpdated, err ? 'err' : 'ok');
        } finally {
          btn.disabled = false;
        }
      };
      $('ke-pop-refresh-today').onclick = async () => {
        const btn = $('ke-pop-refresh-today');
        btn.disabled = true;
        try {
          const ok = await refreshToday(true, false);
          showToast(ok ? KE.T.listsUpdated : KE.T.refreshFail, ok ? 'ok' : 'err');
        } catch (e) {
          showToast(popError(e, KE.T.refreshFail), 'err');
        } finally {
          btn.disabled = false;
        }
      };
      $('ke-pop-refresh-recent').onclick = async () => {
        const btn = $('ke-pop-refresh-recent');
        btn.disabled = true;
        try {
          const ok = await refreshRecent(true, false);
          showToast(ok ? KE.T.listsUpdated : KE.T.refreshFail, ok ? 'ok' : 'err');
        } catch (e) {
          showToast(popError(e, KE.T.refreshFail), 'err');
        } finally {
          btn.disabled = false;
        }
      };

      renderFootTips();
      ui.draftRow.hidden = settings.draftEnabled !== true;
      await loadGroupMode();
      const formError = await loadNewForm(false);
      if (formError) {
        showError(connectionMessage(base, formError));
        return;
      }
      await refresh();
      applyHomeCollapsedSettings();
      show('main');
      tick = setInterval(tickDurations, 1000);
      if (tickToday) clearInterval(tickToday);
      tickToday = setInterval(() => { refreshToday(false, true); refreshRecent(false, true); }, KE.CACHE_TTL.today);
      if (statsTick) clearInterval(statsTick);
      statsTick = setInterval(() => { refreshStats().catch(() => {}); }, 15000);
    } catch (e) {
      try { console.error('[Companion] popup falhou', e); } catch (ce) {}
      ui.setupMsg.textContent = KE.uiText('ui.popupLoadFailed', { error: (e && e.message) || e });
      show('setup');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
