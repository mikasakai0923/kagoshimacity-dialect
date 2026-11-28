/* かごしま ことばさんぽ — 画面 */
(function () {
  'use strict';
  var KS = window.KS = window.KS || {};
  var h = KS.h;
  var cfg = window.KS_CONFIG || {};
  var S = KS.screens = {};

  /* ============================================================
   * 共通の部品
   * ============================================================ */

  function siteName() { return String((KS.look && KS.look.siteName) || cfg.siteName || 'かごしま ことばさんぽ'); }
  function look() { return KS.look || {}; }

  function titleLines(cls) {
    var parts = siteName().split(/[\s　]+/).filter(Boolean);
    var el = h('h1', { class: cls });
    parts.forEach(function (p) { el.appendChild(h('span', { class: cls + '-line', text: p })); });
    return el;
  }

  // 案内役のふきだし
  function say(pose, content, small) {
    return h('div', { class: 'say' + (small ? ' say--small' : '') },
      h('div', { class: 'say__who', svg: KS.art.mascot(pose) }),
      h('div', { class: 'say__bubble' }, content));
  }

  function iconButton(svg, label, onclick, cls) {
    return h('button', { type: 'button', class: 'iconbtn ' + (cls || ''), 'aria-label': label, title: label, onclick: onclick, svg: svg });
  }

  function demoBanner() {
    if (!KS.api.demo) return null;
    return h('p', { class: 'demo-banner' }, h('strong', { text: 'お試しモード' }), '　回答や録音は、どこにも送られません。');
  }

  // イラスト。「イラスト」欄の書き方： tree / boy rock dash / me > town / atama.png / https://…/x.png
  function scene(spec) {
    var text = String(spec || '').trim();
    if (!text) return null;
    var wrap = h('div', { class: 'scene', 'aria-hidden': 'true' });
    var total = 0, failed = 0;
    // 絵が1つも出せなかったら、絵の枠ごと消す
    function watch(img) {
      total++;
      img.addEventListener('error', function () {
        img.style.display = 'none';
        failed++;
        if (failed >= total && wrap.parentNode) wrap.parentNode.style.display = 'none';
      });
    }
    // 「https://…」で始まる画像のアドレスが1つだけ書いてある場合（アドレスの中の「/」を区切りとまちがえないよう、先に確かめる）
    if (/^https:\/\/[^\s"'<>]+$/i.test(text)) {
      var photo = h('img', { class: 'scene__img scene__img--photo', src: text, alt: '', decoding: 'async', referrerpolicy: 'no-referrer' });
      watch(photo);
      wrap.appendChild(h('div', { class: 'scene__group' }, photo));
      return wrap;
    }
    text.split('/').forEach(function (g) {
      var toks = g.trim().split(/\s+/).filter(Boolean);
      if (!toks.length) return;
      var group = h('div', { class: 'scene__group' });
      toks.forEach(function (tok) {
        if (tok === '>') { group.appendChild(h('span', { class: 'scene__arrow', svg: KS.icons.arrow })); return; }
        var m = /^(.+?)(?:\*(\d+(?:\.\d+)?))?$/.exec(tok);
        var name = m[1], scale = m[2] ? Math.max(0.4, Math.min(1.6, parseFloat(m[2]))) : 1;
        var src = null, isPhoto = false;
        if (/^[A-Za-z0-9_-]+$/.test(name)) src = 'images/icons/' + name + '.svg';
        else if (/^[A-Za-z0-9_\-][A-Za-z0-9_\-.]*\.(png|jpe?g|gif|webp|svg)$/i.test(name)) { src = 'images/' + name; isPhoto = true; }
        if (!src) return;
        var img = h('img', { class: 'scene__img' + (isPhoto ? ' scene__img--photo' : ''), src: src, alt: '', decoding: 'async' });
        if (scale !== 1) img.style.setProperty('--scale', String(scale));
        watch(img);
        group.appendChild(img);
      });
      if (group.childNodes.length) wrap.appendChild(group);
    });
    return total ? wrap : null;
  }

  // 送信の状態（うしろで送っている回答の数）
  function syncPill() {
    var el = h('button', { type: 'button', class: 'pill', onclick: function () { explainSync(); } });
    function draw(st) {
      st = st || KS.sync.status();
      var icon, text, cls = 'pill';
      if (KS.api.demo) { icon = KS.icons.cloudOff; text = 'お試しモード'; cls += ' pill--demo'; }
      else if (st.pending === 0 && st.failed === 0) { icon = KS.icons.cloudOk; text = '送信ずみ'; cls += ' pill--ok'; }
      else if (st.pending > 0 && st.state === 'sending') { icon = KS.icons.cloudUp; text = '送信中 ' + st.pending + '件'; cls += ' pill--busy'; }
      else { icon = KS.icons.cloudOff; text = '未送信 ' + (st.pending + st.failed) + '件'; cls += ' pill--wait'; }
      el.className = cls;
      el.innerHTML = '';
      KS.append(el, [h('span', { class: 'pill__icon', svg: icon }), h('span', { text: text })]);
    }
    var off = KS.bus.on('sync', draw);
    draw();
    return { el: el, destroy: off };
  }

  // まだ送られていない回答についての説明（地図・クリアの画面で使う）。icon / title / text / retry を返す。何もなければ null
  function unsentInfo(st) {
    st = st || KS.sync.status();
    if (KS.api.demo) return null;
    var n = st.pending + st.failed;
    if (n === 0) return null;
    if (st.volatile > 0) {
      return { kind: 'bad', icon: KS.icons.warn, retry: st.state !== 'sending',
        title: 'この端末に保存できていない回答が ' + st.volatile + '件 あります',
        text: '送信が終わるまで、このページを閉じたり、読みこみ直したりしないでください。電波のよい場所でお待ちください。' };
    }
    if (st.pending > 0 && st.state === 'sending') {
      return { kind: 'busy', icon: KS.icons.cloudUp, retry: false,
        title: '回答を送信しています（あと ' + st.pending + '件）',
        text: 'まだ、このページを閉じないでください。' };
    }
    if (st.pending > 0) {
      return { kind: 'wait', icon: KS.icons.cloudOff, retry: true,
        title: 'まだ送られていない回答が ' + n + '件 あります',
        text: '回答はこの端末に残っています。電波のよい場所で、このページを開いたままお待ちください。自動で送り直します。' };
    }
    return { kind: 'wait', icon: KS.icons.cloudOff, retry: true,
      title: '送れなかった回答が ' + st.failed + '件 あります',
      text: '「いま送り直す」を押してください。それでも送れないときは、調査の担当者にお知らせください。' };
  }

  function explainSync() {
    var st = KS.sync.status();
    if (KS.api.demo) {
      return KS.dialog({ title: 'お試しモード', body: 'いまは見本として動いています。回答や録音は、どこにも送られません。', actions: [{ label: 'とじる', value: 1, kind: 'primary' }] });
    }
    var info = unsentInfo(st);
    if (!info) {
      return KS.dialog({ title: '送信ずみ', body: 'これまでの回答と録音は、すべて送信されています。', actions: [{ label: 'とじる', value: 1, kind: 'primary' }] });
    }
    var body = h('div', {},
      h('p', { class: 'dialog__text', text: info.title + '。' }),
      h('p', { class: 'dialog__text', text: info.text }),
      st.message ? h('p', { class: 'dialog__text dialog__text--sub', text: '（' + st.message + '）' }) : null);
    return KS.dialog({ title: '送信の状態', body: body, actions: [{ label: 'とじる', value: 0 }, { label: 'いま送り直す', value: 1, kind: 'primary' }] })
      .then(function (v) { if (v === 1) KS.sync.retryFailed(); });
  }

  function isApple() {
    var ua = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  }

  /* ============================================================
   * 紹介ページ
   * ============================================================ */
  S.intro = function () {
    var loggedIn = !!KS.state.session;
    function paras(list) { return (list || []).map(function (t) { return h('p', { text: t }); }); }
    var el = h('main', { class: 'intro' },
      h('section', { class: 'hero' },
        h('div', { class: 'hero__art', svg: KS.art.hero() }),
        titleLines('hero__title'),
        h('p', { class: 'hero__lead', text: look().lead || '' }),
        h('button', {
          type: 'button', class: 'btn btn--primary btn--big',
          onclick: function () { KS.app.go(loggedIn ? '#/map' : '#/login'); }
        }, loggedIn ? 'つづきから歩く' : 'ログインしてはじめる'),
        demoBanner(),
        // 設定の書きまちがいに、調査者がすぐ気づけるようにする
        KS.api.badUrl ? h('p', { class: 'notice notice--bad', role: 'alert' },
          '【設定の確認】config.js の apiUrl の形が正しくないため、お試しモードで動いています。「https://script.google.com/macros/s/…/exec」の形で書いてください。') : null
      ),
      h('section', { class: 'info' },
        h('h2', { text: 'どんな調査？' }), paras(look().about)),
      h('section', { class: 'info' },
        h('h2', { text: 'すすめかた' }),
        h('ol', { class: 'howto' },
          h('li', {}, h('span', { class: 'howto__n', text: '1' }), h('span', { text: '参加者ナンバーとパスワードでログインします。' })),
          h('li', {}, h('span', { class: 'howto__n', text: '2' }), h('span', { text: 'すごろくの道を、1歩ずつ進みます。1歩は10問くらいです。' })),
          h('li', {}, h('span', { class: 'howto__n', text: '3' }), h('span', { text: '1問ごとに、ひらがなで書いて、声を録音します。' })),
          h('li', {}, h('span', { class: 'howto__n', text: '4' }), h('span', { text: 'とちゅうでやめても、つづきから始められます。' })))),
      h('section', { class: 'info' },
        h('h2', { text: '用意するもの' }),
        h('ul', { class: 'bullets' },
          h('li', { text: 'スマートフォン（またはマイクのついたパソコン）' }),
          h('li', { text: 'できるだけ静かな場所' }),
          h('li', { text: '登録のときにお伝えした、参加者ナンバーとパスワード' })),
        h('p', { class: 'info__note', text: 'イヤホンやヘッドセットは、はずしてお使いください。LINE などのアプリの中で開くと録音できないことがあります。そのときは、Safari や Chrome で開き直してください。' })),
      h('section', { class: 'info' },
        h('h2', { text: '回答と声のあつかい' }), paras(look().dataPolicy)),
      h('section', { class: 'info' },
        h('h2', { text: 'お問い合わせ' }),
        h('p', { text: look().organizer ? '実施：' + look().organizer : '実施者：（準備中）' }),
        h('p', { text: look().contact ? '連絡先：' + look().contact : '連絡先：（準備中）' })),
      h('footer', { class: 'credits' },
        h('p', { text: 'イラストの一部：Twemoji（CC BY 4.0）／文字：Zen Maru Gothic・Mochiy Pop One（SIL OFL 1.1）' }),
        h('p', { text: 'バージョン ' + KS.VERSION }))
    );
    return { el: el, title: siteName() };
  };

  /* ============================================================
   * ログイン
   * ============================================================ */
  S.login = function (opt) {
    opt = opt || {};
    // 参加者ナンバーは英数字なので、英字のキーボードが出るようにする（inputmode）
    var idInput = h('input', {
      class: 'field__input', id: 'login-id', type: 'text', name: 'username', autocomplete: 'username', inputmode: 'email',
      autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'next', maxlength: '40'
    });
    var pwInput = h('input', {
      class: 'field__input', id: 'login-pw', type: 'password', name: 'password', autocomplete: 'current-password',
      autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', maxlength: '80'
    });
    var showBtn = h('button', { type: 'button', class: 'field__toggle', 'aria-pressed': 'false', onclick: function () {
      var show = pwInput.type === 'password';
      pwInput.type = show ? 'text' : 'password';
      showBtn.textContent = show ? 'かくす' : '表示';
      showBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    } }, '表示');
    var errEl = h('p', { class: 'form-error', role: 'alert' });
    var submitBtn = h('button', { type: 'submit', class: 'btn btn--primary btn--big' }, 'ログイン');
    var busy = false;

    var last = KS.store.get('lastId' + ((KS.api && KS.api.suffix) || ''), '');
    if (last) idInput.value = last;
    if (opt.message) errEl.textContent = opt.message;

    // ナンバーの欄で Enter（「次へ」）を押したら、パスワードの欄へ移る
    idInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229 && !pwInput.value) { e.preventDefault(); pwInput.focus(); }
    });

    function onSubmit(e) {
      e.preventDefault();
      if (busy) return;
      var id = KS.normId(idInput.value), pw = KS.norm(pwInput.value);
      if (!id) { errEl.textContent = '参加者ナンバーを入れてください。'; idInput.focus(); return; }
      if (!pw) { errEl.textContent = 'パスワードを入れてください。'; pwInput.focus(); return; }
      busy = true; errEl.textContent = '';
      submitBtn.disabled = true; submitBtn.textContent = 'たしかめています…';
      KS.app.login(id, pw).then(function () {
        KS.app.replace('#/map');
      }, function (err) {
        busy = false;
        submitBtn.disabled = false; submitBtn.textContent = 'ログイン';
        errEl.textContent = (err && err.message) || 'ログインできませんでした。もう一度お試しください。';
        if (err && err.code === 'bad_credentials') { pwInput.value = ''; pwInput.focus(); }
      });
    }

    var el = h('main', { class: 'page page--login' },
      h('div', { class: 'topbar' },
        iconButton(KS.icons.back, '紹介ページにもどる', function () { KS.app.replace('#/'); }),
        h('span', { class: 'topbar__title', text: siteName() }), h('span', { class: 'topbar__spacer' })),
      say('wave', h('p', { text: '登録のときにお伝えした、参加者ナンバーとパスワードを入れてください。' })),
      h('form', { class: 'card form', onsubmit: onSubmit, novalidate: true },
        h('div', { class: 'field' },
          h('label', { class: 'field__label', for: 'login-id', text: '参加者ナンバー' }), idInput),
        h('div', { class: 'field' },
          h('label', { class: 'field__label', for: 'login-pw', text: 'パスワード' }),
          h('div', { class: 'field__row' }, pwInput, showBtn)),
        errEl,
        submitBtn),
      KS.api.demo
        ? h('p', { class: 'demo-banner' }, h('strong', { text: 'お試しモード' }), '　好きな文字（たとえば「K001」と「0000」）を入れるとログインできます。')
        : h('p', { class: 'hint', text: 'ナンバーやパスワードがわからないときは、調査の担当者におたずねください。' })
    );
    return { el: el, title: 'ログイン', focus: last ? pwInput : idInput };
  };

  /* ============================================================
   * すごろくの地図
   * ============================================================ */
  S.map = function () {
    var app = KS.app, state = KS.state;
    var pill = syncPill();
    var offs = [];
    var boardWrap = h('div', { class: 'board' });
    var headWrap = h('div', {});
    var warnWrap = h('div', {});
    var resizeTimer = null;

    function header() {
      var steps = app.steps();
      var doneSteps = steps.filter(function (s) { return app.stepInfo(s.no).complete; }).length;
      var remain = app.remainingCount();
      var allDone = steps.length > 0 && doneSteps === steps.length;
      headWrap.innerHTML = '';
      headWrap.appendChild(h('section', { class: 'journey' },
        h('div', { class: 'journey__art', svg: KS.art.journey(doneSteps, steps.length || 1, false) }),
        h('p', { class: 'journey__main' },
          allDone ? 'さいごまで歩きました' : [String(steps.length), '歩のうち ', h('strong', { text: String(doneSteps) }), '歩 あるきました']),
        h('p', { class: 'journey__sub', text: allDone ? 'ご協力ありがとうございました。' : 'のこり ' + remain + '問' })
      ));
    }

    function warn() {
      warnWrap.innerHTML = '';
      var notice = state.survey && state.survey.settings && state.survey.settings.notice;
      if (notice) warnWrap.appendChild(h('p', { class: 'notice', text: notice }));
      // まだ送られていない回答があるとき（いま送っている最中なら、右上の表示だけにする）
      var info = unsentInfo();
      if (info && info.kind !== 'busy') {
        warnWrap.appendChild(h('button', { type: 'button', class: 'notice notice--' + (info.kind === 'bad' ? 'bad' : 'warn'), onclick: explainSync },
          h('span', { class: 'notice__icon', svg: info.icon }),
          h('span', {}, h('strong', { text: info.title + '。' }), info.text)));
      }
    }

    function board() {
      var steps = app.steps();
      var nodes = [{ kind: 'start' }];
      steps.forEach(function (s) { nodes.push({ kind: 'step', step: s, info: app.stepInfo(s.no) }); });
      nodes.push({ kind: 'goal' });

      var W = Math.max(280, Math.min(boardWrap.clientWidth || 360, 520));
      var T = W < 360 ? 78 : 88;                 // マスの大きさ
      var RH = 138;                              // マスどうしの縦の間かく
      var top = 100;
      var amp = Math.min(W * 0.27, 124);
      var cx = W / 2;
      var current = app.currentNode();           // 'start' | 歩の番号 | 'goal'
      var pts = nodes.map(function (n, i) {
        var off = n.kind === 'goal' ? 0 : (n.kind === 'start' ? -amp * 0.55 : Math.sin((i - 1) * 1.15 + 0.5) * amp);
        return { x: cx + off, y: top + i * RH };
      });
      var H = top + (nodes.length - 1) * RH + 96;

      boardWrap.innerHTML = '';
      boardWrap.style.height = H + 'px';

      // 道
      function seg(a, b) { var my = (a.y + b.y) / 2; return 'M' + a.x + ' ' + a.y + 'C' + a.x + ' ' + my + ' ' + b.x + ' ' + my + ' ' + b.x + ' ' + b.y; }
      var road = '', walked = '';
      for (var i = 0; i < pts.length - 1; i++) {
        road += seg(pts[i], pts[i + 1]);
        var from = nodes[i], doneFrom = from.kind === 'start' ? state.practiceDone : (from.kind === 'step' && from.info.complete);
        if (doneFrom) walked += seg(pts[i], pts[i + 1]);
      }
      // 海（ゴールの手前）
      var seaY = pts[pts.length - 1].y - RH * 0.5;
      boardWrap.appendChild(h('div', {
        class: 'board__road', 'aria-hidden': 'true',
        svg: '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" focusable="false">' +
          '<path d="M-10 ' + (seaY - 20) + 'q' + (W / 8) + ' -14 ' + (W / 4) + ' 0t' + (W / 4) + ' 0t' + (W / 4) + ' 0t' + (W / 4 + 20) + ' 0v40q-' + (W / 8) + ' 14 -' + (W / 4) + ' 0t-' + (W / 4) + ' 0t-' + (W / 4) + ' 0t-' + (W / 4 + 20) + ' 0z" fill="#BFE7F2"/>' +
          '<path d="' + road + '" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round"/>' +
          (walked ? '<path d="' + walked + '" fill="none" stroke="#9BDDB9" stroke-width="18" stroke-linecap="round"/>' : '') +
          '<path d="' + road + '" fill="none" stroke="#1D2B53" stroke-width="3" stroke-dasharray="1 13" stroke-linecap="round"/>' +
          '</svg>'
      }));

      nodes.forEach(function (n, i) {
        var p = pts[i];
        var side = p.x < cx - 1 ? 'right' : (p.x > cx + 1 ? 'left' : 'right');
        var isCurrent = (n.kind === 'start' && current === 'start') || (n.kind === 'step' && current === n.step.no) || (n.kind === 'goal' && current === 'goal');
        var cls = 'tile', inner, label, onclick, aria;

        if (n.kind === 'start') {
          var pd = state.practiceDone;
          cls += pd ? ' tile--done' : ' tile--current';
          inner = h('span', { class: 'tile__icon', svg: KS.art.flag(pd ? '#fff' : '#FFD84D') });
          label = [h('span', { class: 'tile__no', text: 'スタート' }), h('span', { class: 'tile__title', text: '録音のれんしゅう' }),
                   h('span', { class: 'tile__meta', text: pd ? 'できました' : 'ここから' })];
          aria = 'スタート：録音のれんしゅう。' + (pd ? 'できました' : 'ここから始めます');
          onclick = function () { app.go('#/practice'); };
        } else if (n.kind === 'goal') {
          var all = current === 'goal';
          cls += all ? ' tile--goal tile--done' : ' tile--goal tile--locked';
          var normal = look().scenery === 'normal';
          inner = h('img', { class: 'tile__img', src: 'images/icons/' + (normal ? 'tree' : 'volcano') + '.svg', alt: '' });
          label = [h('span', { class: 'tile__no', text: 'ゴール' }), h('span', { class: 'tile__title', text: all ? 'おつかれさまでした' : (normal ? '大きな木' : '桜島') })];
          aria = 'ゴール。' + (all ? 'さいごまで歩きました' : 'まだ進めません');
          onclick = function () { if (all) app.go('#/done'); else KS.toast('すべての歩を歩きおえると、ゴールです。'); };
        } else {
          var info = n.info, s = n.step;
          var locked = !info.unlocked;
          cls += info.complete ? ' tile--done' : (locked ? ' tile--locked' : ' tile--current');
          inner = s.icon && /^[A-Za-z0-9_-]+$/.test(s.icon)
            ? h('img', { class: 'tile__img', src: 'images/icons/' + s.icon + '.svg', alt: '' })
            : h('span', { class: 'tile__num', text: String(app.stepPos(s.no)) });
          var meta = info.complete ? 'できました' : (info.done > 0 ? 'のこり ' + (info.total - info.done) + '問' : info.total + '問');
          label = [h('span', { class: 'tile__no', text: app.stepPos(s.no) + '歩目' }), s.title ? h('span', { class: 'tile__title', text: s.title }) : null,
                   h('span', { class: 'tile__meta', text: meta })];
          aria = app.stepPos(s.no) + '歩目 ' + (s.title || '') + '。' + (locked ? 'まだ進めません' : meta);
          onclick = function () { openStep(s, info); };
        }

        var btn = h('button', { type: 'button', class: cls + (isCurrent ? ' tile--here' : ''), 'aria-label': aria, onclick: onclick,
          style: { left: (p.x - T / 2) + 'px', top: (p.y - T / 2) + 'px', width: T + 'px', height: T + 'px' } }, inner,
          (n.kind !== 'goal' && cls.indexOf('tile--done') >= 0) ? h('span', { class: 'tile__stamp', svg: KS.art.stamp }) : null,
          cls.indexOf('tile--locked') >= 0 && n.kind === 'step' ? h('span', { class: 'tile__lock', svg: KS.icons.lock }) : null);
        boardWrap.appendChild(btn);

        var gap = 14;
        var labelStyle = side === 'right'
          ? { left: (p.x + T / 2 + gap) + 'px', top: (p.y - T / 2) + 'px', width: Math.max(90, W - (p.x + T / 2 + gap) - 4) + 'px', minHeight: T + 'px' }
          : { left: '4px', top: (p.y - T / 2) + 'px', width: Math.max(90, (p.x - T / 2 - gap) - 4) + 'px', minHeight: T + 'px' };
        boardWrap.appendChild(h('div', { class: 'tile-label tile-label--' + side + (cls.indexOf('tile--locked') >= 0 ? ' tile-label--locked' : ''), style: labelStyle, 'aria-hidden': 'true' }, label));

        if (isCurrent) {
          // 案内役は、マスの上に立つ（文字のない側に少し寄せる）
          var mx = p.x - 29 + (side === 'right' ? -20 : 20);
          mx = Math.max(0, Math.min(W - 60, mx));
          boardWrap.appendChild(h('div', { class: 'board__mascot', 'aria-hidden': 'true', svg: KS.art.mascot(n.kind === 'goal' ? 'cheer' : 'wave'),
            style: { left: mx + 'px', top: (p.y - T / 2 - 52) + 'px' } }));
        }
      });
    }

    function openStep(s, info) {
      if (!info.unlocked) { KS.toast('前の歩を歩きおえると、ここへ進めます。'); return; }
      var title = app.stepPos(s.no) + '歩目' + (s.title ? '　' + s.title : '');
      if (info.complete) {
        KS.dialog({
          title: title, sheet: true,
          body: 'この歩は歩きおわりました。回答を見て、直したいところを直せます。',
          actions: [{ label: 'とじる', value: 0 }, { label: '回答を見る・直す', value: 1, kind: 'primary' }]
        }).then(function (v) { if (v === 1) app.go('#/step/' + s.no + '/review'); });
        return;
      }
      var started = info.done > 0;
      KS.dialog({
        title: title, sheet: true,
        body: started ? 'のこり ' + (info.total - info.done) + '問です。つづきから始めます。' : '全部で ' + info.total + '問あります。とちゅうでやめても、つづきから始められます。',
        actions: [{ label: 'とじる', value: 0 }, { label: started ? 'つづきから歩く' : 'はじめる', value: 1, kind: 'primary' }]
      }).then(function (v) { if (v === 1) app.go('#/step/' + s.no); });
    }

    function openMenu() {
      var body = h('div', { class: 'menu' },
        h('p', { class: 'dialog__text dialog__text--sub', text: '参加者ナンバー：' + (state.session ? state.session.id : '') }));
      var actions = [
        { label: '録音のれんしゅう（マイクのテスト）', value: 'practice' },
        { label: '使い方', value: 'help' }
      ];
      if (KS.api.demo) actions.push({ label: 'お試しの回答をCSVで保存', value: 'csv' });
      actions.push({ label: 'ログアウト', value: 'logout' });
      actions.push({ label: 'とじる', value: null, kind: 'primary' });
      KS.dialog({ title: 'メニュー', sheet: true, body: body, actions: actions }).then(function (v) {
        if (v === 'practice') app.go('#/practice');
        else if (v === 'help') showHelp();
        else if (v === 'csv') downloadCsv();
        else if (v === 'logout') app.confirmLogout();
      });
    }

    function redraw() { header(); warn(); board(); }

    var el = h('main', { class: 'page page--map' },
      h('h1', { class: 'sr-only', text: 'すごろくの地図' }),
      h('div', { class: 'topbar' },
        h('span', { class: 'who', text: (state.session ? state.session.id : '') + ' さん' }),
        h('span', { class: 'topbar__spacer' }),
        pill.el,
        iconButton(KS.icons.menu, 'メニュー', openMenu)),
      headWrap, warnWrap, boardWrap);

    offs.push(KS.bus.on('survey', redraw));
    offs.push(KS.bus.on('sync', warn));
    // 画面の幅が変わったときだけ、地図を描き直す（スマートフォンでは、スクロールするだけでも resize が起きる）
    var lastWidth = 0;
    function onResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        var w = boardWrap.clientWidth;
        if (w && w !== lastWidth) { lastWidth = w; board(); }
      }, 150);
    }
    window.addEventListener('resize', onResize);

    return {
      el: el, title: '地図',
      mounted: function () {
        redraw();
        lastWidth = boardWrap.clientWidth;
        var here = boardWrap.querySelector('.tile--here');
        if (here && here.scrollIntoView && app.currentNode() !== 'start') {
          try { here.scrollIntoView({ block: 'center' }); } catch (e) { here.scrollIntoView(); }
        }
      },
      destroy: function () {
        offs.forEach(function (f) { f(); });
        pill.destroy();
        window.removeEventListener('resize', onResize);
        window.clearTimeout(resizeTimer);
      }
    };
  };

  function showHelp() {
    var body = h('div', {},
      h('ul', { class: 'bullets' },
        h('li', { text: '地図のマスを押すと、その歩の問題が始まります。' }),
        h('li', { text: '親しい人と話すときの、自然な方言で答えてください。' }),
        h('li', { text: '回答はひらがなで書き、マイクのボタンで声を録音します。' }),
        h('li', { text: '知らない・使わない・思い出せないときは、そのことを選んで次へ進めます。' }),
        h('li', { text: '答えを直したいときは、問題の下の「ひとつ前の問題にもどる」を押すか、歩きおえた歩のマスを押して「回答を見る・直す」をえらびます。' }),
        h('li', { text: 'とちゅうでやめても、次に開いたときにつづきから始められます。' })));
    return KS.dialog({ title: '使い方', body: body, actions: [{ label: 'とじる', value: 1, kind: 'primary' }] });
  }

  function downloadCsv() {
    var blob = new Blob([KS.demoCsv()], { type: 'text/csv;charset=utf-8' });
    var url = window.URL.createObjectURL(blob);
    var a = h('a', { href: url, download: 'otameshi-kaitou.csv' });
    document.body.appendChild(a);
    a.click();
    window.setTimeout(function () { document.body.removeChild(a); window.URL.revokeObjectURL(url); }, 500);
    KS.toast('CSVを保存しました。');
  }

  /* ============================================================
   * スタート：録音のれんしゅう
   * ============================================================ */

  // マイクの許可を、毎回たずねられないようにする方法（iPhone・iPad）
  var APPLE_TIP = 'iPhone・iPad では、録音のたびにマイクの許可をたずねられることがあります。そのたびに「許可」を選んでください。' +
    'たずねられないようにするには、アドレス欄の左はしのボタン（「ぁあ」など）から「Webサイトの設定」を開き、「マイク」を「許可」にします。';

  function micTips() {
    return h('ul', { class: 'bullets' },
      h('li', { text: 'マイクの使用をたずねられたら、「許可」を選んでください。' }),
      h('li', { text: 'イヤホンやヘッドセットをつけているときは、はずしてください。' }),
      h('li', { text: '通話や録音など、ほかのアプリがマイクを使っていないか確かめてください。' }),
      h('li', { text: 'LINE などのアプリの中で開いているときは、Safari や Chrome で開き直してください。' }),
      isApple() ? h('li', { text: 'iPhone・iPad で「許可」を選べないときは、アドレス欄の左はしのボタン（「ぁあ」など）から「Webサイトの設定」を開き、「マイク」を「許可」にしてください。' }) : null);
  }

  S.practice = function () {
    var app = KS.app;
    var set = (KS.state.survey && KS.state.survey.settings) || {};
    var rec = null;
    var after = h('div', { class: 'practice__after' });
    var recWrap = h('div', {});
    var helpBtn = h('button', { type: 'button', class: 'linkbtn', onclick: trouble }, '録音できないとき');

    function makeRec() {
      if (rec) rec.destroy();
      rec = KS.recorderWidget({
        name: 'れんしゅう', maxSec: 15, noiseWarnDb: set.noiseWarnDb,
        onchange: drawAfter,
        onerror: function () { helpBtn.classList.add('linkbtn--strong'); drawAfter(); }
      });
      recWrap.innerHTML = '';
      recWrap.appendChild(rec.el);
    }
    function finish() {
      app.setPracticeDone();
      app.replace('#/map');
    }
    // 録音できたかどうかは、耳で聞いてもらうのではなく、録音された音の大きさで確かめる
    // （録音した直後の再生は、機種によって音がとても小さく聞こえることがあるため）
    function drawAfter() {
      after.innerHTML = '';
      var v = rec && rec.getValue();
      if (!v) return;
      if (v.peak >= KS.rec.QUIET_PEAK && KS.rec.isNoisy(v, set.noiseWarnDb)) {
        // 声は入っているが、まわりの音が大きい。問題に入る前に、静かな場所に移ってもらう
        after.appendChild(h('div', { class: 'card practice__check practice__check--noisy' },
          h('p', { class: 'practice__q' }, h('span', { text: 'まわりの音が大きいようです。' })),
          h('p', { class: 'practice__note', text: 'テレビや音楽、換気扇などを止めるか、静かな場所に移ってから、もう一度録音してみてください。' }),
          h('p', { class: 'practice__note', text: '静かにできないときは、マイクに口を近づけて話してください。' }),
          h('div', { class: 'btn-row' },
            h('button', { type: 'button', class: 'btn btn--plain', onclick: finish }, 'このまま進む'),
            h('button', { type: 'button', class: 'btn btn--primary', onclick: retry }, '録り直す'))));
      } else if (v.peak >= KS.rec.QUIET_PEAK) {
        after.appendChild(h('div', { class: 'card card--ok practice__check' },
          h('p', { class: 'practice__q' }, h('span', { class: 'practice__mark', svg: KS.icons.check }), h('span', { text: '声は録音できています。' })),
          h('p', { class: 'practice__note', text: '「聞く」を押すと、録音した声を聞けます。聞こえる音が小さくても、録音はできているので、そのまま進めます。' }),
          isApple() ? h('p', { class: 'practice__note', text: APPLE_TIP }) : null,
          h('button', { type: 'button', class: 'btn btn--primary btn--big', onclick: finish }, '地図へすすむ')));
      } else {
        after.appendChild(h('div', { class: 'card practice__check' },
          h('p', { class: 'practice__q' }, h('span', { text: '声がとても小さく録音されています。' })),
          h('p', { class: 'practice__note', text: '口をマイクに近づけて、もう一度録音してみてください。イヤホンやヘッドセットをつけているときは、はずしてください。' }),
          h('div', { class: 'btn-row' },
            h('button', { type: 'button', class: 'btn btn--plain', onclick: finish }, 'このまま進む'),
            h('button', { type: 'button', class: 'btn btn--primary', onclick: retry }, '録り直す'))));
      }
    }
    function retry() { makeRec(); drawAfter(); if (rec) rec.focus(); }
    function trouble() {
      var body = h('div', {}, micTips(),
        h('p', { class: 'dialog__text', text: 'どうしても録音できないときは、録音できないまま先へ進むこともできます。' }));
      KS.dialog({ title: '録音できないとき', body: body,
        actions: [{ label: '録音できないまま進む', value: 'skip' }, { label: 'もう一度ためす', value: 'retry', kind: 'primary' }] })
        .then(function (v) {
          if (v === 'retry') retry();
          else if (v === 'skip') confirmSkip();
        });
    }
    function confirmSkip() {
      KS.dialog({
        title: '録音できないまま進みますか？',
        body: '声の録音は、この調査でとても大切です。問題の画面でも、もう一度マイクをためせます。それでも録音できないときだけ、録音なしで答えてください。',
        actions: [{ label: 'もう一度ためす', value: 0, kind: 'primary' }, { label: 'このまま進む', value: 1 }]
      }).then(function (v) { if (v === 1) finish(); else if (v === 0) retry(); });
    }

    var el = h('main', { class: 'page page--practice' },
      h('div', { class: 'topbar' },
        iconButton(KS.icons.close, '地図にもどる', function () { app.replace('#/map'); }),
        h('span', { class: 'topbar__title', text: 'スタート' }), h('span', { class: 'topbar__spacer' })),
      h('h1', { class: 'page__title', text: '録音のれんしゅう' }),
      say('listen', [
        h('p', { text: '問題に入る前に、録音をためしてみましょう。' }),
        h('p', { text: '下のボタンを押して「こんにちは」と言い、言いおわったら、もう一度ボタンを押してください。' })]),
      h('p', { class: 'notice notice--quiet' },
        h('span', { class: 'notice__icon', svg: KS.icons.ear }),
        h('span', {}, h('strong', { text: '静かな場所で録音してください' }), 'テレビや音楽、換気扇などは、止めておいてください。')),
      h('div', { class: 'card' },
        h('p', { class: 'label', text: '録音（ボタンを押して、発音して、終わったらまたボタンを押してください）' }),
        recWrap),
      after,
      h('p', { class: 'hint' }, 'このれんしゅうの録音は、どこにも送られません。', helpBtn));
    makeRec();
    return { el: el, title: '録音のれんしゅう', destroy: function () { if (rec) rec.destroy(); } };
  };

  /* ============================================================
   * 設問
   * ============================================================ */
  var KANA_WARN = 'ひらがなで書いてください（漢字やローマ字が入っているようです）。';

  // redo：この歩を、はじめから全部答え直す／fixNo：この歩の fixNo 番目の1問だけを直す（回答の一覧の「直す」から）
  S.step = function (stepNo, redo, fixNo) {
    var app = KS.app, state = KS.state;
    var set = (state.survey && state.survey.settings) || {};
    var step = app.stepByNo(stepNo);
    var all = app.stepItems(stepNo);
    var fixItem = fixNo ? (all[fixNo - 1] || null) : null;
    var reviewHash = '#/step/' + stepNo + '/review';
    var list = fixItem ? [fixItem] : (redo ? all.slice() : all.filter(function (it) { return !app.isDone(it.id); }));
    var doneBefore = all.length - list.length;
    var index = 0;
    var detour = null;      // 「ひとつ前の問題にもどる」で、もう答えた問題を見ているとき：all の中の場所（見ていなければ null）
    var editing = false;    // いま出ている問題は、もう答えてある（直すための画面）
    var pre = null;         // いま出ている問題の、前の答え（この端末に残っていれば）
    var preStatus = '回答済';
    var readForm = null;    // いまの画面に書いてある内容を読む
    var recs = [];
    var shownAt = 0;
    var draft = null;
    var busy = false;
    var destroyed = false;
    var micOff = false;     // 「録音なしで回答する」は、この歩のあいだだけ（次の歩や、開き直したときには、また録音をためしてもらう）
    var lockTargets = [];   // 送信を待つあいだ、さわれないようにする部分

    var bar = h('div', { class: 'progress__fill' });
    var count = h('span', { class: 'progress__count' });
    var body = h('div', { class: 'q' });
    var el = h('main', { class: 'page page--step' },
      h('div', { class: 'topbar topbar--sticky' },
        iconButton(KS.icons.close, fixItem ? '一覧にもどる' : '地図にもどる', leave),
        h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(all.length) }, bar),
        count),
      body);

    function destroyRecs() { recs.forEach(function (r) { r.destroy(); }); recs = []; }

    function currentItem() { return fixItem || (detour !== null ? all[detour] : list[index]); }
    // 答えの内容を、くらべるための形にする（文節の、うしろの空欄は数えない）
    function snapKey(sn) {
      sn = sn || {};
      return JSON.stringify([sn.status || '回答済', sn.answer || '', sn.example || '', (sn.segs || []).join('｜').replace(/｜+$/, ''),
        sn.note || '', sn.choice || '', sn.follow || '', sn.followText || '']);
    }
    // 直すための画面で、前の答えから何か変えたか（録音し直しただけでも「変えた」）
    function isDirty() {
      if (recs.some(function (r) { return r.getValue() || r.isBusy(); })) return true;
      if (!readForm) return false;
      return snapKey(readForm()) !== snapKey(pre || { status: preStatus });
    }

    function hasContent() {
      if (!draft) return false;
      if (editing) return isDirty();
      if (draft.status !== '回答済') return true;
      var any = false;
      body.querySelectorAll('input[type="text"], textarea').forEach(function (i) { if (KS.clean(i.value)) any = true; });
      recs.forEach(function (r) { if (r.getValue() || r.isBusy()) any = true; });
      return any;
    }

    function leave() {
      var to = fixItem ? reviewHash : '#/map';
      if (!hasContent()) { app.replace(to); return; }
      KS.dialog({
        title: fixItem ? '一覧にもどりますか？' : '地図にもどりますか？',
        body: editing ? 'この問題で直した内容や録音は、保存されません。前の答えは、そのまま残ります。'
                      : 'この問題に書いた内容や録音は消えます。これまでに答えた問題は保存されています。',
        actions: [{ label: 'つづける', value: 0, kind: 'primary' }, { label: fixItem ? '一覧にもどる' : '地図にもどる', value: 1 }]
      }).then(function (v) { if (v === 1) { draft = null; app.replace(to); } });
    }

    // ひとつ前の問題にもどる（もう答えた問題を、直すための画面で開く）
    function goBack() {
      if (busy || fixItem) return;
      var p = all.indexOf(currentItem()) - 1;
      if (p < 0) return;
      function back() { KS.rec.stopAll(); detour = p; render(); }
      if (!hasContent()) { back(); return; }
      KS.dialog({
        title: 'ひとつ前の問題にもどりますか？',
        body: editing ? 'この問題で直した内容や録音は、保存されません。前の答えは、そのまま残ります。'
                      : 'この問題に書いた内容や録音は消えます。もどってきたときに、もう一度書いてください。',
        actions: [{ label: 'つづける', value: 0, kind: 'primary' }, { label: 'もどる', value: 1 }]
      }).then(function (v) { if (v === 1 && !destroyed) back(); });
    }

    // 次の画面へ（回答を保存したあと。直すための画面で何も変えなかったときは、保存せずにここへ来る）
    function advance() {
      if (fixItem) { draft = null; destroyRecs(); app.replace(reviewHash); return; }
      if (detour !== null) {
        detour++;
        if (detour >= all.length || all[detour] === list[index]) detour = null;     // もとの問題までもどってきた
        render();
        return;
      }
      index++;
      if (index < list.length) { render(); return; }
      destroyRecs();
      draft = null;
      if (redo) { KS.toast('もう一度こたえた内容を保存しました。'); app.replace('#/map'); }
      else { app.setFresh(stepNo); app.replace(reviewHash); }       // 歩きおえたら、まず回答の一覧で確かめてもらう
    }

    function questionLine(item) {
      var el2 = h('h1', { class: 'q__title' });
      if (item.type === '場面') {
        // 場面の設問：標準語の文は見せない。質問の文だけ（場面は questionLine の外で大きく出す）
        el2.appendChild(h('span', { class: 'q__rest', text: set.sceneQuestion || 'こんなとき、なんといいますか？' }));
        return el2;
      }
      if (item.type === '選択') {
        // 選択の設問：場面と、候補の言い方を見せて、言えるかどうかを選んでもらう（標準語の文は見せない）
        el2.appendChild(h('span', { class: 'q__rest', text: set.choiceQuestion || 'この場面で言えるのは、どれですか？' }));
        return el2;
      }
      // 発音だけを録る設問（★）：「〜を発音してください。」と聞く
      var tpl = KS.sayOnly(item) ? '「{語}」を発音してください。'
        : (item.type === '語彙' ? (set.wordQuestion || '「{語}」のことをなんといいますか？') : (set.sentenceQuestion || '「{文}」をなんといいますか？'));
      var m = /\{(語|文)\}/.exec(tpl);
      if (!m) {
        el2.appendChild(h('span', { class: 'q__prompt-wrap' }, h('span', { class: 'q__prompt' }, KS.ruby(KS.promptText(item)))));
        el2.appendChild(h('span', { class: 'q__rest', text: tpl }));
        return el2;
      }
      var before = tpl.slice(0, m.index), afterText = tpl.slice(m.index + m[0].length);
      // 「頭」の かぎかっこ は提示語といっしょに大きく見せる
      var open = /[「『]$/.test(before) ? before.slice(-1) : '', close = /^[」』]/.test(afterText) ? afterText.charAt(0) : '';
      if (open) before = before.slice(0, -1);
      if (close) afterText = afterText.slice(1);
      if (before) el2.appendChild(h('span', { class: 'q__rest', text: before }));
      var p = h('span', { class: 'q__prompt' });
      if (open) p.appendChild(document.createTextNode(open));
      p.appendChild(KS.ruby(KS.promptText(item)));
      if (close) p.appendChild(document.createTextNode(close));
      el2.appendChild(h('span', { class: 'q__prompt-wrap' }, p));
      if (afterText) el2.appendChild(h('span', { class: 'q__rest', text: afterText }));
      return el2;
    }

    var errorEl = h('p', { class: 'form-error', role: 'alert' });
    var waitEl = h('div', { class: 'q__wait', role: 'status' });
    function clearError() { errorEl.textContent = ''; }

    // 送信を待っているあいだの知らせ（端末に回答をとっておけないときだけ出る）
    function showWait(text, withRetry) {
      waitEl.innerHTML = '';
      waitEl.className = 'q__wait' + (withRetry ? ' q__wait--warn' : '');
      if (!text) return;
      waitEl.appendChild(h('p', { text: text }));
      if (withRetry) {
        waitEl.appendChild(h('button', { type: 'button', class: 'chip', onclick: function () {
          showWait('保存先に送っています。このままお待ちください…', false);
          KS.sync.retryFailed();
        } }, h('span', { class: 'chip__icon', svg: KS.icons.redo }), h('span', { text: 'いま送り直す' })));
      }
    }
    // 送信を待つあいだは、回答を書きかえられないようにする（書きかえても、送られるのは「つぎへ」を押したときの内容なので）
    function lockForm(on) {
      lockTargets.forEach(function (node) {
        node.classList.toggle('is-locked', on);
        node.inert = on;
        node.querySelectorAll('input, textarea').forEach(function (i) { i.readOnly = on; });
      });
      if (on && document.activeElement && document.activeElement.blur && body.contains(document.activeElement)) document.activeElement.blur();
    }

    // 入力欄の見張り。onInput：書きかわるたび／check：かなかどうかの確かめ（かな漢字変換のとちゅうでは行わない）
    function watch(input, onInput, check) {
      var composing = false;
      input.addEventListener('compositionstart', function () { composing = true; });
      input.addEventListener('compositionend', function () { composing = false; check(); });
      input.addEventListener('input', function (e) {
        clearError();
        if (onInput) onInput();
        if (composing || (e && e.isComposing)) return;
        check();
      });
      input.addEventListener('blur', function () { composing = false; check(); });
    }
    // Enter（キーボードの「次へ」「完了」）：次の欄へ移る。次の欄がなければ、キーボードをしまう
    function onEnter(input, getNext) {
      input.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;     // 変換の確定の Enter は、そのまま
        e.preventDefault();
        var nx = getNext ? getNext() : null;
        if (nx) nx.focus(); else input.blur();
      });
    }

    function kanaField(id, labelText, opt) {
      opt = opt || {};
      var warnEl = h('p', { class: 'field__warn', role: 'status' });
      var input = h(opt.multiline ? 'textarea' : 'input', {
        class: 'field__input' + (opt.multiline ? ' field__input--area' : ''), id: id, type: opt.multiline ? null : 'text', lang: 'ja',
        autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
        enterkeyhint: opt.multiline ? null : 'done', maxlength: '300', rows: opt.multiline ? '2' : null
      });
      watch(input, function () { input.classList.remove('field__input--missing'); }, function () {
        warnEl.textContent = (!opt.free && input.value && !KS.isKana(input.value)) ? KANA_WARN : '';
      });
      if (!opt.multiline) onEnter(input, null);
      var wrap = h('div', { class: 'field' },
        h('label', { class: 'field__label', for: id }, labelText, opt.optional ? h('span', { class: 'field__opt', text: '書かなくてもかまいません' }) : null),
        input, warnEl);
      return { el: wrap, input: input };
    }

    function recorderBlock(name, slot) {
      var wrap = h('div', { class: 'recbox' });
      function draw() {
        wrap.innerHTML = '';
        if (micOff) {
          wrap.appendChild(h('div', { class: 'rec rec--off' },
            h('span', { class: 'rec__officon', svg: KS.icons.mic }),
            h('div', { class: 'rec__body' },
              h('p', { class: 'rec__status', text: '録音なしで回答しています' }),
              h('button', { type: 'button', class: 'linkbtn', onclick: function () {
                micOff = false; redrawRecorders(); KS.toast('録音にもどしました。');
              } }, '録音にもどす'))));
          return null;
        }
        var r = KS.recorderWidget({
          name: name, maxSec: set.maxRecordSec || 20, noiseWarnDb: set.noiseWarnDb,
          onchange: function () { r.markMissing(false); clearError(); },
          onerror: function () { showMicHelp(); }
        });
        r.slot = slot;
        wrap.appendChild(r.el);
        return r;
      }
      return { el: wrap, draw: draw };
    }
    var recBlocks = [];
    var micHelpBtn = null;
    var onMicChange = null;     // 録音あり・なしが切りかわったときに、いまの問題の画面でやること
    function redrawRecorders() {
      destroyRecs();
      recBlocks.forEach(function (b) { var r = b.draw(); if (r) recs.push(r); });
      if (micHelpBtn) micHelpBtn.style.display = micOff ? 'none' : '';
      if (onMicChange) onMicChange();
    }
    function showMicHelp() { if (micHelpBtn) micHelpBtn.classList.add('linkbtn--strong'); }
    function askMicOff() {
      var body2 = h('div', {},
        h('p', { class: 'dialog__text', text: '声の録音は、この調査でとても大切です。まず、次のことを確かめてください。' }),
        micTips(),
        h('p', { class: 'dialog__text', text: 'それでも録音できないときだけ、録音なしで進んでください（この歩のあいだ、文字だけで回答します）。' }));
      KS.dialog({
        title: 'マイクが使えないとき',
        body: body2,
        actions: [{ label: 'もう一度ためす', value: 0, kind: 'primary' }, { label: '録音なしで進む', value: 1 }]
      }).then(function (v) {
        if (v !== 1 || destroyed) return;
        micOff = true;
        redrawRecorders();
        clearError();
        KS.toast('録音なしで回答します。');
      });
    }

    function render() {
      destroyRecs();
      recBlocks = [];
      clearError();
      showWait('');
      busy = false;
      var item = currentItem();
      editing = !!fixItem || detour !== null;
      pre = editing ? app.given(item.id) : null;
      preStatus = (editing && state.progress[item.id] && KS.STATUSES.indexOf(state.progress[item.id].status) >= 0) ? state.progress[item.id].status : '回答済';
      var pos = editing ? Math.max(0, all.indexOf(item)) : (redo ? index : doneBefore + index);
      bar.style.width = Math.round((pos / all.length) * 100) + '%';
      bar.parentNode.setAttribute('aria-valuenow', String(pos));
      count.textContent = (pos + 1) + ' / ' + all.length;
      draft = { status: '回答済' };
      if (editing) draft.status = (pre && KS.STATUSES.indexOf(pre.status) >= 0) ? pre.status : preStatus;
      shownAt = Date.now();

      body.innerHTML = '';
      var isChoice = item.type === '選択';
      var isScene = item.type === '場面' || isChoice;          // どちらも、場面を大きく見せて、提示語・例文は見せない
      var isWord = item.type === '語彙' || item.type === '場面';
      var isSay = KS.sayOnly(item);                             // 発音だけを録る設問（★）：回答を書く欄は出さない
      var pic = scene(item.art);
      var ctx = null;
      // 「場面・意味・読み」の欄に「補足質問：…」が書いてあれば、そこから先は場面として見せず、回答のあとの質問にする
      var fu = KS.followUp(item.context);
      var ctxText = fu.context;
      var follow = fu.follow;
      if (isScene) {
        // 場面の設問：場面を大きく見せる（提示語・例文は参加者には見せない）
        if (ctxText) ctx = h('p', { class: 'q__scene' }, h('span', { class: 'tag', text: '場面' }), h('span', { class: 'q__scene-text' }, KS.ruby(ctxText)));
      } else if (ctxText) {
        ctx = h('p', { class: 'q__context' }, /^読み/.test(ctxText) ? null : h('span', { class: 'tag', text: '場面' }), KS.ruby(ctxText));
      }

      if (pre) {
        if (pre.choice && isChoice && KS.choiceOptions(KS.choiceCandidates(item).length).some(function (o) { return o.value === pre.choice; })) draft.choice = pre.choice;
        if (pre.follow && follow && follow.options.indexOf(pre.follow) >= 0) draft.follow = pre.follow;
        if (pre.followText && follow && follow.options.length < 2) draft.followText = pre.followText;
      }

      var formWrap = h('div', { class: 'q__form' });
      var statusWrap = h('div', { class: 'q__status' });
      var fields = {};
      lockTargets = [formWrap, statusWrap];

      readForm = function () {
        var o = { status: draft.status, answer: '', example: '', segs: [], note: val(fields.note), choice: '', follow: '', followText: '' };
        if (draft.status !== '回答済') return o;
        if (fields.answer && !(isSay && !micOff)) o.answer = val(fields.answer);       // 発音だけの設問では、マイクが使えないときだけ文字を書く
        if (fields.example) o.example = val(fields.example);
        if (fields.segs) o.segs = fields.segs.map(function (i) { return KS.clean(i.value).replace(/[｜|]/g, ' ').trim(); });
        if (fields.choice) o.choice = draft.choice || '';
        if (fields.follow) o.follow = draft.follow || '';
        if (fields.followText) o.followText = val(fields.followText);
        return o;
      };
      // 直すための画面：前の答えを、欄に入れておく（録音は入らないので、直すときは録音し直してもらう）
      function prefill() {
        if (!pre) return;
        if (draft.status !== (pre.status || '回答済')) return;       // 「知らない」などを選び直したときは、入れない
        if (fields.note && pre.note) fields.note.input.value = pre.note;
        if (draft.status !== '回答済') return;
        if (fields.answer && pre.answer) fields.answer.input.value = pre.answer;
        if (fields.example && pre.example) fields.example.input.value = pre.example;
        if (fields.segs && pre.segs) fields.segs.forEach(function (inp, i) { if (pre.segs[i]) inp.value = pre.segs[i]; });
      }

      // 補足質問：回答と録音のあとに出す。選択肢があれば1つ選んでもらい、なければ文字で答えてもらう（文字のときは、書かなくても進める）
      function followCard() {
        if (!follow) return null;
        var head = h('p', { class: 'label follow__q', id: 'follow-label' }, h('span', { class: 'tag', text: 'もう1つ' }), h('span', { class: 'follow__q-text' }, KS.ruby(follow.question)));
        if (follow.options.length < 2) {
          fields.followText = kanaField('f-follow-text', '答え', { optional: true, free: true, multiline: true });
          if (draft.followText) fields.followText.input.value = draft.followText;
          fields.followText.input.setAttribute('aria-labelledby', 'follow-label');
          fields.followText.input.addEventListener('input', function () { draft.followText = fields.followText.input.value; });
          return h('div', { class: 'card card--follow' }, head, fields.followText.el);
        }
        var group = h('div', { class: 'choice', role: 'radiogroup', 'aria-labelledby': 'follow-label' });
        fields.follow = { group: group, inputs: [] };
        follow.options.forEach(function (label, i) {
          var id = 'f-follow-' + i;
          var input = h('input', { type: 'radio', class: 'choice__input', name: 'f-follow', id: id, value: label, checked: draft.follow === label ? true : null });
          input.addEventListener('change', function () { if (input.checked) { draft.follow = label; group.classList.remove('choice--missing'); clearError(); } });
          fields.follow.inputs.push(input);
          group.appendChild(h('label', { class: 'choice__opt', for: id }, input, h('span', { class: 'choice__label' }, KS.ruby(label))));
        });
        return h('div', { class: 'card card--follow' }, head, group);
      }

      function buildForm() {
        buildFields();
        if (editing) prefill();
      }
      function buildFields() {
        formWrap.innerHTML = '';
        recBlocks = [];
        fields = {};
        onMicChange = null;
        if (draft.status !== '回答済') {
          formWrap.appendChild(h('div', { class: 'card card--status' },
            h('p', { class: 'status-line' }, '「', h('strong', { text: draft.status }), '」として記録します。'),
            h('button', { type: 'button', class: 'linkbtn', onclick: function () { draft.status = '回答済'; buildForm(); redrawRecorders(); drawStatusLinks(); clearError(); } }, 'やっぱり回答する')));
          fields.note = kanaField('f-note', '気づいたことがあれば', { optional: true, free: true, multiline: true });
          formWrap.appendChild(h('div', { class: 'card' }, fields.note.el));
          return;
        }
        var recLabel = '録音（ボタンを押して、発音して、終わったらまたボタンを押してください）';
        if (isChoice) {
          // 候補の言い方（ア・イ）を見せて、言えるものを選んでもらう。そのあと、ふだんの言い方を書いて、録音してもらう
          var cands = KS.choiceCandidates(item);
          var opts = KS.choiceOptions(cands.length);
          var group = h('div', { class: 'choice', role: 'radiogroup', 'aria-labelledby': 'choice-label' });
          fields.choice = { group: group, inputs: [] };
          opts.forEach(function (o, i) {
            var id = 'f-choice-' + i;
            var input = h('input', { type: 'radio', class: 'choice__input', name: 'f-choice', id: id, value: o.value, checked: draft.choice === o.value ? true : null });
            input.addEventListener('change', function () { if (input.checked) { draft.choice = o.value; group.classList.remove('choice--missing'); clearError(); } });
            fields.choice.inputs.push(input);
            group.appendChild(h('label', { class: 'choice__opt', for: id }, input, h('span', { class: 'choice__label', text: o.label })));
          });
          formWrap.appendChild(h('div', { class: 'card' },
            h('ol', { class: 'cands' }, cands.map(function (c, i) {
              return h('li', { class: 'cand' }, h('span', { class: 'cand__mark', text: KS.CHOICE_MARKS.charAt(i) }),
                h('span', { class: 'cand__text' }, KS.ruby(c)));
            })),
            h('p', { class: 'label', id: 'choice-label', text: 'あてはまるものを1つ選んでください' }), group));
          fields.answer = kanaField('f-answer', 'この場面での、あなたのふだんの言い方（ひらがなで記入してください）');
          var rbc = recorderBlock('回答', 'main');
          recBlocks.push(rbc);
          formWrap.appendChild(h('div', { class: 'card' }, fields.answer.el, h('p', { class: 'label', text: recLabel }), rbc.el));
          fields.note = kanaField('f-note', '言い方によって意味や感じがちがうときは、教えてください', { optional: true, free: true, multiline: true });
          formWrap.appendChild(h('div', { class: 'card' }, fields.note.el));
        } else if (isSay) {
          // 発音だけを録る設問：録音と備考だけ。マイクが使えないときだけ、ひらがなで書く欄を出す
          var rbs = recorderBlock('回答', 'main');
          recBlocks.push(rbs);
          fields.answer = kanaField('f-answer', 'マイクが使えないので、言い方をひらがなで書いてください');
          var sayText = h('div', { class: 'say__text' }, fields.answer.el);
          onMicChange = function () { sayText.style.display = micOff ? '' : 'none'; };
          formWrap.appendChild(h('div', { class: 'card card--say' }, h('p', { class: 'label', text: recLabel }), rbs.el, sayText));
          fields.note = kanaField('f-note', '備考（気づいたことがあれば）', { optional: true, free: true, multiline: true });
          formWrap.appendChild(h('div', { class: 'card' }, fields.note.el));
        } else if (isWord) {
          fields.answer = kanaField('f-answer', isScene ? 'あなたの言い方（ひらがなで記入してください）' : '回答（ひらがなで記入してください）');
          var rb = recorderBlock('回答', 'main');
          recBlocks.push(rb);
          formWrap.appendChild(h('div', { class: 'card' }, fields.answer.el, h('p', { class: 'label', text: recLabel }), rb.el));
          if (item.example && !isScene) {
            fields.example = kanaField('f-example', '例文の回答（ひらがなで記入してください）');
            var rb2 = recorderBlock('例文', 'example');
            recBlocks.push(rb2);
            formWrap.appendChild(h('div', { class: 'card' },
              h('p', { class: 'q__example' }, h('span', { class: 'tag', text: '例文' }), h('span', { class: 'q__example-text' }, '「', KS.ruby(item.example), '」'), 'を、あなたの方言でいうと？'),
              fields.example.el, h('p', { class: 'label', text: '例文の' + recLabel }), rb2.el));
          }
          fields.note = kanaField('f-note', '他の言い方や、気づいたことがあれば', { optional: true, free: true, multiline: true });
          formWrap.appendChild(h('div', { class: 'card' }, fields.note.el));
        } else {
          var segs = (item.segments && item.segments.length) ? item.segments : [KS.plain(item.prompt)];
          fields.segs = [];
          var grid = h('div', { class: 'segs', role: 'group', 'aria-labelledby': 'segs-label' });
          var segWarn = h('p', { class: 'field__warn', role: 'status' });
          var kanaCheck = function () {
            var bad = fields.segs.some(function (i) { return i.value && !KS.isKana(i.value); });
            segWarn.textContent = bad ? KANA_WARN : '';
          };
          segs.forEach(function (sg, i) {
            var id = 'f-seg-' + i;
            var input = h('input', {
              class: 'field__input seg__input', id: id, type: 'text', lang: 'ja', autocomplete: 'off', autocapitalize: 'off',
              autocorrect: 'off', spellcheck: 'false', enterkeyhint: i < segs.length - 1 ? 'next' : 'done', maxlength: '80'
            });
            watch(input, function () { grid.classList.remove('segs--missing'); }, kanaCheck);
            onEnter(input, function () { return fields.segs[i + 1] || null; });
            fields.segs.push(input);
            grid.appendChild(h('div', { class: 'seg' }, h('label', { class: 'seg__label', for: id }, KS.ruby(sg)), input));
          });
          fields.note = kanaField('f-note', '他に言い方があったら記入してください', { optional: true });
          var rb3 = recorderBlock('回答', 'main');
          recBlocks.push(rb3);
          formWrap.appendChild(h('div', { class: 'card' },
            h('p', { class: 'label', id: 'segs-label', text: '直訳（文節ごとにひらがなで記入）' }), grid, segWarn));
          formWrap.appendChild(h('div', { class: 'card' }, fields.note.el));
          formWrap.appendChild(h('div', { class: 'card' }, h('p', { class: 'label', text: recLabel }), rb3.el));
        }
        var fc = followCard();
        if (fc) formWrap.appendChild(fc);
      }

      function pickStatus() {
        KS.dialog({
          title: 'わからないとき', sheet: true,
          body: 'あてはまるものを選んでください。',
          actions: [
            { label: '知らない（聞いたことがない）', value: '知らない' },
            { label: '使わない（聞いたことはあるが、自分では言わない）', value: '使わない' },
            { label: '思い出せない（いまは出てこない）', value: '思い出せない' },
            { label: 'やめる', value: null, kind: 'primary' }
          ]
        }).then(function (v) {
          if (!v || destroyed || currentItem() !== item) return;
          draft.status = v;
          destroyRecs();
          buildForm();
          drawStatusLinks();
          clearError();
        });
      }

      micHelpBtn = h('button', { type: 'button', class: 'linkbtn', onclick: askMicOff }, 'マイクが使えないとき');
      function drawStatusLinks() {
        statusWrap.innerHTML = '';
        if (draft.status === '回答済') {
          statusWrap.appendChild(h('button', { type: 'button', class: 'linkbtn', onclick: pickStatus }, '知らない・使わない・思い出せないとき'));
          statusWrap.appendChild(micHelpBtn);
          micHelpBtn.style.display = micOff ? 'none' : '';
        }
      }

      var nextBtn = h('button', { type: 'button', class: 'btn btn--primary btn--big', onclick: function () { next(item, fields, nextBtn, follow); } },
        fixItem ? '保存して一覧にもどる' : ((detour === null && index === list.length - 1) ? 'この歩をおえる' : 'つぎへ'));
      // ひとつ前の問題にもどる（この歩の1問目と、1問だけ直す画面では出さない）
      var backBtn = (!fixItem && all.indexOf(item) > 0)
        ? h('button', { type: 'button', class: 'btn btn--plain q__back', onclick: goBack }, 'ひとつ前の問題にもどる') : null;

      body.appendChild(say('listen', h('p', { text: set.instruction || '' }), true));
      if (editing) {
        var how = fixItem ? '直さないときは、そのまま下のボタンを押してください。' : '直さないときは、そのまま「つぎへ」を押してください。';
        body.appendChild(h('p', { class: 'notice notice--quiet q__editing' },
          h('span', { class: 'notice__icon', svg: KS.icons.pencil }),
          h('span', {}, h('strong', { text: 'この問題は、もう答えてあります。' }),
            isSay ? '直すときは、録音しなおしてください。' + how
              : (pre ? '直すときは、書きなおして、録音もしなおしてください。' + how
                     : '前の答えは、この端末には残っていません。直すときは、はじめから書いて、録音もしてください。' + how))));
      }
      if (pic) body.appendChild(h('div', { class: 'q__pic' }, pic));
      if (isScene && ctx) body.appendChild(ctx);
      body.appendChild(questionLine(item));
      if (!isScene && ctx) body.appendChild(ctx);
      body.appendChild(formWrap);
      body.appendChild(statusWrap);
      // 端末に回答をとっておけないとき：1問ごとに送信を待つことを知らせておく
      if (state.volatileMode && !KS.api.demo) {
        body.appendChild(h('p', { class: 'notice notice--bad' },
          h('span', { class: 'notice__icon', svg: KS.icons.warn }),
          h('span', { text: 'この端末には回答をとっておけないため、1問ごとに、送信が終わってから次へ進みます。電波のよい場所でお使いください。' })));
      }
      body.appendChild(errorEl);
      body.appendChild(waitEl);
      body.appendChild(h('div', { class: 'q__next' }, nextBtn, backBtn));

      buildForm();
      redrawRecorders();
      drawStatusLinks();
      window.scrollTo(0, 0);
      var title = body.querySelector('.q__title');
      if (title) { title.setAttribute('tabindex', '-1'); try { title.focus({ preventScroll: true }); } catch (e) { /* 何もしない */ } }
      KS.guardTaps();       // 「つぎへ」を2回続けて押したとき、2回目が新しい問題のボタンに当たらないように
    }

    function val(f) { return f ? KS.clean(f.input ? f.input.value : f.value) : ''; }

    function fail(msg, focusEl) {
      errorEl.textContent = msg;
      if (focusEl && focusEl.focus) focusEl.focus();
      if (errorEl.scrollIntoView) { try { errorEl.scrollIntoView({ block: 'nearest' }); } catch (e) { /* 何もしない */ } }
    }

    function next(item, fields, nextBtn, follow) {
      if (busy) return;
      clearError();
      // 直すための画面で、何も変えていないとき：保存せずに先へ進む（同じ答えの行を、もう1つ増やさない）
      if (editing && !isDirty()) {
        if (fixItem) KS.toast('変えたところがないので、そのままにしました。');
        advance();
        return;
      }
      var isChoice = item.type === '選択';
      var isSay = KS.sayOnly(item);                                             // 発音だけを録る設問（★）
      var isWord = isSay || item.type === '語彙' || item.type === '場面' || isChoice;     // 文節に分けない設問
      var answered = draft.status === '回答済';
      var out = { status: draft.status, answer: '', segPrompt: '', segAnswer: '', exampleAnswer: '', note: val(fields.note), noAudioReason: '', audio: [] };

      if (answered) {
        if (recs.some(function (r) { return r.isBusy(); })) return fail('録音を終えてから進んでください。');
        var emptyCells = 0;
        if (isChoice) {
          // 選んだ答えは、候補ごとの ○× にして「文節（提示）」「文節（回答）」の欄に入れる（例：候補1｜候補2 → ○｜×）
          if (!draft.choice) { fields.choice.group.classList.add('choice--missing'); return fail('あてはまるものを1つ選んでください。', fields.choice.inputs[0]); }
          out.segPrompt = KS.choiceCandidates(item).map(KS.plain).join('｜');
          out.segAnswer = draft.choice;
        }
        if (isSay) {
          // 文字の回答はなし（録音だけ）。マイクが使えないときだけ、ひらがなで書いてもらう
          if (micOff) {
            out.answer = val(fields.answer);
            if (!out.answer) { fields.answer.input.classList.add('field__input--missing'); return fail('マイクが使えないときは、言い方をひらがなで書いてください。', fields.answer.input); }
          }
        } else if (isWord) {
          out.answer = val(fields.answer);
          if (!out.answer) { fields.answer.input.classList.add('field__input--missing'); return fail('回答をひらがなで書いてください。', fields.answer.input); }
          if (fields.example) {
            out.exampleAnswer = val(fields.example);
            if (!out.exampleAnswer) { fields.example.input.classList.add('field__input--missing'); return fail('例文の回答を書いてください。', fields.example.input); }
          }
        } else {
          // 「｜」は文節の区切りに使うので、回答の中のものは空白に置きかえる
          var parts = fields.segs.map(function (i) { return KS.clean(i.value).replace(/[｜|]/g, ' ').trim(); });
          emptyCells = parts.filter(function (p) { return !p; }).length;
          if (emptyCells === parts.length && !out.note) {
            fields.segs[0].parentNode.parentNode.classList.add('segs--missing');
            return fail('文節ごとの直訳か、他の言い方のどちらかを書いてください。', fields.segs[0]);
          }
          out.segPrompt = ((item.segments && item.segments.length) ? item.segments : [item.prompt]).map(KS.plain).join('｜');
          out.segAnswer = emptyCells === parts.length ? '' : parts.join('｜');
          out.answer = parts.filter(Boolean).join(' ');
        }
        if (!micOff) {
          for (var i = 0; i < recs.length; i++) {
            var v = recs[i].getValue();
            if (!v) {
              recs[i].markMissing(true); recs[i].focus();
              return fail((recs.length > 1 ? (recs[i].slot === 'example' ? '例文の' : '回答の') : '') + '録音がまだです。マイクのボタンを押して録音してください。');
            }
            out.audio.push({ slot: recs[i].slot, buffer: v.buffer, sampleRate: v.sampleRate, durationSec: v.durationSec, peak: v.peak,
              echoCancellation: v.echoCancellation, noiseSuppression: v.noiseSuppression, autoGainControl: v.autoGainControl,
              trackHz: v.trackHz, input: v.input, snrDb: v.snrDb, noiseDb: v.noiseDb });
          }
        } else {
          out.noAudioReason = 'マイクが使えない';
        }
        // 補足質問の答えは、「別形・意味・補足」の欄の先頭に［補足質問：答え］の形で入れる
        if (follow) {
          var followAnswer = '';
          if (fields.follow) {
            if (!draft.follow) {
              fields.follow.group.classList.add('choice--missing');
              return fail('さいごの質問で、あてはまるものを1つ選んでください。', fields.follow.inputs[0]);
            }
            followAnswer = draft.follow;
          } else if (fields.followText) {
            followAnswer = val(fields.followText);
          }
          out.note = KS.followNote(followAnswer, out.note);
        }
        if (!isWord && emptyCells > 0 && emptyCells < fields.segs.length) {
          busy = true;
          KS.dialog({
            title: '書いていない文節があります',
            body: 'このまま進みますか？　あなたの方言でその部分を言わないときは、空欄のままでかまいません。',
            actions: [{ label: 'もどって書く', value: 0 }, { label: 'このまま進む', value: 1, kind: 'primary' }]
          }).then(function (v2) {
            busy = false;
            if (destroyed || currentItem() !== item) return;
            if (v2 === 1) commit(item, out, nextBtn);
            else { var first = fields.segs.filter(function (i) { return !KS.clean(i.value); })[0]; if (first) first.focus(); }
          });
          return;
        }
      }
      commit(item, out, nextBtn);
    }

    function commit(item, out, nextBtn) {
      busy = true;
      nextBtn.disabled = true;
      var label = nextBtn.textContent;
      out.elapsedSec = Math.round((Date.now() - shownAt) / 100) / 10;
      out.snap = readForm ? readForm() : null;       // 文字の内容を、端末にも残す（歩のおわりの一覧と、直すときのため）
      var wasEditing = editing;
      KS.rec.stopAll();
      app.submit(item, out, {
        // ↓ この2つは、端末に回答をとっておけなかったときだけ呼ばれる（保存先に届くまで、この問題で待つ）
        onwait: function () {
          if (destroyed) return;
          lockForm(true);
          showWait('この端末に回答をとっておけないため、保存先に送っています。このままお待ちください…', false);
        },
        onretry: function () {
          if (destroyed) return;
          showWait('まだ送信できていません。電波のよい場所で、このままお待ちください。自動で送り直します。このページを閉じると、この問題の回答は消えてしまいます。', true);
        }
      }).then(function () {
        if (destroyed) return;
        showWait('');
        if (wasEditing) KS.toast('直した内容を保存しました。');
        advance();
      }, function (err) {
        if (destroyed) return;
        busy = false;
        nextBtn.disabled = false;
        showWait('');
        lockForm(false);
        var code = err && err.code;
        if (code === 'auth' || code === 'disabled' || code === 'closed' || code === 'stale') return;     // ログインし直しの案内が、別に出る
        if ((code === 'bad_request' || code === 'too_large') && err.message) {
          fail(err.message + '　直してから、もう一度「' + label + '」を押してください。');
        } else {
          fail('回答を保存できませんでした。もう一度「' + label + '」を押してください。');
        }
      });
    }

    if (!step || !all.length || !list.length) {
      body.appendChild(h('p', { class: 'hint', text: 'この歩には、いま答える問題がありません。' }));
      body.appendChild(h('div', { class: 'q__next' },
        h('button', { type: 'button', class: 'btn btn--primary btn--big', onclick: function () { app.replace('#/map'); } }, '地図にもどる')));
    } else {
      render();
    }

    return {
      el: el, title: app.stepPos(stepNo) + '歩目',
      guard: function () { return hasContent(); },
      destroy: function () { destroyed = true; destroyRecs(); KS.rec.stopAll(); }
    };
  };

  /* ============================================================
   * 歩の回答の一覧（歩きおえたときと、地図で歩きおえた歩を押したとき）
   * 回答は、1問ごとにもう保存してある。ここでは、書いた内容を見て、直したい問題だけを開き直せる。
   * ============================================================ */
  S.review = function (stepNo) {
    var app = KS.app, state = KS.state;
    var step = app.stepByNo(stepNo);
    var all = app.stepItems(stepNo);
    var fresh = app.isFresh(stepNo);          // いま歩きおえたところ：「これでよい」でクリアの画面へ
    var pill = syncPill();
    var name = app.stepPos(stepNo) + '歩目' + (step && step.title ? '　' + step.title : '');

    function line(cls, label, text) {
      return h('p', { class: 'rv__line ' + cls }, label ? h('span', { class: 'rv__label', text: label }) : null, h('span', { class: 'rv__text', text: text }));
    }
    function row(item, i) {
      var g = app.given(item.id);
      var prog = state.progress[item.id] || {};
      var status = (g && g.status) || prog.status || '回答済';
      var fu = KS.followUp(item.context);
      var hidden = item.type === '場面' || item.type === '選択';       // 提示語・例文を見せない設問は、場面を見出しにする
      var sayOnly = KS.sayOnly(item);
      var head = h('p', { class: 'rv__q' }, h('span', { class: 'rv__no', text: String(i + 1) }),
        h('span', { class: 'rv__prompt' }, KS.ruby(hidden ? fu.context : KS.promptText(item))));
      var lines = [];
      if (status !== '回答済') {
        lines.push(line('rv__line--status', '', '「' + status + '」として記録'));
        if (g && g.note) lines.push(line('', 'メモ', g.note));
      } else if (!g) {
        lines.push(line('rv__line--none', '', '答えてあります（書いた内容は、この端末には残っていません）'));
      } else {
        var ans = g.segs && g.segs.length ? g.segs.filter(Boolean).join(' ') : (g.answer || '');
        if (g.choice) {
          var opt = KS.choiceOptions(KS.choiceCandidates(item).length).filter(function (o) { return o.value === g.choice; })[0];
          lines.push(line('', 'えらんだ答え', opt ? opt.label : g.choice));
        }
        if (sayOnly && !ans) lines.push(line('rv__line--said', '', '録音しました'));
        else lines.push(line('rv__line--answer', '', ans || '（文字の回答なし）'));
        if (g.example) lines.push(line('', '例文', g.example));
        if (g.follow || g.followText) lines.push(line('', 'もう1つ', KS.plain(g.follow || g.followText)));
        if (g.note) lines.push(line('', sayOnly ? '備考' : 'ほかに', g.note));
      }
      return h('li', { class: 'rv' }, head, h('div', { class: 'rv__body' }, lines),
        h('button', { type: 'button', class: 'chip rv__fix', 'aria-label': (i + 1) + '問目を直す',
          onclick: function () { app.replace('#/step/' + stepNo + '/fix/' + (i + 1)); } },
          h('span', { class: 'chip__icon', svg: KS.icons.pencil }), h('span', { text: '直す' })));
    }

    var el = h('main', { class: 'page page--review' },
      h('div', { class: 'topbar' },
        fresh ? null : iconButton(KS.icons.back, '地図にもどる', function () { app.replace('#/map'); }),
        h('span', { class: 'topbar__spacer' }), pill.el),
      h('h1', { class: 'rv__title', text: name + 'の回答' }),
      say('listen', h('p', { text: fresh
        ? 'この歩で答えた内容です。直したいところがあれば「直す」を押してください。よければ、いちばん下の「これでよい」を押してください。'
        : 'この歩で答えた内容です。直したいところがあれば「直す」を押してください。' }), true),
      h('ol', { class: 'rvlist' }, all.map(row)),
      h('p', { class: 'hint', text: '録音は、ここでは聞けません。直した問題は、録音もしなおします（前の回答も、調査の記録には残ります）。' }),
      h('div', { class: 'btn-col rv__foot' },
        fresh
          ? h('button', { type: 'button', class: 'btn btn--primary btn--big', onclick: function () { app.clearFresh(stepNo); app.replace('#/clear/' + stepNo); } }, 'これでよい')
          : h('button', { type: 'button', class: 'btn btn--primary btn--big', onclick: function () { app.replace('#/map'); } }, '地図にもどる'),
        fresh ? null : h('button', { type: 'button', class: 'linkbtn rv__redo', onclick: function () { app.go('#/step/' + stepNo + '/redo'); } }, 'この歩を、はじめから全部こたえ直す'))
    );
    return { el: el, title: name + 'の回答', destroy: function () { pill.destroy(); } };
  };

  /* ============================================================
   * 歩クリア・ゴール
   * ============================================================ */
  S.clear = function (stepNo) {
    var app = KS.app;
    var steps = app.steps();
    var step = app.stepByNo(stepNo);
    var doneSteps = steps.filter(function (s) { return app.stepInfo(s.no).complete; }).length;
    var allDone = steps.length > 0 && doneSteps === steps.length;
    var info = step ? app.stepInfo(stepNo) : { total: 0 };
    var nextStep = null;
    for (var i = 0; i < steps.length; i++) if (!app.stepInfo(steps[i].no).complete) { nextStep = steps[i]; break; }
    var pill = syncPill();

    // 送信の状態を、大きく見せる（最後の回答が送られる前に、ページを閉じてしまわないように）
    var sendBox = h('div', { class: 'sendbox', role: 'status' });
    function drawSend(st) {
      var u = unsentInfo(st);
      sendBox.innerHTML = '';
      if (!u) {
        sendBox.className = 'sendbox sendbox--ok';
        KS.append(sendBox, [h('span', { class: 'sendbox__icon', svg: KS.icons.cloudOk }),
          h('div', { class: 'sendbox__body' },
            h('p', { class: 'sendbox__title', text: '回答はすべて送信されました' }),
            h('p', { class: 'sendbox__text', text: 'このページを閉じても大丈夫です。' }))]);
        return;
      }
      sendBox.className = 'sendbox sendbox--' + u.kind;
      KS.append(sendBox, [h('span', { class: 'sendbox__icon', svg: u.icon }),
        h('div', { class: 'sendbox__body' },
          h('p', { class: 'sendbox__title', text: u.title }),
          h('p', { class: 'sendbox__text', text: u.text }),
          u.retry ? h('button', { type: 'button', class: 'chip', onclick: function () { KS.sync.retryFailed(); } },
            h('span', { class: 'chip__icon', svg: KS.icons.redo }), h('span', { text: 'いま送り直す' })) : null)]);
    }
    var offSync = KS.api.demo ? null : KS.bus.on('sync', drawSend);
    if (!KS.api.demo) drawSend();

    var el = h('main', { class: 'page page--clear' },
      h('div', { class: 'topbar' }, h('span', { class: 'topbar__spacer' }), pill.el),
      h('div', { class: 'clear' },
        h('div', { class: 'clear__art', svg: KS.art.journey(doneSteps, steps.length || 1, true) }),
        h('div', { class: 'clear__mascot', svg: KS.art.mascot('cheer') }),
        h('h1', { class: 'clear__title' }, allDone ? 'ゴール！' : [h('span', { text: app.stepPos(stepNo) + '歩目' }), h('span', { text: 'クリア！' })]),
        h('p', { class: 'clear__text', text: allDone
          ? 'さいごまで歩きました。ご協力ありがとうございました。'
          : (step && step.title ? step.title + 'まで歩きました。' : '') + info.total + '問こたえました。' }),
        KS.api.demo ? null : sendBox,
        h('div', { class: 'btn-col' },
          nextStep ? h('button', { type: 'button', class: 'btn btn--primary btn--big', onclick: function () { app.replace('#/step/' + nextStep.no); } }, 'つぎの一歩へ') : null,
          h('button', { type: 'button', class: 'btn ' + (nextStep ? 'btn--plain' : 'btn--primary btn--big'), onclick: function () { app.replace('#/map'); } }, '地図にもどる'))
      ),
      KS.reducedMotion() ? null : h('div', { class: 'confetti', 'aria-hidden': 'true' }, confetti())
    );
    return {
      el: el, title: allDone ? 'ゴール' : app.stepPos(stepNo) + '歩目クリア',
      destroy: function () { pill.destroy(); if (offSync) offSync(); }
    };
  };

  function confetti() {
    var colors = ['#FF9A2E', '#FFD84D', '#37B679', '#2AA9C9', '#FF9FB2'];
    var out = [];
    for (var i = 0; i < 26; i++) {
      out.push(h('span', { class: 'confetti__bit', style: {
        left: (4 + (i * 37) % 92) + '%', background: colors[i % colors.length],
        animationDelay: ((i * 53) % 700) + 'ms', animationDuration: (1500 + (i * 97) % 900) + 'ms',
        transform: 'rotate(' + ((i * 47) % 360) + 'deg)'
      } }));
    }
    return out;
  }
})();
