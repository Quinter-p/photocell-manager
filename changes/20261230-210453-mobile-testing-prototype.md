# 统一四区导航，接入外壳、激光器标定和三类离线测试

- **目的** 首页默认数据管理，测试、标定和换壳统一到封装与测试。保留原焊接表单和旧版草稿。从 V0.4 主线 b5dceda 继续开发。手机端 /testing 支持常规、I-V、稳定性，使用同一主库与离线队列。电脑端 /manage 可回看三类测试，对比多片常规效率。单独打开 prototype/mobile/index.html 保持虚构演示，与共享服务隔离。
- **优先复核** 先看 p0/testing.mjs 的 saveHousing、connect、commit 和 prototype/mobile/mobile.js 的 savePoint，核对激光器快照、实物、断网续测及换片。再看 p0/model.mjs 的 validate 和 plan，检查曲线类型及更正。最后看 p0/manage.js 的 draw 与 p0/plot.js 的 measurementPlot，确认名义档横轴、分钟标签和图例。
- **验证结果** node --test p0/test.mjs 使用临时证书 14 项通过。node bundle.cjs、node p0/browser-test.mjs、node p0/workshop-test.mjs、node p0/testing-test.mjs、node p0/manage-test.mjs 通过。Edge 独立浏览器上下文模拟手机和电脑，常规输入零、下一档草稿断网刷新可恢复，I-V 从 6.5 V 递减 0.1 V，重载后 6.4 V，电流可更正。双探针记录 0、0.25、1、5、30 min，补传后 5 个位置共 15 个图点，前两点分钟取整相同但不合并。旧版本覆盖、重复时间、缺少内部温度及结束后新增均被拒绝。本机私网接口短时运行临时配对 HTTPS 内存服务，未配对请求返回 401，配对后可访问两页并读取快照，已关闭。未在外部设备测试。
- **本轮回归** Edge 运行 node p0/workspace-test.mjs，通过首页跳转、断网新建 A1 外壳、第二片点沿用、第一片换 B2 并新建标定、重载补传、回看旧测次 A1 和原 1.98 W、从单片档案定位 E5 并返回同一片。1280 × 720 可直接点开始，390 × 844、320 × 650 检查移动导航和无整页横向溢出。TEST_PACKET=1 重跑 browser-test.mjs 通过，node tools/test-demo-numbering.cjs 通过。默认 Python 的 SQLite 不支持 STRICT，使用 Codex 运行时 Python 执行 db/test_trace.py，通过示例及 26 个冲突校验。
- **界面验收** 390 × 844、320 × 650 和 1280 × 720 的独立示例验证单片选择、批量补录、自定义功率、刷新、换片、曲线和更正。003 切换至 004 再返回可查看原测次。电脑筛选重置清空搜索和四项筛选。相同短号按盘区分，同一名义 10 W 档下实际 9.95 和 9.88 W 的点横坐标相同，已作废测次不参与比较。CSV、SVG、PNG 可下载。图中名义分钟按采样次序等距排列，原始经过时间在 CSV 中保留。
- **曲线复核** 普通试用库有标定且无测次时不绘图，增加缺测提示和录入入口。运行 node p0/server.mjs --preview 可单独打开虚构内存库。Edge 914 × 900 验证 Al-003 的常规 11 点、I-V 66 点、稳定性 16 个时刻共 32 个图点，测试与档案双向跳转保留模式。常规对比全选 4 片共 44 点，点击页内刷新仍显示 4 条曲线。Al-005 留空，验证跳到录入页。未写入已有试用库或主库。
- **手机入口复核** 预览库有多片历史测次，列表按时间排序，首项序号不一定最大。原先新建测次时先预测序号，可能打开另一片的旧测次。改用初始化后的实际序号。Edge 验证 Al-005 常规首测录入 0.73 W，刷新后仍是该片，结束同步后档案有 1 点，Al-003 仍有 11 点。另在独立预览检查 360、390 和 430 像素宽度，测试准备页无横向溢出。未做真机验证。
- **计算口径** 效率按输出 W 除以实际入射 W 乘 100%，显示两位小数。3.700 / 9.88 得 37.45%，3.700 / 9.95 得 37.19%。常规入射缺失或为零不算，正入射零输出为 0.00%，MPPV 单位 V 可空。固定入射须大于零。I-V 电功率为电压 V 乘电流 A，6.5 × 0.452 得 2.938 W。温差为内部减外部，26 − 25 得 1.00 ℃。单探针不计算温差。
- **风险与回退** 未做安卓真机和跨设备局域网验收，未用真实主库写入，也未验证大量数据性能。离线草稿只在本机，未保存输入不进入队列。数据管理只读已同步的主库快照。旧盘文件不携带曲线，不能代替主库备份。回退前先同步待传记录并备份主库，保留草稿。撤回新入口、服务路由、缓存和模型变更，重启后刷新页面。新记录沿用现有 SQLite 版本表，无破坏性迁移，当前外壳使用独立 housing 记录，测次保存外壳快照。首次完整封装的首点一并写入 assembly，后续不能直接切回焊后。旧版无法处理新外壳与曲线，勿用旧服务接收新版待传文件。

