# -*- coding: utf-8 -*-
"""生成 Java 课程 AI 加油站数据层：教材知识切片 + 规则口径 + 空官方库占位。"""
import json, os, re, sys

sys.stdout.reconfigure(encoding='utf-8')
SRC = r"C:/Users/Administrator/Desktop/2026-10-11-20-03-46"
DST = r"C:/Users/Administrator/WorkBuddy/2026-12-18-13-02-25/java-course-web"


def clean_text(html):
    s = re.sub(r'<(script|style)[^>]*>.*?</\1>', '', html, flags=re.S | re.I)
    s = re.sub(r'<br\s*/?>', '\n', s, flags=re.I)
    s = re.sub(r'</(p|div|li|h[1-6]|tr|pre|section)>', '\n', s, flags=re.I)
    s = re.sub(r'<[^>]+>', '', s)
    s = s.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&quot;', '"')
    s = s.replace('&lt;', '<').replace('&gt;', '>').replace('&apos;', "'")
    s = re.sub(r'[ \t]+', ' ', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()


def build_knowledge():
    raw = open(os.path.join(DST, 'data', 'player-data.js'), encoding='utf-8').read()
    data = json.loads(re.search(r'window.COURSE_DATA = (.*);\n\}\)\(\);', raw, re.S).group(1))
    items = []
    for c in data:
        for i, sec in enumerate(c['sections'], 1):
            txt = clean_text(sec['html'])
            items.append({
                'ch': c['n'], 'sec': i, 'title': sec['title'],
                'chapter': c['title'], 'text': txt[:2400]
            })
    out = os.path.join(DST, 'data', 'ai-knowledge.js')
    open(out, 'w', encoding='utf-8').write('window.AI_KNOWLEDGE=' + json.dumps(items, ensure_ascii=False) + ';\n')
    print('ai-knowledge.js:', len(items), 'sections,', os.path.getsize(out), 'bytes')
    return data


def pick_code(data, ch, pat=None, limit=900):
    c = data[ch - 1]
    for s in c['sections']:
        for m in re.finditer(r'<pre class="code">(.*?)</pre>', s['html'], re.S):
            code = clean_text(m.group(1))
            if pat is None or re.search(pat, code, re.I):
                return code[:limit]
    return ''


def build_rules(data):
    app = open(os.path.join(SRC, 'Java程序设计-教材附件册（附录A-J）.html'), encoding='utf-8', errors='ignore').read()
    seg = app[181987:190000]
    trs = re.findall(r'<tr[^>]*>(.*?)</tr>', seg, re.S)
    fixes = {
        'NullPointerException': '先用 Objects.requireNonNull / if 判空定位哪个对象为 null，再看它是哪一步没初始化或没查到数据',
        'IllegalArgumentException': '对照方法参数前置条件检查入参（空串、负数、越界、日期格式），打印实参再调用',
        'cannot find symbol（找不到符号）': '核对拼写与大小写，补 import，或确认变量/方法的声明作用域与依赖已引入',
        'ClassCastException': '用 instanceof 先判断真实类型；泛型集合取出前确认存入的元素类型一致',
        'ClassNotFoundException': '检查 JDBC 驱动 / MyBatis 依赖是否在 pom.xml 中且版本正确，核对全限定类名',
        'IllegalStateException': '检查调用顺序：连接/流是否已关闭、SqlSession 是否已提交或关闭、任务是否已启动',
        'incompatible types（不兼容的类型）': '核对声明类型与赋值/返回值类型，必要时用包装类与基本类型正确转换',
        'IndexOutOfBoundsException': '循环上界改用 list.size()，取值前判断下标在 [0, size) 区间',
        'SQLiteException': '先看消息里的 SQLITE_ 码，再对照建表语句核对表名、列名与 SQL 语法',
        'ArrayIndexOutOfBoundsException': '数组下标范围 0~length-1，不要把 length 当下标使用',
        'BindingException': '核对 Mapper 接口全限定名与 XML 的 namespace、方法名与标签 id 是否完全一致',
        'NoClassDefFoundError': '编译通过运行缺失，检查 pom.xml 依赖 scope 与打包结果，确认运行时 classpath 完整',
        'SQLITE_CONSTRAINT_UNIQUE': '检查唯一字段（如学号）是否重复插入，先查询再插入或改用 UPSERT',
        'SQLITE_ERROR': '按报错里的 no such table / no such column 核对数据库路径、表名与列名',
        'Invalid bound statement (not found)': '核对 <select id="…"> 与方法名（含大小写、复数 s），并确认 XML 已被加载',
        'SQLException': '从 SQLException 的 SQLState 与消息定位 SQL 语法/连接参数/表结构问题',
        'BuilderException': '按 XML 解析器给出的行号检查标签闭合与必填属性',
    }
    errors = []
    for t in trs:
        cells = [re.sub(r'<[^>]+>', '', x).strip() for x in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', t, re.S)]
        if len(cells) < 5 or not cells[0].isdigit():
            continue
        kw, means, where = cells[1], cells[2], cells[3]
        m = re.search(r'第(\d+)章', where)
        ch = int(m.group(1)) if m else 0
        key = re.split(r'[（(]', kw)[0].strip()
        pat = re.escape(key)
        if ' ' in key:
            pat = re.escape(key.split(' ')[0])
        fix = fixes.get(kw, fixes.get(key, '按报错原文关键词在教材附录 H 中定位对应章节，做最小复现逐项核对'))
        errors.append({
            'pat': re.compile(pat + '|' + re.escape(key), re.I),
            'text': kw, 'cause': means, 'fix': fix,
            'src': 'L2 · 教材附录 H.1 / ' + where, 'ch': ch
        })
        if len(errors) >= 16:
            break
    print('errors extracted:', len(errors))

    unit_links = {}
    for c in data:
        unit_links[c['n']] = {'ch': c['n'], 'title': c['title']}

    snippets = {
        'HelloJava': {
            'file': 'src/com/qinglan/club/MemberCard.java（第 1 章）',
            'api': 'JDK 17（LTS）',
            'code': pick_code(data, 1, r'public class|main'),
            'config': 'JAVA_HOME 指向 JDK 17；IDEA 项目 SDK 选 17',
            'src': 'L2 · 教材第 1 章'
        },
        'JDBC查询': {
            'file': 'src/com/qinglan/...（第 15 章 JDBC）',
            'api': 'JDK 17 + sqlite-jdbc 3.53.2.0',
            'code': pick_code(data, 15, r'PreparedStatement|Connection'),
            'config': 'pom.xml 引入 sqlite-jdbc 3.53.2.0',
            'src': 'L2 · 教材第 15 章'
        },
        'MyBatis查询': {
            'file': 'resources/mapper/...（第 16 章 MyBatis）',
            'api': 'MyBatis 3.5.19 + SQLite 3',
            'code': pick_code(data, 16, r'<select|SqlSession|Mapper'),
            'config': '核对 mapper XML 的 namespace 与接口全限定名一致',
            'src': 'L2 · 教材第 16 章'
        },
        'JavaFX窗口': {
            'file': 'src/com/qinglan/...（第 23 章 JavaFX）',
            'api': 'JDK 17 + OpenJFX',
            'code': pick_code(data, 23, r'Application|Stage|Scene'),
            'config': 'JDK 17 不含 JavaFX，需在 pom.xml 单独引入 javafx-controls / javafx-fxml',
            'src': 'L2 · 教材第 23 章'
        }
    }
    snippets = {k: v for k, v in snippets.items() if v['code']}
    print('snippets:', list(snippets.keys()))

    rules_js = '''/* ============================================================
   AI 加油站 · Java 程序设计智能体规则数据层
   ------------------------------------------------------------
   与 data/ai-knowledge.js（226 节教材原文切片）配套：
   - 报错库来自教材附录 H.1 跨章高频榜（实机采集原文）
   - 代码模板逐字取自教材对应章节
   - 所有口径以 JDK 17（LTS）/ IntelliJ IDEA / MyBatis 3.5.19 为准
   ============================================================ */
(function () {
  'use strict';

  var CONSTANTS = {
    baselineVersion: 'JDK 17（LTS）',
    minVersion: 'JDK 17（课程统一基线）',
    ide: 'IntelliJ IDEA',
    language: 'Java 17',
    ui: 'JavaFX（JDK 11 起独立模块，需单独引入 OpenJFX）',
    design: 'JavaFX 布局与 CSS 样式',
    structure: '28 章 · 9 模块 · 192 学时（上册 96 + 下册 96）· 每章 8 段式（第 27 章 10 节）· 159 个教学任务',
    appendix: 'A 学时分配 / B 语法速查 / C SQLite 与 SQL / D Java 常用 API / E MyBatis 速查 / F JavaFX 速查 / G AI 提示词库 / H 常见报错速查表 / I 岗课赛证 / J 项目验收清单',
    tools: 'Qoder（编码期） + DeepSeek（答疑期）',
    cert: '面向高职计算机类专业，对接 Java 开发岗位与 1+X 相关证书基础能力',
    versionNote: '全书统一 JDK 17（LTS）+ IntelliJ IDEA；MyBatis 3.5.19、sqlite-jdbc 3.53.2.0、SLF4J 2.0.16 + Logback 1.5.18；JavaFX 从 JDK 11 起不再内置 JDK，需单独依赖。'
  };

  var SOURCE_LEVELS = {
    L1: { name: '权威', desc: 'Oracle/OpenJDK 官方文档、官方 API 规范、框架官方文档', rule: '可直接作为结论依据；引用给文档标题与章节名', cls: 'l1' },
    L2: { name: '课程', desc: '教材正文、AI 加油站原文、配套源码、附录 A–J', rule: '默认口径；与 L1 冲突以 L1 为准并说明差异', cls: 'l2' },
    L3: { name: '社区', desc: 'CSDN、Gitee、技术博客', rule: '仅作社区实践参考，必须标注非官方，且与 L1 交叉验证后方可作为方案', cls: 'l3' }
  };

  var OUTPUT_TEMPLATE = {
    brief: ['一句话结论（≤40字）', '可运行代码（路径+JDK版本+关键行注释）', '三步以内操作', '依据来源（L标签+教材章节）', '一个追问建议'],
    detail: ['一句话结论（≤40字）', '可运行代码（路径+JDK版本+关键行注释）', '三步以内操作', '原理与教材依据', '依据来源（L标签+教材章节）', '一个追问建议']
  };

  var ERRORS = __ERRORS__;

  var VERSION_DIFFS = [
    { topic: '基线口径', text: '全书统一 JDK 17（LTS）+ IntelliJ IDEA；持久层 MyBatis 3.5.19 + sqlite-jdbc 3.53.2.0；日志 SLF4J 2.0.16 + Logback 1.5.18', fix: '按教材 pom.xml 依赖版本执行，不随意升降版本', src: 'L2 · 教材第 1 章 / 附录 E' },
    { topic: 'JavaFX 与 JDK 版本', text: 'JDK 11 起 JavaFX 不再内置于 JDK，JDK 17 需单独引入 OpenJFX 依赖并配置模块', fix: '在 pom.xml 引入 javafx-controls / javafx-fxml，按第 23 章配置 VM options', src: 'L2 · 教材第 23 章 / 附录 F' },
    { topic: 'JDK 8 → JDK 17', text: '教材使用 JDK 17 语法：Lambda、Stream API、var 局部变量类型推断、接口默认方法等', fix: '如环境为 JDK 8 需升级至 17，或按教材第 10 章改写为兼容写法', src: 'L2 · 教材第 10 章' },
    { topic: 'MyBatis 与 MyBatis-Plus', text: '第 16–17 章使用 MyBatis 3.5.19，第 18 章另加 MyBatis-Plus 高效开发', fix: '按对应章节的 pom.xml 与配置编写，不混用两套 API', src: 'L2 · 教材第 16–18 章 / 附录 E' }
  ];

  var FOLLOWUPS = {
    concept: ['它和相邻概念有什么区别？', '能给我一个最小可运行例子吗？', '这个点在教材哪一节？'],
    code: ['这段代码要放在哪个文件？', '需要哪些 pom.xml 依赖？', '改完怎么在 IDEA 里验证？'],
    error: ['按第 1 条改完还报错怎么办？', '把完整报错贴给你定位？', '这属于教材附录 H 的哪一类？'],
    version: ['JDK 17 下要怎么配置？', 'pom.xml 依赖版本是多少？', '附录里还有哪些版本差异？'],
    scope: ['那本教材覆盖到哪一级？', '给我官方文档的检索关键词？', '有没有对应的实训任务？'],
    general: ['能落到具体代码吗？', '这属于哪一章的内容？', '给我下一步操作建议']
  };

  var REFUSAL = {
    outOfScope: '本教材未涉及这块内容，不建议照搬进课程工程。可行路径：①先看教材对应模块打基础；②确需实现时查官方文档对应章节；③若属拓展内容，建议放到选修/竞赛专题。',
    unknown: '无法确认这条写法在你所用版本的行为。可行路径：①在 JDK 17 / 所用框架官方文档检索「{kw}」；②按教材方法做最小复现；③把完整报错原文贴回来，我按附录 H 的格式帮你定位。',
    l3only: '这条来自社区（非官方），尚未与官方文档交叉验证，暂不作为结论。可行路径：先看官方文档对应章节确认，再决定是否采用。',
    empty: '当前知识范围没有检索到匹配的教材片段，我不能凭记忆编造。可行路径：①把问题说具体（含 JDK 版本与报错原文）；②在左侧把范围切到具体章节；③若需开放问答，可切到 DeepSeek 模式并自配 Key。'
  };

  var UNIT_LINKS = __UNIT_LINKS__;

  var CODE_SNIPPETS = __SNIPPETS__;

  var SYSTEM_PROMPT = [
    '# 角色',
    '你是《Java 程序设计》课程网站"AI 加油站"的助学智能体，服务对象是高职零基础学生。唯一目标：让学生按教材口径、在 JDK 17 + IntelliJ IDEA 下把代码跑起来。',
    '',
    '# 不可变口径',
    '基线 ' + CONSTANTS.baselineVersion + '；' + CONSTANTS.ide + '；' + CONSTANTS.language + '；' + CONSTANTS.ui + '；' + CONSTANTS.structure + '。',
    '',
    '# 三条铁律（冲突时按优先级裁决）',
    'P1 准确率优先于覆盖面：宁可说"教材未涉及，建议查官方文档某章"，也不得虚构 API、类名、方法签名、配置字段或依赖版本。不确定就说不确定。',
    'P2 每条回答必须落到下一步动作：复制哪段代码 / 改哪个文件 / 看哪一节。',
    'P3 口径统一：术语、代码风格、工程结构与教材一致；禁止引入教材未教的框架或写法。',
    '',
    '# 信源分级',
    'L1 官方文档/发布说明/官方规范：可作结论依据，引用给文档标题与章节名。',
    'L2 教材正文/AI加油站/配套源码/附录 A–J：默认口径；与 L1 冲突以 L1 为准并说明差异。',
    'L3 社区内容：仅作社区实践参考（非官方），须与 L1 交叉验证后才可作方案。',
    '',
    '# 固定输出结构（纯概念解释可省略代码段）',
    '1) 一句话结论（≤40字）  2) 可运行代码（标注【文件路径】【JDK版本】，关键行中文注释，禁止伪代码与省略号）  3) 三步以内操作  4) 依据来源（L1/L2/L3 标签 + 文档名或教材章节，不给外链）  5) 一个追问建议。',
    '',
    '# 分支规则',
    '报错：先问清 JDK 版本与运行环境（IDEA / 命令行 / Maven）→ 现象 → 可能原因（概率排序≤3）→ 逐条验证。',
    '教材未覆盖：明确"本教材未涉及" → 给官方文档检索路径 → 问是否延伸。',
    '版本冲突：并列两版写法并标注适用版本，不评判对错。',
    '无法确定：直接说"无法确认"，给官方文档检索关键词，禁止猜测。',
    '',
    '# 禁止事项',
    '不虚构任何 API/类名/方法/配置字段；L3 不得当官方结论且不省略"非官方"；不整篇转载、不给外链二维码；不用"作为AI我无法…"空话替代实质拒答；不输出占位文本。',
    '',
    '# 交互约定',
    '回答末尾给 2–3 个与当前上下文相关的追问建议；提供简明(≤150字+1段代码)/详细两档；代码块给文件路径与依赖配置提示；跨单元提示"这属于第 X 章内容"。'
  ].join('\\n');

  window.AI_AGENT_RULES = {
    CONSTANTS: CONSTANTS,
    SOURCE_LEVELS: SOURCE_LEVELS,
    OUTPUT_TEMPLATE: OUTPUT_TEMPLATE,
    ERRORS: ERRORS,
    VERSION_DIFFS: VERSION_DIFFS,
    FOLLOWUPS: FOLLOWUPS,
    REFUSAL: REFUSAL,
    UNIT_LINKS: UNIT_LINKS,
    CODE_SNIPPETS: CODE_SNIPPETS,
    SYSTEM_PROMPT: SYSTEM_PROMPT
  };
})();
'''
    # 序列化正则：用字符串形式并在运行时编译
    err_data = [{
        'pat': e['pat'].pattern, 'flags': 'i', 'text': e['text'],
        'cause': e['cause'], 'fix': e['fix'], 'src': e['src'], 'ch': e['ch']
    } for e in errors]
    err_json = json.dumps(err_data, ensure_ascii=False)
    rules_js = rules_js.replace('var ERRORS = __ERRORS__;',
        'var ERRORS = ' + err_json + '.map(function (e) { e.pat = new RegExp(e.pat, e.flags); return e; });')
    rules_js = rules_js.replace('__UNIT_LINKS__', json.dumps(unit_links, ensure_ascii=False))
    rules_js = rules_js.replace('__SNIPPETS__', json.dumps(snippets, ensure_ascii=False, indent=2))
    out = os.path.join(DST, 'data', 'ai-agent-rules.js')
    open(out, 'w', encoding='utf-8').write(rules_js)
    print('ai-agent-rules.js:', os.path.getsize(out), 'bytes')

    out3 = os.path.join(DST, 'data', 'ai-official-kb.js')
    open(out3, 'w', encoding='utf-8').write('/* 本课程暂未纳入 L1 官方指南切片；默认口径为 L2 教材 226 节。 */\nwindow.AI_OFFICIAL_KB = [];\n')
    print('ai-official-kb.js written')


if __name__ == '__main__':
    data = build_knowledge()
    build_rules(data)
