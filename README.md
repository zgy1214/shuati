# 离线刷题小程序

## 预览

使用微信开发者工具导入克隆后的项目根目录。仓库已包含可直接预览的三套题库和 CFA 英文原页图片。仅在重新导入题库时需要自行准备原始 PDF 或 Word 文档。

根目录的 `project.config.json` 已通过 `miniprogramRoot` 指向小程序源码目录。真机预览前，请确认其中的 `appid` 是你有权限使用的小程序 AppID。

## 当前功能

- 顺序刷题
- 随机练习
- 单选、多选、判断题
- 提交后显示正确答案
- 上一题、下一题快捷切换
- 按章节查看答题卡并从题号跳转
- 主动展开答案与解析
- 本地收藏题目
- 按题记录私人笔记并从笔记跳转原题
- 错题本显示题型、来源章节，支持左滑单条删除
- 错题本
- 本地答题次数、正确率统计
- 清空错题和重置统计

所有题库和记录均在本地，不需要服务器。

## 多题库切换

首页顶部点击“当前题库 / 切换”选择题库。当前已接入：

- 中钞信达反假：原有 1662 题，6 章，原题库保持不变。
- 渠运初级：507 题，9 章，单选 168、多选 172、判断 167。
- CFA Level I · 1000 题，10 个科目各为一章，按原题号排列。

答题记录、统计、章节位置、错题、收藏、笔记和刷题/背题偏好均按题库独立保存；重启恢复上次选择的题库。旧题库继续使用原存储键，升级不需要清除缓存或迁移旧记录。新题库使用 `bank:quyun-primary:` 前缀。切换时重新打开首页并清理页面栈，避免旧页面继续写入新题库。

统计页的“重置当前题库进度”只清理当前题库的答题记录、统计、章节位置和错题，保留收藏及笔记。

笔记列表按每批 40 条加载。旧笔记继续从当前题库的 `questionNotes` 读写，新笔记按题目编号分组保存在同一题库的 `questionNotes:0` 至 `questionNotes:15`。读取全部笔记使用 `storage.getNotes()`。保存失败会保留编辑框和草稿。升级时请保留本地缓存。

### CFA 一级正式题库

10 个科目的 1,000 道题均在「中文解析」中显示可收起的「题干翻译」。表格题的译文包含表格数据及表后的提问。中文解析按 A、B、C 分别展示选项译文、正误和原因。收起题干翻译不影响选项译文。作答时的题干、选项和「英文原文」保留英文。

在首页切换到「CFA Level I · 1000 题」，点击「开始刷题」选择科目。切换「背题模式」可以直接阅读解析。初次进入练习时默认显示中文，同一次练习中翻题会保留所选语言。已升级的预览用户沿用 `bank:cfa-l1-preview:` 存储前缀，原 10 道题的答题记录、笔记和收藏均按原 ID 读取。原来合并样题的章节位置不映射到各科。

| 科目 | 题数 | 科目 | 题数 |
| --- | ---: | --- | ---: |
| 财务报表 | 130 | 公司发行人 | 67 |
| 股权投资 | 154 | 固定收益 | 106 |
| 经济学 | 76 | 另类投资 | 61 |
| 数量分析 | 93 | 衍生品 | 65 |
| 职业道德 | 148 | 组合管理 | 100 |

正式源数据为 `data/banks/cfa-l1/questions.json`，已包含通过预览的 10 道题。原样题 `data/banks/cfa-l1-preview/sample.js` 保留供回归测试。184 道题含表格。题内标注的修复包括组合管理 7、公司发行人 9、股权投资 12 的题干，职业道德 36 的 C 选项，财务报表 35 的净利润金额格式、49 的重估金额、53 的存货原始成本，股权投资 17 的价格和股息，数量分析 19 的标准差列及 74 的货币符号。

中文按选项翻译并精简了重复内容。其余 990 题由本地离线模型辅助起草，另行校订了计算步骤、术语及部分文字。英文文字由截图识别，部分公式和说明经过重排或缩写。点「查看英文原页」可核对该题完整的英文解析截图，点图可放大。原页分科保存在 `miniprogram/original/`，微信首次加载对应分包时需要网络。答题、双语解析和公式都随主包提供。

[逐题校对记录](data/banks/cfa-l1/review.html) 是 2026 年 12 月 18 日的本地快照，按科目和题号列出校对前后的差异，可直接在浏览器打开。此轮用本地模型辅助比对 3,000 条选项解析，调整了 437 题的 1,068 条中文解析，含术语统一及精简。1,000 道题的答案字母均与原图标记一致。财务报表 53 按英文解析将存货成本从 22,000 修正为 2,000，数量分析 19 根据原页补入三个标准差，经济学 76 根据原图将英文识别稿中的 `1/M!` 纠正为 `1/M`。原始英文截图保持不变。更新题库后，最新内容以源数据为准。

