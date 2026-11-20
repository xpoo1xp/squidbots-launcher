'use strict';
// "Play": the game (install, update, repair, play), the realm address, and the addons. Plus settings.

function playState() {
  const { client, check } = App.state;
  const progress = client?.progress || {};
  if (BUSY.includes(progress.phase)) return { kind: 'busy', button: ['pause', t('play.pause', 'Pause')], action: 'client-pause' };
  // Most players already have the game: showing its folder is the main way in; a full install is the fallback.
  if (!client?.path) return { kind: 'none', button: ['folder', t('play.locateMain', 'Show my game folder')], action: 'client-locate' };
  if (!client.installed) return App.state.config.game.updatesOnly ? { kind: 'none', button: ['folder', t('play.locateMain', 'Show my game folder')], action: 'client-locate' } : { kind: 'missing', button: ['download', t('play.install', 'Install')], action: 'client-update' };
  if (check?.needsUpdate) return { kind: 'update', button: ['download', t('play.update', 'Update')], action: 'client-update' };
  if (client.running) return { kind: 'running', button: ['play', t('play.running', 'Playing…')], action: '' };
  return { kind: 'ready', button: ['play', t('play.play', 'Play')], action: 'play' };
}

function statusLine() {
  const { client, check } = App.state;
  const progress = client?.progress || {};
  if (BUSY.includes(progress.phase)) return progressText(progress);
  if (progress.phase === 'error' || progress.phase === 'paused') return translateError(progress.message || '');
  if (!client?.path) return t('play.noFolder', 'Already have the game? Show its folder: only the new and changed files are downloaded.');
  if (!client.installed) return App.state.config.game.updatesOnly ? t('play.noGameHere', 'This folder does not contain the game. Show the folder where it is installed.') : t('play.notInstalled', 'The game is not installed in this folder yet.');
  if (check?.needsUpdate) return t('play.updateAvailable', 'Update {version}: {files} files, {size}', { version: check.version, files: formatNumber(check.files), size: formatBytes(check.bytes) });
  if (check?.ahead) return t('play.ahead', 'Test release {version} kept: newer than the stable one', { version: check.ahead });
  return client.version ? t('play.upToDate', 'Up to date · release {version}', { version: client.version }) : t('play.readyShort', 'Ready to play');
}

const currentRealm = () => App.state.settings.realmlist || App.state.config.game.realmlists[0].address;

// On the Play page: where the game connects, and whether that server answers.
function realmBadge() {
  const realm = App.state.realm;
  const light = realm ? (realm.online ? 'on' : 'off') : 'unknown';
  const label = realm ? (realm.online ? t('play.realmOnline', 'Server online') : t('play.realmOffline', 'Server not answering')) : t('play.realmChecking', 'Checking the server…');
  return `<button class="realm-badge" data-action="settings" title="${esc(t('play.changeRealm', 'Change the server address in the settings'))}"><span class="light ${light}"></span><span><small>${esc(label)}</small><strong>${esc(currentRealm())}</strong></span>${icon('settings')}</button>`;
}

// In the settings: the realmlist written into the game before it starts.
function realmPicker() {
  const { config } = App.state;
  const current = currentRealm();
  const known = config.game.realmlists.some(item => item.address === current);
  const options = config.game.realmlists.map(item => `<option value="${esc(item.address)}" ${item.address === current ? 'selected' : ''}>${esc(item.name)} · ${esc(item.address)}</option>`).join('');
  return `<div class="field"><span>${esc(t('settings.realmlist', 'Server address (realmlist)'))}</span>
    <div class="realm-row"><select id="realmlist">${options}<option value="custom" ${known ? '' : 'selected'}>${esc(t('play.otherAddress', 'Other address…'))}</option></select>
    <input id="custom-realm" placeholder="play.example.org" value="${known ? '' : esc(current)}" ${known ? 'hidden' : ''} spellcheck="false"><button class="button ghost small" data-action="realm-save" ${known ? 'hidden' : ''} id="realm-save">${esc(t('common.save', 'Save'))}</button></div>
    <small>${esc(t('settings.realmlistHint', 'Written into realmlist.wtf and Config.wtf of the game each time it starts. 127.0.0.1 is the server on this PC.'))}</small></div>`;
}

function addonRow(pkg) {
  const labels = { installed: ['ok', t('addon.installed', 'Installed')], update: ['warn', t('addon.update', 'Update')], repair: ['warn', t('addon.repair', 'To repair')], manual: ['info', t('addon.manual', 'Installed by hand')], available: ['', ''] };
  const [kind, label] = labels[pkg.status] || labels.available;
  const primary = pkg.status === 'available' ? ['download', t('addon.install', 'Install')] : pkg.status === 'update' ? ['download', t('addon.doUpdate', 'Update')] : pkg.status === 'repair' ? ['refresh', t('addon.doRepair', 'Repair')] : pkg.status === 'manual' ? ['refresh', t('addon.takeOver', 'Manage it')] : null;
  const canWrite = App.state.client?.installed;
  return `<div class="addon"><div class="addon-text"><strong>${esc(pkg.name)}</strong><small>${esc(pkg.category || '')}${pkg.version ? ` · ${esc(pkg.version)}` : ''}</small><p>${esc(pkg.description || '')}</p></div>
    <div class="addon-side">${label ? `<span class="pill ${kind}">${esc(label)}</span>` : ''}
      ${['installed', 'update', 'repair'].includes(pkg.status) ? `<button class="button ghost small" data-action="addon-remove" data-id="${esc(pkg.id)}" ${canWrite ? '' : 'disabled'}>${esc(t('addon.uninstall', 'Uninstall'))}</button>` : ''}
      ${primary ? `<button class="button ${pkg.status === 'available' ? 'primary' : 'ghost'} small" data-action="addon-install" data-id="${esc(pkg.id)}" ${canWrite ? '' : 'disabled'}>${icon(primary[0])}${esc(primary[1])}</button>` : ''}</div></div>`;
}

function addonsPanel() {
  const { config, addons, addonQuery } = App.state;
  if (!config.game.hasAddons) return '';
  let body;
  if (!addons) body = skeleton(4);
  else if (addons.error) body = emptyState('warning', t('addon.unavailable', 'The addon catalog is unavailable'), addons.error);
  else {
    const query = addonQuery.toLowerCase();
    const shown = addons.packages.filter(pkg => !query || `${pkg.name} ${pkg.description} ${pkg.category}`.toLowerCase().includes(query));
    body = shown.length ? `<div class="addon-list">${shown.map(addonRow).join('')}</div>` : emptyState('search', t('addon.none', 'No addon matches'), '');
  }
  const updates = addons?.packages?.filter(pkg => pkg.status === 'update' || pkg.status === 'repair').length || 0;
  return `<section class="panel addons-panel">
    <header><h2>${icon('addons')}${esc(t('addon.title', 'Addons'))}</h2>
      <div class="button-row">${updates ? `<button class="button primary small" data-action="addons-update-all">${icon('download')}${esc(t('addon.updateAll', 'Update all ({n})', { n: updates }))}</button>` : ''}<button class="icon-button" data-action="addons-folder" title="${esc(t('addon.folder', 'Open the AddOns folder'))}">${icon('folder')}</button><button class="icon-button" data-action="addons-refresh" title="${esc(t('common.refresh', 'Refresh'))}">${icon('refresh')}</button></div></header>
    <label class="search">${icon('search')}<input id="addon-search" type="search" placeholder="${esc(t('addon.search', 'Search an addon…'))}" value="${esc(addonQuery)}"></label>
    <div id="addon-body">${body}</div>
  </section>`;
}

