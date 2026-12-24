// Corrections from conversation practice: what I said, the correct version,
// and the point behind it. The page centres on a flashcard (我说的 on the
// front, 正确说法 on the back); the same records are listed in a table under
// 全部记录. All data lives behind the notebook API on the Cloudflare Worker
// (admin/oauth-worker/notebook.js); this page keeps only the session token
// (and the last language used) in localStorage.
(function () {
  var TOKEN_KEY = 'notebookToken';
  var LANGUAGE_KEY = 'notebookLanguage';

  var root = document.getElementById('nb');
  if (!root) return;
  var api = (root.getAttribute('data-api') || '').replace(/\/+$/, '');

  function $(id) { return document.getElementById(id); }
  var loginForm = $('nb-login');
  var passwordInput = $('nb-password');
  var loginError = $('nb-login-error');
  var app = $('nb-app');
  var form = $('nb-form');
  var saidInput = $('nb-said');
  var correctInput = $('nb-correct');
  var noteInput = $('nb-note');
  var exampleInput = $('nb-example');
  var languageInput = $('nb-language');
  var moreLabel = $('nb-more-label');
  var languageOptions = $('nb-languages');
  var saveButton = $('nb-save');
  var formError = $('nb-form-error');
  var filterBar = $('nb-filter');
  var listStatus = $('nb-list-status');
  var list = $('nb-list');
  var panel = $('nb-panel');
  var addButton = $('nb-add');
  var deckEl = $('nb-deck');
  var card = $('nb-card');
  var cardInner = card.querySelector('.nb-card-inner');
  var front = card.querySelector('.nb-front');
  var back = card.querySelector('.nb-back');
  var cardSaid = $('nb-card-said');
  var cardCorrect = $('nb-card-correct');
  var cardNote = $('nb-card-note');
  var cardExample = $('nb-card-example');
  var prevButton = $('nb-prev');
  var nextButton = $('nb-next');
  var allLabel = $('nb-all-label');
  var shuffleButton = $('nb-shuffle');

  var MESSAGES = {
    wrong_password: '密码不对',
    too_many_attempts: '试错太多次了，15 分钟后再试。',
    not_configured: 'Cloudflare 上还没设置好（数据库或密码），设置好之后才能用。',
    offline: '连不上 Cloudflare，稍后再试。',
    signed_out: '需要重新输入密码。',
  };

  var EMPTY = '还没有记录，点 ＋ 添加第一条。';

  var records = [];
  var filter = '';

  // The card: which record it shows (by id, so a re-render keeps it), its
  // place in the deck, and whether its back is showing.
  var loaded = false;
  var currentId = null;
  var lastIndex = 0;
  var flipped = false;
  var shownId = null;  // the record the card showed last time it was drawn
  var shuffled = false;  // 打乱: the deck follows shuffleOrder (record ids)
  var shuffleOrder = [];
  var touchX = null;
  var touchY = 0;
  var swipedAt = 0;

  // ---------- storage ----------

  function load(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }

  function store(key, value) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
    } catch (e) { /* storage blocked: you'll just be asked again */ }
  }

  // ---------- API ----------

  // Resolves to {status, data}. Rejects only when the request never got an
  // answer (offline, Worker unreachable).
  function call(method, path, body) {
    var headers = {};
    var token = load(TOKEN_KEY);
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(api + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { /* not JSON */ }
        if (res.status === 401 && path !== '/notebook/login') signOut(MESSAGES.signed_out);
        return { status: res.status, data: data };
      });
    });
  }

  // ---------- views ----------

  function showLogin(message) {
    app.hidden = true;
    loginForm.hidden = false;
    loginError.textContent = message || '';
    passwordInput.value = '';
    passwordInput.focus();
  }

  function showApp() {
    loginForm.hidden = true;
    app.hidden = false;
    loginError.textContent = '';
  }

  // The entry panel: hidden until ＋. Closing it leaves the fields alone, so
  // an accidental close (or Esc) loses nothing.
  function openPanel() {
    panel.hidden = false;
    root.classList.add('nb-panel-open');
    addButton.setAttribute('aria-expanded', 'true');
    saidInput.focus();
  }

  function closePanel() {
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    panel.hidden = true;
    root.classList.remove('nb-panel-open');
    addButton.setAttribute('aria-expanded', 'false');
  }

  function signOut(message) {
    closePanel();
    store(TOKEN_KEY, '');
    records = [];
    filter = '';
    loaded = false;
    currentId = null;
    lastIndex = 0;
    flipped = false;
    shuffled = false;
    shuffleOrder = [];
    render();
    showLogin(message);
  }

  function refresh() {
    listStatus.textContent = '加载中…';
    return call('GET', '/notebook/corrections').then(function (res) {
      if (res.status === 200 && res.data && Array.isArray(res.data.corrections)) {
        records = res.data.corrections;
        loaded = true;
        listStatus.textContent = '';
        render();
      } else if (res.status === 503) {
        listStatus.textContent = MESSAGES.not_configured;
      } else if (res.status !== 401) {
        listStatus.textContent = MESSAGES.offline;
      }
    }, function () {
      listStatus.textContent = MESSAGES.offline;
    });
  }

  function formatDate(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    function two(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function languages() {
    var seen = [];
    records.forEach(function (r) {
      if (r.language && seen.indexOf(r.language) === -1) seen.push(r.language);
    });
    return seen;
  }

  function renderFilter(langs) {
    filterBar.textContent = '';
    filterBar.hidden = langs.length === 0;
    [''].concat(langs).forEach(function (lang) {
      var button = el('button', lang === filter ? 'active' : '', lang || '全部');
      button.type = 'button';
      button.setAttribute('data-language', lang);
      button.setAttribute('aria-pressed', String(lang === filter));
      button.addEventListener('click', function () {
        filter = lang;
        currentId = null;
        lastIndex = 0;
        render();
      });
      filterBar.appendChild(button);
    });
  }

  function cell(className, text) {
    return el('td', className, text);
  }

  // One table row; columns follow the header in index.html:
  // 日期 | 语言 | 我说的 | 正确说法 | 要点 | 例句 | 删除
  function renderItem(r) {
    var row = el('tr', 'nb-item');
    row.setAttribute('data-id', r.id);

    row.appendChild(cell('nb-date', formatDate(r.created_at)));
    var lang = cell('nb-lang-cell');
    if (r.language) lang.appendChild(el('span', 'nb-lang', r.language));
    row.appendChild(lang);
    var said = cell('nb-said-cell');
    said.appendChild(el('del', 'nb-said', r.said));
    row.appendChild(said);
    row.appendChild(cell('nb-correct', r.correct));
    row.appendChild(cell('nb-note', r.note || ''));
    row.appendChild(cell('nb-example', r.example || ''));

    var del = el('button', 'nb-delete', '删除');
    del.type = 'button';
    del.addEventListener('click', function () { remove(r, del); });
    var actions = cell('nb-actions-cell');
    actions.appendChild(del);
    row.appendChild(actions);
    return row;
  }

  function render() {
    var langs = languages();
    if (filter && langs.indexOf(filter) === -1) filter = '';
    renderFilter(langs);

    languageOptions.textContent = '';
    langs.forEach(function (lang) {
      var option = document.createElement('option');
      option.value = lang;
      languageOptions.appendChild(option);
    });

    list.textContent = '';
    var shown = records.filter(function (r) { return !filter || r.language === filter; });
    shown.forEach(function (r) { list.appendChild(renderItem(r)); });
    allLabel.textContent = '全部记录（' + shown.length + '）';
    renderCard();
  }

  // ---------- the card ----------

  // The cards in the order they're shown: the filtered records, newest first,
  // or in the 打乱 order.
  function deck() {
    var shown = records.filter(function (r) { return !filter || r.language === filter; });
    if (!shuffled) return shown;
    var byId = {};
    shown.forEach(function (r) { byId[r.id] = r; });
    return shuffleOrder.map(function (id) { return byId[id]; }).filter(Boolean);
  }

  // A random order of the given ids (Fisher–Yates, on a copy).
  function shuffleIds(ids) {
    var a = ids.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  function fillMeta(face, r, position) {
    var lang = face.querySelector('.nb-lang');
    lang.textContent = (r && r.language) || '';
    lang.hidden = !(r && r.language);
    face.querySelector('.nb-card-pos').textContent = position;
  }

  function fillOptional(node, text) {
    node.textContent = text || '';
    node.hidden = !text;
  }

  // Only the face that's showing is read out, so the answer isn't announced
  // before the card is turned.
  function showSide() {
    card.classList.toggle('nb-flipped', flipped);
    front.setAttribute('aria-hidden', String(flipped));
    back.setAttribute('aria-hidden', String(!flipped));
  }

  // Shows the current record (by id). If it's gone (deleted, filtered out),
  // the card that took its place does: after a delete that's the next one,
  // wrapping to the first. A card stays flipped only if it's the same card.
  function renderCard() {
    var cards = deck();
    deckEl.hidden = !loaded;
    var index = -1;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].id === currentId) index = i;
    }
    if (index === -1) index = lastIndex < cards.length ? lastIndex : 0;
    var r = cards[index];
    currentId = r ? r.id : null;
    lastIndex = r ? index : 0;
    var changed = currentId !== shownId;
    if (changed) flipped = false;
    shownId = currentId;

    var position = r ? (index + 1) + ' / ' + cards.length : '';
    fillMeta(front, r, position);
    fillMeta(back, r, position);
    cardSaid.textContent = r ? r.said : EMPTY;
    cardCorrect.textContent = r ? r.correct : '';
    fillOptional(cardNote, r && r.note);
    fillOptional(cardExample, r && r.example);
    card.classList.toggle('nb-empty', !r);
    prevButton.hidden = cards.length < 2;
    nextButton.hidden = cards.length < 2;
    shuffleButton.hidden = cards.length < 2;
    shuffleButton.classList.toggle('active', shuffled);
    shuffleButton.setAttribute('aria-pressed', String(shuffled));
    // A new card that was showing its back snaps to the front without the
    // turn: turning back would show the new card's answer on the way.
    if (changed && card.classList.contains('nb-flipped')) {
      cardInner.style.transition = 'none';
      showSide();
      void cardInner.offsetWidth;  // apply the snap before the transition comes back
      cardInner.style.transition = '';
    } else {
      showSide();
    }
  }

  // Shows the card at index (wrapping around both ends), front up.
  function showCard(index) {
    var cards = deck();
    if (!cards.length) return;
    lastIndex = ((index % cards.length) + cards.length) % cards.length;
    currentId = cards[lastIndex].id;
    flipped = false;
    renderCard();
  }

  function move(delta) {
    showCard(lastIndex + delta);
  }

  function setFlipped(on) {
    if (currentId === null) return;
    flipped = on;
    showSide();
  }

  function updateMoreLabel() {
    var lang = languageInput.value.trim();
    moreLabel.textContent = '更多：例句、语言' + (lang ? '（' + lang + '）' : '');
  }

  // ---------- actions ----------

  loginForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    loginError.textContent = '验证中…';
    call('POST', '/notebook/login', { password: passwordInput.value })
      .then(function (res) {
        if (res.status === 200 && res.data && res.data.token) {
          store(TOKEN_KEY, res.data.token);
          passwordInput.value = '';
          showApp();
          refresh();
          addButton.focus();
          return;
        }
        var code = res.data && res.data.error;
        loginError.textContent = MESSAGES[code] || MESSAGES.offline;
        passwordInput.select();
      }, function () {
        loginError.textContent = MESSAGES.offline;
      })
      .then(function () { button.disabled = false; });
  });

  function save() {
    var record = {
      said: saidInput.value.trim(),
      correct: correctInput.value.trim(),
      note: noteInput.value.trim(),
      example: exampleInput.value.trim(),
      language: languageInput.value.trim(),
    };
    if (!record.said || !record.correct) {
      formError.textContent = '请填写"我说的"和"正确说法"。';
      (record.said ? correctInput : saidInput).focus();
      return;
    }
    saveButton.disabled = true;
    formError.textContent = '保存中…';
    call('POST', '/notebook/corrections', record)
      .then(function (res) {
        if (res.status === 201 && res.data && res.data.id !== undefined) {
          records.unshift(res.data);
          if (filter && res.data.language !== filter) filter = '';
          currentId = res.data.id;
          if (shuffled) shuffleOrder.unshift(res.data.id);
          store(LANGUAGE_KEY, record.language);
          saidInput.value = '';
          correctInput.value = '';
          noteInput.value = '';
          exampleInput.value = '';
          formError.textContent = '';
          render();
          saidInput.focus();
        } else if (res.status === 400) {
          formError.textContent = '有一格内容太长了（每格最多 2000 字），改短一点再保存。';
        } else if (res.status === 503) {
          formError.textContent = MESSAGES.not_configured;
        } else if (res.status === 401) {
          // signOut() already showed the password form; this shows after it.
          formError.textContent = '还没保存：重新输入密码后再点一次保存（内容还在）。';
        } else {
          formError.textContent = '没保存上，稍后再点一次保存（内容还在）。';
        }
      }, function () {
        formError.textContent = '没保存上：' + MESSAGES.offline + '内容还在，可以再点一次保存。';
      })
      .then(function () { saveButton.disabled = false; });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    save();
  });

  form.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      save();
    }
  });

  languageInput.addEventListener('input', updateMoreLabel);

  function remove(record, button) {
    if (!window.confirm('删除这条记录？\n\n' + record.said + '\n→ ' + record.correct)) return;
    button.disabled = true;
    call('DELETE', '/notebook/corrections/' + record.id).then(function (res) {
      if (res.status === 204 || res.status === 404) {
        records = records.filter(function (r) { return r.id !== record.id; });
        shuffleOrder = shuffleOrder.filter(function (id) { return id !== record.id; });
        listStatus.textContent = '';
        render();
      } else if (res.status !== 401) {
        button.disabled = false;
        listStatus.textContent = '没删掉，稍后再试。';
      }
    }, function () {
      button.disabled = false;
      listStatus.textContent = '没删掉：' + MESSAGES.offline;
    });
  }

  $('nb-lock').addEventListener('click', function () {
    signOut('');
  });

  // ＋ opens the panel, or just puts the cursor back in 我说的 if it's open.
  // Recall practice: 正确说法 and 例句 are blurred (style.css); clicking or
  // tapping one keeps it shown, and again blurs it.
  list.addEventListener('click', function (event) {
    var td = event.target.closest('td.nb-correct, td.nb-example');
    if (td) td.classList.toggle('nb-revealed');
  });

  addButton.addEventListener('click', function () {
    if (panel.hidden) openPanel();
    else saidInput.focus();
  });

  $('nb-close').addEventListener('click', closePanel);

  // The card: a click anywhere on it turns it over; the arrows (outside it)
  // change the card, and so does a sideways swipe on a phone. The click a
  // browser may send right after a swipe doesn't turn it.
  card.addEventListener('click', function () {
    if (Date.now() - swipedAt < 500) return;
    setFlipped(!flipped);
  });
  prevButton.addEventListener('click', function () { move(-1); });
  nextButton.addEventListener('click', function () { move(1); });

  card.addEventListener('touchstart', function (event) {
    if (event.touches.length !== 1) { touchX = null; return; }
    touchX = event.touches[0].clientX;
    touchY = event.touches[0].clientY;
  }, { passive: true });

  card.addEventListener('touchend', function (event) {
    if (touchX === null) return;
    var touch = event.changedTouches[0];
    var dx = touch.clientX - touchX;
    var dy = touch.clientY - touchY;
    touchX = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      swipedAt = Date.now();
      move(dx < 0 ? 1 : -1);
    }
  }, { passive: true });

  // 打乱: a fresh random order each time it's turned on; off is newest first.
  shuffleButton.addEventListener('click', function () {
    shuffled = !shuffled;
    shuffleOrder = shuffled ? shuffleIds(records.map(function (r) { return r.id; })) : [];
    currentId = null;
    lastIndex = 0;
    renderCard();
  });

  // A mouse click (or tap) on an arrow, a toolbar button or 全部记录 doesn't
  // leave focus there, so Space then turns the card instead of pressing that
  // control again. Keyboard presses (detail 0) keep their focus.
  app.addEventListener('click', function (event) {
    if (!event.detail || !event.target.closest) return;
    var control = event.target.closest('#nb-deck button, .nb-toolbar button, #nb-all > summary');
    if (control) control.blur();
  });

  // Esc closes the panel. ← → change the card and Space / Enter turn it, but
  // not while typing or with a modifier held; Space / Enter also leave a
  // focused button or link alone (it has its own).
  document.addEventListener('keydown', function (event) {
    if (app.hidden) return;
    if (event.key === 'Escape') {
      if (!panel.hidden) closePanel();
      return;
    }
    if (deckEl.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    var target = event.target;
    if (!target.closest || target.closest('input, textarea, select, [contenteditable], #nb-panel')) return;
    if (event.key === ' ' || event.key === 'Enter') {
      if (target.closest('button, summary, a')) return;
      event.preventDefault();
      setFlipped(!flipped);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      move(1);
    }
  });

  // ---------- start ----------

  languageInput.value = load(LANGUAGE_KEY);
  updateMoreLabel();
  if (load(TOKEN_KEY)) {
    showApp();
    refresh();
  } else {
    showLogin('');
  }
})();
