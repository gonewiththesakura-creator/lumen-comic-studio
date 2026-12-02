import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const corePath = path.join(__dirname, 'core.js');
const coreSource = fs.readFileSync(corePath, 'utf8');

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

function createMockFetch(routes) {
  const requests = [];
  const fn = async (url, opts = {}) => {
    const method = (opts.method || 'GET').toUpperCase();
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    requests.push({ url, method, body });
    const key = `${method} ${url}`;
    const handler = routes[key] || routes[url];
    if (!handler) {
      return { ok: false, status: 404, async json() { return { detail: `unmocked ${key}` }; } };
    }
    const res = typeof handler === 'function' ? handler({ url, method, body }) : handler;
    const status = res.status || 200;
    const ok = res.ok !== undefined ? res.ok : (status >= 200 && status < 300);
    const jsonData = res.json !== undefined ? res.json : res;
    return { ok, status, async json() { return JSON.parse(JSON.stringify(jsonData)); } };
  };
  return { fetch: fn, requests };
}

const storage = createMemoryStorage();
const mockRoutes = {};
const { fetch: mockFetch, requests } = createMockFetch(mockRoutes);

globalThis.localStorage = storage;
globalThis.sessionStorage = createMemoryStorage();
globalThis.location = { search: '' };
globalThis.fetch = mockFetch;

vm.runInThisContext(coreSource, { filename: 'static/studio/core.js' });
const CORE = globalThis.CORE;

let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    failures.push({ name, err });
    console.error(`FAIL: ${name}\n  ${err && err.stack ? err.stack : err}`);
  }
}

await test('CORE exports and LIB_META comic labels present', () => {
  assert.ok(CORE && CORE.LIVE === true);
  assert.equal(CORE.LIB_META.costume.label, '写实服装');
  assert.equal(CORE.LIB_META['costume-anime'].label, '动漫服装');
  assert.equal(CORE.LIB_META.anime.label, '二次元人设');
  for (const apiName of [
    'getMixerRefConflicts', 'assembleMixerPrompt', 'buildRandomSelections',
    'buildRefGuidance', 'enqueueCopies', 'planClearGallery', 'deleteGalleryFiles',
  ]) {
    assert.equal(typeof CORE[apiName], 'function', `Missing CORE.${apiName}`);
  }
});

await test('ensurePosePrefix enforces strict prefix without punctuation', () => {
  assert.equal(CORE.ensurePosePrefix('严格按照参考图姿势，国漫剑修站在竹林'), '严格按照参考图姿势 国漫剑修站在竹林');
  assert.equal(CORE.ensurePosePrefix('：赛博侦探雨夜站姿'), '严格按照参考图姿势 赛博侦探雨夜站姿');
});

await test('planClearGallery & deleteGalleryFiles preserve favorites', async () => {
  CORE.state.gallery = [
    { filename: 'fav1.png', favorite: true },
    { filename: 'tmp1.png', favorite: false },
    { filename: 'tmp2.png', favorite: false },
  ];
  const plan = CORE.planClearGallery();
  assert.deepEqual(plan.protectedItems.map((x) => x.filename), ['fav1.png']);
  assert.deepEqual(plan.deletable.map((x) => x.filename), ['tmp1.png', 'tmp2.png']);

  requests.length = 0;
  mockRoutes['POST /api/gallery/delete'] = ({ body }) => ({ ok: true, deleted: body.filenames.length, skipped_favorites: 0 });
  mockRoutes['GET /api/gallery'] = { items: [{ filename: 'fav1.png', favorite: true }] };
  const res = await CORE.deleteGalleryFiles(['fav1.png', 'tmp1.png', 'tmp2.png']);
  const post = requests.find((r) => r.method === 'POST' && r.url === '/api/gallery/delete');
  assert.deepEqual(post.body.filenames, ['tmp1.png', 'tmp2.png']);
  assert.equal(res.deleted, 2);
  assert.equal(res.protected, 1);
});