// Classic skin: big title and play button with the download size, the server and Discord on the right,
// the latest releases of the game, the server and the bots below. Drawn with our own art only.
function classicPlay() {
  const { config, client, check, news, updates } = App.state;
  const state = playState();
  const progress = client?.progress || {};
  const busy = BUSY.includes(progress.phase);
  const bar = busy ? progressBar(progress) : null;
  const size = state.kind === 'update' && check?.bytes !== undefined ? t('classic.size', 'Download size: {size}', { size: formatBytes(check.bytes) }) : state.kind === 'ready' ? t('classic.ready', 'Ready to play') : '';
  const menu = client?.path ? [
    ['client-check', t('play.check', 'Check for updates')], ['client-repair', t('play.repair', 'Scan and repair')], ['client-components', t('play.components', 'Optional components')],
    ['client-locate', t('play.changeFolder', 'Change folder')], ['client-folder', t('play.openFolder', 'Open the folder')],
  ] : [[config.game.updatesOnly ? 'base-client' : 'client-install', config.game.updatesOnly ? t('play.getGame', 'No game yet? Here is how to get it') : t('play.fullInstall', 'No game yet? Install it completely')]];
  const areaInfo = { client: ['play', t('classic.newsGame', 'Game')], server: ['layers', t('classic.newsServer', 'Server')], bots: ['bot', t('classic.newsBots', 'Bots')] };
  const cards = newsCards(news || []);
  return `<div class="page classic">
    <section class="hero classic-hero">
      <div class="classic-main">
        <h1>${esc(config.game.name)}</h1>
        <p class="status-line ${progress.phase === 'error' ? 'bad' : ''}" id="status-line">${esc(statusLine())}</p>
        ${busy ? `<div class="hero-progress">${bar.html}<span>${bar.pct === null ? '' : `${bar.pct}%`}</span></div>` : ''}
        <div class="split-button ${state.kind}">
          <button class="split-main" data-action="${state.action}" ${state.action ? '' : 'disabled'}>${icon(state.button[0])}<span><strong>${esc(state.button[1])}</strong>${size ? `<small>${esc(size)}</small>` : ''}</span></button>
          <button class="split-more" data-action="play-menu" aria-label="${esc(t('classic.more', 'More'))}">${icon('chevron')}</button>
          <div class="split-menu" id="play-menu" hidden>${menu.map(([action, label]) => `<button data-action="${action}">${esc(label)}</button>`).join('')}</div>
        </div>
        ${client?.path ? `<span class="chip classic-folder" title="${esc(client.path)}">${icon('folder')}<span>${esc(client.path)}</span></span>` : ''}
      </div>
      <aside class="classic-side">
        ${realmBadge()}
        ${config.server ? `<button class="side-card" data-tab="server">${icon('layers')}<span><strong>${esc(t('tab.server', 'Local server'))}</strong><small>${esc(updates.core || updates.bots ? t('updates.dot', 'A new version is available') : App.state.server?.version || t('classic.serverHint', 'Your own server, with the bots'))}</small></span>${updates.core || updates.bots ? '<i class="dot"></i>' : icon('next')}</button>` : ''}
        ${config.discord ? `<button class="side-card discord" data-action="discord">${icon('discord')}<span><strong>Discord</strong><small>${esc(t('classic.discord', 'Join the community'))}</small></span>${icon('next')}</button>` : ''}
      </aside>
    </section>
    ${cards ? `<section class="news-row"><h2>${esc(t('classic.news', 'Latest news'))}</h2><div class="news-grid">${cards}</div></section>` : ''}
  </div>`;
}

async function loadNews() {
  try { App.state.news = await App.api.news(); } catch { App.state.news = []; }
  if (isClassic()) App.refresh('play');
  if (App.state.tab === 'home') App.render();
}

App.pages.addons = {
  render() { return `<div class="page addons-page">${addonsPanel()}</div>`; },
  mount() { App.pages.play.mount(); },
};

App.pages.play = {
  render() {
    if (isClassic()) return classicPlay();
    const { config, client } = App.state;
    const state = playState();
    const progress = client?.progress || {};
    const busy = BUSY.includes(progress.phase);
    const bar = busy ? progressBar(progress) : null;
    return `<div class="page play">
      <section class="hero">
        <span class="eyebrow">${esc(t('play.eyebrow', 'Your game'))}</span>
        <h1>${esc(config.game.name)}</h1>
        <p class="status-line ${progress.phase === 'error' ? 'bad' : ''}" id="status-line">${esc(statusLine())}</p>
        ${busy ? `<div class="hero-progress">${bar.html}<span>${bar.pct === null ? '' : `${bar.pct}%`}</span></div>` : ''}
        <div class="play-row">
          <button class="big-button ${state.kind}" data-action="${state.action}" ${state.action ? '' : 'disabled'}>${icon(state.button[0])}<span>${esc(state.button[1])}</span></button>
          ${realmBadge()}
        </div>
        <div class="quick">
          ${client?.path ? `<span class="chip" title="${esc(client.path)}">${icon('folder')}<span>${esc(client.path)}</span></span><button class="link-button" data-action="client-locate">${esc(t('play.changeFolder', 'Change folder'))}</button>` : `<button class="link-button" data-action="${config.game.updatesOnly ? 'base-client' : 'client-install'}">${esc(config.game.updatesOnly ? t('play.getGame', 'No game yet? Here is how to get it') : t('play.fullInstall', 'No game yet? Install it completely'))}</button>`}
          ${client?.path ? `<button class="link-button" data-action="client-check" ${busy ? 'disabled' : ''}>${esc(t('play.check', 'Check for updates'))}</button><button class="link-button" data-action="client-repair" ${client.installed && !busy ? '' : 'disabled'}>${esc(t('play.repair', 'Scan and repair'))}</button><button class="link-button" data-action="client-components">${esc(t('play.components', 'Optional components'))}</button><button class="link-button" data-action="client-folder">${esc(t('play.openFolder', 'Open the folder'))}</button>` : ''}
        </div>
      </section>
      ${addonsPanel()}
    </div>`;
  },
  mount() {
    $('#addon-search')?.addEventListener('input', event => {
      App.state.addonQuery = event.target.value;
      const holder = document.createElement('div');
      holder.innerHTML = addonsPanel();
      $('#addon-body').replaceWith(holder.querySelector('#addon-body'));
    });
  },
};

async function saveRealm(address, button) {
  await guard(async () => {
    const saved = await App.api.saveSettings({ realmlist: address });
    if (saved.realmlist !== address) throw new Error(t('play.badAddress', 'This is not a valid server address.'));
    App.state.settings = saved;
    App.state.realm = null;
    toast(t('settings.realmSaved', 'The game will connect to {address}.', { address }), 'success');
    App.refresh('play');
    probeRealm();
  }, button);
}

async function probeRealm() {
  try { App.state.realm = await App.api.probeRealm(); } catch { App.state.realm = { online: false }; }
  const badge = $('.realm-badge');
  if (badge) badge.outerHTML = realmBadge();
}

