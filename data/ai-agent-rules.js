/* ============================================================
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

  var ERRORS = [{"pat": "NullPointerException|NullPointerException", "flags": "i", "text": "NullPointerException", "cause": "空指针：对象还是 null 就去调它的方法 / 取它的字段", "fix": "先用 Objects.requireNonNull / if 判空定位哪个对象为 null，再看它是哪一步没初始化或没查到数据", "src": "L2 · 教材附录 H.1 / 第 5 章", "ch": 0}, {"pat": "IllegalArgumentException|IllegalArgumentException", "flags": "i", "text": "IllegalArgumentException", "cause": "参数非法：传进去的值不满足方法的前置条件", "fix": "对照方法参数前置条件检查入参（空串、负数、越界、日期格式），打印实参再调用", "src": "L2 · 教材附录 H.1 / 第 7 章", "ch": 0}, {"pat": "cannot|cannot\\ find\\ symbol", "flags": "i", "text": "cannot find symbol（找不到符号）", "cause": "编译器找不到这个名字：拼错、没导入、作用域不对", "fix": "核对拼写与大小写，补 import，或确认变量/方法的声明作用域与依赖已引入", "src": "L2 · 教材附录 H.1 / 第 1 章", "ch": 0}, {"pat": "ClassCastException|ClassCastException", "flags": "i", "text": "ClassCastException", "cause": "强转类型对不上：泛型擦除后运行时才发现真实类型不符", "fix": "用 instanceof 先判断真实类型；泛型集合取出前确认存入的元素类型一致", "src": "L2 · 教材附录 H.1 / 第 6 章", "ch": 0}, {"pat": "ClassNotFoundException|ClassNotFoundException", "flags": "i", "text": "ClassNotFoundException", "cause": "找不到类：驱动 / 配置文件没在 classpath，或类名写错", "fix": "检查 JDBC 驱动 / MyBatis 依赖是否在 pom.xml 中且版本正确，核对全限定类名", "src": "L2 · 教材附录 H.1 / 第 12 章", "ch": 0}, {"pat": "IllegalStateException|IllegalStateException", "flags": "i", "text": "IllegalStateException", "cause": "状态不对：该先做的事没做（如流已关闭、任务已启动）", "fix": "检查调用顺序：连接/流是否已关闭、SqlSession 是否已提交或关闭、任务是否已启动", "src": "L2 · 教材附录 H.1 / 第 9 章", "ch": 0}, {"pat": "incompatible|incompatible\\ types", "flags": "i", "text": "incompatible types（不兼容的类型）", "cause": "类型不兼容：赋值 / 传参 / 返回的类型与声明不符", "fix": "核对声明类型与赋值/返回值类型，必要时用包装类与基本类型正确转换", "src": "L2 · 教材附录 H.1 / 第 7 章", "ch": 0}, {"pat": "IndexOutOfBoundsException|IndexOutOfBoundsException", "flags": "i", "text": "IndexOutOfBoundsException", "cause": "下标越界（集合版）：List.get(i) 的 i 超出 [0, size)", "fix": "循环上界改用 list.size()，取值前判断下标在 [0, size) 区间", "src": "L2 · 教材附录 H.1 / 第 4 章", "ch": 0}, {"pat": "SQLiteException|SQLiteException", "flags": "i", "text": "SQLiteException", "cause": "SQLite 层失败：SQL 语法或表结构对不上，消息里带 SQLITE_ 码", "fix": "先看消息里的 SQLITE_ 码，再对照建表语句核对表名、列名与 SQL 语法", "src": "L2 · 教材附录 H.1 / 第 15 章", "ch": 0}, {"pat": "ArrayIndexOutOfBoundsException|ArrayIndexOutOfBoundsException", "flags": "i", "text": "ArrayIndexOutOfBoundsException", "cause": "数组下标越界：下标 0~长度-1，写成了\"长度\"或负数", "fix": "数组下标范围 0~length-1，不要把 length 当下标使用", "src": "L2 · 教材附录 H.1 / 第 4 章", "ch": 0}, {"pat": "BindingException|BindingException", "flags": "i", "text": "BindingException", "cause": "MyBatis 接口绑定失败：接口与 XML 的 namespace / 方法名 / id 对不上", "fix": "核对 Mapper 接口全限定名与 XML 的 namespace、方法名与标签 id 是否完全一致", "src": "L2 · 教材附录 H.1 / 第 16 章", "ch": 0}, {"pat": "NoClassDefFoundError|NoClassDefFoundError", "flags": "i", "text": "NoClassDefFoundError", "cause": "编译时在、运行时不在：打包时漏了依赖（依赖 scope 写错）", "fix": "编译通过运行缺失，检查 pom.xml 依赖 scope 与打包结果，确认运行时 classpath 完整", "src": "L2 · 教材附录 H.1 / 第 18 章", "ch": 0}, {"pat": "SQLITE_CONSTRAINT_UNIQUE|SQLITE_CONSTRAINT_UNIQUE", "flags": "i", "text": "SQLITE_CONSTRAINT_UNIQUE", "cause": "唯一约束被撞：学号等唯一字段插入了重复值", "fix": "检查唯一字段（如学号）是否重复插入，先查询再插入或改用 UPSERT", "src": "L2 · 教材附录 H.1 / 第 14 章", "ch": 0}, {"pat": "SQLITE_ERROR|SQLITE_ERROR", "flags": "i", "text": "SQLITE_ERROR", "cause": "SQLite 通用错误：SQL 写错 / 表或列不存在（no such table、no such column）", "fix": "按报错里的 no such table / no such column 核对数据库路径、表名与列名", "src": "L2 · 教材附录 H.1 / 第 15 章", "ch": 0}, {"pat": "Invalid|Invalid\\ bound\\ statement", "flags": "i", "text": "Invalid bound statement (not found)", "cause": "绑不上的语句：方法名与 &lt;select id=\"…\"&gt; 不一致（少 s、大小写）", "fix": "核对 <select id=\"…\"> 与方法名（含大小写、复数 s），并确认 XML 已被加载", "src": "L2 · 教材附录 H.1 / 第 16 章", "ch": 0}, {"pat": "SQLException|SQLException", "flags": "i", "text": "SQLException", "cause": "JDBC 层失败：SQL 语法 / 表名 / 列名 / 连接不对", "fix": "从 SQLException 的 SQLState 与消息定位 SQL 语法/连接参数/表结构问题", "src": "L2 · 教材附录 H.1 / 第 15 章", "ch": 0}].map(function (e) { e.pat = new RegExp(e.pat, e.flags); return e; });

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

  var UNIT_LINKS = {"1": {"ch": 1, "title": "走进 Java 与智能开发环境"}, "2": {"ch": 2, "title": "Java 基础语法与数据运算"}, "3": {"ch": 3, "title": "程序流程控制"}, "4": {"ch": 4, "title": "数组与字符串处理"}, "5": {"ch": 5, "title": "类与对象"}, "6": {"ch": 6, "title": "继承、多态与接口"}, "7": {"ch": 7, "title": "面向对象进阶：泛型、内部类与枚举"}, "8": {"ch": 8, "title": "异常处理与程序调试"}, "9": {"ch": 9, "title": "集合框架"}, "10": {"ch": 10, "title": "函数式编程与 Stream 数据处理"}, "11": {"ch": 11, "title": "文件与 IO 流"}, "12": {"ch": 12, "title": "反射、注解与动态代理入门"}, "13": {"ch": 13, "title": "算法与数据结构基础"}, "14": {"ch": 14, "title": "数据库基础与 SQL（SQLite）"}, "15": {"ch": 15, "title": "JDBC 数据库编程"}, "16": {"ch": 16, "title": "MyBatis 基础与环境搭建"}, "17": {"ch": 17, "title": "MyBatis 进阶：动态 SQL、关联映射与缓存"}, "18": {"ch": 18, "title": "MyBatis-Plus 高效开发"}, "19": {"ch": 19, "title": "多线程与并发基础"}, "20": {"ch": 20, "title": "网络编程与 JSON 接口调用"}, "21": {"ch": 21, "title": "单元测试与代码质量保障"}, "22": {"ch": 22, "title": "日志、Maven 构建与 Git 版本管理"}, "23": {"ch": 23, "title": "JavaFX 入门：窗口、布局与控件"}, "24": {"ch": 24, "title": "JavaFX 进阶：FXML、Scene Builder 与数据绑定"}, "25": {"ch": 25, "title": "JavaFX 美化、图表与打包发布"}, "26": {"ch": 26, "title": "综合实战一：学生信息管理系统"}, "27": {"ch": 27, "title": "综合实战二：图书借阅管理系统"}, "28": {"ch": 28, "title": "综合实战三：AI 智能问答小助手"}};

  var CODE_SNIPPETS = {
  "HelloJava": {
    "file": "src/com/qinglan/club/MemberCard.java（第 1 章）",
    "api": "JDK 17（LTS）",
    "code": "package com.qinglan.club; // ① 包声明：说明这个类属于哪个包\n\n/**\n * 输出青蓝社团成员信息卡\n * ② 文档注释：可以用 javadoc 命令提取成 API 文档\n */\npublic class MemberCard { // ③ 类声明：类名与文件名必须一致\n\n // ④ 主方法：程序的唯一入口，JVM 从这里开始执行\n public static void main(String[] args) {\n System.out.println(\"Hello, 青蓝社团！\"); // ⑤ 语句：以分号结尾\n }\n} // ⑥ 类的结束大括号",
    "config": "JAVA_HOME 指向 JDK 17；IDEA 项目 SDK 选 17",
    "src": "L2 · 教材第 1 章"
  },
  "JDBC查询": {
    "file": "src/com/qinglan/...（第 15 章 JDBC）",
    "api": "JDK 17 + sqlite-jdbc 3.53.2.0",
    "code": "package com.qinglan.jdbc;\n\nimport java.sql.Connection;\nimport java.sql.DriverManager;\nimport java.sql.ResultSet;\nimport java.sql.Statement;\n\n/**\n * 任务 15-1：JDBC 连接数据库（六步法）\n * 六步：加载驱动 → 获取连接 → 创建语句 → 执行 → 处理结果 → 释放资源\n */\npublic class Task1Connect {\n\n // SQLite 的 URL 三段式：协议 jdbc → 子协议 sqlite → 库文件路径\n private static final String URL = \"jdbc:sqlite:db/school.db\";\n\n public static void main(String[] args) throws Exception {\n System.out.println(\"========== 任务 15-1 JDBC 六步法 ==========\");\n\n // 第 1 步：加载驱动（把 SQLite 驱动类装进 JVM）\n Class.forName(\"org.sqlite.JDBC\");\n System.out.println(\"[1] 驱动加载成功 : org.sqlite.JDBC\");\n\n // 第 2 步：获取连接（相当于\"在 Java 和数据库之间拉一根线\"）\n Connection conn = DriverManager.getConnection(URL);\n String version = conn.getMetaData().getDatabaseProductVersion();\n System.out.println(\"[2] 连接成功 : \" + URL);\n System.out.println(\" 数据库产品 : SQLite \" + version);\n\n // 第 3 步：创建语句对象\n Statement stmt = con",
    "config": "pom.xml 引入 sqlite-jdbc 3.53.2.0",
    "src": "L2 · 教材第 15 章"
  },
  "MyBatis查询": {
    "file": "resources/mapper/...（第 16 章 MyBatis）",
    "api": "MyBatis 3.5.19 + SQLite 3",
    "code": "<?xml version=\"1.0\" encoding=\"UTF-8\" ?>\n<!DOCTYPE configuration\n PUBLIC \"-//mybatis.org//DTD Config 3.0//EN\"\n \"https://mybatis.org/dtd/mybatis-3-config.dtd\">\n\n<!-- MyBatis 的核心配置文件：整个框架\"去哪儿连库、怎么连、连上之后有哪些规矩\"，全在这里 -->\n<configuration>\n\n <settings>\n <!-- ① 驼峰映射：把列 student_no 自动对应到属性 studentNo。关掉它，带下划线的字段会静默变 null -->\n <setting name=\"mapUnderscoreToCamelCase\" value=\"true\"/>\n <!-- ② 日志实现：STDOUT_LOGGING 表示把执行过的 SQL 与参数打到控制台，调试期的第一生产力 -->\n <setting name=\"logImpl\" value=\"STDOUT_LOGGING\"/>\n </settings>\n\n <!-- 别名：把长长的全限定类名缩成一个短名字，XML 里就能写 resultType=\"Student\" -->\n <typeAliases>\n <typeAlias type=\"com.qinglan.mybatis.model.Student\" alias=\"Student\"/>\n <typeAlias type=\"com.qinglan.mybatis.model.Course\" alias=\"Course\"/>\n </typeAliases>\n\n <!-- 环境：一个环境 = 一套\"事务管理器 + 数据源\"。开发/测试/生产就是多个 environment -->\n <environments default=\"development\">\n <environment id=\"development\">\n <!-- 事务交给 JDBC 自己管，也就是用 Connection 的 c",
    "config": "核对 mapper XML 的 namespace 与接口全限定名一致",
    "src": "L2 · 教材第 16 章"
  },
  "JavaFX窗口": {
    "file": "src/com/qinglan/...（第 23 章 JavaFX）",
    "api": "JDK 17 + OpenJFX",
    "code": "package com.qinglan.clubgui;\n\nimport javafx.application.Application;\nimport javafx.scene.Scene;\nimport javafx.scene.control.Label;\nimport javafx.scene.layout.StackPane;\nimport javafx.stage.Stage;\n\npublic class MemberApp extends Application {\n\n // ① 起始：JavaFX 启动时会自动调用这个方法，参数 stage 就是主窗口\n @Override\n public void start(Stage stage) {\n Label label = new Label(\"欢迎使用青蓝社团成员信息录入\");\n StackPane root = new StackPane(label);\n Scene scene = new Scene(root, 480, 320); // 场景宽 480、高 320\n stage.setTitle(\"青蓝社团 · 成员信息录入\");\n stage.setScene(scene);\n stage.show(); // 显示窗口\n }\n\n // ② 点火：main 里只做一件事——启动 JavaFX\n public static void main(String[] args) {\n launch(args); // 这行会转去调用上面的 start 方法\n }\n}",
    "config": "JDK 17 不含 JavaFX，需在 pom.xml 单独引入 javafx-controls / javafx-fxml",
    "src": "L2 · 教材第 23 章"
  }
};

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
  ].join('\n');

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
