'use strict';

// By lrrry 2026-11-12
// 云端编译版（GitHub Release）的检测与下载。
//
// 为什么走 Release 而不是 Actions artifact：
//   artifact 的下载接口必须带 Authorization: Bearer <token>，而 gh-proxy 只转发 URL、不带请求头，
//   所以经代理一定 401。Release 的 asset 是公开直链，代理能直接转发，也不需要把 token 放进登录器。
//
// 下载地址形如：
//   https://github.com/xpoo1xp/lrrry-updates/releases/download/<tag>/lrrry-core-<tag>.zip
// 经代理：
//   https://gh-proxy.com/https://github.com/xpoo1xp/lrrry-updates/releases/download/<tag>/lrrry-cloud...zip

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

// 自用仓库：改了以后这里跟着改（或者以后挪到 launcher.config.json）
const REPO = 'xpoo1xp/lrrry-updates';
// 下载中转：gh-proxy.com（Cloudflare v4）。直连失败会自动退回直链。
const PROXY = 'https://gh-proxy.com';
const WORKSPACE = 'E:\\Coa Compile';

const prokeys = url => [`${PROXY}/${url}`, url];

function withProxy(url) {
  return prokeys(url);
}

// GitHub API：只读公开仓库，不需要 token（60 次/小时够用）
async function api(fetchImpl, pathname) {
  const response = await fetchImpl(`https://api.github.com${pathname}`, {
    headers: { 'User-Agent': 'lrrry-launcher', Accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`GitHub API ${response.status}：${pathname}`);
  return response.json();
}

// 最新一个带 lrrry-core-*.zip 的 release（草稿与预发布跳过）
//
// By lrrry 2026-11-12：不能直接取列表第一个。GitHub 的 /releases 按 created_at 倒序，
// 而 workflow 和手动建的 release 可能 created_at 一模一样（这次两个都是 12:19:12），
// 这时顺序由 id 决定，很容易返回旧的那个（表现为「云端有新版本但登录器说已是最新」）。
// 这里按 published_at（真正发布的时间）倒序，再按 tag 里的短 hash 兜底。
async function latestRelease(fetchImpl) {
  const list = await api(fetchImpl, `/repos/${REPO}/releases?per_page=20`);
  if (!Array.isArray(list)) throw new Error('GitHub 返回的 release 列表格式不对');
  const usable = [];
  for (const release of list) {
    if (release.draft || release.prerelease) continue;
    const asset = (release.assets || []).find(item => /^lrrry-core-.*\.zip$/i.test(item.name));
    if (!asset) continue;
    usable.push({
      repo: REPO,
      release: release.tag_name,
      name: release.name || release.tag_name,
      publishedAt: String(release.published_at || release.created_at || ''),
      date: String(release.published_at || release.created_at || '').slice(0, 19).replace('T', ' '),
      page: release.html_url,
      asset: { name: asset.name, url: asset.browser_download_url, size: asset.size },
    });
  }
  if (!usable.length) return null;
  usable.sort((a, b) => {
    const byTime = String(b.publishedAt).localeCompare(String(a.publishedAt));
    if (byTime !== 0) return byTime;
    return String(b.release).localeCompare(String(a.release));
  });
  return usable[0];
}

// 下载：先走代理，失败再直连；边下边报进度
// By lrrry 2026-12-20：原来直接写目标文件、且只拒绝小于 1 MB 的结果。gh-proxy 中途把 295 MB 的
// 产物在 3.2 MB 处干净地截断（HTTP 200、无报错）时，下载被当成成功，随后 tar 解压报
// "ZIP decompression failed (-5)"。改为写 .part、结束后按 GitHub API 给的 asset.size 严格校验，
// 不一致就删掉换下一个源（直连）；中途失败也会关闭流，避免句柄残留。
async function download(fetchImpl, url, target, onBytes, expectedSize = 0) {
  await fsp.mkdir(path.dirname(target), { recursive: true });
  const errors = [];
  const part = `${target}.part`;
  for (const candidate of withProxy(url)) {
    let file = null;
    try {
      const response = await fetchImpl(candidate, {
        headers: { 'User-Agent': 'lrrry-launcher' },
        redirect: 'follow',
        signal: AbortSignal.timeout(30 * 60 * 1000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const total = Number(response.headers.get('content-length') || 0) || Number(expectedSize || 0);
      file = fs.createWriteStream(part);
      let done = 0;
      for await (const chunk of response.body) {
        if (!file.write(chunk)) await once(file, 'drain');
        done += chunk.length;
        onBytes?.(done, total);
      }
      await new Promise((resolve, reject) => file.end(error => (error ? reject(error) : resolve())));
      file = null;
      const size = (await fsp.stat(part)).size;
      if (size < 1024 * 1024) throw new Error(`文件太小（${size} 字节），可能被代理拦了`);
      if (expectedSize && size !== Number(expectedSize)) throw new Error(`下载不完整（${size}/${expectedSize} 字节）`);
      await fsp.rm(target, { force: true }).catch(() => {});
      await fsp.rename(part, target);
      return { path: target, size, via: candidate };
    } catch (error) {
      errors.push(`${candidate}：${error.message}`);
      if (file) { try { file.destroy(); } catch { } }
      await fsp.rm(part, { force: true }).catch(() => { });
    }
  }
  throw new Error(`下载失败：${errors.join('；')}`);
}

// 用系统 node 跑 lrrry-cloud.mjs pack（落地 + 出包 + 发布）
function nodeExe() {
  const candidates = [
    path.join(WORKSPACE, 'tools', 'node', 'node.exe'),
    'C:\\Program Files\\nodejs\\node.exe',
  ];
  for (const candidate of candidates) if (fs.existsSync(candidate)) return candidate;
  return 'node';
}

function pack(zip, onLine) {
  const script = path.join(WORKSPACE, 'tools', 'lrrry-cloud.mjs');
  if (!fs.existsSync(script)) return Promise.reject(new Error(`找不到 ${script}`));
  return new Promise((resolve, reject) => {
    const child = spawn(nodeExe(), [script, 'pack', '--zip', zip], { cwd: WORKSPACE, windowsHide: true });
    let tail = '';
    const take = data => {
      for (const line of String(data).split(/\r?\n/)) {
        const text = line.trim();
        if (!text) continue;
        tail = `${tail}\n${text}`.slice(-4000);
        onLine?.(text);
      }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', error => reject(new Error(`启动 node 失败：${error.message}`)));
    child.on('exit', code => (code === 0 ? resolve(tail) : reject(new Error(`pack 失败（exit ${code}）：\n${tail}`))));
  });
}

// By lrrry 2026-11-14
// 回滚：把 Backups\pre-cloud-* 里最近一份（或 --to 指定的那份）还原回去。
// 落地前 pack 会自动备份，所以每次更新完都能退回来。
function rollback(target, onLine) {
  const script = path.join(WORKSPACE, 'tools', 'lrrry-cloud.mjs');
  if (!fs.existsSync(script)) return Promise.reject(new Error(`找不到 ${script}`));
  const argv = [script, 'rollback'];
  if (target) argv.push('--to', String(target));
  return new Promise((resolve, reject) => {
    const child = spawn(nodeExe(), argv, { cwd: WORKSPACE, windowsHide: true });
    let tail = '';
    const take = data => {
      for (const line of String(data).split(/\r?\n/)) {
        const text = line.trim();
        if (!text) continue;
        tail = `${tail}\n${text}`.slice(-4000);
        onLine?.(text);
      }
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', error => reject(new Error(`启动 node 失败：${error.message}`)));
    child.on('exit', code => (code === 0 ? resolve(tail) : reject(new Error(`回滚失败（exit ${code}）：\n${tail}`))));
  });
}
// End By lrrry 2026-11-14

// By lrrry 2026-11-14：列出已有的落地前备份，界面用来显示「可回滚到哪几版」
async function listBackups() {
  const dir = path.join(WORKSPACE, 'lrrry', 'repack', 'COA-lrrry-Repack', 'Backups');
  const fallback = path.join(WORKSPACE, 'lrrry', 'repack', 'lrrry-coa-Repack', 'Backups');
  for (const base of [dir, fallback]) {
    if (!fs.existsSync(base)) continue;
    const out = [];
    for (const entry of await fsp.readdir(base, { withFileTypes: true })) {
      if (!entry.isDirectory() || !entry.name.startsWith('pre-cloud-')) continue;
      let manifest = null;
      try { manifest = JSON.parse(await fsp.readFile(path.join(base, entry.name, 'manifest.json'), 'utf8')); } catch { }
      out.push({
        name: entry.name,
        createdAt: manifest?.createdAt || '',
        fromRelease: manifest?.fromRelease || '',
        toRelease: manifest?.toRelease || '',
        files: (manifest?.files || []).length,
      });
    }
    return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }
  return [];
}
// End By lrrry 2026-11-14

module.exports = { REPO, PROXY, WORKSPACE, latestRelease, download, pack, rollback, listBackups, nodeExe };
