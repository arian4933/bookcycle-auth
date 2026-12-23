(function () {
  'use strict';

  const USERS_KEY = 'book_users';
  const SESSION_KEY = 'book_current_user';
  const LOCK_KEY = 'book_login_lock';
  const REMEMBER_KEY = 'book_remember_account';
  const LOCK_LIMIT = 5;
  const LOCK_MS = 5 * 60 * 1000;

  function $(id) {
    return document.getElementById(id);
  }

  function getUsers() {
    try {
      return JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
    } catch (e) {
      return [];
    }
  }

  function saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }

  function getCurrentUser() {
    try {
      return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    } catch (e) {
      return null;
    }
  }

  function setCurrentUser(user) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({
      username: user.username,
      account: user.account,
      email: user.email || '',
      createdAt: user.createdAt
    }));
  }

  function clearCurrentUser() {
    sessionStorage.removeItem(SESSION_KEY);
  }

  function normalizeAccount(value) {
    return String(value || '').trim().toLowerCase();
  }

  function checkUsername(value) {
    const v = String(value || '').trim();
    if (!v) return '用户名不能为空';
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(v)) {
      return '用户名需为3-16位字母、数字或下划线';
    }
    return '';
  }

  function checkAccount(value) {
    const v = String(value || '').trim();
    if (!v) return '学号/邮箱不能为空';
    const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const studentId = /^\d{6,20}$/;
    if (!email.test(v) && !studentId.test(v)) {
      return '请输入6-20位学号或有效邮箱';
    }
    return '';
  }

  function checkPassword(value) {
    const v = String(value || '');
    if (!v) return '密码不能为空';
    if (v.length < 8) return '密码至少8位';
    if (!/[a-zA-Z]/.test(v) || !/\d/.test(v)) {
      return '密码需同时包含字母和数字';
    }
    return '';
  }

  function checkConfirm(value, password) {
    if (!value) return '请再次输入密码';
    if (value !== password) return '两次密码输入不一致';
    return '';
  }

  function setHint(id, message, isError) {
    const el = $(id);
    if (!el) return;
    el.textContent = message;
    el.className = 'hint' + (isError ? ' error' : '');
  }

  function setFormMessage(message, type) {
    const el = $('formMessage');
    if (!el) return;
    el.textContent = message;
    el.className = 'form-message' + (type ? ' ' + type : '');
  }

  function generateSalt() {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map(function (b) { return b.toString(16).padStart(2, '0'); })
      .join('');
  }

  async function hashPassword(password, salt) {
    if (!window.crypto || !crypto.subtle) {
      throw new Error('当前环境不支持 crypto.subtle，请通过 localhost 或 HTTPS 访问');
    }
    const data = new TextEncoder().encode(salt + password);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map(function (b) { return b.toString(16).padStart(2, '0'); })
      .join('');
  }

  function passwordStrength(value) {
    let score = 0;
    if (value.length >= 8) score++;
    if (/[a-zA-Z]/.test(value) && /\d/.test(value)) score++;
    if (/[^a-zA-Z0-9]/.test(value) || value.length >= 12) score++;
    return score;
  }

  function updateStrength() {
    const input = $('password');
    const bar = $('strengthBar');
    if (!input || !bar) return;

    const score = passwordStrength(input.value);
    const labels = ['', '弱', '中', '强'];
    bar.style.width = (score * 33.33) + '%';
    bar.textContent = labels[score] || '';
    bar.dataset.level = String(score);
  }

  function validateField(id) {
    let message = '';

    if (id === 'username') {
      message = checkUsername($('username').value);
    } else if (id === 'account') {
      message = checkAccount($('account').value);
    } else if (id === 'password') {
      message = checkPassword($('password').value);
    } else if (id === 'confirmPassword') {
      message = checkConfirm($('confirmPassword').value, $('password').value);
    }

    setHint(id + 'Hint', message, !!message);
    return !message;
  }

  function initRegister() {
    const form = $('registerForm');
    if (!form) return;

    const fields = ['username', 'account', 'password', 'confirmPassword'];

    fields.forEach(function (id) {
      const input = $(id);
      if (!input) return;

      input.addEventListener('input', function () {
        validateField(id);
        if (id === 'password') {
          validateField('confirmPassword');
          updateStrength();
        }
      });
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();

      let ok = true;
      fields.forEach(function (id) {
        if (!validateField(id)) ok = false;
      });

      if (!$('agree').checked) {
        setFormMessage('请先勾选同意用户协议', 'error');
        ok = false;
      }

      if (!ok) return;

      const users = getUsers();
      const username = $('username').value.trim();
      const account = $('account').value.trim();

      if (users.some(function (u) {
        return u.username.toLowerCase() === username.toLowerCase();
      })) {
        setHint('usernameHint', '用户名已存在', true);
        setFormMessage('注册失败：用户名已存在', 'error');
        return;
      }

      if (users.some(function (u) {
        return u.account.toLowerCase() === account.toLowerCase();
      })) {
        setHint('accountHint', '该学号/邮箱已注册', true);
        setFormMessage('注册失败：该学号/邮箱已注册', 'error');
        return;
      }

      const btn = $('registerBtn');
      btn.disabled = true;
      btn.textContent = '提交中...';

      try {
        const salt = generateSalt();
        const passwordHash = await hashPassword($('password').value, salt);

        const user = {
          username: username,
          account: account,
          email: account.indexOf('@') > -1 ? account : '',
          salt: salt,
          passwordHash: passwordHash,
          createdAt: new Date().toISOString()
        };

        users.push(user);
        saveUsers(users);

        setFormMessage('注册成功，即将跳转登录...', 'success');
        setTimeout(function () {
          location.href = 'login.html';
        }, 900);
      } catch (err) {
        console.error(err);
        setFormMessage('注册失败：请通过 localhost 或 HTTPS 访问页面', 'error');
        btn.disabled = false;
        btn.textContent = '注册';
      }
    });
  }

  function readLock() {
    try {
      return JSON.parse(localStorage.getItem(LOCK_KEY) || '{}');
    } catch (e) {
      return {};
    }
  }

  function writeLock(lock) {
    localStorage.setItem(LOCK_KEY, JSON.stringify(lock));
  }

  function getLockMessage(account) {
    const key = normalizeAccount(account);
    const lock = readLock();
    const item = lock[key];

    if (item && item.count >= LOCK_LIMIT && Date.now() < item.until) {
      const minutes = Math.ceil((item.until - Date.now()) / 60000);
      return '尝试次数过多，请' + minutes + '分钟后再试';
    }
    return '';
  }

  function recordFail(account) {
    const key = normalizeAccount(account);
    const lock = readLock();
    const now = Date.now();
    let item = lock[key];

    if (!item || now >= item.until) {
      item = { count: 0, until: 0 };
    }

    item.count++;
    if (item.count >= LOCK_LIMIT) {
      item.until = now + LOCK_MS;
    }

    lock[key] = item;
    writeLock(lock);
  }

  function clearFail(account) {
    const key = normalizeAccount(account);
    const lock = readLock();
    delete lock[key];
    writeLock(lock);
  }

  function initLogin() {
    const form = $('loginForm');
    if (!form) return;

    const remembered = localStorage.getItem(REMEMBER_KEY);
    if (remembered && $('loginAccount')) {
      $('loginAccount').value = remembered;
    }

    form.addEventListener('submit', async function (event) {
      event.preventDefault();

      const account = $('loginAccount').value.trim();
      const password = $('loginPassword').value;

      if (!account || !password) {
        setFormMessage('请输入账号和密码', 'error');
        return;
      }

      const lockMessage = getLockMessage(account);
      if (lockMessage) {
        setFormMessage(lockMessage, 'error');
        return;
      }

      const btn = $('loginBtn');
      btn.disabled = true;
      btn.textContent = '登录中...';

      try {
        const users = getUsers();
        const key = normalizeAccount(account);

        const user = users.find(function (u) {
          return u.username.toLowerCase() === key ||
                 u.account.toLowerCase() === key;
        });

        let ok = false;
        if (user) {
          const hash = await hashPassword(password, user.salt);
          ok = hash === user.passwordHash;
        }

        if (!ok) {
          recordFail(account);
          setFormMessage('账号或密码错误', 'error');
          btn.disabled = false;
          btn.textContent = '登录';
          return;
        }

        clearFail(account);
        setCurrentUser(user);

        if ($('rememberAccount') && $('rememberAccount').checked) {
          localStorage.setItem(REMEMBER_KEY, account);
        } else {
          localStorage.removeItem(REMEMBER_KEY);
        }

        location.href = 'profile.html';
      } catch (err) {
        console.error(err);
        setFormMessage('登录失败：请通过 localhost 或 HTTPS 访问页面', 'error');
        btn.disabled = false;
        btn.textContent = '登录';
      }
    });
  }

  function initProfile() {
    if (document.body.dataset.page !== 'profile') return;

    const user = getCurrentUser();
    if (!user) {
      location.replace('login.html');
      return;
    }

    const setText = function (id, value) {
      const el = $(id);
      if (el) el.textContent = value;
    };

    setText('profileUsername', user.username || '-');
    setText('profileAccount', user.account || '-');
    setText('profileCreatedAt', user.createdAt
      ? new Date(user.createdAt).toLocaleString('zh-CN')
      : '-');
    setText('profilePublished', '0');

    const logoutBtn = $('logoutBtn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        clearCurrentUser();
        location.href = 'login.html';
      });
    }
  }

  function initToggles() {
    document.querySelectorAll('[data-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const input = $(btn.dataset.toggle);
        if (!input) return;

        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? '隐藏' : '显示';
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initToggles();

    const page = document.body.dataset.page;
    if (page === 'register') initRegister();
    if (page === 'login') initLogin();
    if (page === 'profile') initProfile();
  });
})();
