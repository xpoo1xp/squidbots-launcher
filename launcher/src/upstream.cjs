'use strict';
// By lrrry 2026-11-11
// 上游基线：查 js 官方 main（Conquest-of-AzerothCore/azerothcore-wotlk-coa）与 CoA Bots 的 coa 分支，
// 和本地 repack 的版本比。
//
//   - 上游有新提交、本地还没编译 → behind = true，生成「更新预告」（中文），主页卡片换成预告
//   - 一键同步：跑 tools/lrrry-all.ps1（拉取 → 编译 → 组装 → 发布），后台执行，日志落 userData/logs
//   - 清理：跑 tools/lrrry-cleanup.ps1（备份轮转、清旧包、清归档与日志）
//
// curl.exe 而不是 fetch：本机要走系统代理，Node 自带 fetch 不走。
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFile, execFileSync, spawn } = require('node:child_process');

const CORE_REPO = 'Conquest-of-AzerothCore/azerothcore-wotlk-coa';
const BOTS_REPO = 'Zyth45/mod-playerbots';
const WORKSPACE = 'E:/Coa Compile';
const TOOLS = path.join(WORKSPACE, 'tools');
const CHECK_EVERY = 30 * 60 * 1000;

const readJson = async file => {
  try { return JSON.parse((await fsp.readFile(file, 'utf8')).replace(/^\uFEFF/, '')); } catch { return null; }
};

// 中文词条库（和 tools/lrrry-notes-zh.json 同一份：正式说明与预告用同一套翻译）
let termsCache = null;
async function terms() {
  if (termsCache) return termsCache;
  try {
    termsCache = JSON.parse((await fsp.readFile(path.join(TOOLS, 'lrrry-notes-zh.json'), 'utf8')).replace(/^\uFEFF/, ''));
  } catch { termsCache = {}; }
  return termsCache;
}

// 官方更新日志（coa-development.org/changelog）的正文：
//   > 📜 **20 changes…**
//   ## 🐉 Creatures
//   - 🛠️ **Fix:** 文本 (#编号)
async function renderOfficial(post, local, coreState, table) {
  const groups = [];
  let current = null;
  let headline = '';
  for (const raw of String(post.body || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('>')) { if (!headline) headline = line.replace(/^>\s*/, '').trim(); continue; }
    const heading = /^#{2,3}\s+(.+)$/.exec(line);
    if (heading) {
      const title = heading[1].replace(/^[^\p{L}\p{N}]+/u, '').trim();
      current = { area: AREAS[title] || title, items: [] };
      groups.push(current);
      continue;
    }
    const item = /^-\s*(?:([^\s*]+)\s+)?\*\*(Fix|New|Perf|Change)\s*:?\*\*\s*(.+)$/i.exec(line);
    if (item && current) {
      const kindRaw = item[2].toLowerCase();
      current.items.push({ kind: kindRaw === 'new' ? '新增' : kindRaw === 'perf' ? '性能' : '修复', text: item[3].trim() });
    }
  }
  const filled = groups.filter(group => group.items.length);
  if (!filled.length) return '';

  let untranslated = 0;
  for (const group of filled) {
    group.items = group.items.map(item => {
      let zh = table[item.text];
      if (!zh) {
        const number = /#(\d+)/.exec(item.text)?.[1];
        if (number) {
          for (const value of Object.values(table)) {
            if (String(value).includes(`#${number}`)) { zh = String(value); break; }
          }
        }
      }
      if (!zh) { untranslated += 1; return item; }
      const match = /^(修复|新增|性能|重构|回退|杂项|文档|其它)(?:（([^）]*)）)?：(.+)$/.exec(zh);
      return match ? { kind: match[1], text: match[3] } : { kind: item.kind, text: zh };
    });
  }

  const total = filled.reduce((sum, group) => sum + group.items.length, 0);
  const today = new Date();
  const stamp = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
  const when = String(post.publishedAt || '').slice(0, 10).replace(/-/g, '.');
  const lines = [
    `## 更新预告 · 上游 ${coreState.short}（${stamp}）`,
    '',
    `> 官方更新日志：${headline || `共 ${total} 项改动`}（${when}）`,
    `> 本地还是 \`${local.core.slice(0, 8)}\`，还没编译进本机。点「设置 → 同步上游并编译」约 1 小时出包。`,
  ];
  if (untranslated) lines.push(`> 其中 ${untranslated} 条还没翻译（保留英文），可点下面的「翻译成中文」。`);
  lines.push('');
  for (const group of filled) {
    lines.push(`### ${group.area}（${group.items.length}）`, '');
    for (const item of group.items) lines.push(`- **${item.kind}** ${item.text}`.trimEnd());
    lines.push('');
  }
  lines.push('---', `目标版本：\`main-${coreState.date}-${coreState.short}\``, '', '> 来源：coa-development.org/changelog');
  return lines.join('\n');
}

