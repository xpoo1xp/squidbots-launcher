'use strict';
// By lrrry 2026-11-11
// 免费在线翻译（MyMemory，无需 key、无需注册）：把更新说明里还没翻译的英文条目转成中文。
// 命中过就记在 TempFiles\translate-cache.json，同一句不会再请求第二次。
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const WORKSPACE = 'E:/Coa Compile';
const CACHE_FILE = path.join(WORKSPACE, 'TempFiles', 'translate-cache.json');
const ENDPOINT = 'https://api.mymemory.translated.net/get';

// 走 curl.exe：Node 自带 fetch 不走系统代理
function curlJson(url) {
  const text = execFileSync('curl.exe',
    ['-sL', '--max-time', '25', '-H', 'User-Agent: lrrry-launcher', '-H', 'Accept: application/json', url],
    { encoding: 'utf8', maxBuffer: 8 << 20 });
  return JSON.parse(text);
}

const decode = text => String(text || '')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'")
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const hasChinese = text => /[\u4e00-\u9fa5]/.test(text);

let cache = null;
async function loadCache() {
  if (cache) return cache;
  try { cache = JSON.parse(await fsp.readFile(CACHE_FILE, 'utf8')); } catch { cache = {}; }
  return cache;
}
async function saveCache() {
  try {
    await fsp.mkdir(path.dirname(CACHE_FILE), { recursive: true });
    await fsp.writeFile(CACHE_FILE, JSON.stringify(cache), 'utf8');
  } catch { /* 缓存写不进去不影响翻译结果 */ }
}

// texts: 英文句子数组；返回同长度的中文数组，翻不出来的位置是空串
async function translate(texts) {
  const table = await loadCache();
  const list = (Array.isArray(texts) ? texts : []).slice(0, 200);
  const out = [];
  let changed = false;
  for (const raw of list) {
    const text = String(raw || '').slice(0, 480);
    if (!text.trim()) { out.push(''); continue; }
    if (hasChinese(text)) { out.push(text); continue; }
    if (table[text]) { out.push(table[text]); continue; }
    try {
      const data = curlJson(`${ENDPOINT}?q=${encodeURIComponent(text)}&langpair=en|zh-CN`);
      const zh = decode(data?.responseData?.translatedText || '');
      if (zh && !/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID/i.test(zh)) {
        table[text] = zh;
        changed = true;
        out.push(zh);
      } else out.push('');
    } catch { out.push(''); }
    await new Promise(resolve => setTimeout(resolve, 200));   // 免费接口别有太快
  }
  if (changed) await saveCache();
  return out;
}

module.exports = { translate };