// The realm picker lives in the settings dialog.
document.addEventListener('change', event => {
  if (event.target.id === 'realmlist') {
    const custom = event.target.value === 'custom';
    $('#custom-realm').hidden = !custom;
    $('#realm-save').hidden = !custom;
    if (custom) $('#custom-realm').focus();
    else saveRealm(event.target.value);
  }
});

async function loadAddons(force = false) {
  if (!App.state.config.game.hasAddons || App.state.addonsLoading) return;
  App.state.addonsLoading = true;
  try { App.state.addons = await App.api.addons(force); }
  catch (error) { App.state.addons = { error: translateError(error.message), packages: [] }; }
  App.state.addonsLoading = false;
  App.refresh('play');
}

async function checkClient(force = false, quiet = false) {
  const result = await App.api.checkClient(force);
  if (result.disabled) return result;
  App.state.check = result;
  if (!quiet && !result.needsUpdate) toast(t('play.upToDateToast', 'Your game is up to date.'), 'success');
  App.refresh('play');
  return result;
}

async function updateClient(force = false) {
  const check = App.state.client.installed ? (App.state.check || await checkClient(force, true)) : null;
  if (check && !check.needsUpdate && !force) { toast(t('play.upToDateToast', 'Your game is up to date.'), 'success'); return; }
  if (check) {
    const ok = await confirmDialog({
      title: force ? t('play.repairTitle', 'Repair the game?') : t('play.updateTitle', 'Install update {version}?', { version: check.version }),
      body: `${esc(t('play.updateBody', '{files} files ({size}) are downloaded, verified and installed. Your settings, addons and screenshots are not touched.', { files: formatNumber(check.files - (check.reused || 0)), size: formatBytes(check.bytes) }))}${check.reused ? `<p class="muted">${esc(t('play.reused', '{n} more already on this PC (a disabled copy): reused, not downloaded.', { n: formatNumber(check.reused) }))}</p>` : ''}${check.retire?.length ? `<p class="muted">${esc(t('play.retire', '{n} old addons of the base game are moved to "Retired addons" (not deleted): {names}', { n: check.retire.length, names: check.retire.slice(0, 6).join(', ') + (check.retire.length > 6 ? '…' : '') }))}</p>` : ''}${check.notes?.length ? `<ul class="notes">${check.notes.slice(0, 8).map(note => `<li>${esc(note)}</li>`).join('')}</ul>` : ''}`,
      confirm: t('play.apply', 'Download and install'),
    });
    if (!ok) return;
  }
  const result = await App.api.updateClient(force);
  App.state.client = result.client;
  App.state.check = { ...App.state.check, needsUpdate: false };
  if (result?.addonInstalled) { toast(t('bots.addonInstalled', '{name} is installed in your game.', { name: result.addonInstalled }), 'success'); loadAddons(); }
  toast(t('play.updated', 'The game is ready.'), 'success');
  App.refresh('play');
  loadAddons();
}

async function installAddons(ids) {
  let result;
  try { result = await App.api.installAddons(ids, false); }
  catch (error) {
    if (error.code !== 'ADDON_MANUAL') throw error;
    const ok = await confirmDialog({ title: t('addon.replaceTitle', 'Replace your own copy?'), body: esc(t('addon.replaceBody', 'These folders were installed by hand: {folders}. They are moved to .coa-launcher/addons/replaced so nothing is lost, then the tested version is installed.', { folders: error.folders.join(', ') })), confirm: t('addon.replace', 'Replace') });
    if (!ok) return;
    result = await App.api.installAddons(ids, true);
  }
  toast(t('addon.done', 'Addons installed.'), 'success');
  await loadAddons();
  return result;
}

function showComponents() {
  const check = App.state.check;
  if (!check?.components?.length) { toast(t('play.noComponents', 'This game has no optional components.')); return; }
  dialog.open(`${dialog.header(t('play.components', 'Optional components'))}<div class="dialog-content">${check.components.map(component => `<label class="toggle-row"><input type="checkbox" data-component="${esc(component.id)}" ${component.selected ?? component.default ? 'checked' : ''}><span><strong>${esc(component.name)}</strong><small>${esc(component.description)}</small></span></label>`).join('')}</div><footer class="dialog-foot"><button class="button ghost" data-action="dialog-close">${esc(t('common.cancel', 'Cancel'))}</button><button class="button primary" data-action="components-save">${esc(t('common.save', 'Save'))}</button></footer>`);
}

// ---------------------------------------------------------------- settings
// The launcher's own state, named as such: its updates are not the server's (those are on the home page).
function launcherLine(version, status) {
  const next = status?.version || '';
  switch (status?.phase) {
    case 'ready': return t('settings.launcherLineReady', 'Launcher {version}: up to date', { version });
    case 'idle': case 'checking': return t('settings.launcherLineChecking', 'Launcher {version}: looking for a new version…', { version });
    case 'downloading': return t('settings.launcherLineDownloading', 'Launcher {version}: downloading {next}…', { version, next });
    case 'downloaded': return t('settings.launcherLineDownloaded', 'Launcher {version}: {next} is ready, restart to install it', { version, next });
    case 'unavailable': return t('settings.launcherLineUnavailable', 'Launcher {version}: update not available right now, it will be tried again later', { version });
    default: return t('settings.launcherLine', 'Launcher {version}: {message}', { version, message: status?.message || t('settings.updatesAuto', 'Launcher updates are checked automatically.') });
  }
}

// By lrrry 2026-11-11
// 设置页那行「上游状态」：检测中 / 有新提交 / 已最新 / 正在后台编译
function upstreamLine() {
  const up = App.state.upstream;
  if (!up || !up.checked) return t('settings.upstreamUnknown', '正在检查上游（js main / CoA Bots coa）…');
  if (up.error) return t('settings.upstreamError', '上游检测失败：{error}', { error: up.error });
  if (up.sync?.running) return t('settings.upstreamRunning2', '正在后台编译，点「编译进度」看实时阶段与日志（约 1 小时）。');
  if (!up.behind) {
    // 已跟上时显示本机版本（本地 core），别拿上游的 hash 冒充
    return t('settings.upstreamSame', '已跟上上游：核心 {core}，机器人 {bots}。', {
      core: (up.local?.core || '').slice(0, 8),
      bots: up.local?.botsVersion ? `${up.local.botsVersion} · ${(up.local?.bots || '').slice(0, 8)}` : (up.local?.bots || '').slice(0, 8),
    });
  }
  return t('settings.upstreamBehind', '上游有新提交：核心 {core}（{date}），机器人 {bots}。点「同步上游并编译」约 1 小时出包；出包后主页会显示新版本可更新。', {
    core: up.core?.short || '', date: up.core?.date || '', bots: up.bots?.short || '',
  });
}