await test('comic mixer conflict avoidance, anchor text, and multi-ref guidance', async () => {
  const groups = [
    { key: 'role', title: '1. 角色人设与题材', items: [{ id: 'r1', label: '剑修', text: '国漫仙侠剑修主角设定。' }] },
    { key: 'face', title: '2. 脸型与神态表情', items: [{ id: 'f1', label: '清朗', text: '剑眉星目少年脸型。' }] },
    { key: 'skin', title: '3. 上色画风与笔触', items: [{ id: 'sk1', label: '赛璐璐', text: '日系赛璐璐平涂画风。' }] },
    { key: 'structure', title: '5. 服装廓形与设定', items: [{ id: 'st1', label: '披风', text: '改良武侠立领劲装。' }] },
    { key: 'material', title: '6. 材质与细节', items: [{ id: 'm1', label: '锦缎', text: '云纹暗花织锦。' }] },
    { key: 'coverage', title: '7. 叠穿层次', items: [{ id: 'c1', label: '广袖', text: '广袖垂坠剪裁。' }] },
    { key: 'pose_action', title: '11A. 动作表演与动态', items: [{ id: 'pa1', label: '拔剑', text: '**动作与仪态：** 拔剑蓄势。' }] },
    { key: 'scene_lighting', title: '11B. 镜头景别与场景', items: [{ id: 'sl1', label: '竹林', text: '**镜头与背景：** 竹林云海远景。' }] },
  ];
  mockRoutes['GET /api/mixer'] = () => ({ groups, saved_combos: [] });
  await CORE.loadMixer(true);

  const refs = [
    { id: 'rf_face', kind: 'asset', lib: 'portrait', isPose: false, value: 'face.png' },
    { id: 'rf_outfit', kind: 'asset', lib: 'costume-anime', isPose: false, value: 'outfit.png' },
    { id: 'rf_pose', kind: 'asset', lib: 'pose', isPose: true, value: 'pose.png' },
  ];
  const mix = await CORE.randomMix({ refs });
  assert.ok(mix.skippedGroups.includes('face'));
  assert.ok(mix.skippedGroups.includes('structure'));
  assert.ok(mix.skippedGroups.includes('pose_action'));
  assert.ok(!mix.skippedGroups.includes('scene_lighting'));
  assert.ok(mix.prompt.includes('**服装设定：**'));
  assert.ok(mix.prompt.includes('**上色画风与笔触：**'));
  assert.ok(mix.prompt.includes('人物五官、脸型轮廓与面部神态严格还原参考图中的人物面部特征。'));
  assert.ok(mix.prompt.includes('服装完全还原参考图的版型、配色与面料细节。'));
  assert.ok(mix.prompt.includes('竹林云海远景'));

  assert.equal(
    CORE.buildRefGuidance(refs),
    '[参考图分工：图1严格还原人物五官、脸型与面部特征；图2严格还原服装版型、配色与面料细节；图3严格还原姿势与动作结构]'
  );

  const demoCtx = vm.createContext({
    console, URLSearchParams,
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage(),
    location: { search: '?demo=1' },
    fetch: mockFetch,
    setTimeout: () => 0, clearTimeout: () => {},
    setInterval: () => 0, clearInterval: () => {},
  });
  vm.runInContext(coreSource, demoCtx, { filename: 'static/studio/core.js' });
  demoCtx.CORE.addAssetRef({ lib: 'portrait', title: 'FACE-01', thumb_url: '/f.png', full_url: '/f.png' });
  demoCtx.CORE.addAssetRef({ lib: 'costume', title: 'COS-001', thumb_url: '/c.png', full_url: '/c.png' });
  demoCtx.CORE.addAssetRef({ lib: 'pose', title: 'P-01', thumb_url: '/p.png', full_url: '/p.png' });
  const jobs = demoCtx.CORE.enqueueCopies('国漫剑修主角分镜', 2);
  assert.equal(jobs.length, 2);
  for (const j of jobs) {
    assert.equal(j.params.n, 1);
    assert.ok(j.prompt.startsWith(`${demoCtx.CORE.POSE_PREFIX} [参考图分工：`));
  }
});

if (failures.length) {
  console.error(`${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`${passed} passed`);
