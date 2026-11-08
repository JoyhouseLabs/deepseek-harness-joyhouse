# 当前工作副本与验证记录

2026-11-08，用户确认以现有 JoyHouse 产品和最新规划为准，并要求在当前可写工作区新建目录继续开发和提交。

- 当前工作目录：`/Users/joyhouse/workspace/train-child/joyhouse-desktop`。
- 来源目录：`/Users/joyhouse/workspace/deepseek/deepseek-harness-joyhouse`，保持不变。
- 保留来源仓库历史，复制基点为 `130f91d6d6789a4bb9097e8fc2d75954cde4a684`；复制并逐一核对 333 个受版本管理或未提交的文件，保留已有删除。未复制被忽略的依赖、用户配置或缓存。
- 官方上游以独立对象副本保留，固定 `b150a551b8d465e31e418e1b2eaf5e79bbb7d28e`，没有引用原目录的 Git objects，也未改动其源码。
- `origin` 配置为拟用的 JoyhouseLabs 仓库地址，仅表示目标配置，不代表远端已创建或已推送。

本次保留现有工作台、套餐网关、知识库、本机能力桥接和插件安装流程的未提交实现；在新副本中修正产品版本清单为 `0.2.2`，清除内置资源里的模拟网关地址，并同步 catalog 依赖声明与锁文件。依赖包版本、完整 packages/snapshots 图与来源一致，未借迁移升级运行时或依赖。

## 已通过

- `node --test scripts/manifest.test.mjs`：4/4。
- `node scripts/verify-layout.mjs`：产品目录、版本与插件入口一致。
- `node scripts/verify-product-resources.mjs`：内置 tarball SHA-256、profile 和网关配置一致。
- `node scripts/verify-upstream.mjs`：官方源码 gitlink 与独立运行时锁定一致。
- `corepack pnpm install --frozen-lockfile --lockfile-only --offline`：锁文件符合当前所有 package 声明。
- `git diff --check`。

## 未通过／未执行的完整验证

`corepack pnpm install --frozen-lockfile --fetch-retries=0` 已通过锁文件一致性检查，但下载依赖时连接代理被 EPERM 拒绝；依赖未安装完成，不能宣称前端构建、类型检查或 Vitest 已通过。

`cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --offline --locked` 在解包依赖到系统 Cargo 缓存目录时被写权限拒绝，Rust 测试未运行完成。没有执行真实 Desktop、真实支付、真实模型或 Island 联网验收。

本次提交用于保存现有产品开发状态及迁移修正，不是发布验收。后续在本目录继续补齐上述检查与 [Island 集成](island-integration.md)，原目录不再作为当前窗口的写入目标。


## 2026-11-08：资料中心独立插件

- 工作台 `@joyhouse/dsh-workbench@0.2.5` 与资料中心 `@joyhouse/dsh-knowledge@0.1.0` 分别构建、打包和加载；工作台不再包含 Markdown 渲染、vault 桥或资料中心组件。
- 产品清单升级为 schema 3，保留主插件并添加扩展列表。安装前逐包校验 SHA-256，安装后逐包检查版本与入口；旧 schema 2 仍可读取。
- 资料中心沿用原 vault 路径和本地文件，增加按本地日期创建／重开工作日志、图片导入与直接预览、顺序保存与失败保留。插件仍依赖 JoyHouse Desktop 的 vault 宿主能力，尚未发布 npm 包。
- `corepack pnpm check` 通过：两个 Client 工厂独立加载、产品制品、版本一致性、前端构建和类型检查；Node 9 项与 Vitest 6 项测试通过。
- `cargo check --offline` 通过；`cargo test --offline` 185 项通过，包括扩展摘要与清单校验。
- npm 网络代理连接受当前环境限制，依赖由已有本机缓存离线安装，`--frozen-lockfile` 校验通过；没有变更上游运行时版本。
- 浏览器访问服务不可用，未完成真实桌面窗口的点击、上传和折叠布局验证。这些自动化结果不代表已经发布或完成实机验收。


## 2026-11-08：Life OS 品牌、主题与侧栏

产品展示名更新为 Joyhouse Life OS；通过官方品牌插槽覆盖侧栏字标，原生窗口、托盘、加载页和关于页同步更新，保留原有数据目录与内部标识。Workbench 0.2.7、Library 0.1.2 使用 Harness 语义颜色变量，跟随官方主题设置。

底部纵向排列改为作用于官方 `[data-slot="sidebar.footer.action"]` 容器，并覆盖该容器内联的 `display: contents`。上一版只匹配子组件的直接父节点，未改变实际布局，因此两个插件仍横排。新增的回归检查对照已锁定上游的插槽包装实现与主题变量，防止再次使用无效选择器和不存在的颜色变量。工作台、资料中心改用线性 SVG 图标。

用户截图已显示修正后的纵向排列与浅色配色；最终图标和品牌变更尚未通过当前不可用的浏览器连接进行实机验证。