const KINDS = [
  [/^fix/i, '修复'], [/^feat/i, '新增'], [/^perf/i, '性能'], [/^refactor/i, '重构'],
  [/^revert/i, '回退'], [/^chore|^build|^ci|^style|^test/i, '杂项'], [/^docs?/i, '文档'],
];
const AREAS = {
  DB: '数据库', Core: '核心', CoA: 'CoA', Scripts: '脚本', Items: '物品', Item: '物品', Quest: '任务',
  Spells: '法术', Battleground: '战场', AHBot: '拍卖行', Manastorm: '永劫风暴', Dungeon: '副本',
  Talent: '天赋', Playerbots: '机器人', LFG: '随机副本', RDF: '随机副本', Names: '名字',
  Professions: '专业', Trainer: '训练师', Mounts: '坐骑', Vanity: '外观', Events: '事件',
  Player: '玩家', Unit: '单位', Auction: '拍卖',
};

// 词条已翻译成「修复（CoA/厄运之槌）：……」，这里拆成 动词 / 分类 / 描述
function zhEntry(subject, table) {
  const zh = table[subject];
  if (zh) {
    const match = /^(修复|新增|性能|重构|回退|杂项|文档|其它)(?:（([^）]*)）)?：(.+)$/.exec(zh);
    if (match) {
      const parts = String(match[2] || '').split('/').map(part => part.trim()).filter(Boolean);
      const last = parts[parts.length - 1] || '';
      return { kind: match[1], area: AREAS[last] || last || '其它', desc: match[3], translated: true };
    }
    return { kind: '', area: '其它', desc: zh, translated: true };
  }
  let kind = '其它';
  for (const [pattern, label] of KINDS) if (pattern.test(subject)) { kind = label; break; }
  const scope = /^[\w-]+\(([^)]+)\)/.exec(subject)?.[1] || '';
  const parts = scope.split('/').map(part => part.trim()).filter(Boolean);
  const afterCoa = parts.length > 1 && /^coa$/i.test(parts[0]) ? parts[1] : parts[0];
  const rest = subject.replace(/^[\w-]+(\([^)]*\))?:\s*/, '');
  return { kind, area: AREAS[afterCoa] || afterCoa || '其它', desc: rest, translated: false };
}

const sha8 = value => (String(value || '').match(/[0-9a-f]{7,40}/i)?.[0] || '').slice(0, 8);

