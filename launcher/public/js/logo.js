'use strict';
// By lrrry 2026-11-15: 徽记按《魔兽世界：暗影国度》logo 风格重绘 ——
// 厚重的金色雕花外框（拱顶、左右尖刺、四角铆钉、拱顶红宝石），中央是浅色石质底板，
// 底板上一行小字 "CONQUEST OF AZEROTH"，一行深色立体大字 "LRRRY"（金边+顶部高光），
// 底部一条深色横带刻 "LAUNCHER"。全矢量自绘，字体取页面的 Cinzel。
// 类名沿用 .logo 前缀，样式见 classic.css（lg-wframe / lg-wstone / lg-wbig 等）。
/* End By lrrry */

const LOGO = (() => {
  // By lrrry 2026-11-16: 按老大要求把金色外框收窄 —— 金边从约 26px 收到约 18px，
  // 尖刺、四角铆钉、拱顶宝石随外框一起内移；原来的第三条细金线去掉，边框更清爽。
  // 左右尖刺：接在收窄后的外框两侧（右侧镜像）
  const spike = '<path class="lg-wspike" d="M48 96 L8 106 L48 116 L58 106 Z" /><circle class="lg-wstud" cx="51" cy="106" r="3.6" />';
  // 四角铆钉
  const studs = [[64, 54], [296, 54], [64, 158], [296, 158]].map(([x, y]) => `<path class="lg-wstud2" d="M${x} ${y - 6} L${x + 6} ${y} L${x} ${y + 6} L${x - 6} ${y} Z" />`).join('');
  return `<svg class="logo" viewBox="0 0 360 210" role="img" aria-label="lrrry">
    <defs>
      <linearGradient id="lg-wgold" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#ffe6a6" /><stop offset=".3" stop-color="#d9a13c" /><stop offset=".55" stop-color="#8a5412" /><stop offset=".8" stop-color="#c98f2c" /><stop offset="1" stop-color="#6e420e" />
      </linearGradient>
      <linearGradient id="lg-wgold2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#fff0c2" /><stop offset=".4" stop-color="#f2c264" /><stop offset="1" stop-color="#a5721e" />
      </linearGradient>
      <!-- By lrrry 2026-11-16: 底板换成与登录器一致的深蓝夜幕配色，金字在深底上更醒目 -->
      <linearGradient id="lg-wstone" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#2a3d68" /><stop offset=".45" stop-color="#1a2742" /><stop offset=".8" stop-color="#111a2e" /><stop offset="1" stop-color="#0a111f" />
      </linearGradient>
      <radialGradient id="lg-wstone2" cx=".5" cy=".28" r=".8">
        <stop offset="0" stop-color="#2e436f" /><stop offset=".6" stop-color="#182642" /><stop offset="1" stop-color="#0b1221" />
      </radialGradient>
    </defs>
    <!-- 金色雕花外框：拱顶 + 匾体 + 左右尖刺 + 铆钉 -->
    <g>
      ${spike}<g transform="translate(360 0) scale(-1 1)">${spike}</g>
      <path class="lg-wframe" d="M136 54 C136 26 152 20 180 20 C208 20 224 26 224 54 L296 54 L312 70 L312 146 L296 158 L64 158 L48 146 L48 70 L64 54 Z" />
      <path class="lg-wframe-rim" d="M140 58 C140 31 154 24 180 24 C206 24 220 31 220 58 L292 58 L308 72 L308 143 L292 155 L68 155 L52 143 L52 72 L68 58 Z" />
      ${studs}
      <path class="lg-wgem" d="M180 0 L191 12 L180 24 L169 12 Z" />
      <circle class="lg-wgem-core" cx="180" cy="12" r="3.2" />
    </g>
    <!-- 浅色石质底板 -->
    <path class="lg-wstone" d="M148 72 C148 52 162 36 180 36 C198 36 212 52 212 72 L276 72 L294 86 L294 128 L276 142 L84 142 L66 128 L66 86 L84 72 Z" />
    <!-- 石面细节线（斜裂纹与阴影弧，透明度很低） -->
    <g class="lg-wstone-lines">
      <path d="M96 78 L118 142 M150 44 L146 70 M214 60 L240 128 M262 78 L286 118 M110 96 L156 100" />
    </g>
    <!-- 文字：上方小字（下移，不顶到金框）、中央金色立体大字、底部深色横带 -->
    <text class="lg-wsmall" x="180" y="82" text-anchor="middle">CONQUEST OF AZEROTH</text>
    <text class="lg-wbig-shadow" x="180" y="124" text-anchor="middle">LRRRY</text>
    <text class="lg-wbig" x="180" y="122" text-anchor="middle">LRRRY</text>
    <text class="lg-wbig-hi" x="180" y="120.5" text-anchor="middle">LRRRY</text>
    <path class="lg-wband" d="M76 131 L284 131 L276 153 L84 153 Z" />
    <text class="lg-wband-text" x="180" y="146" text-anchor="middle">LAUNCHER</text>
  </svg>`;
})();
