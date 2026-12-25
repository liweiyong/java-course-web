# -*- coding: utf-8 -*-
"""
把原教学网站的「课程学习指南 / 附录 A-J」无损纳入现有课程网：
- 保留正文 HTML 一字不改
- 原 CSS 作用域化到 .doc-body（不污染统一外壳）
- 颜色映射到主站统一色板
- 套统一顶栏 / 页脚 / 深浅主题
并把 22 章源码 zip 复制到 assets/src。
"""
import re, os, shutil, sys

sys.stdout.reconfigure(encoding='utf-8')

SRC = r"C:/Users/Administrator/Desktop/2026-10-11-20-03-46"
DST = r"C:/Users/Administrator/WorkBuddy/2026-12-18-13-02-25/java-course-web"

# 颜色映射：原页面色 -> 主站色板（长 hex 优先）
COLOR_MAP = {
    '#2b6cff': '#2563eb', '#1e4fd8': '#1d4ed8', '#eef3ff': '#eff6ff',
    '#1a2230': '#0f172a', '#5a6675': '#475569', '#8a94a3': '#94a3b8',
    '#e4e7ec': '#e2e8f0', '#f6f8fc': '#f8fafc', '#f5f6f8': '#f8fafc',
    '#fbfcfd': '#f8fafc', '#f2f4f7': '#f1f5f9', '#1f2733': '#0f172a',
    '#eef4ff': '#eff6ff', '#eaf7f0': '#ecfdf5', '#0f9d58': '#059669',
    '#fdf4e7': '#fffbeb', '#f3efff': '#f5f3ff', '#fdeeee': '#fef2f2',
    '#fdf0f0': '#fef2f2', '#e6f6fa': '#ecfeff', '#0d9488': '#0891b2',
    '#e8f7f5': '#ecfeff', '#b91c1c': '#dc2626', '#0b3fa8': '#1d4ed8',
    '#12213a': '#0f172a', '#2b3648': '#1e293b', '#2b3a52': '#334155',
    '#22304a': '#1e293b', '#344054': '#334155', '#3d4a5c': '#475569',
    '#8492a6': '#94a3b8', '#dbe3ee': '#e2e8f0', '#cbdcff': '#bfdbfe',
    '#e2ecff': '#dbeafe', '#0b47c4': '#1d4ed8', '#e9f0ff': '#dbeafe',
    '#f5f8ff': '#eff6ff', '#c9d6ee': '#cbd5e1', '#3b4a63': '#475569',
    '#0b1f3f': '#1e3a8a', '#fdf6f6': '#fef2f2', '#f6d5d5': '#fecaca',
    '#cfeadd': '#a7f3d0', '#f3e0c0': '#fde68a', '#f0b4b4': '#fca5a5',
    '#a35a05': '#b45309', '#f0f3f9': '#f1f5f9', '#6b7684': '#64748b',
}


def remap_colors(text):
    # 先替换 6 位，再替换 3 位（用占位避免二次替换）
    holder = {}
    def repl6(m):
        c = m.group(0).lower()
        v = COLOR_MAP.get(c, c)
        if v != c:
            k = '__CLRMAP%d__' % len(holder)
            holder[k] = v
            return k
        return c
    text = re.sub(r'#[0-9a-fA-F]{6}\b', repl6, text)
    for k, v in holder.items():
        text = text.replace(k, v)
    return text


def strip_layout_decls(body):
    """body/html 被作用域化到 .doc-body 时，剔除会破坏外层卡片布局的声明。
    原 body{margin:0} 若保留会覆盖 docs.css 的 margin:0 auto，导致纸张贴左。"""
    parts = [d.strip() for d in body.split(';') if d.strip()]
    keep = []
    for d in parts:
        prop = d.split(':', 1)[0].strip().lower()
        if prop in ('margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
                    'margin-inline', 'margin-block', 'padding', 'padding-top', 'padding-right',
                    'padding-bottom', 'padding-left', 'padding-inline', 'padding-block',
                    'width', 'height', 'max-width', 'min-width', 'position', 'float'):
            continue
        keep.append(d)
    return ';'.join(keep)


def scope_rules(css, prefix='.doc-body'):
    """把顶层选择器加作用域前缀；@media/@supports 递归；@keyframes 原样保留。"""
    out, i, n = [], 0, len(css)
    while i < n:
        if css.startswith('/*', i):
            j = css.find('*/', i + 2)
            j = n - 2 if j < 0 else j
            out.append(css[i:j + 2])
            i = j + 2
            continue
        b = css.find('{', i)
        if b < 0:
            out.append(css[i:])
            break
        head = css[i:b].strip()
        depth, j = 1, b + 1
        while j < n and depth > 0:
            if css[j] == '{':
                depth += 1
            elif css[j] == '}':
                depth -= 1
            j += 1
        body = css[b + 1:j - 1]
        if head.startswith('@'):
            if head.startswith('@media') or head.startswith('@supports'):
                out.append(head + '{' + scope_rules(body, prefix) + '}')
            else:
                out.append(head + '{' + body + '}')
        else:
            for s in [x.strip() for x in head.split(',')]:
                if not s or s == ':root':
                    continue
                if s in ('body', 'html'):
                    s2 = prefix
                    decl = strip_layout_decls(body)
                elif s.startswith('body ') or s.startswith('html '):
                    s2 = prefix + s[4:]
                    decl = body
                else:
                    s2 = prefix + ' ' + s
                    decl = body
                if decl.strip():
                    out.append(s2 + '{' + decl + '}')
        i = j
    return '\n'.join(out)


