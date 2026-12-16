// Password lock for pages marked `locked: true` (the learning notebook).
//
// What this does and doesn't protect: it keeps out people who merely open
// the URL. The page content is still in the HTML source (and in this public
// repo), so anyone who views source can read it without the password. What
// it does protect is the password itself: the site only stores a PBKDF2
// fingerprint of it (site.notebook_password, rendered into data-password),
// slow enough to make guessing the password back from it impractical.
//
// Fingerprint format: pbkdf2-sha256$<iterations>$<salt base64>$<hash base64>
(function () {
  var STORAGE_KEY = 'notebookUnlocked';
  var PREFIX = 'pbkdf2-sha256';
  var ITERATIONS = 600000;
  var MIN_LENGTH = 6;

  var lock = document.getElementById('notebook-lock');
  var content = document.getElementById('locked-content');
  if (!lock || !content) return;

  var bar = document.getElementById('lock-bar');
  var unlockForm = document.getElementById('lock-unlock');
  var passwordInput = document.getElementById('lock-password');
  var errorEl = document.getElementById('lock-error');
  var setupForm = document.getElementById('lock-setup');
  var setupTitle = document.getElementById('lock-setup-title');
  var newInput = document.getElementById('lock-new');
  var confirmInput = document.getElementById('lock-confirm');
  var setupError = document.getElementById('lock-setup-error');
  var cancelButton = document.getElementById('lock-cancel');
  var result = document.getElementById('lock-result');
  var lineOutput = document.getElementById('lock-line');
  var copyButton = document.getElementById('lock-copy');
  var stored = lock.getAttribute('data-password') || '';
  // Where 返回 on the set-up form goes: 'open', 'unlock', or null when
  // there's no password yet and set-up is the only thing to show.
  var returnTo = null;

  function toB64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }

  function fromB64(str) {
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // Returns {iterations, salt, hash} or null if `fp` isn't a fingerprint.
  function parse(fp) {
    var parts = fp.split('$');
    if (parts.length !== 4 || parts[0] !== PREFIX) return null;
    var iterations = Number(parts[1]);
    if (!Number.isInteger(iterations) || iterations < 1) return null;
    try {
      var salt = fromB64(parts[2]);
      var hash = fromB64(parts[3]);
      if (!salt.length || hash.length !== 32) return null;
      return { iterations: iterations, salt: salt, hash: toB64(hash) };
    } catch (e) {
      return null;
    }
  }

  function fingerprint(password, salt, iterations) {
    var subtle = window.crypto && window.crypto.subtle;
    if (!subtle) return Promise.reject(new Error('no-webcrypto'));
    return subtle
      .importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
      .then(function (key) {
        return subtle.deriveBits(
          { name: 'PBKDF2', hash: 'SHA-256', salt: salt, iterations: iterations }, key, 256);
      })
      .then(function (bits) {
        return [PREFIX, iterations, toB64(salt), toB64(new Uint8Array(bits))].join('$');
      });
  }

  function verify(password, fp) {
    var p = parse(fp);
    if (!p) return Promise.resolve(false);
    return fingerprint(password, p.salt, p.iterations).then(function (candidate) {
      return candidate.split('$')[3] === p.hash;
    });
  }

  function remembered() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (e) { return null; }
  }

  function remember(value) {
    try {
      if (value) localStorage.setItem(STORAGE_KEY, value);
      else localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* storage blocked: unlock just won't be remembered */ }
  }

  // state: 'open' shows the page; 'unlock' the password form; 'setup' the
  // set/change-password form.
  function show(state) {
    var open = state === 'open';
    lock.hidden = open;
    content.hidden = !open;
    if (bar) bar.hidden = !open;
    unlockForm.hidden = state !== 'unlock';
    setupForm.hidden = state !== 'setup';
    if (state === 'unlock') passwordInput.focus();
    if (state === 'setup') newInput.focus();
  }

  function openSetup(title, from) {
    returnTo = from;
    setupTitle.textContent = title;
    cancelButton.hidden = !from;
    newInput.value = '';
    confirmInput.value = '';
    setupError.textContent = '';
    result.hidden = true;
    lineOutput.value = '';
    show('setup');
  }

  function setError(text) {
    errorEl.textContent = text;
  }

  unlockForm.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!parse(stored)) {
      setError('网站上保存的密码设置格式不对，点下面的"重新设置"生成一个新的。');
      return;
    }
    var button = unlockForm.querySelector('button[type="submit"]');
    button.disabled = true;
    setError('验证中…');
    verify(passwordInput.value, stored)
      .then(function (ok) {
        if (ok) {
          remember(stored);
          passwordInput.value = '';
          setError('');
          show('open');
        } else {
          setError('密码不对');
          passwordInput.select();
        }
      })
      .catch(function () {
        setError('这个浏览器没法验证密码，换一个浏览器试试。');
      })
      .then(function () {
        button.disabled = false;
      });
  });

  document.getElementById('lock-relock').addEventListener('click', function () {
    remember(null);
    show('unlock');
  });

  document.getElementById('lock-change').addEventListener('click', function () {
    openSetup('改密码', 'open');
  });

  document.getElementById('lock-forgot').addEventListener('click', function () {
    openSetup('重新设置密码', 'unlock');
  });

  cancelButton.addEventListener('click', function () {
    if (returnTo) show(returnTo);
  });

  setupForm.addEventListener('submit', function (event) {
    event.preventDefault();
    result.hidden = true;
    if (newInput.value.length < MIN_LENGTH) {
      setupError.textContent = '密码至少要 ' + MIN_LENGTH + ' 个字符。';
      return;
    }
    if (newInput.value !== confirmInput.value) {
      setupError.textContent = '两次输入的密码不一样。';
      return;
    }
    var button = setupForm.querySelector('button[type="submit"]');
    button.disabled = true;
    setupError.textContent = '生成中…';
    var salt = window.crypto.getRandomValues(new Uint8Array(16));
    fingerprint(newInput.value, salt, ITERATIONS)
      .then(function (fp) {
        lineOutput.value = 'notebook_password: "' + fp + '"';
        copyButton.textContent = '复制';
        result.hidden = false;
        setupError.textContent = '';
        newInput.value = '';
        confirmInput.value = '';
      })
      .catch(function () {
        setupError.textContent = '这个浏览器没法生成密码，换一个浏览器试试。';
      })
      .then(function () {
        button.disabled = false;
      });
  });

  copyButton.addEventListener('click', function () {
    function done() { copyButton.textContent = '已复制'; }
    function fallback() {
      lineOutput.select();
      try { if (document.execCommand('copy')) done(); } catch (e) { /* leave it selected */ }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lineOutput.value).then(done, fallback);
    } else {
      fallback();
    }
  });

  // Only a remembered unlock of the *current* fingerprint counts, so
  // changing the password locks every device again.
  if (!stored) openSetup('设置密码', null);
  else if (parse(stored) && remembered() === stored) show('open');
  else show('unlock');
})();
