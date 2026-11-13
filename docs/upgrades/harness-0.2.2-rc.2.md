# Harness 0.2.2-rc.2：Life OS / Work OS 升级计划与验收

2026-11-13。用户要求同时制定计划、升级测试，并保留 Joyhouse 自有改动。
目标源码：`ddac96760b6edf8fa0fe17cbdcf0b512f4c12b2c`；官方 npm 精确版本 `0.2.2-rc.2`（next 渠道，预发布）。
官方说明：https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.2.2-rc.2

## 回退基线

各仓库创建 `backup/pre-harness-rc2-20261113` 分支。升级前工作区均干净。

| 仓库 | 基线 | 保留内容 |
| --- | --- | --- |
| joyhouse-desktop | 56968ac | Life OS 品牌、资料中心 0.5.2、创作者 0.2.3、工作台 0.4.5、原生壳 |
| joyhouse-workos-desktop | a785019 | 企业独立标识、数据目录、端口、发行配置、公共核心 0.1.4 |
| joyhouse-workos | f0dde07 | 企业插件、项目授权、调研提交与 joyhousebot 边界 |
| joyhouse-harness-runtime | bb49826 | 自有四平台打包和校验流程、rc.1 已发布制品 |

旧运行时是 0.2.2-rc.1 / 66491b05e3f05ad35bcdd4f6cd7ed26041d9e3db。
不得对真实 DSH_HOME、笔记、同步状态、账号凭据或企业资料执行迁移测试。测试使用临时目录及合成数据。
不采用 reset/覆盖整个目录方式升级；上游只更新 gitlink，自有插件与原生壳独立维护。

## 升级顺序

1. 生成官方 rc.2 的独立 npm 锁，审核原生安装脚本和新增 Office 依赖；先测试自有打包工程。
2. 自有 runtime 四平台 CI 原生构建、CLI / FFI / PTY / 认证 Web smoke；全部成功后发布固定候选制品。
3. 使用真实发行清单移动个人版源码、依赖、运行时 pin；适配破坏性接口变化，完整构建回归。
4. 企业插件在 joyhouse-workos 源仓库升级，再导出；从个人版导出新公共核心归档，企业显式锁定新摘要。
5. 两产品各自在临时 Harness home 测试实际安装与启动，验证官方 profile 仍可启动。
6. 记录实测证据、未验证范围和完整版本组合；发布运行包不等于发布签名桌面安装包。

## 必须保留的产品回归

- Life OS / Work OS 品牌与身份分离；原生 macOS Edit 菜单和麦克风权限。
- 主区模块导航、专注模式、草稿/光标保留、侧栏图标尺寸与排列、中英文及明暗主题。
- 资料中心 Markdown 读写、模板、标签/关系、图片粘贴、语音 catalog 无参契约及录音取消/冲突保护。
- 创作者本地身份与稿件保存；个人账号/反馈入口、托管模型可选、本地模型独立运行。
- 桌面资料同步路径与协议不变；无自动搬迁用户资料。
- 企业授权/项目范围、幂等调研提交、后台任务仍由 joyhousebot 执行，不导入个人插件或数据。
- 现有认证启动 URL、产品插件精确版本/摘要、国内下载源校验、调试/正式目录隔离。

## 重点适配项

- AgentTeam / SubAgent 命名与接口；新旧运行进程不能同时写同一会话存储。
- Office 改用 Host 原生工具，旧 CLI/技能/资源环境变量需要迁移；不默认为第三方 dsh-ppt 已兼容。
- CSS 锚点菜单、侧栏入口和主题：实际 WKWebView 能力与布局需观察，不能只看 TS 通过。
- 插件更新字段、错误代码、会话追加接口、账号提供方与通知变化：逐处核对实际调用。
- Web 搜索默认及账号/API Key 配置变化：保留已有用户选择，不覆盖密钥。

## 验收状态

进行中。源基线已保留；尚未宣称 rc.2 产品升级、真实 UI 验收或候选运行包发布完成。

## 回退

回退整个产品组合（源码、锁文件、插件包、运行时清单、企业核心归档），不能只降级某个 npm 包。
测试 homes 可丢弃；真实数据未用于测试。实际用户升级前保留各产品现有数据副本；如上游变更持久化格式，旧版本只打开升级前副本，不尝试读取新格式。

## 接口审查记录

- 语音 Remote 声明与 vendored 音频实现源码未变化；继续使用无参 catalog 及原有录音/取消流程。
- sidebar.brand.mark/name、sidebar.footer.action 和 layout 契约保留；Slot 新增 hoc 类型，侧栏增加 scroller/panel icon 扩展。
- 自有插件未调用已移除的 useAnchoredPosition/getAnchorRect、BundleInfo.updatable、旧 Office CLI 环境变量或旧账号 controller 导入。
- pin 工具补齐 engines.dsh 与 peers 同步，防止构建通过但插件管理器仍按旧 runtime 拒绝安装。
- 企业插件导出回执改为读取真实 package.version，避免升级后仍记录 0.1.0。
- 本机 rc.2 CLI/FFI/PTY 通过；认证 Web smoke 因当前沙箱 `listen EPERM 127.0.0.1` 未完成，交由四平台 CI 继续验证，不计作本机通过。
- rc.2 的 API Remotes 类型新增 MCP Manager 引用，开发依赖显式补齐该官方包；保留严格类型检查，不使用 skipLibCheck 掩盖缺失。
- pnpm 初次解析复用了旧的隐式 peer；显式补齐开发 peer 集合，已核对两仓库锁中所有 dsh-* 只有 rc.2。
- 按官方 window-drag-regions 指南，为自有账号浮层、笔记操作对话框和 More 菜单声明可见区域排除；不拦截键盘或替换原生菜单。

### 首轮本地证据（正式 pin 切换前）

- Life OS `pnpm typecheck` 全部通过；插件 build 全部通过。
- `pnpm test`：75/76 通过；唯一失败是已安装 rc.2 market parser 与仍保留 rc.1 发行 pin 的过渡状态不一致，待真实发行清单切换后重跑。未放松该断言。
- Work OS 插件 `pnpm check` 通过（Host 本地 CAS/幂等/凭据隔离 3 项）。
- 企业 API `tests/test_gateway.py` 12 项通过；借用现有 joyhousebot 虚拟环境及其 SDK 源码，未新增真实数据库/Runtime 线上验证。

### 已通过的 rc.2 检查

- 自有运行包四平台 CI（43354744033）全部通过；固定候选发行 `dsh-0.2.2-rc.2-433547440331`，打包源码 `df35064b4ae9187269f936052bc002b9805919dc`。四平台原生/认证 Web smoke 均成功。
- Life OS 完整 `pnpm check` 通过：源码/gitlink、资源及摘要、构建、类型、76 项 JS 与 16 项桌面测试。
- 实际 rc.2 生成的语音 Remote 契约测试 1 项通过；本地 runtime 版本/锁/原生检查通过。
- 本次内置版本：Workbench 0.4.6、资料中心 0.5.3、创作者 0.2.4、共享 UI 0.1.1、Work OS 插件 0.1.1；公共桌面核心目标 0.1.5。
- 旧公开插件目录的 0.5.0 / rc.1 验收记录保持历史事实，本次不伪造其 rc.2 兼容声明，也不自动升级用户安装的社区插件。
- Life OS 原生 Rust：204 项通过、0 失败；1 项需要专门云测试库的测试按既有标记忽略，没有对生产云库执行测试。修正了两处 rc.1 固定断言，新增 rc.1 在 rc.2 产品下必须拒绝的断言；原生业务逻辑未改变。
