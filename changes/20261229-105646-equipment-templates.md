# V0.3 基板、激光器及散热结构模板可跨盘复用

- **目的** 将按片重复填写的固定参数集中到左侧「参数模板库」，工序页选择后带入，也可从表单存为新模板。新增 1 个源码文件、修改 6 个文件，无删除或重命名，另附本报告。
- **优先复核** 先看 `src/templates.js` 的 `equipment`、`applyTemplate()`，核对模板与实测字段的边界。再看 `src/forms.js` 的 `stageBody()`、`restore()`，最后检查 `src/app.js` 的 `render()` 导航入口。
- **验证结果** 逐个执行 `node --check`、`node bundle.cjs`、`git diff --cached --check` 通过。用 Edge 在仓库入口和独立 HTML 测试创建、复制、搜索、重名拦截、编辑、删除与刷新恢复。两盘同号及同盘换片草稿独立。模板切换保留空洞率、温度、手填条件和已有功率表，损坏缓存不会被覆盖。检查 1280×720 和 390×844 画面，未测试其他浏览器和真机。
- **风险与回退** 模板使用本机 `photocell.equipment.v1`，不会同步至其他电脑。样片草稿仍在内存中。已有读数时切换激光器会更改编号和波长，保留原表，需核对设备与读数对应关系。回退可在独立提交中撤销本次代码与说明，保留本报告和存储键，旧版忽略此键。

| 操作 | 文件 | 函数、字段或段落 | 具体改动及影响 |
| --- | --- | --- | --- |
| 修改 | [`README.md`](../README.md) | 复用常用参数、本机保存范围 | 说明模板范围、功率档位保护和存储限制。 |
| 修改 | [`index.html`](../index.html) | 脚本入口、标题 | 先加载模板模块再加载工序表单，更新到 V0.3。 |
| 修改 | [`src/app.js`](../src/app.js) | render() 与点击事件 | 左侧增加基础资料入口，按当前页面绑定模板搜索、选用和管理操作。 |
| 修改 | [`src/forms.js`](../src/forms.js) | stageBody()、saveDraft()、restore() | 三道工序可选择模板，装配后可选复测激光器。草稿按原行数和预设值恢复，支持少于三档。 |
| 修改 | [`src/styles.css`](../src/styles.css) | .tplTabs、.tplCards、.tplStage、导航高度 | 增加分类页签、模板卡片、表单选用入口及窄屏布局。 |
| 新增 | [`src/templates.js`](../src/templates.js) | equipment、editTemplate()、applyTemplate() | 集中定义固定字段，支持本地管理和工序选用。预设 2.5、6 W 原值带入，不换算或计算效率。留空保留档位，零、负数和重复档位会提示修正。 |
| 修改 | [`src/ui.js`](../src/ui.js) | LIBRARY、paths | 新增页面和操作图标，沿用既有工序编号。 |
