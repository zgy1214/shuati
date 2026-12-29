# 离线刷题小程序

微信小程序，内置 3 套题库，共 3,169 道题。克隆后可直接预览，无需配置后端或 API 密钥。

| 题库 | 题数 | 内容 | 正式数据 |
| --- | ---: | --- | --- |
| 中钞信达反假（2026 年下半年） | 1,662 | 6 章，单选、多选、判断，含离线 AI 解析 | [questions.json](data/questions.json) |
| 渠运初级 | 507 | 9 章，按原材料保留标准答案和 4 道题的说明 | [questions.json](data/banks/quyun-primary/questions.json) |
| CFA 一级 | 1,000 | 10 个科目，英文原题、中文翻译、双语解析及公式 | [questions.json](data/banks/cfa-l1/questions.json) |

## 预览与使用

1. 用微信开发者工具导入仓库根目录。[project.config.json](project.config.json) 已指定小程序目录为 `miniprogram/`。真机预览需要有权限的 AppID。
2. 在首页点击“当前题库”切换题库，选择按章刷题或随机练习。练习页可切换背题模式、查看解析、收藏和记笔记。
3. 从答题卡跳转到指定题目。在统计页重置当前题库进度会清空答题记录、章节进度和错题，保留收藏及笔记，其他题库不受影响。

学习记录按题库保存在设备本地。清除微信缓存可能丢失记录。答题和解析可离线使用，首次查看 CFA 英文原页时，微信可能需要联网下载对应科目的分包。

反假题库的 AI 解析已随题库保存，内容仅供参考。如有疑问，请对照原题及正式资料核实。CFA 英文原页可在练习页点开并放大核对。

## 验证修改

在仓库根目录用 Node.js 运行回归测试，无需安装构建依赖。

```powershell
node scripts/test_banks.js
```

测试核对题库数据、离线解析、CFA 翻译与公式，并模拟微信存储和页面操作，验证计分、切换题库、笔记、收藏及旧版记录兼容。修改界面或分包后，还需在微信开发者工具或真机上检查显示和交互。

## 维护题库

- [题库目录](miniprogram/data/banks.js) 负责注册和加载题库。保留题库 ID 和题目 ID，以免影响已有记录。
- `data/` 保存正式数据与校验报告。`miniprogram/data/` 保存运行时分片和样式，`miniprogram/original/` 保存 1,000 张 CFA 英文原页图片。运行时资源随仓库提交。
- [CFA 样题](scripts/fixtures/cfa-l1-sample.js) 用于回归测试。`cfa-l1-preview` 仍用于兼容旧版存储键和样式路径。
- CFA 历史校对资料包括[逐题校对快照](data/banks/cfa-l1/review.html)和[中文选项校对记录](data/banks/cfa-l1/选项校对.md)。当前题目以正式数据为准。

### 重建 CFA 与反假题库

仅在需要构建时安装依赖。更新 CFA 正式数据后运行以下命令。构建会同时校验并重新压缩反假题库，要求现有反假分片和正式数据一致。

```powershell
npm ci --prefix scripts/cfa --ignore-scripts
node scripts/cfa/build.js
node scripts/test_banks.js
```

### 重新导入原始材料

原始材料按题库 ID 归档在本地 `source/`，不随 Git 同步。正常预览、构建和测试都无需这些文件。归档中的 `manifest.json` 记录文件相对路径、字节数和 SHA-256 校验值。

| 本地目录 | 原始材料 |
| --- | --- |
| `source/anti-counterfeit-2026/` | 反假考试题库 PDF |
| `source/quyun-primary/` | 渠运初级 Word 文档 |
| `source/cfa-l1/` | CFA 题册 PDF 及 `1000题答案/` 下的 10 份分科答案 PDF |

**反假题库**需要 Python 和 `pdfplumber`。从 PDF 提取的题目不含现有离线解析。先输出到临时目录，核对差异并保留已有解析，避免直接覆盖正式数据。

```powershell
python scripts/extract_questions.py "source/anti-counterfeit-2026/2026年下半年中钞信达反假考试题库(1).pdf" tmp/anti-counterfeit-2026
```

**渠运初级**导入脚本使用 Python 标准库，按该 Word 文档的排版解析。导入会更新对应题库的原文、题目、校验报告和运行时分片。

```powershell
python scripts/import_quyun_docx.py "source/quyun-primary/渠运初级.docx"
node scripts/test_banks.js
```

**CFA 一级**的日常维护使用已校订的 JSON。只有重新识别原始材料时才需要 `scripts/cfa/` 下的 Python 脚本。识别草稿不含完整的中文翻译和人工校订，不能直接替换正式数据。