def extract_vars(css):
    """抽出 :root 变量块，改为 .doc-body 变量块（含颜色映射）。"""
    blocks = []
    def repl(m):
        blocks.append(m.group(1))
        return ''
    css2 = re.sub(r':root\s*\{([^}]*)\}', repl, css)
    vars_css = ''
    if blocks:
        merged = '\n'.join(blocks)
        merged = remap_colors(merged)
        vars_css = '.doc-body{' + merged + '}\n'
    return css2, vars_css


TOP = '''<header class="doc-top">
  <a class="doc-back" href="index.html"><svg viewBox="0 0 24 24"><path d="M19 12H5M11 18l-6-6 6-6"/></svg>返回课程首页</a>
  <div class="doc-top-title">__TITLE__</div>
  <nav class="doc-quick" aria-label="配套资源导航">
    <a href="guide.html">学习指南</a><a href="appendix.html">附录速查</a><a href="source.html">配套源码</a>
  </nav>
  <button class="doc-theme" id="themeToggleDoc" type="button" aria-label="切换深浅主题" title="切换主题">
    <svg class="ic-sun"><use href="#dc-sun"/></svg><svg class="ic-moon"><use href="#dc-moon"/></svg>
  </button>
</header>'''

FOOT = '''<footer class="doc-foot">
  <div class="doc-foot-in"><span>© 2026 Java 程序设计课程教学网 · <b>李维勇</b>（liwy@njcit.cn） 版权所有</span><span>Copyright © 2026 Li Weiyong (liwy@njcit.cn). All rights reserved.</span></div>
</footer>'''

SCRIPT = '''<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">
  <symbol id="dc-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></symbol>
  <symbol id="dc-moon" viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></symbol>
</svg>
<script>
(function () {
  function apply() {
    var u = /[?&]theme=(dark|light)/.exec(location.search);
    var t = u ? u[1] : null;
    if (!t) { try { t = localStorage.getItem('hos-theme'); } catch (e) {} }
    document.documentElement.dataset.theme = (t === 'dark' || t === 'light') ? t : 'light';
  }
  apply();
  var btn = document.getElementById('themeToggleDoc');
  if (btn) btn.addEventListener('click', function () {
    var d = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = d ? 'light' : 'dark';
    try { localStorage.setItem('hos-theme', d ? 'light' : 'dark'); } catch (e) {}
  });
})();
</script>'''


def build(name, src_file, out_file, title, drop_nav=False):
    s = open(os.path.join(SRC, src_file), encoding='utf-8', errors='ignore').read()
    m = re.search(r'<style[^>]*>(.*?)</style>', s, re.S)
    css = m.group(1) if m else ''
    body = re.search(r'<body[^>]*>(.*)</body>', s, re.S).group(1)

    css, vars_css = extract_vars(css)
    css = remap_colors(css)
    scoped = scope_rules(css, '.doc-body')

    if drop_nav:
        body = re.sub(r'<nav\b.*?</nav>', '', body, count=1, flags=re.S)

    # 正文内联样式中的旧色也统一（只替换颜色字面量，不动任何文字内容）
    body = remap_colors(body)

    top = TOP.replace('__TITLE__', title)
    html = '''<!DOCTYPE html>
<html lang="zh-CN" data-theme="light">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>%s</title>
<link rel="stylesheet" href="css/docs.css" />
<style>
%s
%s
</style>
</head>
<body>
%s
<main class="doc-body" data-doc="%s">
%s
</main>
%s
%s
</body>
</html>
''' % (title, vars_css, scoped, top, name, body, FOOT, SCRIPT)
    open(os.path.join(DST, out_file), 'w', encoding='utf-8').write(html)
    print('built %s: html %d bytes, css %d bytes' % (out_file, len(html), len(scoped)))


if __name__ == '__main__':
    build('guide', 'Java-学习提纲.html', 'guide.html',
          '课程学习指南 · Java 程序设计', drop_nav=True)
    build('appendix', 'Java程序设计-教材附件册（附录A-J）.html', 'appendix.html',
          '附录 A–J 速查 · Java 程序设计', drop_nav=False)

    # 全书代码：按章打包 ch01.zip ~ ch28.zip + 全书总包
    import zipfile, glob
    code_root = os.path.join(SRC, 'Java程序设计-全书代码')
    dst_src = os.path.join(DST, 'assets', 'src')
    os.makedirs(dst_src, exist_ok=True)
    ch_dirs = {}
    for d in glob.glob(os.path.join(code_root, '模块*', '第*章-*')):
        m = re.search(r'第(\d+)章-', os.path.basename(d))
        if m:
            ch_dirs[int(m.group(1))] = d
    for n, d in sorted(ch_dirs.items()):
        out_zip = os.path.join(dst_src, 'ch%02d.zip' % n)
        with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
            for root, _, files in os.walk(d):
                if '.idea' in root.split(os.sep):
                    continue
                for f in files:
                    full = os.path.join(root, f)
                    zf.write(full, os.path.relpath(full, d))
    print('chapter source zips:', len(ch_dirs))
    full_zip = os.path.join(SRC, 'Java程序设计-全书代码.zip')
    if os.path.exists(full_zip):
        shutil.copy2(full_zip, os.path.join(dst_src, 'Java-programming-all-code.zip'))
        print('copied full source zip')
