# 光电池封装与测试管理系统

V0.1 是用于演示逐片建档、封装及测试流程的离线原型。克隆仓库后直接用 Edge 或 Chrome 打开 [index.html](index.html)，无需安装依赖或启动服务器。下载 ZIP 时请先完整解压，保留 `src` 目录。

## 演示流程

1. 从蓝膜总览选择第 3 批的 `03-02`，查看开路电压、蓝膜位置和工序进度。
2. 打开样片档案，进入裸片效率测试，添加一个功率档并试填数据。
3. 切换到其他样片，再切回来检查草稿。打开单片报告，勾选章节并预览目录。
4. 点击蓝膜上的虚线空位，试建一个样片，检查能否进入裸片初筛。

**数据边界**　片号与位置的对应关系、读数和进度均供演示。草稿只存在当前页面内存中，刷新或关闭页面会清空。正式存储、工序判定、附件上传、效率计算、绘图和报告导出留待后续开发。

## 代码分工

| 文件 | 负责内容 |
| --- | --- |
| `index.html`、`src/styles.css` | 页面结构、样式和屏幕适配 |
| `src/ui.js`、`src/controls.js` | 图标、通用控件、搜索框与选择器 |
| `src/samples.js` | 蓝膜排布、示例数据和页面状态 |
| `src/map.js` | 蓝膜图、样片详情和工序进度 |
| `src/archive.js` | 样片列表与档案弹窗 |
| `src/forms.js` | 建档、各工序表单与草稿 |
| `src/app.js` | 页面渲染、导航、搜索及事件处理 |

脚本按 `index.html` 中的顺序加载，共享同一个页面作用域。新增文件时注意依赖顺序和全局函数重名。

## 一起开发

接受私有仓库邀请后，用有访问权限的 GitHub 账号克隆仓库。以下用修改初筛表单举例。

```bash
git clone https://github.com/Quinter-p/photocell-manager.git
cd photocell-manager
git switch -c feat/screening-form
```

修改后刷新浏览器，按上面的演示流程检查。确认改动只含需要共享的代码，再提交自己的分支。

```bash
git status --short
git add src/forms.js
git diff --cached
git commit -m "完善初筛表单"
git push -u origin feat/screening-form
```

在 GitHub 提交 Pull Request，目标分支选 `main`。建议每人一次负责一个模块，写清修改内容和验证步骤。开始下一项工作前切回 `main` 并执行 `git pull --ff-only`。

请将原始实验数据、周报、检测图和个人配置保留在仓库外。测试时使用示例数据。

## 生成单文件演示版（可选）

安装了 Node.js 的电脑可在仓库根目录运行 `node bundle.cjs`，输出 `dist/光电池管理系统.html`。该文件可以单独复制到汇报电脑。开发时请修改源码，生成文件不纳入版本控制。
