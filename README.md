# 光电池封装与测试管理系统

**协作入口**　[按次查看更改报告](changes/) · [人和 AI 共用的开发规范](AGENTS.md) · [查看最近提交](https://github.com/Quinter-p/photocell-manager/commits/main/)

每个普通提交都附有一份报告。打开对应提交中的 `changes/` 文件，先看“优先复核”，再点击表格中的文件并搜索标注的函数或字段。查看旧版本时建议从该次提交打开报告。

V0.2 是支持多蓝膜盘、逐片建档、封装及测试流程的离线原型。克隆仓库后直接用 Edge 或 Chrome 打开 [index.html](index.html)，无需安装依赖或启动服务器。下载 ZIP 时请先完整解压，保留 `src` 目录。

## 管理蓝膜盘

- 左侧打开「蓝膜盘列表」，点「新建蓝膜盘」。输入盘名和可选的来料批号，默认 **5 行 × 6 列**。行列分别可设 1–16，行从上到下 A–P，列从左到右 1–16。点击预览中的空位可排除缺角，再点恢复。
- 新盘默认没有样片。点击蓝膜图的空位，填写取片批次和片号建档。已建档的位置不能停用或被缩掉。盘列表里的「设置」可以调整盘名、来料批号和排布。
- 列表优先显示当前盘，支持按盘名、来料批号、取片批次（如“第3批”）和片号查找。点击批次可直接筛选，输入完整片号如 `03-02` 可在对应盘定位。同一片号可以在不同盘中使用，表单草稿按盘独立。
- 标题旁的下拉框可以切换盘。首次打开保留原有 8 行 × 5 列的示例盘。较密的排布可放大后滚动查看。

**本机保存范围**　蓝膜盘及样片建档信息使用浏览器 localStorage。请使用相同浏览器、用户配置和文件路径打开。不同电脑、不同文件入口或浏览器配置之间不会自动同步，清除站点数据或使用隐私窗口可能丢失记录。不要把它当作正式实验数据的唯一副本。

## 演示流程

1. 从蓝膜总览选择第 3 批的 `03-02`，查看开路电压、蓝膜位置和工序进度。
2. 打开样片档案，进入裸片效率测试，添加一个功率档并试填数据。
3. 切换到其他样片，再切回来检查草稿。打开单片报告，勾选章节并预览目录。
4. 点击蓝膜上的虚线空位，试建一个样片，检查能否进入裸片初筛。

**数据边界**　示例盘的片号位置、读数和进度均供演示。测试与工序表单草稿只存在当前页面内存中，刷新或关闭页面会清空。正式数据库、工序判定、附件上传、效率计算、绘图和报告导出留待后续开发。

## 代码分工

| 文件 | 负责内容 |
| --- | --- |
| `index.html`、`src/styles.css` | 页面结构、样式和屏幕适配 |
| `src/ui.js`、`src/controls.js` | 图标、通用控件、搜索框与选择器 |
| `src/samples.js` | 蓝膜排布、示例数据和页面状态 |
| `src/trays.js` | 蓝膜盘列表、自定义排布、切换与本机保存 |
| `src/map.js` | 蓝膜图、样片详情和工序进度 |
| `src/archive.js` | 样片列表与档案弹窗 |
| `src/forms.js` | 建档、各工序表单与草稿 |
| `src/app.js` | 页面渲染、导航、搜索及事件处理 |

脚本按 `index.html` 中的顺序加载，共享同一个页面作用域。新增文件时注意依赖顺序和全局函数重名。

## 一起开发

在 AI 工具里直接打开 `photocell-manager` 仓库根目录。若工具不会自动读取项目规则，可在任务开头加上这句话。

> 先读根目录 AGENTS.md，按其中的流程改动。交付时附逐文件更改报告，写清优先复核的位置和实际验证结果。

开发检查使用 Git 和 Node.js，无需安装 npm 依赖。首次克隆后阅读 [本地检查脚本](.githooks/pre-commit)，确认没有其他钩子配置，再为当前仓库启用。已有钩子时将 `node tools/report.cjs check` 接入自己的检查流程，避免覆盖。

```bash
git clone https://github.com/Quinter-p/photocell-manager.git
cd photocell-manager
git config --get core.hooksPath
git config --local core.hooksPath .githooks
git switch main
git pull --ff-only
git switch -c feat/screening-form
```

以初筛表单为例，改完后按演示流程验证。只暂存本次涉及的文件，再自动生成报告草稿。

```bash
git status --short
git add src/forms.js
node tools/report.cjs new screening-form
```

填完输出的 Markdown 文件，把下方路径换成实际文件名。脚本会检查新增、修改、删除、重命名是否与暂存区一致，缺失、多报或有占位符都会报错。

```bash
git add changes/YYYYMMDD-HHmmss-screening-form.md
node tools/report.cjs check
git diff --cached --check
git diff --cached
git commit -m "完善初筛表单"
git push -u origin feat/screening-form
```

提交 Pull Request 到 `main`，按模板贴上报告链接。查看 [GitHub 自动检查](https://github.com/Quinter-p/photocell-manager/actions/workflows/change-report.yml) 和同门的复核意见，通过后保留各个提交合并。新任务从更新后的 `main` 另开分支。

请将原始实验数据、周报、检测图和个人配置保留在仓库外。测试时使用示例数据。

## 生成单文件演示版（可选）

安装了 Node.js 的电脑可在仓库根目录运行 `node bundle.cjs`，输出 `dist/光电池管理系统.html`。该文件可以单独复制到汇报电脑。开发时请修改源码，生成文件不纳入版本控制。
