// Corrections from conversation practice: what I said, the correct version,
// and the point behind it. All data lives behind the notebook API on the
// Cloudflare Worker (admin/oauth-worker/notebook.js); this page keeps only
// the session token (and the last language used) in localStorage.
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
    render();
    showLogin(message);
  }

  function refresh() {
    listStatus.textContent = '加载中…';
    return call('GET', '/notebook/corrections').then(function (res) {
      if (res.status === 200 && res.data && Array.isArray(res.data.corrections)) {
        records = res.data.corrections;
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
    if (!records.length && !listStatus.textContent) listStatus.textContent = EMPTY;
    else if (records.length && listStatus.textContent === EMPTY) listStatus.textContent = '';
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

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !panel.hidden && !app.hidden) closePanel();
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
