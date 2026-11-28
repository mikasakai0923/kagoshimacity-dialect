#!/usr/bin/env node
/*
 * 開発用：ステージ（歩のまとまり。参加者ごとに、出すステージを決める）を、本物のブラウザで最初から最後まで確かめる自動テスト。
 * Google 側は tools/mock-gas.js（まねサーバー）を使います。本物の Google へは、決して送りません。
 *
 *   node tools/e2e-stages.js [gas/Code.gs] [--xlsx 取りこむExcel] [--shots フォルダ]
 *
 * 筋書き：13歩の調査が進んでいるところへ、ステージ「食べ歩き」（歩 14〜16）を「足す・直すだけ」で取りこみ、
 *   ・前からいる参加者の画面は、前と同じ（13歩）
 *   ・「食べ歩き」を配った参加者の画面には、その3歩だけが「1歩目〜3歩目」として出る
 * ことを確かめます。--xlsx を付けると、テスト用の小さな表のかわりに、そのファイル（歩 14〜16 のもの）を取りこみます。
 *
 * Playwright（Chromium）が必要です。
 */
const path = require('path');
const fs = require('fs');
const assert = require('assert');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/npm-tools/node_modules/playwright')); }
const { startStatic } = require('./serve');
const { createGasWorld, startServer } = require('./mock-gas');
const tinyXlsx = require('./tiny-xlsx');

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const shots = opt('--shots') ? path.resolve(opt('--shots')) : null;
const xlsxFile = opt('--xlsx') ? path.resolve(opt('--xlsx')) : null;
const skip = new Set(['--shots', '--xlsx'].map(n => args.indexOf(n)).filter(i => i >= 0).reduce((a, i) => a.concat([i, i + 1]), []));
const codeArg = args.find((a, i) => !skip.has(i));
const code = path.resolve(codeArg || path.join(__dirname, '..', 'gas', 'Code.gs'));
const SITE = 8771, API = 8772;
const root = path.resolve(__dirname, '..');
const site = `http://localhost:${SITE}`;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

let failed = 0, passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) {
    failed++;
    console.error('  NG  ' + name + '\n      ' + String(e && e.stack || e).split('\n').slice(0, 7).join('\n      '));
    if (shots && test.page) { try { fs.mkdirSync(shots, { recursive: true }); await test.page.screenshot({ path: path.join(shots, 'NG-' + failed + '.png'), fullPage: true }); } catch (e2) { /* 何もしない */ } }
  }
}

const ITEM_HEAD = ['歩', '順', '設問ID', '種別', '提示語・例文', '場面・意味・読み', '提案例文（語彙）', '文節の区切り', 'イラスト', '出す', '記述項目', '調査の狙い'];
const STAGE = '食べ歩き';
// 前からある調査：13歩（1歩に1問ずつ）
const BASE_ROWS = [], BASE_STEPS = [];
for (let n = 1; n <= 13; n++) {
  BASE_ROWS.push([n, 1, 'K' + String(n).padStart(2, '0'), '例文', n + 'ばんめの山が見える。', '', '', n + 'ばんめの｜山が｜見える', '', true, '', '']);
  BASE_STEPS.push([n, 'まち' + n, n === 1 ? 'station' : (n === 2 ? 'volcano' : '')]);
}
// 足すステージ：歩 14〜16（テスト用の小さな表）
const NEW_ROWS = [
  [14, 1, 'YON-01', '例文', 'おにぎりを食べる。', '', '', 'おにぎりを｜食べる', 'onigiri', true, '', ''],
  [14, 2, 'YON-03', '例文', '雨が降って、飴《あめ》が溶けた。', '補足質問：いまの言い方で、「雨」と「飴」の音の上がり下がりは同じですか？｜同じ｜ちがう｜わからない', '', '雨が｜降って｜飴《あめ》が｜溶けた', 'rain candy', true, '', ''],
  [15, 1, 'YON-07', '例文', 'ここに来い。', '子どもや年下の親しい人を呼ぶときの言い方です。', '', 'ここに｜来い', '', true, '', ''],
  [16, 1, 'YON-13', '例文', '水をかけて火を消した。', '', '', '水を｜かけて｜火を｜消した', 'water > fire', true, '', '']
];
const NEW_STEPS = [['歩', 'タイトル', 'アイコン', 'ステージ'], [14, 'つけあげの店', 'tsukeage', STAGE], [15, 'がねの店', 'gane', STAGE], [16, 'あくまきとお茶の店', 'akumaki', STAGE]];

