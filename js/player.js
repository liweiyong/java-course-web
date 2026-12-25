/* ============================================================
   课程播放器逻辑
   路由 #chNN/sN / 章节树 / 原文注入 / 样式隔离 / 复制增强 / 进度
   ============================================================ */
(function () {
  'use strict';

  var DATA = window.COURSE_DATA || [];
  var RAW_CSS = window.COURSE_CSS || '';
  var totalLessons = DATA.reduce(function (a, c) { return a + c.sections.length; }, 0);
  var STORE_KEY = 'java-player-progress';
  var visited = loadProgress();

  var listEl = document.getElementById('chapterList');
  var bodyEl = document.getElementById('lessonBody');
  var crumbsEl = document.getElementById('crumbs');
  var prevBtn = document.getElementById('prevBtn');
  var nextBtn = document.getElementById('nextBtn');
  var fracEl = document.getElementById('progressFrac');
  var pctEl = document.getElementById('progressPct');
  var barEl = document.getElementById('progressBar');
  var sidebar = document.getElementById('sidebar');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var tweenTokens = new WeakMap();
  var lastDone = 0, lastPct = 0;

  var current = { ch: 1, sec: 1 };

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveProgress() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(visited)); } catch (e) {}
  }
  function key(ch, sec) { return ch + '-' + sec; }
  function isVisited(ch, sec) { return visited.indexOf(key(ch, sec)) !== -1; }
  function markVisited(ch, sec) {
    var k = key(ch, sec);
    if (visited.indexOf(k) === -1) { visited.push(k); saveProgress(); }
  }

  /* ---------- 样式隔离：把原教材 CSS 限定在 .lesson-body 内 ---------- */
  var scopedCSS = null;
  function injectScopedCSS() {
    if (scopedCSS !== null) return;
    // 原教材 CSS 含 body/html 全局规则与 * 重置，这里改写为作用域选择器，避免污染播放器外壳
    var css = RAW_CSS
      .replace(/\bbody\b/g, '.lesson-body-shell')
      .replace(/\bhtml\b/g, '.lesson-body-shell');
    // 教材的 :root 变量若被作用域前缀改写会失效（.lesson-body :root 匹配不到），
    // 先抽出来挂到包装层，保证 .box.blue 等彩色模块背景正常生效。
    var rootVars = '';
    css = css.replace(/:root\s*\{([^}]*)\}/g, function (m, vars) {
      if (!rootVars) rootVars = vars;
      return '';
    });
    // 给所有顶层选择器加 .lesson-body 前缀（跳过 @ 规则与 from/to 关键帧）
    css = scopeRules(css);
    // 用隐形包装层承接原 body 的字体/颜色变量
    var wrapper = document.createElement('style');
    wrapper.textContent = '.lesson-body-shell{' + rootVars + 'color:#1f2733;}' +
      '.lesson-body-shell .sec{max-width:none;}' + css;
    document.head.appendChild(wrapper);
    scopedCSS = wrapper;
  }

  // 简易 CSS 作用域：在每个选择器的复合开头加前缀，保留 at-rule 内部结构
  function scopeRules(css) {
    var out = '', i = 0, n = css.length;
    while (i < n) {
      var at = css.indexOf('@', i);
      if (at === -1) { out += scopeBlock(css.slice(i)); break; }
      out += scopeBlock(css.slice(i, at));
      // 找到 at-rule 的 { } 配对
      var brace = css.indexOf('{', at);
      if (brace === -1) { out += css.slice(at); break; }
      var depth = 1, j = brace + 1;
      while (j < n && depth > 0) {
        if (css[j] === '{') depth++;
        else if (css[j] === '}') depth--;
        j++;
      }
      var atBlock = css.slice(at, j);
      var name = atBlock.slice(1, atBlock.indexOf(' ')).trim();
      if (name === 'media' || name === 'supports') {
        // 递归处理 @media 内部规则
        var inner = atBlock.slice(atBlock.indexOf('{') + 1, atBlock.lastIndexOf('}'));
        var head = atBlock.slice(0, atBlock.indexOf('{') + 1);
        out += head + scopeRules(inner) + '}';
      } else {
        out += atBlock; // @keyframes / @page / font-face 保持原样
      }
      i = j;
    }
    return out;
  }

  function scopeBlock(block) {
    return block.replace(/([^{}]+)\{/g, function (m, sel) {
      if (/^\s*$/.test(sel)) return m;
      var parts = sel.split(',');
      var scoped = parts.map(function (p) {
        var t = p.trim();
        if (!t || t.charAt(0) === '@' || t.indexOf('from') === 0 || t.indexOf('to') === 0) return t;
        if (t.indexOf('.lesson-body') === 0 || t.indexOf('.lesson-body-shell') === 0) return t;
        return '.lesson-body ' + t;
      });
      return scoped.join(',') + '{';
    });
  }

  /* ---------- 解析路由 hash ---------- */
  function parseHash() {
    var m = /^#ch(\d+)\/s(\d+)$/.exec(location.hash || '');
    if (m) {
      var ch = Math.min(DATA.length, Math.max(1, parseInt(m[1], 10)));
      var c = DATA[ch - 1];
      var sec = Math.min(c ? c.sections.length : 8, Math.max(1, parseInt(m[2], 10)));
      return { ch: ch, sec: sec };
    }
    return { ch: 1, sec: 1 };
  }

  function go(ch, sec) {
    location.hash = '#ch' + ch + '/s' + sec;
  }

  /* ---------- 渲染左侧目录：只显示当前章 ---------- */
  var SEC_ICONS = ['pi-target', 'pi-compass', 'pi-book', 'pi-tools', 'pi-terminal', 'pi-spark', 'pi-summary', 'pi-quiz'];

  function renderSidebar() {
    var c = DATA[current.ch - 1];
    var html = '<div class="ch-item open" data-ch="' + c.n + '">';
    html += '<div class="ch-head">' +
      '<span class="ch-no">' + String(c.n).padStart(2, '0') + '</span>' +
      '<span class="ch-title" title="' + escapeAttr(c.title) + '">' + escapeHtml(c.title) + '</span>' +
      '<button class="ch-switch" type="button" data-act="switch" title="切换章节" aria-label="切换章节" aria-expanded="false">切换<svg viewBox="0 0 24 24"><use href="#pi-chev-down"/></svg></button>' +
      '</div>';
    html += '<div class="ch-lessons">';
    c.sections.forEach(function (s, i) {
      var active = (i + 1) === current.sec;
      var done = isVisited(c.n, i + 1);
      var icon = SEC_ICONS[i % SEC_ICONS.length] || 'pi-book';
      html += '<button class="ls-btn sec-' + (i + 1) + (active ? ' active' : '') + '" type="button" data-ch="' + c.n + '" data-sec="' + (i + 1) + '">' +
        '<svg class="ls-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><use href="#' + icon + '"/></svg>' +
        '<span class="ls-txt">' + escapeHtml(s.title) + '</span>' +
        (done ? '<svg class="ls-done" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><use href="#pi-check"/></svg>' : '') +
        '</button>';
    });
    html += '</div>';
    html += '<div class="ch-nav">' +
      '<button class="ch-nav-btn" type="button" data-act="prevch"' + (current.ch === 1 ? ' disabled' : '') + '>← 上一章</button>' +
      '<span>第 ' + current.ch + ' / ' + DATA.length + ' 章</span>' +
      '<button class="ch-nav-btn" type="button" data-act="nextch"' + (current.ch === DATA.length ? ' disabled' : '') + '>下一章 →</button>' +
      '</div></div>';
    html += '<div class="chapter-picker" id="chapterPicker" hidden>' +
      '<div class="cp-head">选择章节</div>';
    DATA.forEach(function (x) {
      html += '<button class="cp-item' + (x.n === current.ch ? ' current' : '') + '" type="button" data-ch="' + x.n + '">' +
        '<span class="cp-no">' + String(x.n).padStart(2, '0') + '</span>' +
        '<span class="cp-title" title="' + escapeAttr(x.title) + '">' + escapeHtml(x.title) + '</span>' +
        (x.n === current.ch ? '<svg class="cp-cur" viewBox="0 0 24 24"><path d="m5 12 4 4L19 6"/></svg>' : '') +
        '</button>';
    });
    html += '</div>';
    listEl.innerHTML = html;
  }

  /* ---------- 渲染当前节原文 ---------- */
  function renderLesson() {
    var c = DATA[current.ch - 1];
    var s = c.sections[current.sec - 1];
    crumbsEl.textContent = '第 ' + c.n + ' 章 · ' + c.title.replace(/^第\s*\d+\s*章\s*/, '') + ' / ' + s.title;
    // 原 section HTML 一字不改地注入，外面套一层承接原 body 样式
    bodyEl.innerHTML = '<div class="lesson-body-shell">' + s.html + '</div>';
    // 切节时重启入场动画（先移除再强制回流）
    bodyEl.classList.remove('lesson-enter');
    void bodyEl.offsetWidth;
    bodyEl.classList.add('lesson-enter');
    injectScopedCSS();
    enhanceCodeBlocks();
    markVisited(current.ch, current.sec);
    // 写入当前单元上下文，供 AI 加油站读取实现上下文感知
    try {
      localStorage.setItem('java-current-unit', JSON.stringify({
        ch: current.ch,
        sec: current.sec,
        chapter: c.title,
        lesson: s.title,
        ts: Date.now()
      }));
    } catch (e) {}
    updateProgress();
    prevBtn.disabled = (current.ch === 1 && current.sec === 1);
    nextBtn.disabled = (current.ch === DATA.length && current.sec === c.sections.length);
    document.title = s.title + ' · 第 ' + c.n + ' 章 · Java 程序设计课程学习';
    window.scrollTo({ top: 0, behavior: 'auto' });
    closeDrawer();
    // 通知笔记/资源/讨论面板刷新当前节
    var ev = new CustomEvent('lesson:change', { detail: { ch: current.ch, sec: current.sec, title: s.title, chapter: c.title, html: s.html } });
    document.dispatchEvent(ev);
  }

  /* ---------- 代码块增强：补复制按钮 + 语法高亮兜底 ---------- */
  function enhanceCodeBlocks() {
    var boxes = bodyEl.querySelectorAll('.codebox, .codewrap, pre.code');
    boxes.forEach(function (box) {
      // 只在 codebox/codewrap 上放按钮；裸 pre 也补一个可点击复制
      var host = box.classList.contains('codebox') || box.classList.contains('codewrap') ? box : null;
      if (host && host.querySelector('.copybtn')) return; // 原教材已带按钮则保留
      if (!host) {
        host = document.createElement('div');
        host.className = 'codebox';
        box.parentNode.insertBefore(host, box);
        host.appendChild(box);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'copybtn';
      btn.setAttribute('aria-label', '复制这段代码');
      btn.title = '复制这段代码';
      btn.textContent = '复制';
      btn.addEventListener('click', function () {
        var pre = host.querySelector('pre');
        var text = pre ? pre.innerText : '';
        copyText(text, btn);
      });
      host.appendChild(btn);
    });
  }

  function copyText(text, btn) {
    function done() {
      var old = btn.textContent;
      btn.textContent = '已复制';
      btn.classList.add('is-done');
      setTimeout(function () { btn.textContent = old; btn.classList.remove('is-done'); }, 1600);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done).catch(function () { legacy(text, done); });
    } else {
      legacy(text, done);
    }
  }
  function legacy(text, cb) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (e) {}
    document.body.removeChild(ta);
  }

  function animateCount(el, from, to, fmt) {
    var token = (tweenTokens.get(el) || 0) + 1;
    tweenTokens.set(el, token);
    if (reduceMotion || from === to) { el.textContent = fmt(to); return; }
    var start = null;
    function frame(t) {
      if (tweenTokens.get(el) !== token) return;
      if (start === null) start = t;
      var p = Math.min((t - start) / 700, 1);
      el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function updateProgress() {
    var done = visited.filter(function (k) {
      var p = k.split('-');
      var n = parseInt(p[0], 10);
      return n >= 1 && n <= DATA.length;
    }).length;
    var pct = Math.round(done / totalLessons * 100);
    animateCount(fracEl, lastDone, done, function (v) { return String(v).padStart(2, '0') + ' / ' + totalLessons + ' 节'; });
    animateCount(pctEl, lastPct, pct, function (v) { return '已完成 ' + v + '%'; });
    lastDone = done; lastPct = pct;
    barEl.style.width = pct + '%';
  }

  /* ---------- 交互绑定 ---------- */
  listEl.addEventListener('click', function (e) {
    var ls = e.target.closest('.ls-btn');
    if (ls) { go(+ls.dataset.ch, +ls.dataset.sec); return; }
    var sw = e.target.closest('[data-act="switch"]');
    if (sw) {
      var picker = document.getElementById('chapterPicker');
      if (picker) {
        picker.hidden = !picker.hidden;
        sw.setAttribute('aria-expanded', String(!picker.hidden));
      }
      return;
    }
    var pick = e.target.closest('.cp-item');
    if (pick) { go(+pick.dataset.ch, 1); return; }
    var nav = e.target.closest('.ch-nav-btn');
    if (nav && !nav.disabled) {
      var n = current.ch + (nav.dataset.act === 'prevch' ? -1 : 1);
      if (n >= 1 && n <= DATA.length) go(n, 1);
    }
  });

  prevBtn.addEventListener('click', function () { step(-1); });
  nextBtn.addEventListener('click', function () { step(1); });
  function step(d) {
    var c = DATA[current.ch - 1];
    var idx = (current.sec - 1) + d;
    if (idx < 0) {
      if (current.ch > 1) go(current.ch - 1, DATA[current.ch - 2].sections.length);
    } else if (idx >= c.sections.length) {
      if (current.ch < DATA.length) go(current.ch + 1, 1);
    } else {
      go(current.ch, idx + 1);
    }
  }

  document.addEventListener('keydown', function (e) {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });

  // 左侧 Path / Learners / Discuss
  var sideTabs = document.querySelectorAll('.side-tab');
  sideTabs.forEach(function (t) {
    t.addEventListener('click', function () {
      sideTabs.forEach(function (x) { x.classList.remove('active'); x.setAttribute('aria-selected', 'false'); });
      t.classList.add('active'); t.setAttribute('aria-selected', 'true');
      var tab = t.dataset.tab;
      listEl.hidden = tab !== 'path';
      document.getElementById('sideLearners').hidden = tab !== 'learners';
      document.getElementById('sideDiscuss').hidden = tab !== 'discuss';
    });
  });

  // 底部标签
  var bts = document.querySelectorAll('.bt');
  bts.forEach(function (t) {
    t.addEventListener('click', function () {
      bts.forEach(function (x) { x.classList.remove('active'); x.setAttribute('aria-selected', 'false'); });
      t.classList.add('active'); t.setAttribute('aria-selected', 'true');
      document.querySelectorAll('.bt-panel').forEach(function (p) {
        p.classList.toggle('active', p.dataset.panel === t.dataset.bt);
      });
    });
  });

  // 主题
  document.getElementById('themeTogglePlayer').addEventListener('click', function () {
    var d = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = d ? 'light' : 'dark';
    try { localStorage.setItem('java-theme', d ? 'light' : 'dark'); } catch (e) {}
  });

  // 抽屉
  function openDrawer() { document.body.classList.add('drawer-open'); }
  function closeDrawer() { document.body.classList.remove('drawer-open'); }
  document.getElementById('menuTogglePlayer').addEventListener('click', function () {
    document.body.classList.toggle('drawer-open');
  });
  document.getElementById('scrim').addEventListener('click', closeDrawer);

  document.getElementById('printBtn').addEventListener('click', function () { window.print(); });
  document.getElementById('backTop').addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  window.addEventListener('scroll', function () {
    document.getElementById('backTop').classList.toggle('show', window.scrollY > 400);
  });
  document.getElementById('keepGoing').addEventListener('click', function (e) {
    e.preventDefault(); step(1);
  });

  /* ---------- 工具 ---------- */
  function escapeHtml(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }
  function escapeAttr(s) { return escapeHtml(s).replace(/"/g, '&quot;'); }

  function applyInitialTheme() {
    var u = /[?&]theme=(dark|light)/.exec(location.search);
    var t = u ? u[1] : null;
    if (!t) { try { t = localStorage.getItem('java-theme'); } catch (e) {} }
    document.documentElement.dataset.theme = (t === 'dark' || t === 'light') ? t : 'light';
  }
  applyInitialTheme();

  window.addEventListener('hashchange', function () {
    var p = parseHash();
    if (p.ch === current.ch && p.sec === current.sec) return;
    current = p;
    renderSidebar();
    renderLesson();
  });

  current = parseHash();
  renderSidebar();
  renderLesson();
})();

/* ============================================================
   扩展面板：Notes / Resources / Learners / Discuss
   ============================================================ */
(function () {
  'use strict';
  var state = { ch: 1, sec: 1, title: '', chapter: '', html: '' };

  document.addEventListener('lesson:change', function (e) {
    state = e.detail;
    loadNote();
    renderResources();
    renderDiscuss();
    renderLearners();
  });

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function noteKey() { return 'java-note-v1-' + state.ch + '-' + state.sec; }
  function discussKey() { return 'java-discuss-v1-' + state.ch + '-' + state.sec; }
  function get(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } }
  function set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }

  /* ---------- Notes ---------- */
  var noteInput = document.getElementById('noteInput');
  var noteStatus = document.getElementById('noteStatus');
  var noteCount = document.getElementById('noteCount');
  var saveTimer = null;

  function loadNote() {
    if (!noteInput) return;
    var val = get(noteKey(), '');
    noteInput.value = val;
    updateNoteMeta(val.length, '已载入本地笔记');
  }
  function updateNoteMeta(len, msg) {
    if (noteCount) noteCount.textContent = len + ' 字';
    if (noteStatus) noteStatus.textContent = msg;
  }
  if (noteInput) {
    noteInput.addEventListener('input', function () {
      var v = noteInput.value;
      updateNoteMeta(v.length, '正在输入…');
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () {
        var ok = set(noteKey(), v);
        updateNoteMeta(v.length, ok ? '已自动保存 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '保存失败：存储不可用');
      }, 400);
    });
  }
  var clearBtn = document.getElementById('noteClear');
  if (clearBtn) clearBtn.addEventListener('click', function () {
    if (!noteInput.value || confirm('确定清空本节笔记？此操作不可撤销。')) {
      set(noteKey(), '');
      noteInput.value = '';
      updateNoteMeta(0, '已清空');
    }
  });
  var exportBtn = document.getElementById('noteExport');
  if (exportBtn) exportBtn.addEventListener('click', function () {
    var text = '# 第 ' + state.ch + ' 章 · ' + state.title + '\n\n' + (noteInput.value || '（暂无笔记）') + '\n';
    var blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '笔记-ch' + state.ch + '-s' + state.sec + '.md';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  /* ---------- Resources：从教材原文真实提取 ---------- */
  function renderResources() {
    var grid = document.getElementById('resGrid');
    if (!grid) return;
    var items = [];
    // 用一个游离容器解析本节原始 HTML
    var box = document.createElement('div');
    box.innerHTML = state.html || '';
    // 1) 外部链接
    var links = box.querySelectorAll('a[href^="http"]');
    links.forEach(function (a) {
      items.push({ icon: 'pi-link', kind: '扩展阅读', title: (a.textContent || '').trim().slice(0, 60) || a.href,
        desc: a.href, action: 'open', url: a.href });
    });
    // 2) 代码文件（codecap 中的文件名）
    var caps = box.querySelectorAll('.codecap');
    caps.forEach(function (c) {
      var t = (c.textContent || '').trim();
      var m = t.match(/([A-Za-z0-9_./-]+\.(?:java|xml|sql|fxml|properties|yml|yaml|json|txt|md|csv|db|pom|kt))/);
      if (m) items.push({ icon: 'pi-file', kind: '配套源码', title: m[1], desc: t.slice(0, 90), action: 'copy', url: m[1] });
    });
    // 3) 教材插图
    var imgs = box.querySelectorAll('img[src]');
    imgs.forEach(function (im) {
      items.push({ icon: 'pi-image', kind: '教材插图', title: (im.alt || im.getAttribute('src').split('/').pop()),
        desc: im.getAttribute('src'), action: 'view', url: im.getAttribute('src') });
    });
    // 去重
    var seen = {}, uniq = [];
    items.forEach(function (x) { var k = x.kind + x.title + x.url; if (!seen[k]) { seen[k] = 1; uniq.push(x); } });
    var countEl = document.getElementById('resCount');
    if (countEl) countEl.textContent = '自动从教材提取 · 共 ' + uniq.length + ' 项';
    if (!uniq.length) { grid.innerHTML = '<div class="res-empty">本节教材未包含外链、源码文件或插图。</div>'; return; }
    grid.innerHTML = uniq.map(function (x, i) {
      var label = x.action === 'open' ? '打开' : (x.action === 'copy' ? '复制路径' : '查看');
      return '<div class="res-card" data-i="' + i + '">' +
        '<span class="res-ico"><svg><use href="#' + x.icon + '"/></svg></span>' +
        '<div class="res-info"><span class="res-kind">' + esc(x.kind) + '</span>' +
        '<b title="' + esc(x.title) + '">' + esc(x.title) + '</b>' +
        '<small title="' + esc(x.desc) + '">' + esc(x.desc) + '</small></div>' +
        '<button class="res-act" type="button">' + label + '</button></div>';
    }).join('');
    grid.onclick = function (e) {
      var btn = e.target.closest('.res-act');
      if (!btn) return;
      var x = uniq[+btn.closest('.res-card').dataset.i];
      if (x.action === 'open') window.open(x.url, '_blank', 'noopener');
      else if (x.action === 'copy') {
        copy(x.url, btn);
      } else {
        window.open(new URL(x.url, location.href).href, '_blank');
      }
    };
  }
  function copy(text, btn) {
    function done() { var o = btn.textContent; btn.textContent = '已复制'; setTimeout(function () { btn.textContent = o; }, 1400); }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done).catch(function () { legacy(); });
    else legacy();
    function legacy() {
      var ta = document.createElement('textarea'); ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      document.body.removeChild(ta);
    }
  }

  /* ---------- Learners：演示数据 ---------- */
  function renderLearners() {
    var box = document.getElementById('learnerList');
    if (!box) return;
    var names = ['李维勇', '王小明', '张晓芸', '陈子昂', '刘思远', '赵一诺'];
    var pcts = [86, 72, 65, 54, 43, 31];
    var colors = ['#2563eb', '#0891b2', '#7c3aed', '#16a34a', '#d97706', '#e11d48'];
    var total = (window.COURSE_DATA || []).reduce(function (a, c) { return a + c.sections.length; }, 0);
    box.innerHTML = names.map(function (n, i) {
      return '<div class="learner-row"><span class="lr-av" style="background:' + colors[i] + '">' + n.charAt(0) + '</span>' +
        '<div class="lr-main"><div class="lr-top"><b>' + n + '</b><span>' + pcts[i] + '%</span></div>' +
        '<div class="lr-bar"><i style="width:' + pcts[i] + '%;background:' + colors[i] + '"></i></div>' +
        '<small>已学 ' + Math.round(pcts[i] / 100 * total) + ' / ' + total + ' 节</small></div></div>';
    }).join('');
  }

  /* ---------- Discuss：本地评论 ---------- */
  var form = document.getElementById('discussForm');
  var input = document.getElementById('discussInput');
  var counter = document.getElementById('discussCount');

  function renderDiscuss() {
    var box = document.getElementById('discussList');
    if (!box) return;
    var list = get(discussKey(), []);
    if (!list.length) {
      box.innerHTML = '<div class="discuss-empty">还没有讨论。写下你对本节的第一个问题或想法吧。</div>';
      return;
    }
    box.innerHTML = list.slice().reverse().map(function (d) {
      return '<div class="dc-item" data-id="' + esc(d.id) + '">' +
        '<div class="dc-top"><span class="dc-av">' + esc((d.name || '我').charAt(0)) + '</span>' +
        '<b>' + esc(d.name || '我') + '</b><time>' + esc(d.time) + '</time>' +
        '<button class="dc-del" type="button" title="删除"><svg><use href="#pi-trash"/></svg></button></div>' +
        '<p>' + esc(d.text) + '</p></div>';
    }).join('');
  }
  if (input) input.addEventListener('input', function () {
    if (counter) counter.textContent = input.value.length + ' / 500';
  });
  if (form) form.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = (input.value || '').trim();
    if (!text) { input.focus(); return; }
    var list = get(discussKey(), []);
    list.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), text: text,
      time: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }), name: '我' });
    set(discussKey(), list);
    input.value = '';
    if (counter) counter.textContent = '0 / 500';
    renderDiscuss();
  });
  var discussList = document.getElementById('discussList');
  if (discussList) discussList.addEventListener('click', function (e) {
    var del = e.target.closest('.dc-del');
    if (!del) return;
    var id = del.closest('.dc-item').dataset.id;
    var list = get(discussKey(), []).filter(function (d) { return d.id !== id; });
    set(discussKey(), list);
    renderDiscuss();
  });

  // 首屏初始化：主模块在扩展模块注册监听之前已派发事件，这里主动补一次当前节
  (function initCurrent() {
    var m = /^#ch(\d+)\/s(\d+)$/.exec(location.hash || '');
    var ch = m ? Math.min((window.COURSE_DATA || []).length, Math.max(1, +m[1])) : 1;
    var sec = m ? Math.max(1, +m[2]) : 1;
    var c = (window.COURSE_DATA || [])[ch - 1];
    if (!c) return;
    sec = Math.min(sec, c.sections.length);
    var s = c.sections[sec - 1] || c.sections[0];
    state = { ch: ch, sec: sec, title: s.title, chapter: c.title, html: s.html };
    loadNote();
    renderResources();
    renderDiscuss();
    renderLearners();
  })();
})();