| 操作 | 文件 | 函数、字段或段落 | 具体改动及影响 |
| --- | --- | --- | --- |
| 新增 | [`prototype/mobile/index.html`](../prototype/mobile/index.html) | app、sheet、notice | 独立页面入口、操作面板和本机状态 |
| 新增 | [`prototype/mobile/mobile.css`](../prototype/mobile/mobile.css) | hero、metrics、compact、plot | 蓝色主题、图片混合层、桌面分栏、手机端准备页、读数布局、键盘适配和图表样式 |
| 新增 | [`prototype/mobile/mobile.js`](../prototype/mobile/mobile.js) | setup、startSession、measure、savePoint、dataView | 首测使用初始化后实际分配的测次序号。共享版与独立演示激光器和标定版本、外壳选择与新增、三种录入流程、草稿、换片、表格更正与统一曲线入口 |
| 新增 | [`prototype/mobile/optics.png`](../prototype/mobile/optics.png) | 测试准备页背景 | 本地生成的垂直入射光电池概念插画，不表示真实结构 |
| 修改 | [`p0/index.html`](../p0/index.html) | preferences、landing | 设置和旧版读数共用表单，新增默认工作区及旧版入口 |
| 新增 | [`p0/manage-test.mjs`](../p0/manage-test.mjs) | sync、双盘实物与下载断言 | 在隔离浏览器和内存主库验证数据页，检查完成状态、同短号、筛选与游标 |
| 新增 | [`p0/manage.css`](../p0/manage.css) | rail、hero、panels、compare | 适配电脑端单片曲线与明细、缺测提示、批量选择和同档对比 |
| 新增 | [`p0/manage.html`](../p0/manage.html) | list、view、export、zoom | 提供只读工作区的查询、视图切换、导出和放大入口 |
| 新增 | [`p0/manage.js`](../p0/manage.js) | load、filter、render、emptyPlot、draw、exportCsv | 读取共享快照，区分测试时外壳与当前外壳，按片选择不同测次，提示缺测，刷新保留对比选择，联动图表及表格，下载 CSV、SVG 和 PNG |
| 修改 | [`p0/server.mjs`](../p0/server.mjs) | files、service | 注入统一导航并提供设置、旧入口、/testing、/manage 和静态资源，重用手机端背景，试用库带标识，--preview 仅本机临时内存库。不更改数据库和同步接口 |
| 修改 | [`p0/sw.js`](../p0/sw.js) | cacheName | 现场端应用缓存从 11 更新到 16 并加入四区页面资源，数据管理需连接服务 |
| 修改 | [`p0/README.md`](../p0/README.md) | 手机测试与电脑数据管理 | 说明入口、实测与绘图口径、旧数据边界和回归方法 |
| 修改 | [`p0/model.mjs`](../p0/model.mjs) | validate、plan | 校验固定光功率、曲线模式、探针与读数，沿用版本更正和结束清单，阻止未结束曲线跨封装，校验换壳版本与测次外壳 |
| 修改 | [`p0/records.mjs`](../p0/records.mjs) | curvesFor | 按实物读取曲线，housingOf 区分当前外壳与历史测次外壳 |
| 新增 | [`p0/plot.js`](../p0/plot.js) | measurementPlot | 共享图表比例尺、标题、横纵轴和居中自动换行图例，支持温度和效率双轴 |
| 新增 | [`p0/testing.mjs`](../p0/testing.mjs) | connect、remember、commit | 按实物 ID 恢复草稿和标定快照，通过已有本机事务排队，网络恢复后补传。新增标定和换壳共用共享模板，完整封装首点确认阶段 |
| 新增 | [`p0/testing-test.mjs`](../p0/testing-test.mjs) | 手机与电脑独立上下文 | 模拟离线重载、换档、双探针、补传和已完成测次更正，核对同分钟不同采样与异常拦截 |
| 修改 | [`README.md`](../README.md) | 快速启动 | 同步新版入口、试用路径和重启提示 |
| 修改 | [`p0/app.mjs`](../p0/app.mjs) | render、bind、save | 设置页只显示同步与维护操作，统计包括曲线。旧版读数保留草稿和实物链接 |
| 修改 | [`p0/browser-test.mjs`](../p0/browser-test.mjs) | open | 使用 /legacy 继续验证旧草稿恢复、测次和更正 |
| 新增 | [`p0/navigation.js`](../p0/navigation.js) | routes、pcBar、landing | 统一四区导航，按设备保存默认工作区，旧实物地址保留读数入口，测试与档案互跳保留实物和模式 |
| 新增 | [`p0/navigation.css`](../p0/navigation.css) | pcBar、bar、dock | 桌面顶栏、手机底栏和录入时收起，保留原蓝膜样式 |
| 修改 | [`p0/style.css`](../p0/style.css) | preferences、data-settings | 设置页分离默认首页、配对、文件与同步，试用库不展示导入 |
| 修改 | [`p0/test.mjs`](../p0/test.mjs) | 换壳用例 | 验证旧测次沿用首次封装、进行中拒绝更改外壳、过期版本拦截 |
| 修改 | [`p0/workshop.mjs`](../p0/workshop.mjs) | wireNavigation、mount、target | 共享版精简重复菜单并按实物 ID 双向定位，保留原独立版与焊接操作 |
| 修改 | [`p0/workshop-test.mjs`](../p0/workshop-test.mjs) | 焊后复测与跳转 | 从共享追溯入口进入新版测试，保留对旧读数、标定及补传的验证 |
| 新增 | [`p0/workspace-test.mjs`](../p0/workspace-test.mjs) | 两片离线流程 | 临时内存库验证默认首页、外壳沿用、标定、离线补传、旧值、定位、三类曲线、缺测提示、对比刷新及多片历史下的首测归属 |
| 新增 | [`p0/preview.mjs`](../p0/preview.mjs) | curvePreview | 生成 4 片三类虚构测试及 1 片待测样例，供隔离预览与浏览器回归使用 |