(async () => {
  const quiet = console.log; console.log = () => {};
  const world = createGasWorld(code);
  world.call('setup');
  console.log = quiet;
  const token = world.call('ksMakeAdminToken_');
  const admin = (action, payload) => JSON.parse(world.call('ksAdminCall', token, action, JSON.stringify(payload || {})));
  const made = admin('importItems', { head: ITEM_HEAD, rows: BASE_ROWS, steps: BASE_STEPS, mode: 'replace', confirm: true });
  assert.strictEqual(made.ok, true, JSON.stringify(made));
  assert.strictEqual(admin('addParticipants', { count: 3 }).ok, true);
  const peopleRows = () => world.sheetRows('参加者');
  const pcol = name => peopleRows()[0].indexOf(name);
  const people = () => peopleRows().slice(1).filter(r => r[0]).map(r => ({ id: r[0], pw: r[1], stages: pcol('配るステージ') >= 0 ? (r[pcol('配るステージ')] || '') : '' }));
  const old = people();                               // 前からいる 3 人（配るステージは空欄＝基本）
  const boot = who => {
    const login = world.post({ action: 'login', id: who.id, password: who.pw });
    assert.strictEqual(login.ok, true, JSON.stringify(login));
    const b = world.post({ action: 'bootstrap', token: login.token });
    assert.strictEqual(b.ok, true, JSON.stringify(b));
    return b;
  };
  const answers = () => { const rows = world.sheetRows('回答'), head = rows[0]; return rows.slice(1).map(r => { const o = {}; head.forEach((k, i) => { o[k] = r[i]; }); return o; }); };
  const stepSheet = () => world.sheetRows('歩').slice(1).filter(r => r.some(v => v !== '' && v != null));

  world.webUser = world.OWNER;
  const apiServer = await startServer(world, API);
  const siteServer = await startStatic(root, SITE);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const errors = [], broken = [];
  const shot = async (page, name) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true }); } };

  /* ---------- 管理画面の道具 ---------- */
  const actx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  await actx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, route => { errors.push('外へ出ようとした: ' + route.request().url()); return route.abort(); });
  const ap = await actx.newPage();
  ap.on('pageerror', e => errors.push('管理画面 pageerror: ' + e.message));
  ap.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push('管理画面 console: ' + m.text()); });
  const go = async id => { await ap.locator('.nav [data-view="' + id + '"]').click(); await ap.waitForFunction(v => document.querySelector('.nav [aria-current="page"]').getAttribute('data-view') === v, id); };
  const toast = async re => {
    await ap.waitForFunction(src => { const t = document.querySelector('.toast'); return !!t && new RegExp(src).test(t.textContent); }, re.source, { timeout: 8000 });
    await ap.evaluate(() => { const t = document.querySelector('.toast'); if (t) t.parentNode.removeChild(t); });
  };
  const dialogGone = () => ap.waitForFunction(() => !document.querySelector('.dialog'), null, { timeout: 15000 });
  const reload = async () => { await ap.locator('#refresh').click(); await toast(/新しい内容にしました/); };
  const chipsOf = id => ap.locator('tr[data-pid="' + id + '"] .c-stage .chip').allInnerTexts();

  /* ---------- 参加者の画面の道具 ---------- */
  async function sitePage() {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'], locale: 'ja-JP' });
    const page = await ctx.newPage();
    await page.route('**/config.js*', async route => {
      const res = await route.fetch();
      const text = await res.text();
      let body = text.replace(/apiUrl:\s*"[^"]*"/, `apiUrl: "http://localhost:${API}/exec"`);
      if (body === text) throw new Error('config.js の apiUrl を、テスト用の保存先に書きかえられませんでした');
      body = body.replace('window.KS_CONFIG = {', 'window.KS_CONFIG = { tapGuardMs: 0,');
      await route.fulfill({ response: res, body });
    });
    await page.route('https://script.google.com/**', route => { errors.push('本物の保存先へ送ろうとした: ' + route.request().url()); return route.abort(); });
    page.on('pageerror', e => errors.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push('console: ' + m.text()); });
    page.on('response', r => { if (/\/images\//.test(r.url()) && r.status() >= 400) broken.push(r.url()); });
    test.page = page;
    return page;
  }
  async function record(page) {
    const rec = page.locator('.rec').first();
    await rec.locator('.rec__btn').click();
    await page.waitForFunction(() => document.querySelectorAll('.rec')[0].getAttribute('data-state') === 'recording', null, { timeout: 10000 });
    await page.waitForTimeout(700);
    await rec.locator('.rec__btn').click();
    await page.waitForFunction(() => document.querySelectorAll('.rec')[0].getAttribute('data-state') === 'done', null, { timeout: 10000 });
  }
  // ログインして、録音のれんしゅうをすませ、地図まで行く
  async function enter(page, who) {
    await page.goto(`${site}/#/login`);
    await page.waitForSelector('#login-id');
    await page.fill('#login-id', who.id);
    await page.fill('#login-pw', who.pw);
    await page.click('button[type=submit]');
    await page.waitForSelector('.board .tile--here');
    await page.click('.tile--here');
    await page.waitForSelector('.page--practice');
    await record(page);
    await page.getByRole('button', { name: '地図へすすむ' }).click();
    await page.waitForSelector('.board .tile--here');
  }
  // 地図にならんだ歩の名前（スタートとゴールをのぞく）
  const mapLabels = async page => (await page.locator('.tile-label').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()).filter(t => /歩目/.test(t));
  // いま立っている歩（.tile--here）を、最後の設問まで答える。その歩の設問のならびを返す
  async function walk(page, list) {
    await page.click('.tile--here');
    await page.click('.dialog .btn--primary');
    for (let k = 0; k < list.length; k++) {
      const plain = list[k].prompt.replace(/《[^》]*》/g, '').replace(/\s/g, '');
      await page.waitForFunction(p => {
        const el = document.querySelector('.page--step .q__prompt');
        if (!el) return false;
        const c = el.cloneNode(true);
        c.querySelectorAll('rt, rp').forEach(n => n.remove());
        return c.textContent.replace(/\s/g, '').replace(/^「|」$/g, '') === p;
      }, plain, { timeout: 10000 });
      const nSeg = await page.locator('.segs input').count();
      assert.strictEqual(nSeg, list[k].segments.length, list[k].id + ' の文節の数');
      for (let i = 0; i < nSeg; i++) await page.fill('#f-seg-' + i, 'てすと' + 'あいうえ'[i % 4]);
      await record(page);
      if (await page.locator('.card--follow').count()) await page.locator('.card--follow .choice__opt').nth(1).click();
      await page.getByRole('button', { name: k === list.length - 1 ? 'この歩をおえる' : 'つぎへ', exact: true }).click();
    }
    await page.waitForSelector('.page--review');
    await page.getByRole('button', { name: 'これでよい' }).click();
    await page.waitForSelector('.page--clear');
    await page.waitForFunction(() => /すべて送信されました/.test(document.querySelector('.page--clear').textContent), null, { timeout: 20000 });
  }

  /* ============================================================ */
  console.log('ステージを足す前（13歩の調査）');
  const before = JSON.stringify({ steps: boot(old[0]).steps, items: boot(old[0]).items });
  const pA = await sitePage();
  await test('参加者の画面：13歩がならぶ。1歩目を答えると、回答の「歩」は 1', async () => {
    await enter(pA, old[0]);
    const labels = await mapLabels(pA);
    assert.strictEqual(labels.length, 13, labels.join(' / '));
    assert.ok(/^1歩目 まち1/.test(labels[0]) && /^13歩目 まち13/.test(labels[12]), labels.join(' / '));
    await walk(pA, world.call('ksReadItems_').filter(i => i.step === 1));
    assert.strictEqual((await pA.locator('.clear__title').innerText()).replace(/\s+/g, ''), '1歩目クリア！');
    const mine = answers().filter(r => r['参加者ナンバー'] === old[0].id);
    assert.strictEqual(JSON.stringify(mine.map(r => [r['歩'], r['設問ID']])), JSON.stringify([[1, 'K01']]));
    await pA.getByRole('button', { name: '地図にもどる' }).click();
    await pA.waitForSelector('.page--map');
  });
  await ap.goto(`http://localhost:${API}/exec?admin=1`);
  await ap.waitForSelector('.tile');
  test.page = ap;
  await test('管理画面：ステージを使っていない調査では、「配るステージ」の欄も、歩のステージの札も出ない（これまでと同じ画面）', async () => {
    await go('people');
    await ap.waitForSelector('tr[data-pid]');
    assert.strictEqual(await ap.locator('th', { hasText: '配るステージ' }).count(), 0);
    assert.strictEqual(await ap.locator('.c-stage').count(), 0);
    await go('items');
    assert.strictEqual(await ap.locator('.stephead').count(), 13);
    assert.strictEqual(await ap.locator('.stephead .chip--stage').count(), 0);
    await go('home');
    assert.ok(!/／/.test(await ap.locator('.steprow__val').first().innerText()));
  });

  /* ============================================================ */
  console.log('ステージ「食べ歩き」を、表から足す');
  const buf = xlsxFile ? fs.readFileSync(xlsxFile) : tinyXlsx([{ name: '項目', rows: [ITEM_HEAD].concat(NEW_ROWS) }, { name: '歩', rows: NEW_STEPS }]);
  let added = [];
  await test('表から取りこむ（足す・直すだけ）：下見に、歩の名前とステージが出る。取りこむと「歩」シートにステージが入る', async () => {
    await go('items');
    await ap.locator('#item-import').click();
    await ap.waitForSelector('#import-file');
    await ap.setInputFiles('#import-file', { name: 'tabearuki.xlsx', mimeType: XLSX_MIME, buffer: buf });
    await ap.waitForFunction(() => /「tabearuki.xlsx」：\d+ 行/.test((document.getElementById('import-parsed') || {}).textContent || ''), null, { timeout: 10000 });
    assert.ok(/歩の表：3 行/.test(await ap.locator('#import-parsed').innerText()), await ap.locator('#import-parsed').innerText());
    await ap.locator('.mode', { hasText: '足す・直すだけ' }).locator('input').check();
    await ap.locator('#import-check').click();
    await ap.waitForSelector('#plan');
    const text = (await ap.locator('#plan').innerText()).replace(/\s+/g, ' ');
    const n = Number((/新しく足す (\d+) 件/.exec(text) || [])[1]);
    assert.ok(n >= 4 && /直す 0 件/.test(text) && /消す 0 件/.test(text), text.slice(0, 400));
    assert.ok(!/直さないと取りこめない/.test(text), text.slice(0, 400));
    assert.ok(text.indexOf('14歩目「つけあげの店」（ステージ：食べ歩き）') >= 0 && text.indexOf('16歩目「あくまきとお茶の店」（ステージ：食べ歩き）') >= 0, text.slice(0, 600));
    await shot(ap, 'stages-01-plan');
    await ap.locator('#import-apply').click();
    await ap.waitForFunction(() => document.querySelector('.head__title') && document.querySelector('.head__title').textContent === '項目' && !document.getElementById('import-file'), null, { timeout: 20000 });
    await toast(new RegExp(n + ' 件を取りこみました'));
    assert.strictEqual(JSON.stringify(world.sheetRows('歩')[0]), JSON.stringify(['歩', 'タイトル', 'アイコン', 'ステージ']));
    assert.strictEqual(JSON.stringify(stepSheet().filter(r => r[0] >= 14)), JSON.stringify(NEW_STEPS.slice(1)));
    assert.ok(stepSheet().filter(r => r[0] <= 13).every(r => !r[3]), '前からある歩に、ステージが入ってしまった');
    added = world.call('ksReadItems_').filter(i => i.step >= 14);
    assert.strictEqual(added.length, n);
    assert.strictEqual(world.call('ksReadItems_').filter(i => i.step <= 13).length, 13, '前からある設問が変わった');
  });
  await test('前からいる参加者に届く歩と設問は、取りこむ前と1文字も変わらない', async () => {
    for (const who of old) assert.strictEqual(JSON.stringify({ steps: boot(who).steps, items: boot(who).items }), before);
  });
  await test('項目の画面：歩の見出しに、ステージの札が出る', async () => {
    assert.strictEqual(await ap.locator('.stephead').count(), 16);
    const chips = await ap.locator('.stephead .chip--stage').allInnerTexts();
    assert.strictEqual(JSON.stringify(chips), JSON.stringify(Array(13).fill('基本').concat(Array(3).fill(STAGE))));
    await shot(ap, 'stages-02-items');
  });

  /* ============================================================ */
  console.log('参加者に、ステージを配る');
  let food = [];
  await test('参加者を追加：配るステージをえらべる（「基本」をはずして「食べ歩き」だけにする）。「参加者」シートに入る', async () => {
    await go('people');
    await ap.waitForSelector('tr[data-pid]');
    assert.strictEqual(await ap.locator('th', { hasText: '配るステージ' }).count(), 1);
    assert.strictEqual(JSON.stringify(await chipsOf(old[0].id)), JSON.stringify(['基本']));
    await ap.locator('#add-people').click();
    await ap.waitForSelector('.dialog #add-count');
    await ap.fill('#add-count', '2');
    await ap.locator('.dialog [data-stage-add="' + STAGE + '"]').click();
    await ap.locator('.dialog [data-stage-off="基本"]').click();
    assert.strictEqual(JSON.stringify(await ap.locator('.dialog .stagepick__list .chip').allInnerTexts()), JSON.stringify([STAGE]));
    await shot(ap, 'stages-03-add-dialog');
    await ap.locator('.dialog .btn--primary').click();
    await ap.waitForFunction(() => { const d = document.querySelector('.dialog'); return !d || !d.querySelector('#add-count'); }, null, { timeout: 15000 });
    food = people().filter(p => !old.some(o => o.id === p.id));
    assert.strictEqual(food.length, 2);
    assert.ok(food.every(p => p.stages === STAGE), JSON.stringify(food));
    assert.ok(old.every(o => people().find(p => p.id === o.id).stages === ''), '前からいる人の「配るステージ」が変わった');
    // 追加の結果（ナンバーとパスワード）の窓が出ていれば、閉じる
    if (await ap.locator('.dialog').count()) { await ap.keyboard.press('Escape'); await dialogGone(); }
    await ap.waitForSelector('tr[data-pid="' + food[0].id + '"]');
    assert.strictEqual(JSON.stringify(await chipsOf(food[0].id)), JSON.stringify([STAGE]));
  });
  await test('参加者の「配るステージ」を直す：前からいる人に「食べ歩き」を足すと、「基本、食べ歩き」になる。進み具合のマスは 16', async () => {
    const who = old[2];
    await ap.locator('tr[data-pid="' + who.id + '"] [data-fk="stage:' + who.id + '"]').click();
    await ap.waitForSelector('.dialog .stagepick');
    assert.strictEqual(JSON.stringify(await ap.locator('.dialog .stagepick__list .chip').allInnerTexts()), JSON.stringify(['基本']));
    await ap.locator('.dialog [data-stage-add="' + STAGE + '"]').click();
    await ap.locator('.dialog .btn--primary').click();
    await dialogGone();
    await toast(/配るステージを保存しました/);
    assert.strictEqual(people().find(p => p.id === who.id).stages, '基本、' + STAGE);
    await ap.waitForFunction(id => document.querySelectorAll('tr[data-pid="' + id + '"] .c-stage .chip').length === 2, who.id);
    assert.strictEqual(JSON.stringify(await chipsOf(who.id)), JSON.stringify(['基本', STAGE]));
    await reload();
    const cells = id => ap.locator('tr[data-pid="' + id + '"] .strip > *').count();
    assert.strictEqual(await cells(who.id), 16);
    assert.strictEqual(await cells(old[0].id), 13);
    assert.strictEqual(await cells(food[0].id), 3);
    await shot(ap, 'stages-04-people');
  });

  /* ============================================================ */
  console.log('参加者の画面');
  await test('前からいる参加者：読みこみ直しても、13歩のまま（食べ歩きの歩は出ない）。答えた1歩目も、そのまま', async () => {
    await pA.reload();
    await pA.waitForSelector('.board .tile');
    const labels = await mapLabels(pA);
    assert.strictEqual(labels.length, 13, labels.join(' / '));
    assert.ok(/^13歩目 まち13/.test(labels[12]) && !labels.some(t => /の店/.test(t)), labels.join(' / '));
    assert.strictEqual(await pA.locator('.board .tile--done').count(), 2, 'スタートと1歩目が、すんだ印になっているはず');
  });
  const pF = await sitePage();
  await test('「食べ歩き」を配った参加者：その3歩だけが、1歩目〜3歩目として出る。マスの絵も出る', async () => {
    await enter(pF, food[0]);
    const labels = await mapLabels(pF);
    assert.strictEqual(labels.length, 3, labels.join(' / '));
    assert.ok(/^1歩目 つけあげの店/.test(labels[0]) && /^2歩目 がねの店/.test(labels[1]) && /^3歩目 あくまきとお茶の店/.test(labels[2]), labels.join(' / '));
    const icons = await pF.evaluate(() => Array.from(document.querySelectorAll('.board .tile img')).map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 })));
    for (const name of ['tsukeage', 'gane', 'akumaki']) assert.ok(icons.some(i => i.src.indexOf('/' + name + '.svg') >= 0 && i.ok), name + ' の絵が出ていない: ' + JSON.stringify(icons));
    assert.strictEqual(await pF.locator('.board .tile--locked .tile__lock').count(), 2, '2歩目と3歩目は、まだ進めないはず');
    await shot(pF, 'stages-05-site-map');
  });
  await test('1歩目（つけあげの店）を答える：画面は「1歩目」、回答の「歩」は 14。おえると 2歩目へ進める', async () => {
    const list = added.filter(i => i.step === 14);
    await walk(pF, list);
    assert.strictEqual((await pF.locator('.clear__title').innerText()).replace(/\s+/g, ''), '1歩目クリア！');
    assert.ok(/つけあげの店まで歩きました/.test(await pF.locator('.page--clear').innerText()));
    await shot(pF, 'stages-06-site-clear');
    const mine = answers().filter(r => r['参加者ナンバー'] === food[0].id);
    assert.strictEqual(JSON.stringify(mine.map(r => [r['歩'], r['設問ID']])), JSON.stringify(list.map(i => [14, i.id])));
    assert.ok(mine.every(r => r['録音1']), '録音のない回答がある');
    await pF.getByRole('button', { name: '地図にもどる' }).click();
    await pF.waitForSelector('.page--map');
    assert.ok(/2歩目/.test(await pF.locator('.tile--here').getAttribute('aria-label')));
  });
  await test('のこりの2歩も答えると、ゴール（3歩で、すべておわり）', async () => {
    await walk(pF, added.filter(i => i.step === 15));
    assert.strictEqual((await pF.locator('.clear__title').innerText()).replace(/\s+/g, ''), '2歩目クリア！');
    await pF.getByRole('button', { name: '地図にもどる' }).click();
    await pF.waitForSelector('.page--map');
    await walk(pF, added.filter(i => i.step === 16));
    assert.strictEqual((await pF.locator('.clear__title').innerText()).replace(/\s+/g, ''), 'ゴール！');
    const mine = answers().filter(r => r['参加者ナンバー'] === food[0].id);
    assert.strictEqual(mine.length, added.length);
    assert.strictEqual(JSON.stringify(mine.map(r => r['設問ID']).sort()), JSON.stringify(added.map(i => i.id).sort()));
    await shot(pF, 'stages-07-site-goal');
  });
  const pC = await sitePage();
  await test('「基本、食べ歩き」を配った参加者：13歩のあとに、食べ歩きの3歩がつづく（14歩目〜16歩目）', async () => {
    await enter(pC, old[2]);
    const labels = await mapLabels(pC);
    assert.strictEqual(labels.length, 16, labels.join(' / '));
    assert.ok(/^13歩目 まち13/.test(labels[12]) && /^14歩目 つけあげの店/.test(labels[13]) && /^16歩目 あくまきとお茶の店/.test(labels[15]), labels.join(' / '));
  });

  /* ============================================================ */
  console.log('管理画面：進み具合と、歩のステージ');
  test.page = ap;
  await test('進み具合は、その人に配った設問の中で数える（食べ歩きの人は、ぜんぶ答えたのでゴール）', async () => {
    await reload();
    const row = ap.locator('tr[data-pid="' + food[0].id + '"]');
    assert.ok(/ゴール/.test(await row.locator('.c-prog').innerText()), await row.locator('.c-prog').innerText());
    assert.strictEqual(await row.locator('.c-prog .chip--ok').getAttribute('title'), added.length + '問すべてに答えました');
    assert.strictEqual(await ap.locator('tr[data-pid="' + old[0].id + '"] .progress__count').innerText(), '1/13問');
    assert.strictEqual(await ap.locator('tr[data-pid="' + old[2].id + '"] .progress__count').innerText(), '0/' + (13 + added.length) + '問');
    assert.strictEqual(await ap.locator('tr[data-pid="' + food[1].id + '"] .progress__count').innerText(), '0/' + added.length + '問');
    await go('home');
    const tiles = (await ap.locator('.tile').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
    assert.ok(tiles.some(t => /ゴールした人 1 人/.test(t) && /配った設問のすべて/.test(t)), tiles.join(' | '));
    const rows = (await ap.locator('.steprow__label').allInnerTexts()).map(t => t.replace(/\s+/g, ' '));
    assert.ok(/1歩目 まち1（基本）.*1人／1人/.test(rows[0]), rows[0]);
    assert.ok(/14歩目 つけあげの店（食べ歩き）.*1人／1人/.test(rows[13]), rows[13]);
    await shot(ap, 'stages-08-home');
  });
  await test('歩の「名前を直す」：名前だけ直しても、ステージは変わらない。ステージを変えるときは、確かめの文が出る', async () => {
    await go('items');
    await ap.locator('[data-fk="step:16"]').click();
    await ap.waitForSelector('.dialog #step-stage');
    assert.strictEqual(await ap.inputValue('#step-stage'), STAGE);
    await ap.fill('#step-title', 'あくまきの店');
    await ap.locator('.dialog .btn--primary').click();
    await dialogGone();
    await toast(/16歩目の名前を保存しました/);
    assert.strictEqual(JSON.stringify(stepSheet().find(r => r[0] === 16)), JSON.stringify([16, 'あくまきの店', 'akumaki', STAGE]));
    // 前からある歩（基本）は、ステージの欄が空欄。名前だけ直しても、空欄のまま
    await ap.locator('[data-fk="step:2"]').click();
    await ap.waitForSelector('.dialog #step-stage');
    assert.strictEqual(await ap.inputValue('#step-stage'), '');
    await ap.fill('#step-title', 'まち2ばん');
    await ap.locator('.dialog .btn--primary').click();
    await dialogGone();
    await toast(/2歩目の名前を保存しました/);
    assert.ok(!stepSheet().find(r => r[0] === 2)[3], '基本の歩に、ステージが入ってしまった');
    // ステージを変える：1回目は確かめの文が出るだけ。もう一度押すと保存
    await ap.locator('[data-fk="step:16"]').click();
    await ap.waitForSelector('.dialog #step-stage');
    await ap.fill('#step-stage', 'おためし');
    await ap.locator('.dialog .btn--primary').click();
    await ap.waitForFunction(() => /もう一度「保存する」を押してください/.test((document.querySelector('.dialog__error') || {}).textContent || ''));
    assert.strictEqual(stepSheet().find(r => r[0] === 16)[3], STAGE, '確かめる前に、書きこまれた');
    await ap.locator('.dialog .btn--primary').click();
    await dialogGone();
    await toast(/16歩目の名前を保存しました/);
    assert.strictEqual(stepSheet().find(r => r[0] === 16)[3], 'おためし');
    assert.strictEqual(boot(food[1]).steps.length, 2, '食べ歩きの人に届く歩が、2歩になるはず');
    // 元にもどす
    await ap.waitForFunction(() => Array.from(document.querySelectorAll('.stephead .chip--stage')).some(c => c.textContent === 'おためし'));
    await ap.locator('[data-fk="step:16"]').click();
    await ap.waitForSelector('.dialog #step-stage');
    await ap.fill('#step-stage', STAGE);
    await ap.locator('.dialog .btn--primary').click();
    await ap.locator('.dialog .btn--primary').click();
    await dialogGone();
    await toast(/16歩目の名前を保存しました/);
    assert.strictEqual(stepSheet().find(r => r[0] === 16)[3], STAGE);
    assert.strictEqual(boot(food[1]).steps.length, 3);
    // ステージの名前に使えない文字
    await ap.locator('[data-fk="step:16"]').click();
    await ap.waitForSelector('.dialog #step-stage');
    await ap.fill('#step-stage', '食べ歩き、その2');
    await ap.locator('.dialog .btn--primary').click();
    await ap.waitForFunction(() => /は使えません/.test((document.querySelector('.dialog__error') || {}).textContent || ''));
    await ap.keyboard.press('Escape');
    await dialogGone();
    assert.strictEqual(stepSheet().find(r => r[0] === 16)[3], STAGE);
  });

  await browser.close();
  apiServer.close();
  siteServer.close();
  if (broken.length) { failed++; console.error('  NG  絵が読みこめていること\n      ' + broken.join('\n      ')); }
  if (errors.length) { failed++; console.error('  NG  画面でエラーが出ていないこと\n      ' + errors.slice(0, 12).join('\n      ')); }
  else { passed++; console.log('  ok  画面でエラーが出ていないこと（外へも出ていない）'); }
  console.log(`\n${passed} 件のテストに合格` + (failed ? `、${failed} 件が失敗` : ''));
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
