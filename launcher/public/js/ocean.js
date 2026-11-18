'use strict';
// By lrrry 2026-11-15: 背景整体重绘为魔兽世界主题 —— 顶部洒下的天光、缓缓上浮的金色浮尘，
// 以及右下角一座微微发光、缓慢旋转的符文法环（取代原来的鱿鱼触手与章鱼之眼）。
// 全部为 canvas 自绘，安静而缓慢；开启"减少动态"时仍是一帧静止画面。
// 对外接口不变：Ocean.start(element, reduceMotion) / Ocean.setStill(value)。
/* End By lrrry */

const Ocean = (() => {
  let canvas;
  let ctx;
  let width = 0;
  let height = 0;
  let scale = 1;
  let frame = 0;
  let still = false;
  let motes = [];
  let portalEl; // By lrrry 2026-11-15: 黑暗之门原画元素（.dark-portal），特效对准它的门洞

  function css(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }

  function resize() {
    scale = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    // 浮尘数量随窗口面积变化，密度与旧版一致。
    motes = Array.from({ length: Math.round((width * height) / 14000) }, () => ({
      x: Math.random() * width, y: Math.random() * height, r: 0.6 + Math.random() * 1.8,
      v: 0.08 + Math.random() * 0.25, drift: Math.random() * Math.PI * 2, glow: Math.random(),
    }));
    if (still) draw(0);
  }

  // By lrrry 2026-11-15: 一道天光：从窗口上方斜洒下来的柔和光柱，边缘用渐变淡化。
  function shaft(cx, topWidth, tilt, alpha, time) {
    const sway = Math.sin(time * 0.18 + cx * 0.01) * 14; // 天光随时间极缓慢地左右摇曳
    const bottomX = cx + tilt + sway;
    const gradient = ctx.createLinearGradient(cx, 0, bottomX, height);
    // By lrrry 2026-11-15: 天光颜色取自主题变量，只把尾部的透明度换成这道光柱自己的值。
    const base = css('--surface-light', 'rgba(255, 200, 120, 0.14)');
    gradient.addColorStop(0, base.replace(/,\s*[\d.]+\)$/, `, ${alpha})`));
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.moveTo(cx - topWidth / 2, -20);
    ctx.lineTo(cx + topWidth / 2, -20);
    ctx.lineTo(bottomX + topWidth * 3.2, height + 20);
    ctx.lineTo(bottomX - topWidth * 3.2, height + 20);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.globalAlpha = alpha;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  /* End By lrrry */


  // By lrrry 2026-11-15: 黑暗之门特效：右下角贴的是黑暗之门原画（.dark-portal，见 index.html / lite.css），
  // 画布只负责在图片门洞的位置上叠加光效 —— 门外扩散的绿色光晕与门洞中心的呼吸辉光。
  // By lrrry 2026-11-16: 按老大要求去掉旋转螺线，原画里的漩涡保持原样静止，只留光的呼吸。
  function portalFx(time) {
    if (!portalEl) return;
    const rect = portalEl.getBoundingClientRect();
    if (!rect.width) return;
    const cx = rect.left + rect.width * 0.46;   // 门洞中心
    const cy = rect.top + rect.height * 0.66;
    const r = rect.width * 0.165;               // 门洞半径
    const breathe = 1 + Math.sin(time * 0.6) * 0.08;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 门外扩散的绿色辉光，随呼吸微微起伏
    const aura = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r * 2.6 * breathe);
    aura.addColorStop(0, 'rgba(120, 255, 150, 0.16)');
    aura.addColorStop(0.5, 'rgba(90, 230, 130, 0.06)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(cx - r * 3, cy - r * 3, r * 6, r * 6);
    // 门洞中心的呼吸亮点（不旋转，不画线条）
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 0.9 * breathe);
    core.addColorStop(0, 'rgba(235, 255, 200, 0.30)');
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.fillRect(cx - r * 2, cy - r * 2, r * 4, r * 4);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  /* End By lrrry */

  function draw(time) {
    ctx.clearRect(0, 0, width, height);
    // By lrrry 2026-11-15: 天光：左中方向下洒落的三道光柱。
    shaft(width * 0.3, 90, 60, 0.10, time);
    shaft(width * 0.55, 60, -40, 0.07, time);
    shaft(width * 0.78, 46, 30, 0.05, time);
    // 金色浮尘缓缓上浮，微微明灭。
    ctx.fillStyle = css('--mote', '#ffd98a');
    for (const mote of motes) {
      if (!still) {
        mote.y -= mote.v;
        mote.x += Math.sin(time * 0.3 + mote.drift) * 0.12;
        if (mote.y < -4) { mote.y = height + 4; mote.x = Math.random() * width; }
      }
      ctx.globalAlpha = 0.18 + 0.35 * Math.abs(Math.sin(time * 0.6 + mote.glow * 6));
      ctx.beginPath();
      ctx.arc(mote.x, mote.y, mote.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // By lrrry 2026-11-15: 黑暗之门特效：叠在右下角原画（.dark-portal）的门洞上。
    portalFx(time);
  }

  function loop(now) {
    draw(now / 1000);
    frame = requestAnimationFrame(loop);
  }

  return {
    start(element, reduceMotion) {
      canvas = element;
      ctx = canvas.getContext('2d');
      still = reduceMotion;
      // By lrrry 2026-11-15: 找到黑暗之门原画元素，特效对准它的门洞位置
      portalEl = document.querySelector('.dark-portal');
      resize();
      window.addEventListener('resize', resize);
      cancelAnimationFrame(frame);
      if (still) draw(0); else frame = requestAnimationFrame(loop);
    },
    setStill(value) {
      still = value;
      cancelAnimationFrame(frame);
      if (still) draw(0); else frame = requestAnimationFrame(loop);
    },
  };
})();
