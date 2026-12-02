/* Lumen Studio · 生成中「成形」场（WebGL）
   一张缓慢流动的扭曲噪声场，随进度从「空白相纸」慢慢曝光成清晰的形；越接近完成流得越慢、越安定。
   三种画法共用同一个场：
     contour  等高线：发丝细线，主线先现，细线随进度补齐
     latent   潜影：暗房里慢慢浮现的影调 + 细颗粒
     halftone 网点：15° 网屏的印刷网点（舞台默认，机主 2026-12-01 选定）
   颜色只取主题的底色与文字色（略带上一张作品的环境光色），不用强调色。
   用法：const fx = FORMING.create(canvas, { style }); fx.resize(w, h); 每帧 fx.draw(进度0..1, 是否排队, dt秒); 用完 fx.destroy()
   不支持 WebGL 时 create 返回 null，舞台只显示纯底色 + 进度数字。 */
(function () {
  'use strict';

  const STYLES = { contour: 0, latent: 1, halftone: 2 };

  const VERT = 'attribute vec2 aPos; void main(){ gl_Position = vec4(aPos, 0.0, 1.0); }';

  const FRAG = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform vec2  uRes;    // 画布像素
uniform float uT;      // 场的时间（随进度变慢）
uniform float uClock;  // 真实时间（颗粒、呼吸）
uniform float uP;      // 进度 0..1
uniform float uQ;      // 排队中 1 / 0
uniform float uStyle;  // 0 等高线 1 潜影 2 网点
uniform float uDpr;
uniform float uSeed;
uniform float uMax;    // 最大浓度（按主题与画法）
uniform vec3  uBg;
uniform vec3  uInk;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 grad(vec2 i) { float a = hash(i + uSeed) * 6.2831853; return vec2(cos(a), sin(a)); }
float gnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(grad(i), f);
  float b = dot(grad(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float c = dot(grad(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float d = dot(grad(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) { v += a * gnoise(p); p = r * p * 2.03 + 11.7; a *= 0.45; }
  return v;
}
// 扭曲场：q 本身也在流，形状像墨在水里慢慢舒展
float field(vec2 p, float t, float w) {
  vec2 q = vec2(fbm(p + vec2(0.0, t * 0.07)), fbm(p + vec2(5.2, 1.3) - vec2(t * 0.06, 0.0)));
  return fbm(p + w * q + vec2(t * 0.025, -t * 0.02));
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  float asp = uRes.x / uRes.y;
  // 进度很低时也留一点点形，排队时轻轻呼吸
  float e = max(uP, 0.045 + uQ * 0.025 * sin(uClock * 1.3));
  float warp = mix(1.05, 0.7, e);
  float scale = uStyle < 0.5 ? 1.15 : uStyle < 1.5 ? 1.5 : 1.7;

  // 网点：取所在网格中心的场值；其余：取像素处
  float cell = 8.0 * uDpr;
  mat2 R = mat2(0.9659, 0.2588, -0.2588, 0.9659);
  mat2 Ri = mat2(0.9659, -0.2588, 0.2588, 0.9659);
  vec2 gp = R * frag / cell;
  vec2 gi = floor(gp) + 0.5;
  vec2 sp = uStyle > 1.5 ? (Ri * gi) * cell : frag;
  vec2 uv = sp / uRes;
  float v = field((uv - 0.5) * vec2(asp, 1.0) * scale, uT, warp);

  float a = 0.0;
  if (uStyle < 0.5) {
    // 等高线：24 层统一细线，像丝绸的褶；每第 4 条略重、最先出现，其余随曝光补齐；线挤在一起的地方自动隐去
    float s = v * 24.0;
    float fw = fwidth(s);
    float d = abs(fract(s + 0.5) - 0.5) / max(fw, 1e-4);
    float major = 1.0 - step(0.5, mod(floor(s + 0.5), 4.0));
    float wpx = mix(0.42, 0.62, major) * uDpr;
    float line = 1.0 - smoothstep(wpx - 0.45, wpx + 0.75, d);
    float minorA = smoothstep(0.06, 0.7, e) * 0.62;
    float majorA = mix(0.35, 0.95, smoothstep(0.0, 0.45, e));
    a = line * mix(minorA, majorA, major) * (1.0 - smoothstep(0.3, 0.6, fw));
  } else if (uStyle < 1.5) {
    // 潜影：影调 + 胶片颗粒（颗粒每秒换 18 次）
    float tone = pow(smoothstep(-0.26, 0.32, v), 1.25);
    float grain = hash(floor(frag / uDpr) + floor(uClock * 18.0) * 7.31) - 0.5;
    a = clamp(tone * smoothstep(0.0, 1.0, e) + grain * 0.07 * (0.35 + e), 0.0, 1.0);
  } else {
    // 网点：像印刷品的影调——亮部留白纸、暗部网点渐大；半径 ∝ √浓度，最浓处相邻网点刚好相切
    float tone = pow(smoothstep(-0.1, 0.3, v), 1.35) * smoothstep(0.0, 0.9, e);
    float r = 0.5 * sqrt(tone);
    float d = length(gp - gi);
    float aa = 0.9 / cell;
    a = 1.0 - smoothstep(r - aa, r + aa, d);
  }

  // 中央数字后方留一片静区；四边柔和收边
  vec2 c = (frag / uRes - 0.5) * vec2(asp, 1.0);
  float quiet = mix(0.4, 1.0, smoothstep(0.08, 0.32, length(c * vec2(1.0, 1.55))));
  vec2 eu = frag / uRes;
  float edge = smoothstep(0.0, 0.07, min(min(eu.x, 1.0 - eu.x) * asp, min(eu.y, 1.0 - eu.y)));
  vec3 col = mix(uBg, uInk, clamp(a * uMax * quiet * edge, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

  // 每种画法在两个主题下的最大浓度（暗房：亮线在暗底；美术馆：墨线在白纸）
  const MAX = { darkroom: [0.62, 0.46, 0.5], gallery: [0.6, 0.3, 0.42] };
  // 墨色里掺多少上一张作品的环境光色（美术馆的潜影要偏棕褐，像老照片）
  const TINT = { darkroom: [0.26, 0.3, 0.26], gallery: [0.16, 0.5, 0.2] };

  const hexRGB = (h, fb) => {
    const m = String(h || '').trim().match(/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})/i);
    return m ? [1, 2, 3].map((i) => parseInt(m[i], 16) / 255) : fb;
  };
  const mix3 = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
  const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('[forming] shader:', gl.getShaderInfoLog(s)); return null; }
    return s;
  }

  function create(canvas, opts = {}) {
    let gl = null;
    try { gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'low-power' }); } catch (_) { gl = null; }
    if (!gl) return null;
    gl.getExtension('OES_standard_derivatives');
    const vs = compile(gl, gl.VERTEX_SHADER, VERT), fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('[forming] link:', gl.getProgramInfoLog(prog)); return null; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    ['uRes', 'uT', 'uClock', 'uP', 'uQ', 'uStyle', 'uDpr', 'uSeed', 'uMax', 'uBg', 'uInk'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });

    const style = STYLES[opts.style] != null ? opts.style : FORMING.style;
    gl.uniform1f(U.uStyle, STYLES[style]);
    gl.uniform1f(U.uSeed, opts.seed != null ? opts.seed : Math.floor(Math.random() * 997));

    // 颜色：从画布所在处读主题变量（CSS 变量会继承，实验页里不同主题的列也能各自取色）
    let colorAge = 1e9;
    const readColors = () => {
      const cs = getComputedStyle(canvas);
      const themeEl = canvas.closest('[data-theme]');
      const theme = themeEl && themeEl.dataset.theme === 'gallery' ? 'gallery' : 'darkroom';
      const bg = hexRGB(cs.getPropertyValue('--surface-2'), theme === 'gallery' ? [1, 1, 1] : [0.09, 0.09, 0.1]);
      const text = hexRGB(cs.getPropertyValue('--text'), theme === 'gallery' ? [0.1, 0.09, 0.08] : [0.93, 0.93, 0.94]);
      const art = ['--art-r', '--art-g', '--art-b'].map((n) => (Number(cs.getPropertyValue(n)) || 200) / 255);
      // 暗房：文字色略染环境光；美术馆：墨色略带暖
      const k = TINT[theme][STYLES[style]];
      const ink = theme === 'gallery' ? mix3(text, art.map((x) => x * 0.55), k) : mix3(text, art, k);
      gl.uniform3fv(U.uBg, bg);
      gl.uniform3fv(U.uInk, ink);
      gl.uniform1f(U.uMax, MAX[theme][STYLES[style]]);
      colorAge = 0;
    };

    let W = 0, H = 0, dpr = 1, fieldT = 0, clock = 0, dead = false;
    const api = {
      style,
      resize(w, h) {
        if (dead) return;
        dpr = Math.min(1.75, window.devicePixelRatio || 1);
        W = Math.max(1, Math.round(w * dpr)); H = Math.max(1, Math.round(h * dpr));
        if (canvas.width !== W) canvas.width = W;
        if (canvas.height !== H) canvas.height = H;
        gl.viewport(0, 0, W, H);
        gl.uniform2f(U.uRes, W, H);
        gl.uniform1f(U.uDpr, dpr);
        api.draw(api._p || 0, api._q || false, 0);
      },
      /** p 进度 0..1；queued 排队中；dt 距上一帧秒数 */
      draw(p, queued, dt) {
        if (dead || !W) return;
        api._p = p; api._q = queued;
        const slow = reduced() ? 0.2 : 1;
        // 越接近完成流得越慢；排队时也慢
        fieldT += dt * slow * (queued ? 0.45 : 1 - 0.55 * Math.min(1, p));
        clock += dt * slow;
        if (++colorAge > 30) readColors();
        gl.uniform1f(U.uT, fieldT);
        gl.uniform1f(U.uClock, clock);
        gl.uniform1f(U.uP, Math.max(0, Math.min(1, p)));
        gl.uniform1f(U.uQ, queued ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      destroy() {
        if (dead) return;
        dead = true;
        try { const ext = gl.getExtension('WEBGL_lose_context'); ext && ext.loseContext(); } catch (_) {}
      },
    };
    readColors();
    return api;
  }

  const FORMING = { STYLES: Object.keys(STYLES), style: 'halftone', create };
  window.FORMING = FORMING;
})();