// By lrrry 2026-11-14
// 上游检测走 GitHub API，国内直连经常被掐（表现就是「上游检测失败：Command failed: curl.exe ...」）。
// 这里改成三级回落：直连 → gh-proxy 中转 → 再失败才报错。
// 连接超时单独压到 8 秒，避免一次检测卡 25 秒。
// By lrrry 2026-11-15
// 用本地 git 算「差多少个提交」，而不是 GitHub compare API。
//
// 原因：本地的 core 提交（如 3863f4ed）是自己 merge 出来的合成提交，上游仓库里没有这个对象。
// compare API 找不到 merge-base 时就退回「两个分支的全量差异」，于是本地差 9 个提交会被算成 205 个。
// 登录器原来显示的数字就是这么来的，和 `git rev-list --count` 对不上。
// 本地仓库有全部的父链，算出来才是真实口径。
function gitCommits(from, to, repo) {
  const src = path.join(WORKSPACE, 'src', 'coa-3468941b');
  try {
    const out = execFileSync('git', ['-C', src, 'log', '--format=%H%x09%s', `${from}..${to}`],
      { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    return out.split(/\r?\n/).filter(Boolean).map(line => {
      const [sha, subject] = line.split('\t');
      return { sha, subject: subject || '' };
    });
  } catch {
    return null;   // 本地没有这些提交（例如刚重装），让调用方退回 API
  }
}

function gitCount(from, to) {
  const src = path.join(WORKSPACE, 'src', 'coa-3468941b');
  try {
    const out = execFileSync('git', ['-C', src, 'rev-list', '--count', `${from}..${to}`],
      { encoding: 'utf8', windowsHide: true, timeout: 20000 });
    return Number(String(out).trim()) || 0;
  } catch {
    return null;
  }
}
// End By lrrry 2026-11-15

function curlJson(url) {
  const run = target => new Promise(resolve => {
    execFile('curl.exe', ['-sL', '--connect-timeout', '8', '--max-time', '20', '--retry', '1', '--retry-delay', '1',
      '-H', 'User-Agent: lrrry-login', '-H', 'Accept: application/vnd.github+json', target],
      { windowsHide: true, timeout: 30000, maxBuffer: 8 << 20 },
      (error, stdout) => {
        if (error) return resolve({ error: error.message });
        try {
          const parsed = JSON.parse(stdout);
          resolve(parsed && !parsed.message ? parsed : { error: parsed?.message || 'GitHub 返回了错误对象' });
        } catch { resolve({ error: 'GitHub 返回的不是 JSON' }); }
      });
  });

  return (async () => {
    const direct = await run(url);
    if (!direct.error) return direct;
    const viaProxy = await run('https://gh-proxy.com/' + url);
    if (!viaProxy.error) return viaProxy;
    return { error: direct.error + '（中转也失败：' + viaProxy.error + '）' };
  })();
}

class Upstream {
  constructor({ serverPath, userData, send }) {
    this.serverPath = serverPath;
    this.userData = userData;
    this.send = send;
    this.timer = null;
    this.state = {
      checked: false, at: 0, busy: false, behind: false, error: null,
      local: { release: '', core: '', bots: '', botsVersion: '' },
      core: null, bots: null, notes: '', sync: null,
    };
  }

  start() {
    // 启动 8 秒后查一次（让服务器信息先加载），之后每 30 分钟
    setTimeout(() => this.check().catch(() => {}), 8000);
    this.timer = setInterval(() => this.check().catch(() => {}), CHECK_EVERY);
    if (this.timer.unref) this.timer.unref();
  }

  stop() { if (this.timer) clearInterval(this.timer); }

  async check() {
    const folder = this.serverPath();
    if (!folder || !fs.existsSync(path.join(folder, 'RELEASE.json'))) {
      this.state = { ...this.state, checked: true, at: Date.now(), behind: false, error: null };
      return this.state;
    }
    this.state.busy = true;
    try {
      const release = await readJson(path.join(folder, 'RELEASE.json')) || {};
      const bots = await readJson(path.join(folder, 'CoA-Bots', 'release.json')) || {};
      const local = {
        release: String(release.releaseId || ''),
        core: String(release.mainRevision || ''),
        bots: String(bots.botsModuleRevision || '').match(/[0-9a-f]{7,40}/i)?.[0] || '',
        botsVersion: String(bots.version || ''),
      };
      const [core, mod] = await Promise.all([
        curlJson(`https://api.github.com/repos/${CORE_REPO}/commits/main`),
        curlJson(`https://api.github.com/repos/${BOTS_REPO}/commits/coa`),
      ]);
      if (core?.error || mod?.error) throw new Error(core?.error || mod?.error);
      const coreState = {
        sha: core.sha, short: sha8(core.sha),
        date: String(core.commit.committer.date).slice(0, 10).replace(/-/g, ''),
        subject: String(core.commit.message).split('\n')[0],
      };
      const botsState = {
        sha: mod.sha, short: sha8(mod.sha),
        date: String(mod.commit.committer.date).slice(0, 10).replace(/-/g, ''),
        subject: String(mod.commit.message).split('\n')[0],
      };
      const coreBehind = !!local.core && !coreState.sha.startsWith(local.core.slice(0, 8));
      const botsBehind = !!local.bots && !botsState.sha.startsWith(local.bots.slice(0, 8));
      const behind = coreBehind || botsBehind;

      let notes = '';
      if (behind) {
        notes = await this.notes(local, coreState, botsState, coreBehind, botsBehind).catch(() => '');
      }
      this.state = {
        checked: true, at: Date.now(), busy: false, behind, error: null,
        local, core: coreState, bots: botsState, notes,
        sync: this.state.sync,
      };
      this.send('upstream:state', this.state);
    } catch (error) {
      this.state = { ...this.state, checked: true, at: Date.now(), busy: false, error: error.message };
      this.send('upstream:state', this.state);
    }
    return this.state;
  }

  // 生成中文预告：优先用官方更新日志（coa-development.org/changelog 的 /api/news），
  // 拉不到才退回 GitHub compare 的提交列表。词条共用 tools/lrrry-notes-zh.json。
  async notes(local, coreState, botsState, coreBehind, botsBehind) {
    const table = await terms();
    // 1) 官方日志：分类 + Fix/New + 编号，和网站一模一样
    try {
      const data = await curlJson('https://coa-development.org/api/news');
      const posts = Array.isArray(data?.posts) ? data.posts.filter(post => post.kind === 'changelog') : [];
      const post = posts.find(item => item.live) || posts[0];
      if (post?.body) {
        const built = await renderOfficial(post, local, coreState, table);
        if (built) {
          // By lrrry 2026-11-15
          // 官方 changelog 里的「N changes」是官方口径，不是「本地差多少个提交」。
          // 两个数字混在一起看会以为本地落后 100 多个提交，而 git 实际只差个位数。
          // 这里在标题下面补一行真实的 git 口径，避免误读。
          const behindCount = coreBehind && local.core ? gitCount(local.core, coreState.sha) : null;
          if (behindCount !== null && behindCount !== undefined) {
            return built.replace(/^(##\s*更新预告[^\n]*)/m,
              `$1\n\n> 本地实际落后 **${behindCount} 个提交**（\`git rev-list --count\` 口径）`);
          }
          return built;
        }
      }
    } catch { /* 官方拉不到就走 git */ }

    const rows = [];
    // By lrrry 2026-11-15
    // 提交列表优先取本地 git（`git log from..to`），与 `git rev-list --count` 完全同口径。
    // 本地没有对应提交时才退回 GitHub compare API。
    // 之前一直用 API：本地是合成提交时它找不到 merge-base，会把「差 9 个」算成「205 个」。
    if (coreBehind && local.core) {
      const list = gitCommits(local.core, coreState.sha, CORE_REPO);
      if (list && list.length) {
        for (const item of list) rows.push({ ...zhEntry(item.subject, table), source: '核心' });
      } else {
        const cmp = await curlJson(`https://api.github.com/repos/${CORE_REPO}/compare/${local.core}...${coreState.sha}`);
        if (Array.isArray(cmp?.commits)) {
          for (const item of cmp.commits.slice(-200)) {
            rows.push({ ...zhEntry(String(item.commit.message).split('\n')[0], table), source: '核心' });
          }
        }
      }
    }
    if (botsBehind && local.bots) {
      const list = gitCommits(local.bots, botsState.sha, BOTS_REPO);
      if (list && list.length) {
        for (const item of list) rows.push({ ...zhEntry(item.subject, table), source: '机器人' });
      } else {
        const cmp = await curlJson(`https://api.github.com/repos/${BOTS_REPO}/compare/${local.bots}...${botsState.sha}`);
        if (Array.isArray(cmp?.commits)) {
          for (const item of cmp.commits.slice(-200)) {
            rows.push({ ...zhEntry(String(item.commit.message).split('\n')[0], table), source: '机器人' });
          }
        }
      }
    }
    // End By lrrry 2026-11-15
    if (!rows.length) return '';
    rows.reverse();

    // 按分类分组，和正式说明同一套排布（分类 → 「修复/新增」+ 描述）
    const counts = rows.reduce((acc, row) => { acc[row.kind] = (acc[row.kind] || 0) + 1; return acc; }, {});
    const summary = Object.entries(counts).map(([kind, n]) => `${n} 项${kind}`).join(' · ');
    const byArea = new Map();
    for (const row of rows) {
      if (!byArea.has(row.area)) byArea.set(row.area, []);
      byArea.get(row.area).push(row);
    }
    const ordered = [...byArea.entries()].sort((a, b) => (a[0] === '其它' ? 1 : b[0] === '其它' ? -1 : b[1].length - a[1].length));
    const untranslated = rows.filter(row => !row.translated).length;

    const today = new Date();
    const stamp = `${today.getFullYear()}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getDate()).padStart(2, '0')}`;
    const lines = [
      `## 更新预告 · 上游 ${coreState.short}（${stamp}）`,
      '',
      `> 共 ${rows.length} 项：${summary || '无'}（本地还是 \`${local.core.slice(0, 8)}\`，还没编译进本机）`,
      '> 点「设置 → 同步上游并编译」会自动拉取、编译、出包（约 1 小时）；出包后回到主页就能一键更新。',
    ];
    if (untranslated) lines.push(`> 其中 ${untranslated} 条还没翻译（保留英文），可点下面的「翻译成中文」。`);
    lines.push('');
    for (const [area, list] of ordered) {
      lines.push(`### ${area}（${list.length}）`, '');
      for (const row of list) lines.push(`- ${row.kind ? `**${row.kind}**` : ''} ${row.desc}`.trimEnd());
      lines.push('');
    }
    lines.push('---', `目标版本：\`main-${coreState.date}-${coreState.short}\``, '');
    return lines.join('\n');
  }

  // 一键同步：拉上游 → 编译 → 组装 → 发布（后台跑，不受登录器开关影响）
  async sync() {
    if (this.state.sync?.running) {
      // 上次的 pid 还活着才算在跑：进程没了（比如被杀）就允许重来
      let alive = false;
      try { process.kill(this.state.sync.pid, 0); alive = true; } catch { alive = false; }
      if (alive) throw new Error('已经在同步了。');
      this.state.sync = { ...this.state.sync, running: false };
    }
    const script = path.join(TOOLS, 'lrrry-all.ps1');
    if (!fs.existsSync(script)) throw new Error(`找不到 ${script}`);
    // 日志放工作区（纯 ASCII 路径）：userData 目录名是中文，传给 powershell 的 -LogFile 容易出岔子
    const logs = path.join(WORKSPACE, 'TempFiles', 'sync-logs');
    await fsp.mkdir(logs, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const logFile = path.join(logs, `sync-${stamp}.log`);
    // 两个坑都在这里踩过：
    //   1) detached: true → PowerShell 在 DETACHED_PROCESS 下直接退出，脚本一行都不执行（日志永远 0 字节）；
    //   2) 用继承的 fd 写日志 → 同样拿不到输出。所以：不 detached，日志交给脚本自己的 Start-Transcript。
    // powershell.exe 用绝对路径：打包后的 PATH 不保证一样。
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const child = spawn(ps,
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-Clean', '-LogFile', logFile],
      { cwd: WORKSPACE, stdio: 'ignore', windowsHide: true });
    child.on('error', error => {
      this.state.sync = { running: false, error: error.message, log: logFile };
      this.send('upstream:state', this.state);
    });
    this.state.sync = { running: true, pid: child.pid, log: logFile, startedAt: new Date().toISOString() };
    this.send('upstream:state', this.state);
    return this.state.sync;
  }

  // By lrrry 2026-11-11
  // 编译进度：阶段（同步/编译/组装/发布）+ ninja 的 [N/M] + 日志尾部，给「编译进度」窗口用。
  async progress() {
    const sync = this.state.sync || {};
    // By lrrry 2026-11-11
    // 编译进程已经退出、但状态还挂着 running=true 时，进度窗口会一直每 2 秒刷新、看起来关不掉。
    // 这里按真实进程判断，死了就把 running 复位。
    if (sync.running && sync.pid) {
      let alive = false;
      try { process.kill(sync.pid, 0); alive = true; } catch { alive = false; }
      if (!alive) {
        sync.running = false;
        this.state.sync = { ...sync, running: false };
        this.send('upstream:state', this.state);
      }
    }
    // By lrrry 2026-11-14
    // 编译不一定由登录器起：命令行 / 脚本跑的 build-lrrry-core.bat 同样在编。
    // 只看 sync.running 会显示「没有正在进行的编译」，用户就看不到进度。
    // 这里用 cl.exe 是否存在 + lrrry-build.log 的新鲜度来判断，外部编译也算「正在编译」。
    const buildLogPath = path.join(WORKSPACE, 'TempFiles', 'lrrry-build.log');
    const compilingNow = () => {
      try {
        const out = execFileSync('tasklist.exe', ['/FI', 'IMAGENAME eq cl.exe', '/NH'],
          { windowsHide: true, encoding: 'utf8', timeout: 4000 });
        if (/cl\.exe/i.test(out)) return true;
      } catch { /* tasklist 失败就当没在编 */ }
      try {
        return Date.now() - fs.statSync(buildLogPath).mtimeMs < 90 * 1000;
      } catch { return false; }
    };
    const external = !sync.running && compilingNow();

    const result = {
      running: !!sync.running || external,
      log: sync.log || '',
      error: sync.error || null,
      startedAt: sync.startedAt || '',
      stage: external ? 'build' : 'idle',
      stageLabel: external ? '编译核心（命令行）' : '等待开始',
      done: 0, total: 0, percent: 0, note: '', tail: [],
    };
    const readTail = (file, limit) => {
      try {
        const size = fs.statSync(file).size;
        const start = Math.max(0, size - limit);
        const fd = fs.openSync(file, 'r');
        try {
          const buffer = Buffer.alloc(size - start);
          fs.readSync(fd, buffer, 0, buffer.length, start);
          return buffer.toString('utf8');
        } finally { fs.closeSync(fd); }
      } catch { return ''; }
    };

    // 没在跑、也没有当前日志时，回退到最近一次 sync 日志：打开窗口至少能看到上次的结果
    let logFile = sync.log;
    // By lrrry 2026-11-14：外部编译（命令行跑的）用 build 日志，ninja 的 [N/M] 就在里面
    if (external && fs.existsSync(buildLogPath)) logFile = buildLogPath;
    if (!logFile || !fs.existsSync(logFile)) {
      try {
        const dir = path.join(WORKSPACE, 'TempFiles', 'sync-logs');
        const newest = fs.readdirSync(dir)
          .filter(name => name.endsWith('.log'))
          .map(name => ({ name, at: fs.statSync(path.join(dir, name)).mtimeMs }))
          .sort((a, b) => b.at - a.at)[0];
        if (newest) logFile = path.join(dir, newest.name);
      } catch { /* 没有历史日志就算了 */ }
    }
    result.log = logFile || '';
    // 日志文件的时间：窗口用它区分「正在编译」和「下面是上一次的结果」
    try { result.logTime = logFile ? fs.statSync(logFile).mtime.toISOString() : ''; } catch { result.logTime = ''; }
    const text = logFile ? readTail(logFile, 60000) : '';
    const STAGES = [
      ['sync', /\[lrrry-all\]\s*同步上游/, '同步上游'],
      ['build', /\[lrrry-all\]\s*编译核心/, '编译核心'],
      ['assemble', /\[lrrry-repack\]/, '组装 repack'],
      // By lrrry 2026-11-15：编译完会自动部署（换进正在用的整合包 + 重启），单独一阶段显示
      ['deploy', /\[部署\]/, '部署到整合包'],
      ['publish', /\[发布\]/, '出包与发布'],
    ];
    for (const [key, pattern, label] of STAGES) {
      if (pattern.test(text)) { result.stage = key; result.stageLabel = label; }
    }
    // By lrrry 2026-11-15
    // 没在跑的时候，回退读到的「最近一次 sync 日志」只该用来给人看内容，
    // 不能把它的失败当成当前状态 —— 否则昨天 18:22 那次失败的日志会让看板一直显示「出错了」，
    // 哪怕命令行刚编成功。
    // 判据：超过 1 小时就算历史记录，状态回到 idle；1 小时内的才算「刚结束的那次」。
    const logAgeSeconds = logFile ? (Date.now() - fs.statSync(logFile).mtimeMs) / 1000 : Infinity;
    const historical = !result.running && logAgeSeconds > 3600;
    if (historical) {
      result.stage = 'idle';
      result.stageLabel = '上次的结果（历史记录）';
    } else if (/编译失败|发布失败|组装失败|OperationStopped|RuntimeException/i.test(text)) {
      result.stage = 'failed'; result.stageLabel = '出错了';
    } else if (/脚本结束/.test(text)) {
      result.stage = 'done'; result.stageLabel = '完成';
    }
    // End By lrrry 2026-11-15

    // 编译阶段：解析 ninja 的 [已完成/总数]
    if (result.stage === 'build') {
      const buildText = readTail(path.join(WORKSPACE, 'TempFiles', 'lrrry-build.log'), 400000);
      const all = [...buildText.matchAll(/\[(\d+)\/(\d+)\]/g)];
      if (all.length) {
        const last = all[all.length - 1];
        result.done = Number(last[1]);
        result.total = Number(last[2]);
        result.percent = result.total ? Math.min(99, Math.round((100 * result.done) / result.total)) : 0;
      }
      if (/Linking CXX executable worldserver/i.test(buildText)) result.note = '正在链接 worldserver.exe';
    }

    // By lrrry 2026-11-15
    // 部署阶段：lrrry-deploy.mjs 每步都打 `[部署] n/7 说明`（7/7 含出包发布），最后一行是 DEPLOY_RESULT {json}。
    // 分母写死在注释里没关系：下面的正则读的是日志里的实际数字。
    // 这里解析成百分比与一句话说明；拿到结果就记下来，界面在完成时用（版本变化、是否已启动）。
    if (result.stage === 'deploy') {
      const lines = text.split(/\r?\n/).filter(line => line.includes('[部署]'));
      const steps = [...text.matchAll(/\[部署\]\s*(\d+)\/(\d+)\s*(.*)/g)];
      if (steps.length) {
        const last = steps[steps.length - 1];
        result.done = Number(last[1]);
        result.total = Number(last[2]);
        result.percent = result.total ? Math.min(99, Math.round((100 * result.done) / result.total)) : 0;
        result.note = String(last[3] || '').trim();
      }
      const done = /DEPLOY_RESULT\s*(\{.*\})/.exec(text);
      if (done) {
        try {
          result.deploy = JSON.parse(done[1]);
          result.percent = 100;
          result.note = result.deploy.ok === false ? '部署失败' : '部署完成';
        } catch { /* 不完整就等下一次轮询 */ }
      }
      if (!result.note && lines.length) result.note = String(lines[lines.length - 1]).replace('[部署]', '').trim();
    }
    // End By lrrry 2026-11-15
    if (['assemble', 'publish', 'done'].includes(result.stage)) result.percent = 100;

    // 日志尾部：去掉 Start-Transcript 的头几行和分隔线
    const noise = /^(Windows PowerShell|开始时间|结束时间|用户名|RunAs|配置名称|计算机|主机应用程序|进程 ID|PSVersion|PSEdition|PSCompatibleVersions|BuildVersion|CLRVersion|WSManStackVersion|PSRemotingProtocolVersion|SerializationVersion|\*+$)/;
    result.tail = text.split(/\r?\n/).map(line => line.trimEnd()).filter(line => line.trim() && !noise.test(line)).slice(-16);
    return result;
  }

  // 清理：备份轮转 + 清旧包 + 清 SQL 归档与日志
  async cleanup() {
    const script = path.join(TOOLS, 'lrrry-cleanup.ps1');
    if (!fs.existsSync(script)) throw new Error(`找不到 ${script}`);
    const output = await new Promise((resolve, reject) => {
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script],
        { cwd: WORKSPACE, windowsHide: true, timeout: 180000, maxBuffer: 8 << 20 },
        (error, stdout, stderr) => (error ? reject(new Error(String(stderr || error.message))) : resolve(String(stdout || ''))));
    });
    const lines = output.split(/\r?\n/).filter(Boolean);
    const summary = lines[lines.length - 1] || '清理完成。';
    return { output: lines, summary: summary.replace(/^\[清理\]\s*/, '') };
  }
}

module.exports = { Upstream };