// By lrrry 2026-11-11
// 「编译进度」窗口：阶段 + ninja 的 [N/M] + 日志尾部，每 2 秒刷新一次（关闭后编译继续）。
let buildTimer = null;
function buildBody(p) {
  // By lrrry 2026-11-15：编译完会自动部署（换进正在用的整合包 + 重启），单独占一步
  const STAGES = [['sync', '同步上游'], ['build', '编译核心'], ['assemble', '组装 repack'], ['deploy', '部署到整合包'], ['publish', '出包与发布']];
  const idx = p.stage === 'done' ? STAGES.length : STAGES.findIndex(([key]) => key === p.stage);
  const steps = STAGES.map(([key, label], i) => {
    const state = i < idx ? 'on' : i === idx ? (p.running ? 'busy' : 'on') : 'off';
    return `<span class="build-step ${state}"><i></i>${esc(label)}</span>`;
  }).join('');
  const pct = p.total ? p.percent : (p.stage === 'done' ? 100 : 0);
  const bar = `<div class="progress"><span style="display:block;height:100%;width:${pct}%"></span></div>` +
    (p.total ? `<p class="muted small">${formatNumber(p.done)} / ${formatNumber(p.total)}（${p.percent}%）${p.note ? ` · ${esc(p.note)}` : ''}</p>` : `<p class="muted small">${esc(p.running ? '准备中…' : '')}</p>`);
  const log = p.tail.length
    ? `<pre class="build-log">${esc(p.tail.join('\n'))}</pre>`
    : `<p class="muted small">正在启动编译进程…</p>`;
  const head = `<h2>${icon(p.stage === 'failed' ? 'bug' : p.stage === 'done' ? 'check' : 'refresh')}${esc(p.stageLabel)}${p.running ? '…' : ''}</h2>`;
  // By lrrry 2026-11-12: 没在编译时，这条日志是「上一次」的结果，必须写清楚，
  // 否则打开窗口看到红色报错会以为又失败了（实际正在跑的是更新那份日志）。
  let hint = '';
  if (!p.running) {
    const when = p.logTime ? new Date(p.logTime).toLocaleString(I18N.lang, { dateStyle: 'short', timeStyle: 'short' }) : '';
    hint = `<p class="muted small">${esc(t('build.lastRun', '没有正在进行的编译，下面是最近一次（{time}）的结果。', { time: when || '—' }))}</p>`;
  }
  // By lrrry 2026-11-15
  // 部署成功后给一张结果卡：版本从哪换到哪、服务起没起、以及「清理更新包」的入口。
  // 不自动清理 —— zip 缓存是回滚和重下 274 MB 的保险，让用户点一下再删。
  let done = '';
  if (p.stage === 'done' && p.deploy && p.deploy.ok) {
    const from = String(p.deploy.fromRelease || '').replace(/^main-/, '') || '旧版';
    const to = String(p.deploy.releaseId || '').replace(/^main-/, '');
    done = `<div class="callout ok" style="margin:12px 0">` +
      `<strong>${icon('check')}已部署到整合包</strong>` +
      `<p class="muted small">版本 ${esc(from)} → ${esc(to)}${p.deploy.started ? '，服务器已自动启动（World Initialized 约 40 秒）' : '，未自动启动'}。</p>` +
      `<button class="button ghost" data-action="cleanup-ask">${icon('trash')}清理更新包</button>` +
      `</div>`;
  } else if (p.stage === 'done') {
    done = `<div class="callout ok" style="margin:12px 0"><strong>${icon('check')}完成</strong>` +
      `<p class="muted small">编译与出包已完成。<button class="button ghost" data-action="cleanup-ask">清理临时产物</button></p></div>`;
  }
  return `${head}${hint}${done}<div class="build-steps">${steps}</div>${bar}${log}`;
}

// By lrrry 2026-11-11
// 编译进度窗口原来每 2 秒调一次 dialog.open（重建整个弹窗），所以点关闭/叉号会被下一帧重新打开，
// 看起来「关不掉」；编译失败后状态又一直 running，定时器永远不停。现在：
//   只开一次窗，之后只替换 #build-live 的内容；弹窗被关掉就停定时器；出错/完成也立刻停。
function buildFootHtml(p) {
  return `<button class="button ghost" data-action="build-log-open">${icon('external')}${esc(t('build.openLog', '打开日志文件'))}</button>` +
    `<button class="button primary" data-action="dialog-close">${esc(p.running ? t('build.background', '后台继续') : t('common.close', 'Close'))}</button>`;
}

function stopBuildTimer() {
  if (buildTimer) { clearInterval(buildTimer); buildTimer = null; }
}

function showBuildProgress() {
  stopBuildTimer();
  const paintBody = p => {
    const host = document.getElementById('build-live');
    const shell = document.getElementById('dialog');
    // 弹窗被关掉（dialog 的 open 属性没了）就停：内容还在 DOM 里，只看 host 会误判
    if (!host || !shell || !shell.open) { stopBuildTimer(); return false; }
    host.innerHTML = buildBody(p);
    const log = host.querySelector('.build-log');
    if (log) log.scrollTop = log.scrollHeight;
    const foot = document.getElementById('build-foot');
    if (foot) foot.innerHTML = buildFootHtml(p);
    return true;
  };
  const paint = async () => {
    let p;
    try { p = await App.api.upstreamProgress(); }
    catch (error) { p = { running: false, stage: 'failed', stageLabel: '读不到进度', tail: [error.message], percent: 0 }; }
    if (!paintBody(p)) return;
    if (!p.running || p.stage === 'done' || p.stage === 'failed') stopBuildTimer();
  };
  // 先开窗（容器先放着），再开始刷新：之后只替换容器内容，绝不重开弹窗
  dialog.open(`${dialog.header(t('build.title', '编译进度'), '')}<div class="dialog-content build-view" id="build-live"><p class="muted small">${esc(t('build.waiting', '正在读取…'))}</p></div><footer class="dialog-foot" id="build-foot"></footer>`, 'wide');
  paint();
  buildTimer = setInterval(paint, 2000);
}

// By lrrry 2026-11-12
// 「检查上游」：只查不改。把本机/上游的 core 与机器人版本、以及上游到底改了什么（中文清单）摆出来，
// 用户看清楚再决定要不要点「开始编译」——不再是一点就直接开干一小时。
function upstreamCheckBody(state) {
  if (!state || !state.checked) return `<p class="muted">${esc(t('upstream.reading', '正在读取上游…'))}</p>`;
  if (state.error) return `<p class="muted">${esc(t('upstream.error', '检查失败：{error}', { error: state.error }))}</p>`;
  const cell = (label, value) => `<div><small>${esc(label)}</small><strong>${esc(value || '—')}</strong></div>`;
  const rows = [
    cell(t('upstream.localCore', '本机核心'), (state.local?.core || '').slice(0, 8)),
    cell(t('upstream.upCore', '上游核心'), state.core ? `${state.core.short}（${state.core.date || ''}）` : ''),
    cell(t('upstream.localBots', '本机机器人'), `${state.local?.botsVersion || ''} ${(state.local?.bots || '').slice(0, 8)}`.trim()),
    cell(t('upstream.upBots', '上游机器人'), state.bots ? `${state.bots.short}（${state.bots.date || ''}）` : ''),
  ].join('');
  // By lrrry 2026-11-16: 两个口径分开写。notes 里的 `-` 条目是官方 changelog 的改动数，
  // git 提交数只有说明里那行「本地实际落后 N 个提交」。混在一起会被读成「落后 N 个提交」。
  const count = (state.notes || '').split('\n').filter(line => /^-\s/.test(line)).length;
  const gitBehind = /本地实际落后 \*\*(\d+)\s*个提交\*\*/.exec(state.notes || '');
  const verdict = state.behind
    ? `<p class="upstream-verdict behind">${icon('download')}${esc(gitBehind
        ? t('upstream.canUpdateCommits', '上游有新提交：本地落后 {n} 个提交（官方 {m} 项改动）', { n: gitBehind[1], m: count })
        : t('upstream.canUpdate', '上游有新提交：共 {n} 项改动', { n: count }))}</p>`
    : `<p class="upstream-verdict ok">${icon('check')}${esc(t('upstream.nothing', '已经是最新，不需要更新。'))}</p>`;
  const notes = state.notes ? `<div class="patch-notes upstream-notes">${markdownLite(state.notes)}</div>` : '';
  return `<div class="kv">${rows}</div>${verdict}${notes}`;
}

