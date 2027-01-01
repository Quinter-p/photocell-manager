# 稳定性曲线按实际经过时间定位，手机、电脑与导出保持一致

- **目的** 修正 [上一份报告](20261230-210453-mobile-testing-prototype.md) 所述的采样点等距布局。此前 15 秒和 25 分钟在图中占同样宽度，且前两点可能都标成 0 分钟。现在横坐标按 (t − 首个时间) / (最后时间 − 首个时间) 定位，单点居中。刻度独立选取，常规测试仍按名义功率档、I-V 仍按电压绘制。原始采样时间、CSV 两个分钟字段、功率及效率计算不变。
- **优先复核** ① prototype/mobile/time-axis.js 的 linearFraction、minuteTicks。② p0/manage.js 的 draw 和 p0/plot.js 的 measurementPlot，核对各序列与导出使用同一横轴。③ prototype/mobile/mobile.js 的 chart 和 describe，核对手机点选显示实际分钟。
- **验证结果** 运行 node p0/testing-test.mjs，Edge 390 × 844 离线输入 0、0.25、1、5、30 min，补传后在 1280 × 720 检查单片、缩略图、放大和 SVG。各序列横坐标比例符合经过时间，0.25 min 未变成 0，分刻度为 0、5、10、15、20、25、30。单点居中、短时与非零起点通过。另用同一内存库用例实际下载图片和 CSV，SVG 前 15 秒与最后 25 分钟的间距约 7.058 和 705.833，PNG 像素中心测得约 14 和 1412，CSV 经过时间完整。node p0/manage-test.mjs、node p0/workspace-test.mjs、node p0/browser-test.mjs、node p0/workshop-test.mjs 和 node tools/test-demo-numbering.cjs 均通过。临时证书下 node --test p0/test.mjs 14 项通过。运行 node bundle.cjs 并用 Edge 打开根目录、打包单文件和独立手机示例，均正常。使用虚构数据和手机视口，未在安卓真机或真实业务库验证。
- **风险与回退** 极密集的采样点在小屏上可能靠近，仍可从测点表逐条核对。新增静态脚本，部署时重启服务并联网刷新离线缓存。回退时按仓库规则撤回本提交的前端、路由、缓存和用例，重启并刷新。无数据库迁移，无需修改历史数据。此前导出的旧图片需要重新导出。

| 操作 | 文件 | 函数、字段或段落 | 具体改动及影响 |
| --- | --- | --- | --- |
| 修改 | [`p0/README.md`](../p0/README.md) | 手机测试与电脑数据管理、测试说明 | 说明稳定性时间轴、短时刻度与 CSV 字段的区别，补充回归范围 |
| 修改 | [`p0/manage.html`](../p0/manage.html) | head | 在绘图和管理脚本前载入共用时间轴 |
| 修改 | [`p0/manage.js`](../p0/manage.js) | axis、spark、columns、draw、update | 从取整分钟改用实际经过时间，覆盖主图、左侧小曲线、悬停提示、详情及明细表 |
| 修改 | [`p0/plot.js`](../p0/plot.js) | measurementPlot | 删除按序号等分的分支，页面、放大、SVG 和 PNG 使用相同的线性比例，独立生成时间刻度 |
| 修改 | [`p0/server.mjs`](../p0/server.mjs) | mobile 路由映射 | 为共享版提供 /time-axis.js |
| 修改 | [`p0/sw.js`](../p0/sw.js) | cacheName、files | 缓存版本 16 升至 17，预缓存共用时间轴以支持断网查看 |
| 修改 | [`p0/testing-test.mjs`](../p0/testing-test.mjs) | checkSpacing、三类数据回读 | 从只计数扩展到按实际时间断言位置，覆盖手机点选、桌面、缩略图、放大、导出和边界条件 |
| 修改 | [`prototype/mobile/index.html`](../prototype/mobile/index.html) | 脚本加载顺序 | 共享与独立手机页都在 mobile.js 前载入时间轴 |
| 修改 | [`prototype/mobile/mobile.js`](../prototype/mobile/mobile.js) | chart、describe、table、dataView | 用实际分钟定位曲线并更新选点、表格和时间提示，去掉取整分钟造成的歧义 |
| 新增 | [`prototype/mobile/time-axis.js`](../prototype/mobile/time-axis.js) | linearFraction、minuteTicks、minuteLabel | 两端共用线性坐标、简洁分钟刻度及测点分钟显示规则 |
