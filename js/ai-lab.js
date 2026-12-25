/* ============================================================
   AI 加油站 · 课程助学智能体（三层优化落地版）
   ------------------------------------------------------------
   本地模式：教材切片(L2) + 规则层(报错库/版本库/追问/拒答) → 五段结构化回答
   DeepSeek 模式：注入系统提示词 + 教材上下文 + 当前单元，开放问答
   交互：开场引导 / 上下文感知 / 简明-详细 / 代码复制+权限提示 /
         追问气泡 / 反馈闭环 / 兜底降级+转人工 / 无障碍 / 边界声明
   ============================================================ */
(function () {
  'use strict';

  var KB = window.AI_KNOWLEDGE || [];       // L2 教材 226 节
  var OKB = window.AI_OFFICIAL_KB || [];     // L1 官方文档切片
  var RULES = window.AI_AGENT_RULES || {};
  var ERRORS = RULES.ERRORS || [];
  var VDIFFS = RULES.VERSION_DIFFS || [];
  var FOLLOWUPS = RULES.FOLLOWUPS || {};
  var REFUSAL = RULES.REFUSAL || {};
  var ULINK = RULES.UNIT_LINKS || {};
  var SNIPPETS = RULES.CODE_SNIPPETS || {};
  var SYS = RULES.SYSTEM_PROMPT || '';

  var logEl = document.getElementById('chatLog');
  var inputEl = document.getElementById('chatInput');
  var formEl = document.getElementById('chatForm');
  var sendBtn = document.getElementById('sendBtn');
  var countEl = document.getElementById('charCount');
  var scopeEl = document.getElementById('chapterScope');
  var nameEl = document.getElementById('agentName');
  var statusEl = document.getElementById('agentStatus');
  var modalEl = document.getElementById('settingsModal');
  var ctxChip = document.getElementById('ctxChip');

  var STORE_CHAT = 'java-ai-chat-v2';
  var STORE_SET = 'java-ai-settings-v1';
  var STORE_CTX = 'java-current-unit';
  var STORE_FB = 'java-ai-feedback-v1';
  var STORE_UNRESOLVED = 'java-ai-unresolved-v1';
  var STORE_ONBOARD = 'java-ai-onboarded-v1';
  var STORE_DEPTH = 'java-ai-depth-v1';

  var state = {
    mode: 'local',
    history: [],
    scope: 'all',
    depth: get(STORE_DEPTH, 'brief'),
    context: null,
    lastAnswer: null
  };

  /* ---------- 术语（与 Java 教材口径一致） ---------- */
  var TERMS = {
    'JDK': { d: 'Java Development Kit，包含 JRE 与编译/调试工具。教材统一使用 JDK 17（LTS）。', b: '它不等于 IDE，IDEA 只是开发工具。' },
    'JRE': { d: 'Java 运行时环境，含 JVM 与核心类库，运行已编译的 class 文件。', b: '它不含 javac，不能编译源码。' },
    'JVM': { d: 'Java 虚拟机，负责把字节码解释/即时编译执行，是"一次编译、到处运行"的关键。', b: '它不认识 .java 源码，只执行 .class 字节码。' },
    'JAVA_HOME': { d: '指向 JDK 安装目录的环境变量，供 IDEA、Maven 等工具定位 JDK。', b: '它不替代 PATH，通常还要在 PATH 里加 %JAVA_HOME%\\bin。' },
    'javac': { d: 'JDK 的编译命令，把 .java 源码编译成 .class 字节码。', b: '它不做运行，运行用 java 命令。' },
    'main': { d: 'Java 程序入口方法 public static void main(String[] args)，JVM 从这里开始执行。', b: '缺 static 或签名写错，JVM 会报找不到主方法。' },
    '封装': { d: '把字段私有化，通过 public 的 getter/setter 控制访问，隐藏内部实现。', b: '它不等于把所有方法都写成 private。' },
    '继承': { d: '子类用 extends 复用父类属性与方法，是"is-a"关系。', b: 'Java 只支持单继承，不直接多继承类。' },
    '多态': { d: '同一引用指向不同子类对象时，调用重写方法表现出不同行为。', b: '它不靠重载实现，重载是编译期静态绑定。' },
    '接口': { d: '用 interface 定义行为契约，类用 implements 实现，JDK 8 起可有 default 方法。', b: '接口字段默认 public static final。' },
    '抽象类': { d: '用 abstract class 定义不能被实例化、可含抽象方法与具体方法的父类。', b: '它和接口不同，子类只能 extends 一个抽象类。' },
    'this': { d: '指向当前对象自身的引用，常用于区分同名局部变量与成员变量、构造器互调。', b: '它不能在 static 方法里使用。' },
    'super': { d: '指向父类成员的引用，常用于 super(...) 调父类构造器或 super.method()。', b: '它不指向祖父类。' },
    'static': { d: '属于类而非某个对象，静态成员随类加载，可用类名直接访问。', b: '静态方法里不能直接访问非静态成员。' },
    'final': { d: '修饰类不可被继承、方法不可被重写、变量不可被重新赋值。', b: '修饰引用类型时，引用不可变但对象内容仍可改。' },
    '重载': { d: '同一类中方法名相同、参数列表不同（个数/类型/顺序）的多个方法。', b: '仅返回类型不同不构成重载。' },
    '重写': { d: '子类重新实现父类的同名同参方法，可用 @Override 校验。', b: 'private / static / final 方法不能被重写。' },
    '泛型': { d: '在类或方法上用类型参数（如 List<String>）约束元素类型，免去强转。', b: '运行时存在类型擦除，不能 new T()。' },
    '自动装箱': { d: '基本类型与包装类（int ↔ Integer）之间由编译器自动转换。', b: '包装类对象为 null 时自动拆箱会抛 NullPointerException。' },
    'String': { d: '不可变字符序列，每次拼接都可能产生新对象，频繁拼接应改用 StringBuilder。', b: '它不能用 == 比较内容，内容比较用 equals()。' },
    'StringBuilder': { d: '可变字符串缓冲区，适合在循环中频繁拼接字符串。', b: '它不是线程安全的，多线程共享用 StringBuffer。' },
    'ArrayList': { d: '基于动态数组实现的 List，按索引随机访问快，中间插入删除慢。', b: '它不是线程安全的。' },
    'HashMap': { d: '基于哈希表存储键值对，键需正确实现 hashCode 与 equals。', b: '它不保证遍历顺序，也不允许并发直接修改。' },
    'List': { d: '有序可重复集合，常用 ArrayList / LinkedList 实现。', b: '它和 Set 不同，Set 不允许重复元素。' },
    'Map': { d: '保存 key-value 映射的集合接口，key 唯一。', b: '它不继承 Collection 接口。' },
    'Iterator': { d: '集合迭代器，用 hasNext()/next() 遍历，遍历中删除元素要用 it.remove()。', b: '它不能在 foreach 中直接调用集合 remove()。' },
    'Stream': { d: 'JDK 8 引入的函数式数据处理管道，支持 filter/map/sorted/collect 等操作。', b: '它不存储数据，也不重复消费同一条流。' },
    'Lambda': { d: 'JDK 8 引入的匿名函数简写，如 (x) -> x * 2，用于函数式接口。', b: '它只能用于函数式接口（只有一个抽象方法）。' },
    '异常': { d: '程序运行中的非正常情况，分为受检异常（checked）与运行时异常（RuntimeException）。', b: '它不能代替正常的业务分支判断。' },
    'try-catch-finally': { d: '捕获并处理异常的结构，finally 中的代码无论是否异常都会执行（除非 System.exit）。', b: '它不吞掉异常：catch 里至少记录日志或给出明确提示。' },
    'throws': { d: '在方法签名上声明可能抛出的受检异常，交给调用方处理。', b: '它和 throw 不同，throw 是实际抛出一个异常对象。' },
    'File': { d: 'java.io.File 表示文件或目录路径，用于创建、删除、判断存在等。', b: '它不提供读写文件内容的能力，读写需要流。' },
    'InputStream': { d: '字节输入流基类，按字节读取数据，适合二进制文件。', b: '用完必须 close，推荐 try-with-resources。' },
    'BufferedReader': { d: '带缓冲的字符输入流，按行读取文本用 readLine()。', b: '它不直接读字节流，需要 InputStreamReader 转换。' },
    '反射': { d: '运行时获取类的构造器、字段、方法并动态调用，框架底层常用。', b: '它跳过编译期检查，滥用会有性能与安全代价。' },
    '注解': { d: '以 @ 开头的元数据，如 @Override、@Test、@Mapper，供编译器或框架读取。', b: '它本身不执行逻辑，需有处理器或框架解析。' },
    'SQLite': { d: '嵌入式轻量关系数据库，教材以 db/school.db 为例，零服务端部署。', b: '它不支持多用户高并发写入。' },
    'JDBC': { d: 'Java 连接关系数据库的标准 API：加载驱动、获取 Connection、执行 SQL、处理结果。', b: '它不自动管理事务与资源关闭，要显式处理。' },
    'PreparedStatement': { d: '预编译 SQL 语句对象，用 ? 占位传参，能防 SQL 注入。', b: '它和 Statement 不同，不要拼接用户输入字符串。' },
    'ResultSet': { d: '查询返回的结果集，用 next() 逐行移动并用 getXxx(列名) 取值。', b: '它依赖 Statement/Connection 未关闭时读取。' },
    'MyBatis': { d: '半自动 ORM 框架，用 Mapper 接口 + XML 映射 SQL，教材基线 3.5.19。', b: '它不自动生成全部 SQL，复杂查询仍需手写。' },
    'Mapper': { d: 'MyBatis 的数据访问接口，方法名与 XML 标签 id、namespace 必须一致。', b: '它只是接口，没有实现类，由 MyBatis 动态代理生成。' },
    'resultMap': { d: 'MyBatis 中把查询结果列映射到 Java 对象属性的配置标签。', b: '列名与属性名不一致时，仅靠 resultType 无法自动映射。' },
    '动态SQL': { d: 'MyBatis 用 <if>/<where>/<foreach> 等标签按条件拼接 SQL。', b: '它不是在 Java 里拼字符串。' },
    'MyBatis-Plus': { d: '第 18 章引入的 MyBatis 增强工具，提供通用 CRUD 与分页插件。', b: '它需与对应版本 MyBatis 配套，不混用两套 API。' },
    'Thread': { d: 'Java 线程类，配合 Runnable 或重写 run() 实现并发执行。', b: '它不保证执行顺序，别依赖 sleep 做同步。' },
    'synchronized': { d: 'Java 内置互斥锁关键字，可修饰方法或代码块，保证同一时刻只有一个线程进入。', b: '它不解决所有并发问题，可见性/原子性要一起分析。' },
    'Maven': { d: '基于 pom.xml 的项目构建与依赖管理工具，教材用于统一 JDK/依赖版本。', b: '它不是 IDE，IDEA 只是调用 Maven 执行命令。' },
    'pom.xml': { d: 'Maven 项目描述文件，声明依赖坐标、版本、插件与编译目标。', b: '改完依赖需刷新 Maven 才会下载到本地仓库。' },
    'Git': { d: '分布式版本控制系统，用于提交、回退、分支与团队协作。', b: '它不替代 .gitignore，编译产物应排除在外。' },
    'JUnit': { d: 'Java 单元测试框架，用 @Test 标注测试方法并断言结果。', b: '它不保证代码无 bug，只验证已覆盖的用例。' },
    'JavaFX': { d: 'Java 桌面应用 UI 框架，JDK 11 起从 JDK 独立，需单独引入 OpenJFX 依赖。', b: '它和 Swing 不是同一套 API。' },
    'Stage': { d: 'JavaFX 的顶层窗口容器，Application.start(Stage) 的入口参数。', b: '它不直接放控件，控件要放在 Scene 里。' },
    'Scene': { d: 'JavaFX 的场景容器，承载布局根节点与样式，设置到 Stage 上显示。', b: '一个 Scene 只有一个根节点。' },
    'FXML': { d: 'JavaFX 的 XML 界面描述文件，配合 SceneBuilder 可视化设计、Controller 绑定事件。', b: '它不写业务逻辑，逻辑在 Controller 中。' },
    'Controller': { d: 'FXML 对应的控制器类，用 @FXML 注入控件并编写事件处理方法。', b: 'fx:id 与字段名必须一致，否则注入为 null。' },
    'Qoder': { d: '课程编码期使用的智能编程助手，用于生成与补全代码；生成后须逐行核对并实机运行。', b: '它不替代你判断依赖与版本是否正确。' },
    'DeepSeek': { d: '课程答疑期使用的 AIGC 工具，用于解释概念、排查报错与生成练习思路。', b: '它给的答案需回到教材与实机验证。' }
  };

  /* ---------- 工具 ---------- */
  function get(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; } }
  function set(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) { return false; } }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function firstSentence(s) { var m = String(s).split(/[。！？\n]/); return (m[0] || '').trim(); }

  function tokenize(q) {
    var stop = ['的', '了', '和', '是', '在', '我', '你', '吗', '呢', '什', '么', '怎', '为', '如', '何', '请', '这', '那', '一', '下', '帮', '可', '以', '问', '题', '代', '码', '段'];
    var toks = [];
    (String(q).toLowerCase().match(/[a-z][a-z0-9@._#-]*/g) || []).forEach(function (w) { if (w.length > 1) toks.push(w); });
    var cn = String(q).replace(/[^\u4e00-\u9fa5]/g, '').replace(/[^\u4e00-\u9fa5]/g, '');
    for (var i = 0; i < cn.length - 1; i++) {
      var bg = cn.substr(i, 2);
      if (stop.indexOf(bg) === -1) toks.push(bg);
    }
    return toks.filter(function (t, i) { return toks.indexOf(t) === i; });
  }

  function pool() {
    return state.scope && state.scope !== 'all'
      ? KB.filter(function (x) { return 'ch' + x.ch === state.scope; })
      : KB;
  }
  function officialPool() {
    return state.scope && state.scope !== 'all'
      ? OKB.filter(function (x) { return 'ch' + x.ch === state.scope; })
      : OKB;
  }

  /* ---------- 多路召回：L1 官方库 + L2 教材库，L1 优先 ---------- */
  // 命中项带 level 字段：L1 官方权威 / L2 课程默认口径
  function retrieve(q, limit) {
    var toks = tokenize(q);
    if (!toks.length) return [];
    limit = limit || 3;
    var cur = state.context && state.context.ch;
    var all = pool().concat(officialPool());
    var ql = String(q).toLowerCase();
    // 问题里的英文专名（长度≥3，如 ability kit / arkts / deveco / api 26），用于 L1 整名精确匹配
    var proper = String(q).toLowerCase().match(/[a-z][a-z0-9 ]{2,18}/g) || [];
    return all.map(function (item) {
      var title = item.chapter + item.title + (item.doc_title || '');
      var tl = title.toLowerCase();
      var score = 0;
      toks.forEach(function (t) {
        if (title.indexOf(t) >= 0) score += 6;
        var c = item.text.split(t).length - 1;
        if (c > 0) score += Math.min(c, 4);
      });
      var isL1 = item.level === 'L1';
      // L1 标题整名精确匹配：英文专名或关键短语原样命中标题时强加权，确保官方指南被召回
      if (isL1) {
        proper.forEach(function (ph) {
          var p = ph.trim();
          if (p.length >= 3 && tl.indexOf(p) >= 0) score += 30;
        });
        // 版本说明类：明确问版本关系/基线/配套时才强加权；问"配置/安装/内存"让安装页凭标题精确命中胜出
        if (/api\s*\d/i.test(q) && /版本说明/.test(title) && /版本|配套|基线|关系|区别|下限|为什么用/.test(q) && !/配置|安装要求|内存|硬盘/.test(q)) score += 40;
        score = score * 1.15;          // 来源优先级：L1 官方 > L2 教材
      }
      if (cur && item.ch === cur) score = score * 1.5; // 当前单元加权
      return { item: item, score: score, level: isL1 ? 'L1' : 'L2' };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, limit);
  }

  function firstOfficial(hits) {
    if (!hits) return null;
    for (var i = 0; i < hits.length; i++) if (hits[i].level === 'L1') return hits[i];
    return null;
  }
  function officialName(hit) {
    var it = hit && hit.item;
    if (!it) return '';
    return (it.doc_title || '官方文档') + (it.doc_section ? ' · ' + it.doc_section : '');
  }
  // 依据来源列表：把命中的 L1/L2 都列出，L1 在前
  function sourcesFromHits(hits, n) {
    n = n || 3;
    var out = [], seen = {};
    (hits || []).slice(0, n).forEach(function (h) {
      var nm = h.level === 'L1' ? officialName(h) : unitText(h.item.ch);
      var key = h.level + '|' + nm;
      if (!seen[key]) { seen[key] = 1; out.push(src(h.level, nm)); }
    });
    return out;
  }

  function excerpt(text, toks) {
    var pos = -1;
    for (var i = 0; i < toks.length; i++) {
      var p = text.indexOf(toks[i]);
      if (p >= 0) { pos = p; break; }
    }
    if (pos < 0) pos = 0;
    var start = Math.max(0, pos - 80);
    var end = Math.min(text.length, start + 420);
    return (start > 0 ? '…' : '') + text.slice(start, end).replace(/\s*\n\s*/g, ' ') + (end < text.length ? '…' : '');
  }

  /* ---------- 意图识别 ---------- */
  function classify(q) {
    if (/^(你好|您好|hi|hello|嗨)/i.test(q)) return 'greet';
    if (/练习|习题|出题|测一测/.test(q)) return 'practice';
    // 无法确定优先：明确说教材没有 / 官方也查不到
    if (/教材.*没有|查不到|找不到.*文档|完全没有|官方.*没有|怎么办.*没有/.test(q)) return 'unknown';
    // 报错优先级最高：显式报错词 / 英文错误文案 / 具体现象
    if (/报错|错误|异常|失败|跑不起来|编译不过|空指针|越界|找不到符号|crash|error|exception|nullpointer|cannot find symbol|classcastexception|sqliteexception|bindingexception|incompatible|not found|expected|illegal/i.test(q)) return 'error';
    if (/JDK ?(8|11|17)|版本|兼容|JavaFX.*JDK|MyBatis.*版本|依赖.*版本|迁移/.test(q)) return 'version';
    if (/Spring|Java ?Web|Servlet|JSP|微服务|分布式|架构|高级|毕设|竞赛|选学/.test(q)) return 'scope';
    if (/写(个|一段|一|一版)|代码|示例|怎么写|帮我写|实现|存一个|存个|保存|发(个|一个).*请求/.test(q)) return 'code';
    // 概念：术语本身或概念问法
    if (/是什么|什么区别|有何区别|区别|概念|什么意思|管什么|为什么|分别管|还要加|和.*区别|与.*区别|[?？]$/.test(q)) {
      if (Object.keys(TERMS).some(function (t) { return q.indexOf(t) >= 0; })) return 'concept';
    }
    if (/是什么|什么区别|区别|概念|什么意思|管什么|为什么/.test(q)) return 'concept';
    return 'general';
  }

  function unitText(ch) {
    var u = ULINK[ch];
    return u ? '第 ' + ch + ' 章 · ' + u.title : ('第 ' + ch + ' 章');
  }

  function chunk(picks, n) { return picks.slice(0, n || 3); }

  /* ---------- 回答构造：统一五段结构 ---------- */
  function answer(o) {
    // o: {conclusion, steps, code, principle, sources, followups, fallback, askVersion, plain}
    return {
      role: 'assistant',
      conclusion: o.conclusion || '',
      steps: o.steps || [],
      code: o.code || null,
      principle: o.principle || '',
      sources: o.sources || [],       // [{level:'L2', name:'教材第10章'}]
      followups: o.followups || [],
      fallback: !!o.fallback,
      askVersion: !!o.askVersion,
      plain: o.plain || ''
    };
  }
  function src(level, name) { return { level: level, name: name }; }

  /* ---------- 各类分支回答 ---------- */
  function answerError(q, hits, toks) {
    var matched = ERRORS.filter(function (e) { return e.pat.test(q); });
    var askV = !/JDK ?\d|版本|IDEA|命令行|Maven|pom/i.test(q);
    var causes, fix, source, ch;

    if (matched.length) {
      var e = matched[0];
      causes = [e.cause];
      if (e.variant) causes.push(e.variant);
      fix = e.fix;
      source = e.src;
      ch = e.ch;
    } else if (hits.length) {
      causes = ['代码与最近改动的类、方法签名或依赖版本不一致', 'JDK 版本或 pom.xml 依赖与教材基线不匹配'];
      fix = '按"现象 → 最小复现 → 逐条对照"三步定位，先贴完整报错原文与 JDK 版本';
      source = 'L2 · ' + unitText(hits[0].item.ch);
      ch = hits[0].item.ch;
    } else {
      // 报错库无匹配且教材无命中 → 走无法确定分支
      var kw = toks.filter(function (t) { return /[a-zA-Z]/.test(t); })[0] || '报错原文';
      return answer({
        conclusion: '无法确认这条报错，我没有可依据的教材条目。',
        steps: [
          '在 JDK 17 官方文档或所用框架文档检索「' + kw + '」',
          '按教材附录 H 排错法做最小复现，在 IDEA 控制台打印堆栈',
          '把完整报错原文与 JDK 版本贴回来再定位'
        ],
        sources: [src('L2', '教材附录 H 常见报错速查表')],
        followups: chunk(FOLLOWUPS.error),
        askVersion: true,
        fallback: true
      });
    }

    var m0 = matched.length ? matched[0] : null;
    var steps = [];
    steps.push('现象：' + (m0 ? m0.text : '记录报错原文与出现位置'));
    if (askV) steps.push('先确认：你的 JDK 版本（教材基线 17）与运行环境（IDEA / 命令行 / Maven）？');
    causes.forEach(function (c, i) { steps.push('可能原因 ' + (i + 1) + '：' + c + ' → 验证：' + (i === 0 ? fix : '对照最近改动逐项排查')); });

    var code = null;
    var sn = null;
    if (/SQL|JDBC|PreparedStatement|ResultSet|SQLite/i.test(q + (m0 ? m0.text : ''))) sn = SNIPPETS['JDBC查询'];
    else if (/MyBatis|Mapper|BindingException|Invalid bound/i.test(q + (m0 ? m0.text : ''))) sn = SNIPPETS['MyBatis查询'];
    else if (/JavaFX|FXML|Controller|Scene|Stage/i.test(q + (m0 ? m0.text : ''))) sn = SNIPPETS['JavaFX窗口'];
    else if (/main|找不到符号|cannot find symbol|Hello/i.test(q + (m0 ? m0.text : ''))) sn = SNIPPETS['HelloJava'];
    if (sn) code = { file: sn.file, api: sn.api, code: sn.code, config: sn.config || '', src: sn.src };

    var srcs = [src((source.split(' · ')[0] || 'L2'), (source.split(' · ')[1] || source))];
    if (hits.length) srcs.push(src('L2', unitText(hits[0].item.ch) + ' · ' + hits[0].item.title));

    var off = firstOfficial(hits);
    var principle = askV ? 'JDK 与依赖版本不同，同一报错的成因可能不同；先对齐 JDK 17 与 pom.xml 依赖版本。' : '';
    if (off) {
      // L1 官方 FAQ/限制：只标注得分最高的主文档，避免误召回的无关文档混入来源
      srcs.push(src('L1', officialName(off)));
      principle += (principle ? ' ' : '') + '官方「' + officialName(off) + '」：' + excerpt(off.item.text, toks);
      if (off.item.version) principle += '（官方标注：' + off.item.version + '）';
    }

    return answer({
      conclusion: firstSentence(m0 ? m0.cause : causes[0]).slice(0, 40) || '按教材排错法逐条定位。',
      steps: steps.slice(0, 3),
      code: code,
      principle: principle,
      sources: srcs,
      followups: chunk(FOLLOWUPS.error),
      askVersion: askV
    });
  }

  function answerVersion(q, hits, toks) {
    var v = VDIFFS.filter(function (d) { return q.indexOf(d.topic) >= 0 || d.topic.indexOf(q.trim()) >= 0; });
    var list = v.length ? v : VDIFFS.filter(function (d) { return /版本|兼容|JDK|JavaFX/.test(q); });
    if (!list.length) list = [VDIFFS[VDIFFS.length - 1]];

    var subject = list[0].topic;
    var conclusion = (subject === '基线口径' ? '基线 JDK 17（LTS）+ IntelliJ IDEA。' : (subject + ' 存在版本差异。')).slice(0, 40);
    var steps = [
      'JDK 17（教材基线）：按教材写法与 pom.xml 依赖实现',
      '其他版本 / 旧依赖：' + (list[0].fix || '先核对版本与依赖，再决定是否改写'),
      '并列两版写法，标注适用版本，不评判对错'
    ];
    var principle = list.map(function (d) { return d.text; }).join('；');
    var srcs = list.map(function (d) { var p = d.src.split(' · '); return src(p[0] || 'L2', p[1] || d.src); });

    var off = firstOfficial(hits);
    if (off) {
      // 官方标注的起始版本 = 「新版本变化」提示；与教材基线并列，不评判对错
      if (off.item.version) principle += '；官方标注起始版本：' + off.item.version;
      srcs.push(src('L1', officialName(off)));
    }

    return answer({
      conclusion: conclusion,
      steps: steps,
      principle: principle,
      sources: srcs,
      followups: chunk(FOLLOWUPS.version)
    });
  }

  function answerCode(q, hits, toks) {
    var sn = null;
    if (/JavaFX|窗口|Stage|Scene|FXML/i.test(q)) sn = SNIPPETS['JavaFX窗口'];
    else if (/MyBatis|Mapper|XML|动态SQL|持久层/i.test(q)) sn = SNIPPETS['MyBatis查询'];
    else if (/JDBC|PreparedStatement|数据库|SQL|SQLite/i.test(q)) sn = SNIPPETS['JDBC查询'];
    else if (/main|Hello|第一个程序|输出|MemberCard/i.test(q)) sn = SNIPPETS['HelloJava'];

    var code = null;
    var off = firstOfficial(hits);
    // L1 官方库自带可运行代码时优先采用，并标注官方文档与 API 版本
    if (off && off.item.code) {
      code = {
        file: '（参见官方文档示例）',
        api: off.item.version || 'JDK 17',
        code: off.item.code,
        config: '',
        src: 'L1 · ' + officialName(off)
      };
    } else if (sn) {
      code = { file: sn.file, api: sn.api, code: sn.code, config: sn.config || '', src: sn.src };
    }

    if (hits.length && !code) {
      // 从教材片段抽出一段代码作为依据（不改写原文）
      var t = hits[0].item.text;
      var cm = t.match(/<pre class="code">[\s\S]{0,3500}?<\/pre>/i) || t.match(/(public|class|import|void|String|int|SELECT|select|Stage|Scene|Connection)[\s\S]{0,300}/);
      if (cm) code = { file: '参照教材配套源码 ch' + hits[0].item.ch, api: 'JDK 17', code: cm[0].replace(/<[^>]+>/g, '').trim(), config: '', src: 'L2 · ' + unitText(hits[0].item.ch) };
    }

    var srcs = [];
    if (off) srcs.push(src('L1', officialName(off)));
    else if (code) srcs.push(src('L2', code.src.replace(/^L2\s*·\s*/, '')));
    else if (hits.length) srcs = sourcesFromHits(hits, 2);

    var principle = '';
    if (off) principle = '官方文档「' + officialName(off) + '」：' + excerpt(off.item.text, toks) + (off.item.version ? '（官方标注：' + off.item.version + '）' : '');
    else if (hits.length && !code) principle = '教材相关片段：' + excerpt(hits[0].item.text, toks);

    return answer({
      conclusion: (code ? (off ? '按官方文档给出可运行示例。' : '按教材口径给出可运行示例。') : '未找到可直接运行的代码示例。').slice(0, 40),
      steps: code ? [
        '复制上方代码到【' + code.file + '】',
        '核对版本：' + code.api,
        code.config ? ('配置依赖 / 环境：' + code.config) : '在 IntelliJ IDEA 中编译运行'
      ] : [
        '把需求说具体：要实现什么功能、在哪个文件',
        '告诉我当前 JDK 版本与运行环境（IDEA / 命令行 / Maven）',
        '或切到 DeepSeek 模式做开放问答'
      ],
      code: code,
      principle: principle,
      sources: srcs,
      followups: chunk(code ? FOLLOWUPS.code : FOLLOWUPS.general),
      fallback: !code
    });
  }

  function answerConcept(q, hits, toks) {
    // 术语匹配需最长优先，避免短词截断；
    // 同时支持"还要加 X 吗"这类追问——只要命中任一术语即按概念作答。
    var found = Object.keys(TERMS)
      .sort(function (a, b) { return b.length - a.length; })
      .filter(function (t) { return q.indexOf(t) >= 0; });
    var lines = [];
    var principle = '';
    found.forEach(function (t) {
      lines.push(t + '：' + TERMS[t].d + (TERMS[t].b && TERMS[t].b !== '—' ? ' 它不管：' + TERMS[t].b : ''));
    });

    var off = firstOfficial(hits);
    var srcs = [];
    if (off) {
      // L1 官方口径：可直接作为结论依据；与教材 L2 冲突时以 L1 为准
      principle = '官方文档「' + officialName(off) + '」：' + excerpt(off.item.text, toks);
      if (off.item.version) principle += '（官方标注：' + off.item.version + '）';
      srcs.push(src('L1', officialName(off)));
    } else if (hits.length) {
      principle = '教材原文参考：' + excerpt(hits[0].item.text, toks);
    }

    var chs = {};
    found.forEach(function (t) {
      if (/JDK|JRE|JVM|JAVA_HOME|javac|main|String|StringBuilder|变量|运算/.test(t)) { chs[1] = 1; chs[2] = 1; }
      else if (/类|对象|封装|继承|多态|接口|抽象|this|super|static|final|重载|重写/.test(t)) { chs[5] = 1; chs[6] = 1; }
      else if (/集合|List|Map|Set|ArrayList|HashMap|Iterator|泛型|Stream|Lambda/.test(t)) { chs[7] = 1; chs[9] = 1; chs[10] = 1; }
      else if (/异常|try|catch|throws/.test(t)) chs[8] = 1;
      else if (/File|InputStream|BufferedReader|IO/.test(t)) chs[11] = 1;
      else if (/反射|注解/.test(t)) chs[12] = 1;
      else if (/SQLite|SQL|JDBC|PreparedStatement|ResultSet|MyBatis|Mapper|resultMap|动态SQL/.test(t)) { chs[14] = 1; chs[15] = 1; chs[16] = 1; }
      else if (/Thread|synchronized|线程/.test(t)) chs[19] = 1;
      else if (/Maven|pom|Git|JUnit/.test(t)) { chs[21] = 1; chs[22] = 1; }
      else if (/JavaFX|Stage|Scene|FXML|Controller/.test(t)) { chs[23] = 1; chs[24] = 1; }
    });
    Object.keys(chs).forEach(function (c) { srcs.push(src('L2', unitText(+c))); });
    if (!srcs.length && hits.length) srcs = sourcesFromHits(hits, 2);

    var conclusion = firstSentence(lines[0] || '按教材口径解释。').slice(0, 40);
    var steps = lines.length ? lines : (hits.length ? ['教材/官方原文：' + excerpt((off || hits[0]).item.text, toks)] : ['换个说法再问一次']);

    return answer({
      conclusion: conclusion,
      steps: steps,
      principle: principle,
      sources: srcs,
      followups: chunk(FOLLOWUPS.concept)
    });
  }

  function answerScope(q) {
    var unit = /Spring|Java ?Web|Servlet|JSP|微服务/.test(q) ? '模块六至模块八的工程基础' : (/AI|选学|毕设|竞赛/.test(q) ? '模块九综合实战' : '相关模块');
    return answer({
      conclusion: '本教材未涉及，不建议照搬进课程工程。',
      steps: [
        '先看教材对应单元打基础（' + unit + '）',
        '确需实现时查官方文档对应章节，核对 JDK 17 与依赖版本',
        '若属 1+X 高级内容，建议放到选修/竞赛专题'
      ],
      principle: RULES.CONSTANTS ? ('本书定位：' + RULES.CONSTANTS.cert) : '',
      sources: [src('L2', '教材编写提纲 / 附录 I 岗课赛证')],
      followups: chunk(FOLLOWUPS.scope),
      fallback: true
    });
  }

  function answerFallback(q, toks) {
    var ctxLine = state.context ? ('当前在' + unitText(state.context.ch)) : '';
    // 连续两次未解决 → 追加转人工提示
    var unresolved = get(STORE_UNRESOLVED, 0) + 1;
    set(STORE_UNRESOLVED, unresolved);
    var kw = (toks || tokenize(q)).filter(function (t) { return /[a-zA-Z@]/.test(t); })[0] || '报错首句';
    var steps = [
      '在 JDK 17 官方文档或所用框架文档检索关键词「' + kw + '」',
      '把问题说具体：含 JDK 版本与完整报错原文（IDEA / 命令行 / Maven）',
      '查看左侧相关章节；仍无法解决建议转人工答疑'
    ];
    var extra = '';
    if (unresolved >= 2) {
      extra = '连续两次未解决：建议转人工答疑，或到教材对应单元做实训任务。';
      set(STORE_UNRESOLVED, 0);
    }
    var rel = state.context && ULINK[state.context.ch]
      ? [src('L2', unitText(state.context.ch))]
      : [src('L2', '教材附录 H 常见报错速查表')];

    return answer({
      conclusion: (ctxLine ? ctxLine + '，' : '') + '未检索到匹配内容，我不能凭记忆编造。',
      steps: steps,
      principle: extra,
      sources: rel.concat([src('L2', '教材附录 H 常见报错速查表')]),
      followups: chunk(FOLLOWUPS.general).concat(['转人工答疑']),
      fallback: true
    });
  }

  /* ---------- 本地回答总入口 ---------- */
  function localAnswer(q) {
    var toks = tokenize(q);
    var hits = retrieve(q, 3);
    var intent = classify(q);

    if (intent === 'greet') return answer({
      conclusion: '你好，我在。按教材口径帮你把代码跑起来。',
      steps: [
        '问概念：ArrayList 和 HashMap 有什么区别？',
        '问代码：写一个 JDBC 查询 SQLite 的最小示例',
        '问报错：把报错原文贴给我，我先确认 JDK 版本与运行环境'
      ],
      sources: [src('L2', '本地教材索引 · 28 章 226 节')],
      followups: ['我这个报错怎么办', '这段代码怎么写', '这个概念没听懂']
    });

    if (intent === 'practice') {
      var srcItem = (hits[0] && hits[0].item) || pool()[Math.floor(Math.random() * pool().length)];
      if (!srcItem) return answerFallback(q);
      return answer({
        conclusion: '练习（' + unitText(srcItem.ch) + ' · ' + srcItem.title + '）',
        steps: [
          '用自己的话说：本节要解决的核心问题是什么？',
          '写出一个能验证理解的最小操作或代码片段',
          '若结果与预期不同，先检查哪三处？'
        ],
        sources: [src('L2', unitText(srcItem.ch) + ' · ' + srcItem.title)],
        followups: ['给我参考答案思路', '这题对应哪个实训任务', '换一章出题']
      });
    }

    if (intent === 'unknown') return answer({
      conclusion: '无法确认，教材与已入库资料都无法支撑结论。',
      steps: [
        '给出官方文档检索关键词，例如报错首句或类名',
        '按教材附录 H 排错法做最小复现，在 IDEA 控制台打印堆栈',
        '把完整报错与 JDK 版本贴回来；仍无法解决建议转人工答疑'
      ],
      sources: [src('L2', '教材附录 H 常见报错速查表')],
      followups: chunk(FOLLOWUPS.error),
      askVersion: true,
      fallback: true
    });
    if (intent === 'error') return answerError(q, hits, toks);
    if (intent === 'version') return answerVersion(q, hits, toks);
    if (intent === 'code') return answerCode(q, hits, toks);
    if (intent === 'scope') return answerScope(q);
    if (intent === 'concept') return answerConcept(q, hits, toks);

    // general / 兜底
    if (hits.length) {
      var g = answerConcept(q, hits, toks);
      // 用教材片段首句做结论时，去掉省略号前缀，避免"…"开头
      g.conclusion = (firstSentence(excerpt(hits[0].item.text, toks)).replace(/^…/, '').slice(0, 40)) || '在教材里找到相关内容。';
      return g;
    }
    return answerFallback(q);
  }

  /* ---------- 回答转纯文本（复制/历史兼容） ---------- */
  function toPlain(a) {
    if (a.plain) return a.plain;
    var out = [];
    if (a.conclusion) out.push('【结论】' + a.conclusion);
    if (a.code) {
      out.push('【代码 · ' + a.code.api + '】');
      out.push('【文件路径】' + a.code.file);
      out.push(a.code.code);
      if (a.code.config) out.push('【配置】' + a.code.config);
    }
    if (a.steps && a.steps.length) {
      out.push('【操作】');
      a.steps.forEach(function (s, i) { out.push((i + 1) + '. ' + s); });
    }
    if (a.principle) out.push('【依据】' + a.principle);
    if (a.sources && a.sources.length) {
      out.push('【来源】' + a.sources.map(function (s) { return s.level + ' ' + s.name; }).join('；'));
    }
    if (a.followups && a.followups.length) out.push('【追问】' + a.followups.join(' / '));
    return out.join('\n');
  }

  /* ---------- 消息渲染 ---------- */
  function clearWelcome() { var w = logEl.querySelector('.welcome'); if (w) w.remove(); }

  function renderWelcome() {
    var onboarded = get(STORE_ONBOARD, false);
    var cards = [
      { q: '运行程序报 NullPointerException，怎么定位？', label: '我这个报错怎么办', ico: '#' },
      { q: '帮我写一个 JDBC 查询 SQLite 的最小示例', label: '这段代码怎么写', ico: '#' },
      { q: 'ArrayList 和 HashMap 有什么区别？', label: '这个概念没听懂', ico: '#' }
    ];
    var html = '<div class="welcome"><div class="w-ico"><svg><use href="#ai-spark"/></svg></div>' +
      '<h2>今天想学点什么？</h2>' +
      '<p>以教材（L2）226 节为默认口径；结论 → 代码 → 操作 → 来源 → 追问，五段到位，不凭记忆编造。</p>';
    if (!onboarded) {
      html += '<div class="onboard" role="group" aria-label="场景入口">';
      cards.forEach(function (c, i) {
        html += '<button type="button" class="onboard-card" data-q="' + esc(c.q) + '"><span class="oc-n">0' + (i + 1) + '</span><b>' + esc(c.label) + '</b><small>点击直接提问</small></button>';
      });
      html += '</div>';
    } else {
      html += '<div class="welcome-hint">输入问题，或用左侧"快捷提问"开始。</div>';
    }
    html += '</div>';
    logEl.innerHTML = html;
  }

  function bubbleHTML(a) {
    if (a.plain) return '<div class="bubble">' + esc(a.plain).replace(/\n/g, '<br>') + '</div>';
    var h = '<div class="bubble structured">';
    if (a.conclusion) h += '<div class="ans-conclusion"><span class="ans-tag">结论</span>' + esc(a.conclusion) + '</div>';

    if (a.code) {
      h += '<div class="code-wrap">';
      h += '<div class="code-head"><span class="code-path">' + esc(a.code.file) + '</span><span class="code-api">' + esc(a.code.api) + '</span><button type="button" class="code-copy" data-copy-code aria-label="复制代码">复制</button></div>';
      h += '<pre class="code-block"><code>' + esc(a.code.code) + '</code></pre>';
      if (a.code.config) h += '<div class="code-config">依赖与环境配置：' + esc(a.code.config) + '</div>';
      h += '</div>';
    }

    if (a.steps && a.steps.length) {
      h += '<ol class="ans-steps">';
      a.steps.forEach(function (s) { h += '<li>' + esc(s) + '</li>'; });
      h += '</ol>';
    }

    if (state.depth === 'detail' && a.principle) h += '<div class="ans-principle"><span class="ans-tag">原理/依据</span>' + esc(a.principle) + '</div>';
    if (state.depth === 'detail' && a.code && a.code.src) h += '<div class="ans-principle"><span class="ans-tag">代码出处</span>' + esc(a.code.src) + '</div>';

    if (a.sources && a.sources.length) {
      h += '<div class="src-list">';
      a.sources.forEach(function (s) {
        h += '<span class="src-chip"><i class="lv ' + esc((RULES.SOURCE_LEVELS[s.level] || {}).cls || 'l2') + '">' + esc(s.level) + '</i>' + esc(s.name) + '</span>';
      });
      h += '</div>';
    }

    if (a.followups && a.followups.length) {
      h += '<div class="followups" role="group" aria-label="追问建议"><span class="fu-label">你可以接着问</span>';
      a.followups.forEach(function (f) { h += '<button type="button" class="fu-chip" data-q="' + esc(f) + '">' + esc(f) + '</button>'; });
      h += '</div>';
    }

    h += '<div class="fb-bar" role="group" aria-label="回答反馈"><span class="fb-label">这条回答</span>' +
      '<button type="button" class="fb-btn" data-fb="up" aria-label="有用">有用</button>' +
      '<button type="button" class="fb-btn" data-fb="down" aria-label="无用">无用</button>' +
      '<span class="fb-reasons" hidden><button type="button" data-reason="答案错">答案错</button><button type="button" data-reason="看不懂">看不懂</button><button type="button" data-reason="跑不起来">跑不起来</button><button type="button" data-reason="答非所问">答非所问</button></span>' +
      '</div>';
    h += '</div>';
    return h;
  }

  function renderMessage(msg, animate) {
    clearWelcome();
    var wrap = document.createElement('div');
    wrap.className = 'msg ' + (msg.role === 'user' ? 'user' : 'ai');
    var av = document.createElement('span');
    av.className = 'msg-av';
    av.textContent = msg.role === 'user' ? '我' : 'AI';
    var body = document.createElement('div');
    body.className = 'msg-body';
    var who = document.createElement('div');
    who.className = 'msg-name';
    who.textContent = msg.role === 'user' ? '我' : (state.mode === 'local' ? '课程助学智能体' : 'DeepSeek');
    body.appendChild(who);

    var bubbleHolder = document.createElement('div');
    if (msg.role === 'assistant') {
      bubbleHolder.innerHTML = bubbleHTML(msg); // 结构化渲染
    } else {
      var ub = document.createElement('div');
      ub.className = 'bubble';
      ub.textContent = msg.text || '';
      bubbleHolder.appendChild(ub);
    }
    body.appendChild(bubbleHolder);

    if (!animate) wrap.style.animation = 'none';
    wrap.appendChild(av);
    wrap.appendChild(body);
    logEl.appendChild(wrap);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function pushMessage(msg) {
    state.history.push(msg);
    if (state.history.length > 60) state.history = state.history.slice(-60);
    set(STORE_CHAT, state.history);
    if (msg.role === 'assistant') state.lastAnswer = msg;
    renderMessage(msg, true);
  }

  function showTyping() {
    clearWelcome();
    var wrap = document.createElement('div');
    wrap.className = 'msg ai';
    wrap.innerHTML = '<span class="msg-av">AI</span><div class="msg-body"><div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div></div>';
    logEl.appendChild(wrap);
    logEl.scrollTop = logEl.scrollHeight;
    return wrap;
  }
  function removeTyping(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }

  /* ---------- 反馈闭环 ---------- */
  function saveFeedback(kind, reason) {
    var fb = get(STORE_FB, []);
    fb.push({
      kind: kind,
      reason: reason || '',
      time: Date.now(),
      mode: state.mode,
      unit: state.context ? state.context.ch : null,
      q: (state.history.filter(function (m) { return m.role === 'user'; }).pop() || {}).text || ''
    });
    if (fb.length > 200) fb = fb.slice(-200);
    set(STORE_FB, fb);
  }

  /* ---------- 代码块复制 ---------- */
  function copyCode(btn) {
    var wrap = btn.closest('.code-wrap');
    var code = wrap && wrap.querySelector('code');
    if (!code) return;
    var txt = code.textContent;
    var done = function () { var o = btn.textContent; btn.textContent = '已复制 ✓'; setTimeout(function () { btn.textContent = o; }, 1600); };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(txt).then(done, fallback);
    } else { fallback(); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) {}
      document.body.removeChild(ta);
    }
  }

  /* ---------- 上下文感知 ---------- */
  function loadContext() {
    var c = get(STORE_CTX, null);
    state.context = c && c.ch ? c : null;
    if (!ctxChip) return;
    if (state.context) {
      ctxChip.hidden = false;
      ctxChip.textContent = '当前：第 ' + state.context.ch + ' 章 · ' + (state.context.lesson || state.context.chapter || '').replace(/^第\s*\d+\s*章\s*/, '').slice(0, 18);
    } else {
      ctxChip.hidden = true;
    }
  }

  function contextBlock() {
    if (!state.context) return '（尚未读取到当前单元，按全书教材口径作答）';
    return '学生当前所在：第 ' + state.context.ch + ' 章 · ' + (state.context.lesson || '') + '（' + (state.context.chapter || '') + '）。优先对齐该单元知识范围；跨单元时提示"这属于第 X 单元内容"。';
  }

  /* ---------- DeepSeek（注入系统提示词 + 上下文 + 教材片段） ---------- */
  function getSettings() {
    return get(STORE_SET, { key: '', url: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' });
  }
  function deepSeekAnswer(q) {
    var cfg = getSettings();
    if (!cfg.key) {
      pushMessage(answer({
        conclusion: '还没有填写 DeepSeek API Key。',
        steps: ['点右上角设置按钮填写 Key', '或切回本地智能体离线使用', 'Key 只保存在本浏览器，不上传'],
        sources: [src('L2', 'AI 加油站设置')],
        followups: ['本地模式能答这个问题吗', '如何获取 DeepSeek Key']
      }));
      return;
    }
    var hits = retrieve(q, 5);
    var l1 = hits.filter(function (h) { return h.level === 'L1'; }).map(function (h) {
      return '【L1 官方 · ' + officialName(h) + '】' + h.item.text.slice(0, 800);
    }).join('\n\n');
    var ctx = hits.filter(function (h) { return h.level !== 'L1'; }).map(function (h) {
      return '【L2 教材 · 第 ' + h.item.ch + ' 章 ' + h.item.title + '】' + h.item.text.slice(0, 700);
    }).join('\n\n');
    var sysL1 = '\n\n# 官方文档片段（L1，权威，可直引并注明文档名与章节）\n' + (l1 || '（本次未命中 L1 官方片段；不得虚构 API，需声明不确定）');
    var system = SYS + '\n\n# 当前上下文\n' + contextBlock() + '\n\n# 教材片段（L2，默认口径）\n' + (ctx || '（当前范围未检索到片段）') + sysL1;
    var payload = {
      model: cfg.model || 'deepseek-chat',
      messages: [{ role: 'system', content: system }, { role: 'user', content: q }],
      temperature: 0.3,
      stream: false
    };
    var typing = showTyping();
    sendBtn.disabled = true;
    fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify(payload)
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error('HTTP ' + r.status + '：' + t.slice(0, 160)); });
      return r.json();
    }).then(function (data) {
      removeTyping(typing);
      var text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      pushMessage({
        role: 'assistant',
        plain: text || '接口返回内容为空，请重试。'
      });
    }).catch(function (err) {
      removeTyping(typing);
      pushMessage(answer({
        conclusion: '调用失败：' + err.message.slice(0, 40),
        steps: ['若为 CORS/网络错误，本地文件直连接口常被拦截', '改用自建代理地址，或切回本地智能体', '把问题用本地模式再问一次'],
        sources: [src('L2', 'AI 加油站设置')],
        followups: ['切回本地智能体', '如何配置代理']
      }));
    }).finally(function () { sendBtn.disabled = false; });
  }

  /* ---------- 发送 ---------- */
  function send(q) {
    q = (q || '').trim();
    if (!q || sendBtn.disabled) return;
    set(STORE_ONBOARD, true);
    if (ctxChip) ctxChip.hidden = true; // 首问后收起，节省空间
    pushMessage({ role: 'user', text: q });
    inputEl.value = '';
    countEl.textContent = '0 字';
    if (state.mode === 'deepseek') {
      deepSeekAnswer(q);
    } else {
      var typing = showTyping();
      setTimeout(function () {
        removeTyping(typing);
        pushMessage(localAnswer(q));
      }, 420);
    }
  }

  /* ---------- 事件绑定 ---------- */
  logEl.addEventListener('click', function (e) {
    var cbtn = e.target.closest('[data-copy-code]');
    if (cbtn) { copyCode(cbtn); return; }

    var onboard = e.target.closest('.onboard-card');
    if (onboard) { send(onboard.dataset.q); return; }

    var fu = e.target.closest('.fu-chip');
    if (fu) { send(fu.dataset.q); return; }

    var fb = e.target.closest('.fb-btn[data-fb]');
    if (fb) {
      var bar = fb.closest('.fb-bar');
      if (fb.dataset.fb === 'up') {
        saveFeedback('up');
        fb.textContent = '已收到，谢谢反馈';
        bar.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      } else {
        var reasons = bar.querySelector('.fb-reasons');
        if (reasons) reasons.hidden = false;
      }
      return;
    }

    var reason = e.target.closest('.fb-reasons button[data-reason]');
    if (reason) {
      saveFeedback('down', reason.dataset.reason);
      var bar2 = reason.closest('.fb-bar');
      if (bar2) bar2.innerHTML = '<span class="fb-done">已记录：' + esc(reason.dataset.reason) + '，将用于知识库补录</span>';
      return;
    }
  });

  document.querySelectorAll('.depth').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.depth = btn.dataset.depth;
      set(STORE_DEPTH, state.depth);
      document.querySelectorAll('.depth').forEach(function (x) {
        var on = x === btn;
        x.classList.toggle('active', on);
        x.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    });
  });

  /* ---------- 模式 / 范围 / 历史 ---------- */
  function initScope() {
    var chapters = [];
    KB.forEach(function (x) {
      if (!chapters.some(function (c) { return c.n === x.ch; })) chapters.push({ n: x.ch, title: x.chapter });
    });
    chapters.forEach(function (c) {
      var o = document.createElement('option');
      o.value = 'ch' + c.n;
      o.textContent = '第 ' + c.n + ' 章 · ' + c.title.slice(0, 16);
      scopeEl.appendChild(o);
    });
    scopeEl.addEventListener('change', function () {
      state.scope = scopeEl.value;
      updateStatus();
    });
  }

  function updateStatus() {
    statusEl.textContent = state.mode === 'local'
      ? (state.scope === 'all'
          ? '本地知识库 · 226 节教材 + 附录 H 报错库已就绪'
          : '本地知识库 · 第 ' + state.scope.slice(2) + ' 章教材')
      : 'DeepSeek · 已注入系统提示词 + L2 教材上下文';
  }

  function initHistory() {
    var h = get(STORE_CHAT, []);
    if (h.length) {
      h.forEach(function (m) { renderMessage(m, false); });
      state.history = h;
    } else {
      renderWelcome();
    }
  }

  document.querySelectorAll('.mode').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.mode').forEach(function (x) {
        x.classList.remove('active'); x.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active'); btn.setAttribute('aria-selected', 'true');
      state.mode = btn.dataset.mode;
      nameEl.textContent = state.mode === 'local' ? '课程助学智能体' : 'DeepSeek 助学智能体';
      updateStatus();
    });
  });

  document.getElementById('promptList').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-q]');
    if (!b) return;
    set(STORE_ONBOARD, true);
    send(b.dataset.q);
  });

  formEl.addEventListener('submit', function (e) { e.preventDefault(); send(inputEl.value); });
  inputEl.addEventListener('input', function () { countEl.textContent = inputEl.value.length + ' 字'; });
  inputEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(inputEl.value); }
  });

  document.getElementById('clearChat').addEventListener('click', function () {
    if (state.history.length && !confirm('确定清空当前对话？')) return;
    state.history = [];
    set(STORE_CHAT, []);
    renderWelcome();
  });

  document.getElementById('copyLast').addEventListener('click', function () {
    var last = state.history.slice().reverse().find(function (m) { return m.role === 'assistant'; });
    if (!last) return;
    var txt = last.plain || toPlain(last);
    var ta = document.createElement('textarea');
    ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  });

  /* ---------- 设置弹窗 ---------- */
  function openModal() {
    var cfg = getSettings();
    document.getElementById('dsKey').value = cfg.key || '';
    document.getElementById('dsUrl').value = cfg.url || 'https://api.deepseek.com/v1/chat/completions';
    document.getElementById('dsModel').value = cfg.model || 'deepseek-chat';
    modalEl.hidden = false;
  }
  document.getElementById('settingsBtn').addEventListener('click', openModal);
  document.getElementById('closeSettings').addEventListener('click', function () { modalEl.hidden = true; });
  modalEl.addEventListener('click', function (e) { if (e.target === modalEl) modalEl.hidden = true; });
  document.getElementById('saveSettings').addEventListener('click', function () {
    set(STORE_SET, {
      key: document.getElementById('dsKey').value.trim(),
      url: document.getElementById('dsUrl').value.trim() || 'https://api.deepseek.com/v1/chat/completions',
      model: document.getElementById('dsModel').value.trim() || 'deepseek-chat'
    });
    modalEl.hidden = true;
    updateStatus();
  });
  document.getElementById('resetSettings').addEventListener('click', function () {
    set(STORE_SET, { key: '', url: 'https://api.deepseek.com/v1/chat/completions', model: 'deepseek-chat' });
    openModal();
  });

  /* ---------- 主题 ---------- */
  function applyTheme() {
    var u = /[?&]theme=(dark|light)/.exec(location.search);
    var t = u ? u[1] : null;
    if (!t) { try { t = localStorage.getItem('java-theme'); } catch (e) {} }
    document.documentElement.dataset.theme = (t === 'dark' || t === 'light') ? t : 'light';
  }
  applyTheme();
  document.getElementById('themeToggleAI').addEventListener('click', function () {
    var d = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = d ? 'light' : 'dark';
    try { localStorage.setItem('java-theme', d ? 'light' : 'dark'); } catch (e) {}
  });

  /* ---------- 初始化 ---------- */
  initScope();
  loadContext();
  updateStatus();
  initHistory();

  // 供自动化验收调用（只读，不改变产品行为）
  window.__AI_LAB__ = {
    localAnswer: localAnswer,
    classify: classify,
    retrieve: retrieve,
    getRules: function () { return RULES; },
    getOfficialKB: function () { return OKB; },
    state: state
  };
})();
