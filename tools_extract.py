# -*- coding: utf-8 -*-
"""从《Java程序设计》上下册教材 HTML 无损抽取 28 章全部小节，生成 player-data.js 与 chapter-index.js。"""
import json, os, re, sys

sys.stdout.reconfigure(encoding='utf-8')
SRC = r"C:/Users/Administrator/Desktop/2026-10-11-20-03-46"
DST = r"C:/Users/Administrator/WorkBuddy/2026-12-18-13-02-25/java-course-web"

BOOKS = [
    'Java程序设计（上册·第1-13章·语言基础与面向对象）.html',
    'Java程序设计（下册·第14-28章·数据库·桌面应用与项目实战）.html',
]


def clean(s):
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&quot;', '"')
    return re.sub(r'\s+', ' ', s).strip()


def parse_book(path):
    raw = open(path, encoding='utf-8', errors='ignore').read()
    body = re.search(r'<body[^>]*>(.*)</body>', raw, re.S).group(1)
    css = re.search(r'<style[^>]*>(.*?)</style>', raw, re.S).group(1)

    chap_starts = list(re.finditer(r'<section class="chap" id="ch(\d+)"', body))
    chapters = []
    for i, m in enumerate(chap_starts):
        n = int(m.group(1))
        end = chap_starts[i + 1].start() if i + 1 < len(chap_starts) else -1
        if end < 0:
            cands = [x for x in [body.find('<footer', m.start()), body.find('</main>', m.start())] if x > 0]
            end = min(cands) if cands else len(body)
        seg = body[m.start():end]

        first_sec = re.search(r'<section class="sec', seg)
        head_html = seg[:first_sec.start()] if first_sec else seg[:2000]
        h2 = re.search(r'<h2>(.*?)</h2>', head_html, re.S)
        title = clean(h2.group(1)) if h2 else '第 %d 章' % n
        meta_el = re.search(r'<p class="chapmeta">(.*?)</p>', head_html, re.S)
        meta = clean(meta_el.group(1)) if meta_el else ''
        desc_el = re.search(r'<p class="chapdesc">(.*?)</p>', head_html, re.S)
        desc = clean(desc_el.group(1)) if desc_el else ''
        kpis = [clean(k[0]) + ' ' + clean(k[1])
                for k in re.findall(r'<div class="kpi"><b>(.*?)</b><span>(.*?)</span></div>', head_html, re.S)]

        module = ''
        mm = re.search(r'(模块[一二三四五六七八九十]+[·\s]*[^｜|]*)', meta)
        if mm:
            module = mm.group(1).strip().rstrip('｜|').strip()
        badge = '第 %d 章 ｜ %s' % (n, module) if module else '第 %d 章' % n

        # 分节：每节到下一个 <section class="sec 或 <hr class="bookhr"> 为止
        sec_starts = list(re.finditer(r'<section class="sec[^"]*" id="s(\d+)-(\d+)"', seg))
        sections = []
        for j, sm in enumerate(sec_starts):
            sn = int(sm.group(2))
            s_end = len(seg)
            if j + 1 < len(sec_starts):
                s_end = sec_starts[j + 1].start()
            else:
                hr = seg.find('<hr class="bookhr">', sm.start())
                if hr > 0:
                    s_end = hr
            s_html = re.sub(r'(?:\s*</section>\s*)+$', '', seg[sm.start():s_end]).strip()
            sh = re.search(r'<h2[^>]*>(.*?)</h2>', s_html, re.S)
            if sh:
                no = re.search(r'<span class="no">(.*?)</span>', sh.group(1), re.S)
                plain = clean(sh.group(1))
                if no:
                    sec_title = clean(no.group(1)) + ' · ' + plain.replace(clean(no.group(1)), '', 1).strip()
                else:
                    sec_title = plain
            else:
                sec_title = '第 %d 节' % sn
            sections.append({'id': 's%d-%d' % (n, sn), 'title': sec_title, 'html': s_html})

        hours = 0
        hm = re.search(r'学时：(\d+)', desc)
        if hm:
            hours = int(hm.group(1))
        chapters.append({
            'n': n, 'title': title, 'subtitle': meta, 'badge': badge, 'meta': kpis,
            'desc': desc, 'module': module, 'hours': hours, 'sections': sections
        })
    return chapters, css


def main():
    all_chapters, all_css = [], []
    for name in BOOKS:
        chs, css = parse_book(os.path.join(SRC, name))
        all_chapters.extend(chs)
        if css not in all_css:
            all_css.append(css)
        print('%s -> %d chapters' % (name[:24], len(chs)))

    all_chapters.sort(key=lambda c: c['n'])
    assert [c['n'] for c in all_chapters] == list(range(1, 29)), 'chapter sequence broken'

    total = sum(len(c['sections']) for c in all_chapters)
    print('chapters: %d, sections: %d, unique css: %d (%d bytes)' %
          (len(all_chapters), total, len(all_css), sum(len(x) for x in all_css)))

    js = ('(function(){\n  "use strict";\n  window.COURSE_CSS = ' +
          json.dumps('\n'.join(all_css), ensure_ascii=False) +
          ';\n  window.COURSE_DATA = ' +
          json.dumps(all_chapters, ensure_ascii=False) + ';\n})();\n')
    out = os.path.join(DST, 'data', 'player-data.js')
    open(out, 'w', encoding='utf-8').write(js)
    print('WROTE', out, os.path.getsize(out), 'bytes')

    site_path = os.path.join(SRC, 'Java程序设计-教学网站', 'data', 'site-data.json')
    site_meta = {}
    if os.path.exists(site_path):
        sd = json.load(open(site_path, encoding='utf-8'))
        for x in sd.get('chapter_list', []):
            site_meta[x['n']] = x

    idx = []
    for c in all_chapters:
        dm = re.search(r'交付物：([^｜|]+)', c['desc'])
        desc = dm.group(1).strip() if dm else (c['module'] or c['title'])
        sm = site_meta.get(c['n'], {})
        tag = 'basic' if c['n'] <= 13 else ('project' if c['n'] >= 26 else 'advanced')
        idx.append({
            'n': c['n'], 'title': c['title'], 'full': c['title'],
            'hours': c['hours'] or sm.get('hours', 0),
            'module': c['module'], 'sections': len(c['sections']),
            'desc': desc, 'tag': tag,
            'tasks': sm.get('task_label', ''), 'points': sm.get('points', 0), 'ai': sm.get('ai', 0)
        })
    out2 = os.path.join(DST, 'data', 'chapter-index.js')
    open(out2, 'w', encoding='utf-8').write('window.CHAPTER_INDEX=' + json.dumps(idx, ensure_ascii=False) + ';\n')
    print('WROTE', out2, os.path.getsize(out2), 'bytes')


if __name__ == '__main__':
    main()
