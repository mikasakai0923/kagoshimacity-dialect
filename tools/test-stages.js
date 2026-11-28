#!/usr/bin/env node
/*
 * 開発用：ステージ（歩のまとまり。参加者ごとに、出すステージを決める）のテスト。
 *   node tools/test-stages.js [gas/Code.gs]
 *
 * 「歩」シートの「ステージ」の列と、「参加者」シートの「配るステージ」の列を使います。
 * どちらも空欄なら、これまでと同じ動き（全員に、すべての歩）になることも、ここで確かめます。
 */
const path = require('path');
const assert = require('assert');
const { createGasWorld } = require('./mock-gas');

const code = path.resolve(process.argv[2] || path.join(__dirname, '..', 'gas', 'Code.gs'));
let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.error('  NG  ' + name + '\n      ' + (e && e.stack || e)); process.exitCode = 1; }
}

let clock = Date.UTC(2026, 10, 28, 3, 0, 0);
const realNow = Date.now;
Date.now = () => clock;
const quiet = fn => { const log = console.log; console.log = () => {}; try { return fn(); } finally { console.log = log; } };

function world() {
  const w = createGasWorld(code);
  w.setNow(() => clock);
  quiet(() => w.call('setup'));
  const token = w.call('ksMakeAdminToken_');
  w.admin = (action, payload) => JSON.parse(w.call('ksAdminCall', token, action, JSON.stringify(payload || {})));
  w.people = () => w.sheetRows('参加者').slice(1).map(r => ({ id: r[0], pw: r[1] }));
  w.boot = who => {
    const login = w.post({ action: 'login', id: who.id, password: who.pw });
    assert.strictEqual(login.ok, true, JSON.stringify(login));
    const b = w.post({ action: 'bootstrap', token: login.token });
    assert.strictEqual(b.ok, true, JSON.stringify(b));
    b.token = login.token;
    return b;
  };
  w.cellOf = (sheet, keyCol, key, col) => {
    const rows = w.sheetRows(sheet), head = rows[0];
    const r = rows.find(x => x[head.indexOf(keyCol)] === key);
    const v = r ? r[head.indexOf(col)] : undefined;
    return v === undefined ? '' : v;
  };
  return w;
}

const ITEM_HEAD = ['歩', '順', '設問ID', '種別', '提示語・例文', '場面・意味・読み', '提案例文（語彙）', '文節の区切り', 'イラスト', '出す', '記述項目', '調査の狙い'];
const row = (step, order, id, prompt, segs) => [step, order, id, segs ? '例文' : '語彙', prompt, '', '', segs || '', '', true, '', ''];
// 食べ歩きステージ（歩 3・4）の表
const TABE_ROWS = [
  row(3, 1, 'YON-01', 'おにぎりを食べる。', 'おにぎりを｜食べる'),
  row(3, 2, 'YON-02', 'あざができた。', 'あざが｜できた'),
  row(4, 1, 'YON-03', 'ここに来い。', 'ここに｜来い')
];
const TABE_STEPS_HEAD = ['歩', 'タイトル', 'アイコン', 'ステージ'];
const TABE_STEPS = [[3, 'つけあげの店', 'tsukeage', '食べ歩き'], [4, 'がねの店', 'gane', '食べ歩き']];
const sub = (itemId, step, n) => ({ submissionId: 'stage-' + itemId + '-' + n + '-xxxxxxxx', itemId, step, type: '例文', prompt: 'x', status: '回答済', answer: 'こたえ', audio: [], clientTime: new Date(clock).toISOString() });