生成结果位于 `miniprogram/data/cfa-l1/`，开发者工具可以直接编译。修改源数据后用以下命令重建。构建脚本使用 KaTeX-mini 预编译公式并内嵌字体，通过 DEFLATE 压缩 CFA 题目和反假题库的运行时数据。它会核对反假题库与 `data/questions.json` 一致，并检查压缩前后内容相同。重新导出反假题库后也需运行构建以控制主包体积。

[中文选项校对记录](data/banks/cfa-l1/选项校对.md) 列出最近一次全量校对调整的 58 个选项和保留的原题疑点。

```powershell
npm ci --prefix scripts/cfa --ignore-scripts
node scripts/cfa/build.js
node scripts/test_banks.js
```

### 渠运初级导入产物

- 原文提取：`data/banks/quyun-primary/source.txt`
- 形式化文本：`data/banks/quyun-primary/questions.txt`
- 结构化题库：`data/banks/quyun-primary/questions.json`
- 校验和清理记录：`data/banks/quyun-primary/parse_report.json`
- 小程序数据：`miniprogram/data/quyun-primary/`

每道题保留章节、节、原题号及源文档段落位置。原材料中 4 道题附有说明，已保留；其余题目不补造解析。未标题型的 5 道文化建设题按答案数量推定单选/多选，并记录在元数据中。原文少数编号不连续，保留在报告中；不影响按题目 ID 导航。校验通过表示结构完整，不代表已核实业务规则或标准答案的事实准确性。

重新导入此 Word 材料（只更新渠运初级，不覆盖反假题库）：

```powershell
python scripts/import_quyun_docx.py "D:\杂项\260915 小程序\渠运初级.docx"
node scripts/test_banks.js
```

导入器针对这份材料的排版和页码残留编写；遇到结构异常会停止生成正式数据。添加其他题库时应提供独立导入器、稳定题库 ID 和独立数据目录，再登记到 `miniprogram/data/banks.js`。

开发者工具验收：切换两套题库分别答题、收藏、写笔记，再来回切换并重启；确认各自数据保留。最后只重置其中一套，确认另一套不受影响。自动回归脚本使用模拟微信存储与页面生命周期，不替代真机验证。

## 重新生成题库

题库抽取和已确认的 PDF 原文修正规则位于 `scripts/extract_questions.py`，运行环境需要 Python 和 `pdfplumber`。运行：

```powershell
python scripts/extract_questions.py "2026年下半年中钞信达反假考试题库(1).pdf" data miniprogram/data
```

命令会同时生成 `data/questions.json`、校验报告和小程序题库分片。PDF 本身存在错误时，在脚本顶部的 `QUESTION_OVERRIDES` 中按题目 ID 增加修正规则即可。

## 批量生成题目解析

解析应在电脑上离线预生成，不要在小程序代码中放 API Key。脚本会只处理
`explanation` 为空的题目，并在每道题成功后保存一次，途中中断可以继续运行。

在项目根目录新建或打开 `deepseek.local.json`，按下面的格式填写自己的 `api_key`：

```json
{
  "api_key": "你的 DeepSeek API Key",
  "model": "deepseek-v4-flash"
}
```

这个文件已经加入 `.gitignore`，不会被 Git 跟踪，也不会进入小程序。
不要把它复制到 `miniprogram` 目录。

生成示例：

```powershell
python scripts\generate_explanations.py --limit 20
python scripts\generate_explanations.py
```

`--limit 20` 可先生成少量题目检查质量；确认后去掉 `--limit` 生成全部题目。
脚本默认使用 DeepSeek `deepseek-flash` 模型，并关闭思考模式；如需指定模型，可设置
`$env:DEEPSEEK_MODEL` 或传入 `--model`。生成完成后，在开发者工具中重新编译并上传体验版。

## 隔离灰度实验

灰度测试不要直接使用 `data/questions.json`。先创建独立实验目录：

```powershell
python scripts\create_experiment.py --name second-chapter-100 --chapter "第二章 人民币防伪" --limit 100
```

实验目录位于 `data/experiments/second-chapter-100`，其中有题库副本、知识库目录和实验清单。后续 Agent 建库和解析生成都使用实验副本：

```powershell
python scripts\build_knowledge.py --input data/experiments/second-chapter-100/questions.json --chapter "第二章 人民币防伪" --limit 100 --output data/experiments/second-chapter-100/knowledge/agent_draft.json
python scripts\generate_explanations.py --input data/experiments/second-chapter-100/questions.json --output-dir data/experiments/second-chapter-100/miniprogram-data --chapter "第二章 人民币防伪" --limit 100 --overwrite --structured --knowledge data/experiments/second-chapter-100/knowledge/agent_verified.json
```

实验结果不会修改正式题库。只有明确执行 `promote_experiment.py --confirm` 才会提升，提升前会自动生成正式题库备份。
