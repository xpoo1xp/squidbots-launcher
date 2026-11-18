// By lrrry 2026-11-15
// 更新完之后的清理：把这次更新用过的临时产物列出来，问一句要不要删。
//
// 为什么要问而不是直接删：
//   cloud 里的 zip 缓存是「重新下载 274 MB」和「立刻回滚」的保险，dumps 里的崩溃转储
//   有可能还要拿去分析。所以由用户点头再删，界面显示每一项的大小。
//
// 会清的东西（都是一次性、可重建的）：
//   TempFiles\cloud\*.zip            云端产物下载缓存（274 MB 起）
//   TempFiles\cloud-pack-*           解压用的临时目录
//   TempFiles\dumps\*.dmp            崩溃转储（单个 3~7 GB）
//   TempFiles\sync-logs\*.log        历次编译日志
//   <repack>\Backups\pre-cloud-*     只留最近 1 份，更早的删掉
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const WORKSPACE = process.env.LRRRY_WORKSPACE || 'E:\\Coa Compile';

function detectRepack() {
  const base = path.join(WORKSPACE, 'lrrry', 'repack');
  for (const name of ['COA-lrrry-Repack', 'lrrry-coa-Repack']) {
    const candidate = path.join(base, name);
    if (fs.existsSync(path.join(candidate, 'RELEASE.json'))) return candidate;
  }
  return path.join(base, 'COA-lrrry-Repack');
}

async function sizeOf(target) {
  try {
    const stat = await fsp.stat(target);
    if (!stat.isDirectory()) return stat.size;
    let total = 0;
    for (const entry of await fsp.readdir(target, { withFileTypes: true })) {
      total += await sizeOf(path.join(target, entry.name));
    }
    return total;
  } catch {
    return 0;
  }
}

// 收集「可以删」的条目。返回 { items, totalBytes }
async function preview() {
  const temp = path.join(WORKSPACE, 'TempFiles');
  const repack = detectRepack();
  const items = [];
  const push = async (target, kind, label, shrink) => {
    if (!fs.existsSync(target)) return;
    const bytes = await sizeOf(target);
    if (!bytes) return;
    items.push({ path: target, kind, label, bytes, shrink: !!shrink });
  };

  // 云端产物缓存：整个 cloud 目录（里面有 zip 与解压结果）
  await push(path.join(temp, 'cloud'), 'cloud-cache', '云端产物缓存（可重新下载）');

  // 解压临时目录
  try {
    for (const entry of await fsp.readdir(temp, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.startsWith('cloud-pack')) {
        await push(path.join(temp, entry.name), 'cloud-pack', `解压临时目录 ${entry.name}`);
      }
    }
  } catch { /* 没有就没有 */ }

  // 崩溃转储
  await push(path.join(temp, 'dumps'), 'dumps', '崩溃转储（*.dmp）');

  // 编译日志
  await push(path.join(temp, 'sync-logs'), 'logs', '历次编译日志');

  // 落地前备份：只留最近 1 份
  const backups = path.join(repack, 'Backups');
  try {
    const pre = (await fsp.readdir(backups, { withFileTypes: true }))
      .filter(entry => entry.isDirectory() && entry.name.startsWith('pre-cloud-'))
      .map(entry => entry.name)
      .sort();
    for (const name of pre.slice(0, Math.max(0, pre.length - 1))) {
      await push(path.join(backups, name), 'backup', `旧的落地前备份 ${name}`);
    }
  } catch { /* 没有 Backups */ }

  const totalBytes = items.reduce((sum, item) => sum + item.bytes, 0);
  return { items, totalBytes, repack };
}

async function run() {
  const { items, totalBytes } = await preview();
  let freed = 0;
  let removed = 0;
  const failed = [];
  for (const item of items) {
    try {
      await fsp.rm(item.path, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 });
      freed += item.bytes;
      removed += 1;
    } catch (error) {
      // 被占用（杀软扫描、资源管理器预览）不算失败：下次再清就行
      failed.push({ label: item.label, error: error.message });
    }
  }
  return { freed, removed, totalBytes, failed, items: items.length };
}

module.exports = { preview, run, detectRepack };