function upstreamCheckFoot(state) {
  const canBuild = !!state?.behind;
  return `<footer class="dialog-foot">` +
    `<button class="button ghost" data-action="upstream-check">${icon('refresh')}${esc(t('upstream.recheck', '重新检查'))}</button>` +
    (canBuild
      ? `<button class="button primary" data-action="upstream-build">${icon('download')}${esc(t('upstream.startBuild', '开始编译'))}</button>`
      : `<button class="button primary" data-action="dialog-close">${esc(t('common.close', 'Close'))}</button>`) +
    `</footer>`;
}

async function showUpstreamCheck() {
  toast(t('upstream.checking', '正在检查上游（js main / CoA Bots coa）…'));
  let state;
  try { state = await App.api.upstreamRefresh(); }
  catch (error) { toast(error.message, 'error'); return; }
  App.state.upstream = state;
  dialog.open(`${dialog.header(t('upstream.title', '上游检查'), state.core?.short || '')}<div class="dialog-content">${upstreamCheckBody(state)}</div>${upstreamCheckFoot(state)}`, 'wide');
}

// By lrrry 2026-11-12
// 云端编译版（GitHub Release）：检查 → 走 gh-proxy 下载 → 落地出包 → 本地站就能更新
function cloudBody(state, progress) {
  if (!state) return '<p class="muted small">正在检查云端…</p>';
  if (state.state === 'error') {
    return `<p class="muted small">检查失败：${esc(state.error)}</p><p class="muted small">仓库：${esc(state.repo || '')}　中转：${esc(state.proxy || '')}</p>`;
  }
  if (state.state === 'none') {
    return `<p class="muted small">云端还没有编译产物。跑完一次 Actions（产物会上传到 Release）后这里就会出现。</p>`;
  }
  const same = state.state === 'current';
  const rows = [
    ['云端版本', state.release],
    ['发布时间', state.date || '—'],
    ['产物', `${state.asset?.name || ''}（${formatBytes(state.asset?.size || 0)}）`],
    ['本机版本', state.here || '—'],
    ['下载中转', state.proxy || ''],
  ].map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('');
  // By lrrry 2026-11-14：把「更新前会备份」这件事写在界面上，玩家才知道能退回来
  const backups = state.backups || [];
  const backupNote = backups.length
    ? `<p class="muted small">${icon('shield')}落地前会自动备份（exe / DLL / 配置 / 版本声明，约 200 MB），共保留最近 3 份。当前可回滚：${esc(backups.map(b => String(b.fromRelease || b.name).replace(/^main-/, '')).join('、'))}</p>`
    : `<p class="muted small">${icon('shield')}第一次落地前会自动备份当前版本（exe / DLL / 配置 / 版本声明，约 200 MB），之后可以一键回滚。</p>`;
  // By lrrry 2026-11-15：本机自己编译过、比云端那次编译更新时，别提示「云端有新版本」
  const localAhead = state.note === 'local-ahead';
  const verdict = same
    ? `<p class="upstream-verdict ok">${icon('check')}本机已经是这一版（exe/配置/插件都已落地），点「启动服务器」即可，SQL 会在启动时自动应用。</p>` + backupNote
    : localAhead
      ? `<p class="upstream-verdict ok">${icon('check')}${esc(state.noteText || '本机核心比云端那次编译更新，不需要下载。')}</p>` + backupNote
      : `<p class="upstream-verdict behind">${icon('download')}云端有新版本：下载后会自动落地、出包、发布到本地站。</p>` + backupNote;
  let extra = '';
  if (progress?.phase === 'download') {
    const pct = progress.total ? Math.min(100, Math.round((100 * progress.done) / progress.total)) : 0;
    extra = `<div class="progress"><span style="display:block;height:100%;width:${pct}%"></span></div>` +
      `<p class="muted small">下载中 ${formatBytes(progress.done)} / ${formatBytes(progress.total)}（${pct}%）</p>`;
  } else if (progress?.phase === 'pack') {
    extra = `<p class="muted small">正在落地并出包…</p><pre class="build-log">${esc((progress.lines || []).slice(-12).join('\n'))}</pre>`;
  }
  return `<div class="kv">${rows}</div>${verdict}${extra}`;
}

function cloudFoot(state, progress) {
  const busy = progress?.phase === 'download' || progress?.phase === 'pack';
  const canApply = state?.state === 'available';
  // By lrrry 2026-11-14：有备份就给一个回滚入口，起不来时不用翻文件
  const backup = (state?.backups || []).slice(-1)[0];
  const rollback = backup && !busy
    ? `<button class="button ghost" data-action="cloud-rollback" data-target="${esc(backup.name)}">${icon('refresh')}回滚到 ${esc(String(backup.fromRelease || '上一版').replace(/^main-/, ''))}</button>`
    : '';
  return `<footer class="dialog-foot">` +
    `<button class="button ghost" data-action="cloud-check" ${busy ? 'disabled' : ''}>${icon('refresh')}重新检查</button>` +
    rollback +
    (canApply && !busy
      ? `<button class="button primary" data-action="cloud-apply">${icon('download')}下载并发布</button>`
      : `<button class="button primary" data-action="dialog-close">${esc(t('common.close', 'Close'))}</button>`) +
    `</footer>`;
}

let cloudProgress = null;
async function showCloudUpdate() {
  toast(t('cloud.checking', '正在检查云端产物（GitHub Release）…'));
  let state;
  try { state = await App.api.cloudCheck(); }
  catch (error) { toast(error.message, 'error'); return; }
  App.state.cloud = state;
  cloudProgress = null;
  const paint = () => {
    const host = document.getElementById('cloud-live');
    if (!host) return;
    host.innerHTML = cloudBody(state, cloudProgress);
    const foot = document.getElementById('cloud-foot');
    if (foot) foot.innerHTML = cloudFoot(state, cloudProgress);
  };
  dialog.open(`${dialog.header(t('cloud.title', '云端编译版'), state.release || '')}<div class="dialog-content" id="cloud-live">${cloudBody(state, null)}</div><div id="cloud-foot">${cloudFoot(state, null)}</div>`, 'wide');
  paint();
}

