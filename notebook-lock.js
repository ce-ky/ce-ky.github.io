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

  var lock = document.getElementById('notebook-lock');
  var content = document.getElementById('locked-content');
  if (!lock || !content) return;

  var bar = document.getElementById('lock-bar');
  var unlockForm = document.getElementById('lock-unlock');
  var passwordInput = document.getElementById('lock-password');
  var errorEl = document.getElementById('lock-error');
  var stored = lock.getAttribute('data-password') || '';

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

  // state: 'open' shows the page; 'unlock' shows the password form.
  function show(state) {
    var open = state === 'open';
    lock.hidden = open;
    content.hidden = !open;
    if (bar) bar.hidden = !open;
    unlockForm.hidden = state !== 'unlock';
    if (state === 'unlock') passwordInput.focus();
  }

  function setError(text) {
    errorEl.textContent = text;
  }

  unlockForm.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!parse(stored)) {
      setError('网站上保存的密码设置格式不对，需要重新设置密码。');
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

  // Only a remembered unlock of the *current* fingerprint counts, so
  // changing the password locks every device again.
  if (parse(stored) && remembered() === stored) show('open');
  else show('unlock');
})();