console.log('ステージを使わないとき（これまでと同じ動き）');
{
  const w = world();
  quiet(() => w.call('addParticipants', 2));
  const who = w.people();
  test('新しく作った表には、「ステージ」と「配るステージ」の列がある（中身は空）', () => {
    assert.deepStrictEqual(w.sheetRows('歩')[0], ['歩', 'タイトル', 'アイコン', 'ステージ']);
    assert.strictEqual(w.sheetRows('参加者')[0][6], '配るステージ');
    assert.ok(w.sheetRows('歩').slice(1).every(r => !r[3]));
  });
  test('参加者には、すべての歩と設問が、これまでと同じ順に届く（pos は 1 から）', () => {
    const b = w.boot(who[0]);
    assert.deepStrictEqual(b.steps.map(s => [s.no, s.pos, s.stage, s.count]), [[1, 1, '基本', 3], [2, 2, '基本', 2]]);
    assert.deepStrictEqual(b.items.map(i => i.id), ['S001', 'S002', 'S003', 'S004', 'S005']);
  });
  test('管理画面の全体のようす：ステージは「基本」だけ。進み具合は、全設問の中で数える', () => {
    const b = w.boot(who[0]);
    for (const id of ['S001', 'S002', 'S003']) assert.strictEqual(w.post({ action: 'save', token: b.token, submission: sub(id, 1, 1) }).saved, true);
    const o = w.admin('overview');
    assert.deepStrictEqual(o.stages, [{ name: '基本', steps: 2, items: 5, people: 2 }]);
    assert.strictEqual(o.stageDefault, '基本');
    assert.deepStrictEqual(o.steps.map(s => s.stage), ['基本', '基本']);
    const p = o.participants.find(x => x.id === who[0].id);
    assert.deepStrictEqual([p.answered, p.total, p.stages], [3, 5, ['基本']]);
    assert.deepStrictEqual(Array.from(o.stepCleared), [1, 0]);
    assert.deepStrictEqual(Array.from(o.stepPeople), [1, 1]);
    assert.deepStrictEqual(o.problems, []);
  });
  test('「歩」シートに「基本」と書いても、空欄と同じ', () => {
    w.ss.getSheetByName('歩').rows[1][3] = '基本';
    assert.deepStrictEqual(w.boot(who[1]).steps.map(s => s.no), [1, 2]);
    assert.deepStrictEqual(w.admin('overview').stages.map(s => s.name), ['基本']);
    w.ss.getSheetByName('歩').rows[1][3] = '';
  });
}