function showSettings() {
  const { settings, version, launcherUpdate, config } = App.state;
  const lang = code => `<option value="${code}" ${settings.language === code ? 'selected' : ''}>${{ fr: 'Français', en: 'English', ru: 'Русский', zh: '简体中文' }[code]}</option>`;
  const check = (id, key, label) => `<label class="check"><input type="checkbox" id="${id}" data-setting="${key}" ${settings[key] ? 'checked' : ''}><span>${esc(label)}</span></label>`;
  const game = config.edition !== 'server';
  dialog.open(`${dialog.header(game ? t('settings.title', 'Settings') : t('settings.launcherTitle', 'Launcher settings'))}<div class="dialog-content settings">
    ${game ? realmPicker() : ''}
    <div class="field"><span>${esc(t('settings.theme', 'Look'))}</span><select id="theme" data-setting="theme">${[['abyss', t('settings.themeAbyss', 'Azeroth Night (deep blue & gold)')], ['classic', t('settings.themeClassic', 'Ironforge Embers (bronze)')]].map(([id, label]) => `<option value="${id}" ${settings.theme === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></div>
    ${config.hasTestChannel ? `<div class="field"><span>${esc(t('settings.channel', 'Versions'))}</span><select id="channel" data-setting="channel">${[['stable', t('settings.channelStable', 'Stable (recommended)')], ['test', t('settings.channelTest', 'Test (newest, may have bugs)')]].map(([id, label]) => `<option value="${id}" ${settings.channel === id ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select><small>${esc(t('settings.channelHint', 'Test gets new server, bot and game versions first. Going back to Stable never installs an older version: you stay on the test one until Stable catches up.'))}</small></div>` : ''}
    <div class="field"><span>${esc(t('settings.language', 'Language'))}</span><select id="language" data-setting="language">${['fr', 'en', 'ru', 'zh'].map(lang).join('')}</select></div>
    ${game ? check('set-min', 'minimizeOnLaunch', t('settings.minimize', 'Minimize the launcher when the game starts')) : ''}
    ${check('set-motion', 'reduceMotion', t('settings.motion', 'Still background (no animation)'))}
    ${game ? check('set-addons', 'autoCheckAddons', t('settings.autoAddons', 'Look for addon updates at start')) : ''}
    ${game ? '' : `<h3>${icon('layers')}${esc(t('settings.background', 'Background and server'))}</h3>
    ${check('set-tray', 'trayOnClose', t('settings.tray', 'Closing the window keeps the launcher in the notification area (near the clock)'))}
    <div class="check-with">${check('set-notes', 'notifications', t('settings.notifications', 'Windows notifications: new version, server ready, world crash'))}<button class="link-button" data-action="notify-test">${esc(t('settings.notifyTest', 'Test'))}</button></div>
    ${check('set-login', 'startWithWindows', t('settings.startWithWindows', 'Open the launcher when Windows starts'))}
    ${check('set-autostart', 'startServerOnOpen', t('settings.startServerOnOpen', 'Start the server when the launcher opens'))}
    <label class="check"><input type="checkbox" id="set-closenote" data-setting="hideCloseNotice" data-invert="1" ${settings.hideCloseNotice ? '' : 'checked'}><span>${esc(t('settings.closeNotice', 'When closing, remind me that the server keeps running'))}</span></label>`}
    ${game ? `<h3>${icon('shield')}${esc(t('settings.care', 'Your game settings'))}</h3>
    <div class="button-row"><button class="button ghost small" data-action="wtf-backup">${esc(t('settings.wtfBackup', 'Back up my settings'))}</button><button class="button ghost small" data-action="wtf-restore">${esc(t('settings.wtfRestore', 'Restore…'))}</button><button class="button ghost small" data-action="clear-cache">${esc(t('settings.clearCache', 'Empty the cache'))}</button></div>
    <p class="muted small">${esc(t('settings.wtfHint', 'WTF holds your settings, key bindings, macros and the addons\' saved data. It is copied before every update and addon install (10 copies kept).'))}</p>
    <div id="wtf-list"></div>` : ''}
    <h3>${icon('bug')}${esc(t('settings.support', 'Help'))}</h3>
    <p class="muted small">${esc(t('settings.supportHint', 'The support report gathers versions, server state and recent logs into one zip (passwords are removed). Drop it on the support Discord.'))}</p>
    <div class="button-row"><button class="button primary small" data-action="support-report">${icon('download')}${esc(t('settings.report', 'Create a support report'))}</button>${config.discord ? `<button class="button ghost small" data-action="discord">${icon('discord')}${esc(t('settings.discord', 'Open the Discord'))}</button>` : ''}</div>
    <h3>${icon('info')}${esc(t('settings.about', 'About'))}</h3>
    <p class="muted small" id="launcher-line">${esc(config.appName)} · ${esc(launcherLine(version, launcherUpdate))}</p>
    ${config.edition === 'server' ? `<div class="button-row"><button class="button ghost small" data-action="launcher-check">${icon('refresh')}${esc(t('settings.checkLauncher', 'Check for a launcher update'))}</button>${config.hasUpdates ? `<button class="button ghost small" data-action="update-check">${icon('refresh')}${esc(t('settings.checkRepack', 'Check for a repack and bots update'))}</button>` : ''}</div>` : ''}
    ${config.edition === 'server' && config.hasBeta ? `${check('set-beta', 'betaUpdates', t('settings.beta', 'Receive beta versions (testers)'))}<p class="muted small">${esc(t('settings.betaHint', 'Betas come before the stable version and may have bugs. Backup and undo work as usual. Unticking never installs an older version: you stay on the beta until the next stable one.'))}</p>` : ''}
    ${config.edition === 'server' ? `<h3>${icon('refresh')}${esc(t('settings.upstreamTitle', '跟随上游（js main）'))}</h3>
    <p class="muted small" id="upstream-line">${esc(upstreamLine())}</p>
    <div class="button-row"><button class="button small" data-action="cloud-check">${icon('globe')}${esc(t('settings.cloud', '云端编译版'))}</button><button class="button ghost small" data-action="upstream-check">${icon('search')}${esc(t('settings.checkUpstream', '检查上游'))}</button><button class="button ghost small" data-action="upstream-sync">${icon('download')}${esc(t('settings.syncUpstream', '同步上游并编译'))}</button><button class="button ghost small" data-action="build-progress">${icon('refresh')}${esc(t('settings.buildProgress', '编译进度'))}</button><button class="button ghost small" data-action="cleanup-run">${icon('database')}${esc(t('settings.cleanup', '清理旧备份与临时文件'))}</button></div>
    <p class="muted small">${esc(t('settings.cleanupHint', '清理只动这些：超出保留数的更新备份、已应用的更新包、SQL 归档目录、轮转日志、登录器下载缓存。mysql\\data 与 Data\\ 不会碰。'))}</p>` : ''}
    ${config.edition === 'server' ? `<p class="small"><button class="link-button" data-action="source-link" data-id="launcher">${icon('external')}${esc(t('modules.launcherSource', 'Open source launcher: source code on GitHub'))}</button></p>` : ''}
  </div>`, 'wide');
}

document.addEventListener('change', event => {
  const key = event.target.dataset?.setting;
  // The launcher settings shown in a page (Services, Backups) are saved the same way.
  if (!key || !(event.target.closest('#dialog') || event.target.dataset.pageSetting)) return;
  const raw = event.target.type === 'checkbox' ? (event.target.dataset.invert ? !event.target.checked : event.target.checked) : event.target.value;
  // A numeric choice (the NUMA node) is saved as a number, its 'auto' as it is.
  const value = event.target.dataset.numeric && raw !== 'auto' ? Number(raw) : raw;
  guard(async () => {
    App.state.settings = await App.api.saveSettings({ [key]: value });
    if (key === 'language') { await loadLocale(value); App.render(); showSettings(); }
    if (key === 'reduceMotion') Ocean.setStill(value);
    if (key === 'advancedSettings') App.refresh('server');
    // The beta list is read (or left) at once: the home page shows what this changes.
    if (key === 'betaUpdates') App.api.updateRefresh().then(state => { if (state) App.state.update.state = state; }).catch(() => {});
    if (key === 'theme') { applyTheme(value); Ocean.setStill(App.state.settings.reduceMotion); App.render(); if (value === 'classic' && !App.state.news) loadNews(); }
    // Another channel: look again at the game, the server and the bots against the new addresses.
    if (key === 'channel') {
      Object.assign(App.state, { check: null, serverCheck: null, botsCheck: null, upgrade: null, updates: { core: null, bots: null } });
      toast(value === 'test' ? t('settings.onTest', 'Test channel: looking for the newest versions…') : t('settings.onStable', 'Stable channel.'), 'success');
      if (App.state.client?.installed) checkClient(false, true).catch(() => {});
      if (App.state.server?.installed) checkServer(false, true).catch(() => {});
      refreshUpdates();
    }
  });
});

Object.assign(App.actions, {
  settings: () => showSettings(),
  'play-menu': () => { const menu = $('#play-menu'); if (menu) menu.hidden = !menu.hidden; },
  // Updates-only launchers: the base game comes from the published link, then its folder is shown here.
  'base-client': () => {
    const { baseClient } = App.state.config.game;
    const steps = [t('base.step1', 'Download the game from the official link.'), t('base.step2', 'Unpack it where you like (for example C:\\Games\\CoA).'), t('base.step3', 'Come back here and show its folder: the launcher adds only what changed.')];
    dialog.open(`${dialog.header(t('base.title', 'Get the game'))}<div class="dialog-content">${baseClient?.note ? `<p class="muted">${esc(loc(baseClient.note))}</p>` : ''}<ol class="notes">${steps.map(step => `<li>${esc(step)}</li>`).join('')}</ol></div><footer class="dialog-foot"><button class="button ghost" data-action="client-locate">${icon('folder')}${esc(t('base.have', 'I have it: show its folder'))}</button>${baseClient ? `<button class="button primary" data-action="base-client-open">${icon('download')}${esc(t('base.open', 'Open the download page'))}</button>` : ''}</footer>`);
  },
  'base-client-open': () => guard(() => App.api.openBaseClient()),
  play: button => guard(async () => { await App.api.launch(); App.state.client.running = true; App.refresh('play'); }, button),
  'client-install': button => guard(async () => { const info = await App.api.chooseInstall(); if (info) { App.state.client = info; App.state.check = null; App.refresh('play'); if (!info.installed) await updateClient(); else await checkClient(false, true); } }, button),
  // The usual start: an existing game folder is compared file by file, and only the difference is offered.
  'client-locate': button => guard(async () => {
    dialog.close();
    const info = await App.api.locateClient();
    if (!info) return;
    Object.assign(App.state, { client: info, check: null });
    App.refresh('play');
    if (App.state.tab === 'home') App.render();
    loadAddons();
    // The home card « Your game » of the server edition follows the folder just chosen.
    if (typeof refreshAddon === 'function') refreshAddon(true);
    const result = await checkClient(false, true);
    if (result?.needsUpdate) await updateClient();
    else if (result) toast(t('play.alreadyGood', 'Your game already matches the latest release: nothing to download.'), 'success');
  }, button),
  'client-update': button => guard(() => updateClient(false), button),
  'client-repair': button => guard(async () => { const result = await checkClient(true, true); if (result.needsUpdate) await updateClient(true); else toast(t('play.nothingToRepair', 'Every file checked: nothing to repair.'), 'success'); }, button),
  'client-check': button => guard(() => checkClient(false), button),
  'client-pause': () => App.api.pauseClient(),
  'client-components': button => guard(async () => { if (!App.state.check) await checkClient(false, true); showComponents(); }, button),
  'components-save': button => guard(async () => {
    await App.api.setComponents(Object.fromEntries($$('[data-component]').map(input => [input.dataset.component, input.checked])));
    dialog.close();
    await checkClient(false, true);
  }, button),
  'client-folder': () => guard(() => App.api.openClientFolder()),
  'addon-install': button => guard(() => installAddons([button.dataset.id]), button),
  'addon-remove': button => guard(async () => {
    const pkg = App.state.addons.packages.find(item => item.id === button.dataset.id);
    if (!await confirmDialog({ title: t('addon.removeTitle', 'Uninstall {name}?', { name: pkg.name }), body: esc(t('addon.removeBody', 'Files installed by the launcher are removed. Files you changed and your saved settings are kept.')), confirm: t('addon.uninstall', 'Uninstall'), danger: true })) return;
    await App.api.uninstallAddon(pkg.id);
    toast(t('addon.removed', 'Uninstalled.'), 'success');
    await loadAddons();
  }, button),
  'addons-update-all': button => guard(() => installAddons(App.state.addons.packages.filter(pkg => pkg.status === 'update' || pkg.status === 'repair').map(pkg => pkg.id)), button),
  'addons-refresh': button => guard(() => loadAddons(true), button),
  'addons-folder': () => guard(() => App.api.openAddonsFolder()),
  'wtf-backup': button => guard(async () => { const result = await App.api.backupGameSettings(); toast(t('settings.wtfSaved', 'Settings copied ({size}).', { size: formatBytes(result.size) }), 'success'); }, button),
  'wtf-restore': button => guard(async () => {
    const list = await App.api.settingsBackups();
    const when = id => { const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(id); return m ? formatDate(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`, true) : id; };
    $('#wtf-list').innerHTML = list.length ? `<div class="history-list">${list.map(item => `<div class="history-row"><div><strong>${esc(when(item.id))}</strong><small>${esc(item.automatic ? t('settings.wtfAuto', 'automatic, before an update') : t('settings.wtfManual', 'made by you'))} · ${esc(formatBytes(item.size))}</small></div><button class="button ghost small" data-action="wtf-restore-one" data-id="${esc(item.id)}">${esc(t('common.restore', 'Restore'))}</button></div>`).join('')}</div>` : `<p class="muted small">${esc(t('settings.wtfNone', 'No copy yet.'))}</p>`;
  }, button),
  'wtf-restore-one': button => guard(async () => { await App.api.restoreGameSettings(button.dataset.id); $('#wtf-list').innerHTML = ''; toast(t('settings.wtfRestored', 'Settings put back. The ones you had are kept in a new copy.'), 'success'); }, button),
  // By lrrry 2026-11-11: 同步上游（拉取→编译→组装→发布）与清理
  'upstream-sync': button => guard(async () => {
    const state = await App.api.upstreamState();
    if (!state?.behind) { toast(t('settings.upstreamNothing', '上游没有新提交，不用重新编译。')); return; }
    await App.api.upstreamSync();
    App.state.upstream = await App.api.upstreamState();
    // By lrrry 2026-11-20: 默认值必须是英文且与各语言占位符一致（locales.test 会校验）；
    // 这里没有 {log} 参数，所以默认值与 zh 词条都不带占位符。
    toast(t('settings.upstreamStarted', 'Compiling in the background (about 1 hour). Do not close the launcher.'), 'success');
    showBuildProgress();     // 直接打开进度窗口
  }, button),
  // By lrrry 2026-11-12: 云端编译版（GitHub Release，走 gh-proxy 下载）
  // By lrrry 2026-11-13: 主页核心卡的刷新按钮走这里 —— 一个入口同时做检测与更新
  'cloud-open': () => showCloudUpdate(),
  'cloud-check': () => showCloudUpdate(),
  // By lrrry 2026-11-14
  // 回滚到落地前的备份。回滚本身也会先把当前状态备份一份，所以点错了还能再退回来。
  'cloud-rollback': button => guard(async () => {
    const target = button?.dataset?.target || '';
    cloudProgress = { phase: 'pack', done: 0, total: 0, lines: [`开始回滚 ${target}…`] };
    const repaint = () => {
      const host = document.getElementById('cloud-live');
      if (!host) return;
      host.innerHTML = cloudBody(App.state.cloud, cloudProgress);
      const foot = document.getElementById('cloud-foot');
      if (foot) foot.innerHTML = cloudFoot(App.state.cloud, cloudProgress);
    };
    repaint();
    const off = App.api.onCloudEvent(event => {
      if (event.phase) cloudProgress.phase = event.phase;
      if (event.text) cloudProgress.lines.push(event.text);
      repaint();
    });
    try {
      const out = await App.api.cloudRollback(target);
      const last = String(out || '').split('\n').filter(Boolean).slice(-1)[0] || '已回滚';
      toast(last, 'success');
      App.state.cloud = await App.api.cloudCheck().catch(() => App.state.cloud);
      App.state.update.state = await App.api.updateRefresh().catch(() => App.state.update.state);
      repaint();
      if (App.state.tab === 'home') App.render();
    } catch (error) {
      toast(error.message, 'error');
      cloudProgress.lines.push(`[失败] ${error.message}`);
      repaint();
    } finally {
      off?.();
      cloudProgress = null;
    }
  }),
  // End By lrrry 2026-11-14

  // By lrrry 2026-11-15
  // 更新完的清理：先列出会删什么、多大，用户点头才删。
  'cleanup-ask': () => guard(async () => {
    const plan = await App.api.cleanupPreview();
    if (!plan.items.length) {
      toast('没有需要清理的临时产物', 'success');
      return;
    }
    const mb = (plan.totalBytes / 1048576).toFixed(1);
    const rows = plan.items
      .map(item => `<li>${esc(item.label)} — ${(item.bytes / 1048576).toFixed(1)} MB</li>`)
      .join('');
    dialog.open({
      title: '清理更新包',
      body: `<p>可以清理以下 ${plan.items.length} 项，合计 <strong>${mb} MB</strong>：</p>` +
        `<ul style="margin:8px 0 0 18px">${rows}</ul>` +
        `<p class="muted small">这些都是可重建的：云端产物缓存删了下次会重新下载；崩溃转储删了就无法再分析，需要的话先复制出去。</p>`,
      foot: `<button class="button ghost" data-action="dialog-close">${esc(t('common.cancel', 'Cancel'))}</button>` +
        `<button class="button primary" data-action="cleanup-run">清理 ${mb} MB</button>`,
    });
  }),

  'cleanup-run': () => guard(async () => {
    const result = await App.api.cleanupApply();
    const mb = (result.freed / 1048576).toFixed(1);
    const failed = (result.failed || []).length;
    toast(failed
      ? `已清理 ${result.removed} 项，释放 ${mb} MB；${failed} 项被占用，下次再清`
      : `已清理 ${result.removed} 项，释放 ${mb} MB`, 'success');
    document.getElementById('dialog')?.close?.();
  }),
  // End By lrrry 2026-11-15

  'cloud-apply': button => guard(async () => {
    cloudProgress = { phase: 'download', done: 0, total: 0, lines: [] };
    const repaint = () => {
      const host = document.getElementById('cloud-live');
      if (!host) return;
      host.innerHTML = cloudBody(App.state.cloud, cloudProgress);
      const foot = document.getElementById('cloud-foot');
      if (foot) foot.innerHTML = cloudFoot(App.state.cloud, cloudProgress);
    };
    const off = App.api.onCloudEvent(event => {
      if (event.event === 'phase') cloudProgress.phase = event.phase;
      else if (event.event === 'bytes') { cloudProgress.done = event.done; cloudProgress.total = event.total; }
      else if (event.event === 'line') cloudProgress.lines.push(event.text);
      else if (event.event === 'done') cloudProgress.phase = 'done';
      repaint();
    });
    try {
      const result = await App.api.cloudApply();
      toast(t('cloud.done', '已落地 {release}（exe/配置/插件已换新），启动服务器即可，SQL 会在启动时自动应用。', { release: result.release }), 'success');
      // By lrrry 2026-11-15：落地完问一句要不要清理这次用的下载缓存（274 MB 起）。
      // 和本地编译部署那条路保持一致 —— 两边都是「更新完 → 提示 → 问清理」。
      setTimeout(() => { try { ACTIONS['cleanup-ask'](); } catch { /* 清理询问失败不影响更新结果 */ } }, 1200);
      App.state.cloud = await App.api.cloudCheck().catch(() => App.state.cloud);
      App.state.update.state = await App.api.updateRefresh().catch(() => App.state.update.state);
      repaint();
      // By lrrry 2026-11-13: 落地完必须重绘主页，否则「红点」还挂在旧渲染上，
      // 看着像「下载完了却没安装按钮」（其实本机已经是新版了）。
      if (App.state.tab === 'home') App.render();
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      off?.();
      cloudProgress = null;
      if (App.state.tab === 'home') App.render();
    }
  }, button),
  // By lrrry 2026-11-12: 只检查（不动手）；用户看完清单再点「开始编译」
  'upstream-check': () => showUpstreamCheck(),
  'upstream-build': button => guard(async () => {
    await App.api.upstreamSync();
    App.state.upstream = await App.api.upstreamState();
    toast(t('upstream.started', '已开始编译，进度窗口里能看实时阶段。'), 'success');
    showBuildProgress();
  }, button),
  'build-progress': () => showBuildProgress(),
  'build-log-open': () => guard(() => App.api.upstreamOpenLog()),
  'cleanup-run': button => guard(async () => {
    toast(t('settings.cleanupRunning', '正在清理…'));
    const result = await App.api.cleanupRun();
    toast(t('settings.cleanupDone', '清理完成：{summary}', { summary: result.summary }), 'success');
    showSettings();
  }, button),
  'clear-cache': button => guard(async () => { const result = await App.api.clearGameCache(); toast(t('settings.cacheCleared', 'Cache emptied ({size} freed).', { size: formatBytes(result.freed) }), 'success'); }, button),
  'support-report': button => guard(async () => {
    const result = await App.api.supportReport();
    if (!result) return;
    toast(t('settings.reportSaved', 'Report saved ({size}). Drop it on the support Discord.', { size: formatBytes(result.size) }), 'success');
    if (result.discord) await App.api.openDiscord();
  }, button),
  discord: () => guard(() => App.api.openDiscord()),
  'realm-save': button => { const address = $('#custom-realm').value.trim(); if (address) saveRealm(address, button); },
});

App.actions['notify-test'] = button => guard(async () => { await App.api.notifyTest(); toast(t('settings.notifySent', 'Notification sent: it shows at the bottom right of the screen (unless Windows "Do not disturb" is on).')); }, button);