console.log('ステージを足して、参加者ごとに配る');
{
  const w = world();
  quiet(() => w.call('addParticipants', 3));
  const who = w.people();
  let b0;
  test('先に、基本の歩にいくつか答えておく', () => {
    b0 = w.boot(who[0]);
    for (const it of b0.items) assert.strictEqual(w.post({ action: 'save', token: b0.token, submission: sub(it.id, it.step, 1) }).saved, true);
  });
  test('下見：ステージつきの歩の表を「足す・直すだけ」で入れられる', () => {
    const r = w.admin('checkItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: TABE_STEPS, stepsHead: TABE_STEPS_HEAD, mode: 'merge' });
    assert.strictEqual(r.plan.ok, true, JSON.stringify(r.plan.errors));
    assert.strictEqual(r.plan.diff.added.length, 3);
    assert.deepStrictEqual(r.plan.steps.map(s => [s.no, s.title, s.stageName]), [[3, 'つけあげの店', '食べ歩き'], [4, 'がねの店', '食べ歩き']]);
    assert.ok(!r.plan.warnings.some(x => /すべてのステージ/.test(x)));
  });
  test('取りこむと、「歩」シートの「ステージ」に入る。基本の歩は、そのまま', () => {
    const r = w.admin('importItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: TABE_STEPS, stepsHead: TABE_STEPS_HEAD, mode: 'merge', confirm: true });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    const steps = w.sheetRows('歩').slice(1).map(x => [x[0], x[1], x[3] || '']);
    assert.deepStrictEqual(steps, [[1, '鹿児島中央駅', ''], [2, '桜島', ''], [3, 'つけあげの店', '食べ歩き'], [4, 'がねの店', '食べ歩き']]);
  });
  test('配るステージが空欄の参加者には、基本の歩だけが届く（今の調査は、何も変わらない）', () => {
    const b = w.boot(who[0]);
    assert.deepStrictEqual(b.steps.map(s => [s.no, s.pos]), [[1, 1], [2, 2]]);
    assert.deepStrictEqual(b.items.map(i => i.id), ['S001', 'S002', 'S003', 'S004', 'S005']);
    assert.strictEqual(Object.keys(b.progress).length, 5);
  });
  test('参加者に「食べ歩き」を配ると、その歩だけが、1歩目から数え直して届く', () => {
    const r = w.admin('setParticipant', { id: who[1].id, stages: ['食べ歩き'] });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.deepStrictEqual(r.participant.stages, ['食べ歩き']);
    assert.strictEqual(w.cellOf('参加者', '参加者ナンバー', who[1].id, '配るステージ'), '食べ歩き');
    const b = w.boot(who[1]);
    assert.deepStrictEqual(b.steps.map(s => [s.no, s.pos, s.title, s.icon, s.stage, s.count]), [[3, 1, 'つけあげの店', 'tsukeage', '食べ歩き', 2], [4, 2, 'がねの店', 'gane', '食べ歩き', 1]]);
    assert.deepStrictEqual(b.items.map(i => [i.id, i.step]), [['YON-01', 3], ['YON-02', 3], ['YON-03', 4]]);
  });
  test('回答の「歩」には、表の歩の番号（3・4）がそのまま入る', () => {
    const b = w.boot(who[1]);
    assert.strictEqual(w.post({ action: 'save', token: b.token, submission: sub('YON-01', 3, 1) }).saved, true);
    const rows = w.sheetRows('回答'), head = rows[0], last = rows[rows.length - 1];
    assert.deepStrictEqual([last[head.indexOf('参加者ナンバー')], last[head.indexOf('歩')], last[head.indexOf('設問ID')]], [who[1].id, 3, 'YON-01']);
  });
  test('2つ配ると、書いた順にならぶ（食べ歩き → 基本）', () => {
    assert.deepStrictEqual(w.admin('setParticipant', { id: who[2].id, stages: ['食べ歩き', '基本'] }).participant.stages, ['食べ歩き', '基本']);
    assert.strictEqual(w.cellOf('参加者', '参加者ナンバー', who[2].id, '配るステージ'), '食べ歩き、基本');
    const b = w.boot(who[2]);
    assert.deepStrictEqual(b.steps.map(s => [s.no, s.pos]), [[3, 1], [4, 2], [1, 3], [2, 4]]);
    assert.deepStrictEqual(b.items.map(i => i.id), ['YON-01', 'YON-02', 'YON-03', 'S001', 'S002', 'S003', 'S004', 'S005']);
    // 表に直接「基本／食べ歩き」と書いても読める（区切りは 、 , ｜ / ; と改行）
    const sh = w.ss.getSheetByName('参加者');
    sh.rows.find(x => x[0] === who[2].id)[6] = '基本／食べ歩き';
    assert.deepStrictEqual(w.boot(who[2]).steps.map(s => s.no), [1, 2, 3, 4]);
  });
  test('全体のようす：ステージごとの数と、その人に配った歩の中での進み具合', () => {
    const o = w.admin('overview');
    assert.deepStrictEqual(o.stages, [{ name: '基本', steps: 2, items: 5, people: 2 }, { name: '食べ歩き', steps: 2, items: 3, people: 2 }]);
    assert.deepStrictEqual(o.steps.map(s => [s.no, s.stage]), [[1, '基本'], [2, '基本'], [3, '食べ歩き'], [4, '食べ歩き']]);
    const by = id => o.participants.find(x => x.id === id);
    assert.deepStrictEqual([by(who[0].id).answered, by(who[0].id).total], [5, 5]);           // 基本を歩きおえた
    assert.deepStrictEqual([by(who[1].id).answered, by(who[1].id).total], [1, 3]);           // 食べ歩きの3問のうち1問
    assert.deepStrictEqual([by(who[2].id).answered, by(who[2].id).total], [0, 8]);
    assert.strictEqual(o.totals.finished, 1);
    // 歩ごと：その歩を配られて、回答をはじめた人の数（stepPeople）と、歩きおえた人の数（stepCleared）
    assert.deepStrictEqual(Array.from(o.stepPeople), [1, 1, 1, 1]);
    assert.deepStrictEqual(Array.from(o.stepCleared), [1, 1, 0, 0]);
    assert.deepStrictEqual(o.problems, []);
  });
  test('メニューの「進み具合を更新」も、その人に配った歩の中で数える', () => {
    assert.strictEqual(w.call('refreshProgress'), 3);
    const rows = w.sheetRows('進み具合').slice(1).map(r => [r[0], r[1], r[2]]);
    assert.deepStrictEqual(rows, [[who[0].id, 5, 5], [who[1].id, 1, 3], [who[2].id, 0, 8]]);
  });
  test('歩のステージを、管理画面で1つずつ直せる（送らなければ、ステージは変わらない）', () => {
    let r = w.admin('setStep', { no: 4, title: 'がねの店', icon: 'gane' });
    assert.deepStrictEqual(r.step, { no: 4, title: 'がねの店', icon: 'gane', stage: '食べ歩き' });
    r = w.admin('setStep', { no: 4, title: 'がねの店', icon: 'gane', stage: '' });
    assert.strictEqual(r.step.stage, '基本');
    assert.deepStrictEqual(w.boot(who[1]).steps.map(s => s.no), [3]);
    assert.deepStrictEqual(w.boot(who[0]).steps.map(s => s.no), [1, 2, 4]);
    r = w.admin('setStep', { no: 4, title: 'がねの店', icon: 'gane', stage: '食べ歩き' });
    assert.strictEqual(r.step.stage, '食べ歩き');
    assert.deepStrictEqual(w.boot(who[1]).steps.map(s => s.no), [3, 4]);
  });
  test('ステージの名前に使えない文字・長すぎる名前・多すぎる数は、ことわる', () => {
    assert.strictEqual(w.admin('setStep', { no: 4, title: 'x', icon: '', stage: 'A、B' }).error, 'invalid');
    assert.strictEqual(w.admin('setStep', { no: 4, title: 'x', icon: '', stage: '=1+1' }).error, 'invalid');
    assert.strictEqual(w.admin('setStep', { no: 4, title: 'x', icon: '', stage: 'あ'.repeat(31) }).error, 'invalid');
    assert.strictEqual(w.sheetRows('歩')[4][1], 'がねの店', 'ことわったのに、タイトルを書きかえた');
    assert.strictEqual(w.admin('setParticipant', { id: who[1].id, stages: ['='] }).error, 'invalid');
    const many = []; for (let i = 0; i < 13; i++) many.push('S' + i);
    assert.strictEqual(w.admin('setParticipant', { id: who[1].id, stages: many }).error, 'invalid');
    assert.strictEqual(w.cellOf('参加者', '参加者ナンバー', who[1].id, '配るステージ'), '食べ歩き');
  });
  test('「基本」だけにもどすと、欄は空になる', () => {
    assert.deepStrictEqual(w.admin('setParticipant', { id: who[2].id, stages: ['基本'] }).participant.stages, ['基本']);
    assert.strictEqual(w.cellOf('参加者', '参加者ナンバー', who[2].id, '配るステージ'), '');
    assert.deepStrictEqual(w.boot(who[2]).steps.map(s => s.no), [1, 2]);
  });
  test('参加者を足すときに、配るステージを決められる', () => {
    const r = w.admin('addParticipants', { count: 2, stages: ['食べ歩き'] });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.deepStrictEqual(r.stages, ['食べ歩き']);
    for (const a of r.added) {
      assert.strictEqual(w.cellOf('参加者', '参加者ナンバー', a.id, '配るステージ'), '食べ歩き');
      assert.deepStrictEqual(w.boot({ id: a.id, pw: a.password }).steps.map(s => s.no), [3, 4]);
    }
    const plain = w.admin('addParticipants', { count: 1 });
    assert.deepStrictEqual(plain.stages, ['基本']);
    assert.strictEqual(w.cellOf('参加者', '参加者ナンバー', plain.added[0].id, '配るステージ'), '');
  });
  test('歩のないステージを配ってあると、全体のようすで知らせる（その人には、何も出ない）', () => {
    const sh = w.ss.getSheetByName('参加者');
    sh.rows.find(x => x[0] === who[2].id)[6] = '食べあるき';
    const b = w.boot(who[2]);
    assert.deepStrictEqual([b.steps.length, b.items.length], [0, 0]);
    const o = w.admin('overview');
    assert.ok(o.problems.some(x => /ステージ「食べあるき」が、参加者 1 人に配られていますが/.test(x)), o.problems.join(' / '));
    assert.strictEqual(o.participants.find(x => x.id === who[2].id).total, 0);
    sh.rows.find(x => x[0] === who[2].id)[6] = '';
  });
}

console.log('取りこみで、ステージがまざらないようにする');
{
  const w = world();
  quiet(() => w.call('addParticipants', 1));
  const who = w.people();
  test('ほかのステージの歩と同じ番号を使った表は、「足す・直すだけ」ではことわり、使える番号を知らせる', () => {
    const rows = [row(1, 1, 'YON-01', 'おにぎりを食べる。', 'おにぎりを｜食べる')];
    const r = w.admin('checkItems', { head: ITEM_HEAD, rows, steps: [[1, 'つけあげの店', 'fish', '食べ歩き']], stepsHead: TABE_STEPS_HEAD, mode: 'merge' });
    assert.strictEqual(r.plan.ok, false);
    assert.ok(r.plan.errors.some(x => /歩 1 は、いまはステージ「基本」の歩で、この表にない設問が 3 件あります/.test(x) && /（3 から）/.test(x)), r.plan.errors.join(' / '));
    assert.strictEqual(w.admin('importItems', { head: ITEM_HEAD, rows, steps: [[1, 'つけあげの店', 'fish', '食べ歩き']], stepsHead: TABE_STEPS_HEAD, mode: 'merge', confirm: true }).error, 'invalid');
    assert.strictEqual(w.sheetRows('歩')[1][1], '鹿児島中央駅');
  });
  test('歩の表に「ステージ」の見出しがなければ、ステージは変えない（前からの表は、そのまま使える）', () => {
    assert.strictEqual(w.admin('importItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: TABE_STEPS, stepsHead: TABE_STEPS_HEAD, mode: 'merge', confirm: true }).ok, true);
    // 見出しなし（前の管理画面からの呼び出し）：タイトルだけが変わる
    let r = w.admin('importItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: [[3, 'さつまあげの店', 'fish']], mode: 'merge', confirm: true });
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.deepStrictEqual(w.sheetRows('歩')[3].slice(0, 4), [3, 'さつまあげの店', 'fish', '食べ歩き']);
    // 見出しあり・「ステージ」なし：同じ
    r = w.admin('importItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: [[3, 'つけあげの店', 'tsukeage']], stepsHead: ['歩', 'タイトル', 'アイコン'], mode: 'merge', confirm: true });
    assert.deepStrictEqual(w.sheetRows('歩')[3].slice(0, 4), [3, 'つけあげの店', 'tsukeage', '食べ歩き']);
    // 見出しの順がちがっても、名前で読む
    r = w.admin('checkItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: [['食べ歩き', 4, 'gane', 'がねのみせ']], stepsHead: ['ステージ', '歩', 'アイコン', 'タイトル'], mode: 'merge' });
    assert.deepStrictEqual(r.plan.steps.map(s => [s.no, s.title, s.icon, s.stageName]), [[4, 'がねのみせ', 'gane', '食べ歩き']]);
  });
  test('「ぜんぶ入れかえる」で、表にないステージの設問が出なくなるときは、下見で知らせる', () => {
    // 基本の歩（1・2）だけの表で入れかえると、食べ歩きの3問が消える
    const base = [row(1, 1, 'S001', '頭'), row(2, 1, 'S004', '雨が降っている。', '雨が｜降っている')];
    let r = w.admin('checkItems', { head: ITEM_HEAD, rows: base, mode: 'replace' });
    assert.strictEqual(r.plan.ok, true);
    assert.ok(r.plan.warnings.some(x => /この表にないステージ「食べ歩き」の設問 3 件/.test(x)), r.plan.warnings.join(' / '));
    // 食べ歩きだけの表で入れかえると、基本の5問が消える
    r = w.admin('checkItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: TABE_STEPS, stepsHead: TABE_STEPS_HEAD, mode: 'replace' });
    assert.ok(r.plan.warnings.some(x => /この表にないステージ「基本」の設問 5 件/.test(x)), r.plan.warnings.join(' / '));
    // 両方のステージがある表なら、知らせは出ない
    r = w.admin('checkItems', { head: ITEM_HEAD, rows: base.concat(TABE_ROWS), mode: 'replace' });
    assert.ok(!r.plan.warnings.some(x => /すべてのステージ/.test(x)), r.plan.warnings.join(' / '));
    // 「足す・直すだけ」では、出ない
    r = w.admin('checkItems', { head: ITEM_HEAD, rows: base, mode: 'merge' });
    assert.ok(!r.plan.warnings.some(x => /すべてのステージ/.test(x)));
  });
  test('歩の表のステージの名前がだめなときは、行を知らせてことわる', () => {
    const r = w.admin('checkItems', { head: ITEM_HEAD, rows: TABE_ROWS, steps: [[3, 'つけあげの店', 'fish', 'A,B']], stepsHead: TABE_STEPS_HEAD, mode: 'merge' });
    assert.strictEqual(r.plan.ok, false);
    assert.ok(r.plan.errors.some(x => /歩の表の 2 行目：ステージの名前には/.test(x)), r.plan.errors.join(' / '));
  });
  test('控えからもどすと、ステージも、もどる', () => {
    // 右はしの空のセルは、あってもなくても同じ（もどすと、行の長さがそろう）
    const shape = () => JSON.stringify(w.sheetRows('歩').map(r => { r = r.slice(); while (r.length && r[r.length - 1] === '') r.pop(); return r; }));
    const before = shape();
    const base = [row(1, 1, 'S001', '頭')];
    assert.strictEqual(w.admin('importItems', { head: ITEM_HEAD, rows: base, steps: [[1, 'ひとつだけ', 'head', 'べつ']], stepsHead: TABE_STEPS_HEAD, mode: 'replace', confirm: true }).ok, true);
    assert.strictEqual(w.sheetRows('歩')[1][3], 'べつ');
    const o = w.admin('overview');
    assert.ok(o.backups.length >= 1);
    clock += 61000;
    assert.strictEqual(w.admin('restoreItems', { stamp: o.backups[0] }).ok, true);
    assert.strictEqual(shape(), before);
    assert.deepStrictEqual(w.boot(who[0]).steps.map(s => s.no), [1, 2]);
  });
}

console.log('前の版で作った表（「ステージ」「配るステージ」の列がまだない）');
{
  const w = world();
  quiet(() => w.call('addParticipants', 2));
  // 前の版の形にもどす：見出しと列を取りのぞく
  const steps = w.ss.getSheetByName('歩'), ps = w.ss.getSheetByName('参加者');
  steps.rows.forEach(r => { r.length = Math.min(r.length, 3); });
  ps.rows.forEach(r => { r.length = Math.min(r.length, 6); });
  const who = w.people();
  test('列がなくても、これまでどおり動く（全員に、すべての歩）', () => {
    assert.deepStrictEqual(w.sheetRows('歩')[0], ['歩', 'タイトル', 'アイコン']);
    assert.deepStrictEqual(w.boot(who[0]).steps.map(s => [s.no, s.pos, s.stage]), [[1, 1, '基本'], [2, 2, '基本']]);
    const o = w.admin('overview');
    assert.deepStrictEqual(o.problems, []);
    assert.deepStrictEqual(o.stages.map(s => s.name), ['基本']);
    assert.deepStrictEqual(o.participants.map(p => p.stages), [['基本'], ['基本']]);
    assert.strictEqual(w.call('refreshProgress'), 2);
  });
  test('調査者が「歩」シートの4列目・「参加者」シートの7列目に足した、べつの見出しの列は、ステージとして読まない', () => {
    steps.rows[0][3] = '場所のメモ'; steps.rows[1][3] = '駅の東口'; steps.rows[2][3] = 'フェリーのりば';
    ps.rows[0][6] = '地区'; ps.rows[1][6] = '谷山'; ps.rows[2][6] = '頴娃';
    assert.deepStrictEqual(w.boot(who[1]).steps.map(s => [s.no, s.stage]), [[1, '基本'], [2, '基本']]);
    const o = w.admin('overview');
    assert.deepStrictEqual(o.stages.map(s => s.name), ['基本']);
    assert.deepStrictEqual(o.participants.map(p => p.stages), [['基本'], ['基本']]);
    assert.deepStrictEqual(o.problems, []);
  });
  test('管理画面でステージを書くと、列が右はしに足される（調査者の列は、そのまま）', () => {
    assert.strictEqual(w.admin('setStep', { no: 2, title: '桜島', icon: 'volcano', stage: '島' }).step.stage, '島');
    assert.deepStrictEqual(w.sheetRows('歩')[0], ['歩', 'タイトル', 'アイコン', '場所のメモ', 'ステージ']);
    assert.deepStrictEqual(w.sheetRows('歩')[2].slice(0, 5), [2, '桜島', 'volcano', 'フェリーのりば', '島']);
    assert.strictEqual(w.admin('setParticipant', { id: who[1].id, stages: ['島'] }).ok, true);
    assert.deepStrictEqual(w.sheetRows('参加者')[0].slice(6), ['地区', '配るステージ']);
    assert.deepStrictEqual(w.sheetRows('参加者')[2].slice(6, 8), ['頴娃', '島']);
    assert.deepStrictEqual(w.boot(who[1]).steps.map(s => [s.no, s.pos]), [[2, 1]]);
    assert.deepStrictEqual(w.boot(who[0]).steps.map(s => [s.no, s.pos]), [[1, 1]]);
  });
  test('初期設定をやり直すと、足りない列だけが足される（あるデータは変わらない）', () => {
    const w2 = world();
    quiet(() => w2.call('addParticipants', 1));
    w2.ss.getSheetByName('歩').rows.forEach(r => { r.length = Math.min(r.length, 3); });
    w2.ss.getSheetByName('参加者').rows.forEach(r => { r.length = Math.min(r.length, 6); });
    const before = JSON.stringify([w2.sheetRows('歩').map(r => r.slice(0, 3)), w2.sheetRows('参加者').map(r => r.slice(0, 6))]);
    const msg = quiet(() => w2.call('setup'));
    assert.ok(/「歩」シートの列「ステージ」/.test(msg) && /「参加者」シートの列「配るステージ」/.test(msg), msg);
    assert.strictEqual(w2.sheetRows('歩')[0][3], 'ステージ'); assert.strictEqual(w2.sheetRows('参加者')[0][6], '配るステージ');
    assert.strictEqual(JSON.stringify([w2.sheetRows('歩').map(r => r.slice(0, 3)), w2.sheetRows('参加者').map(r => r.slice(0, 6))]), before);
    assert.ok(/すでに設定ずみ/.test(quiet(() => w2.call('setup'))));
  });
}

Date.now = realNow;
console.log(`\n${passed} 件のテストに合格` + (process.exitCode ? '（失敗あり）' : ''));
