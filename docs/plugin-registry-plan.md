# Joyhouse Life OS 云端插件库

日期：2026-11-12。用户确认的产品方向。已实现 [只读目录与 npm 协议包服务](../services/plugin-catalog/README.md)，官方安装资格验证由独立 CI 执行；尚未部署插件库 API 或产品安装入口，不等于 M1 完成。

## 定位和入口

云端拥有插件目录、发布版本、兼容性证据、分发地址、授权和安装回执。桌面继续由官方 Harness 插件机制加载和执行；云端执行使用独立授权、隔离的 Harness 节点。网页模块是 Web 部署产物，不能把 Node Host 插件直接放入普通浏览器运行。

- 用户入口：`app.joyhouse.chat/plugins`，后续可同时从桌面原生插件入口打开 Joyhouse 来源。
- 拟定控制面接口：`cloud.joyhouse.chat/api/v1/plugins`；app 通过同源 API/BFF 访问同一服务。
- 制品分发：GitHub/npm 或 Joyhouse OSS/CDN；同一 release 的内容摘要固定。暂不新增域名，OSS/CDN 尚未配置时不得展示为可用下载源。
- 免费公开插件允许匿名浏览和获取公开制品；本地使用不因插件库引入强制云账号。团队私有插件才需对应空间授权。

```mermaid
flowchart LR
  Web[app 插件库] --> Registry[目录 / 版本 / 兼容性 / 授权]
  Desktop[Joyhouse Desktop] --> Registry
  Registry --> Assets[不可变制品与镜像]
  Desktop --> Manager[官方 Harness 插件管理机制]
  Manager --> Local[本地插件执行]
  Registry --> Scheduler[云任务调度：显式选择插件版本]
  Scheduler --> Cloud[获授权的隔离 Harness 节点]
```

## 首批目录

| 产品条目 | 当前实际情况 | 上架要求 |
| --- | --- | --- |
| 资料中心 `@joyhouse/dsh-knowledge` | 独立开源，当前包 0.5.0；已有原版 Harness 兼容测试 | 附真实测试的 runtime 版本、许可、制品摘要；云同步宿主能力分别标明 |
| 创作者 `@joyhouse/dsh-creator` | 当前包 0.2.3、private；注入依赖含 Joyhouse 工作台 | 初期受控分发，明确依赖；不能宣称已独立适配所有 Harness 安装 |
| 工作台 `@joyhouse/dsh-workbench` | Joyhouse 产品扩展与协同入口 | 标明 Desktop/桥接依赖；原版宿主能力单独验证 |
| 健康、心理成长 | 目标模块，插件未交付 | 仅列规划，不提供假安装按钮或占位版本 |

这些版本是盘点快照。发布时读取实际 package、lock、制品和测试结果，不能直接拿本文作为版本事实源。主产品仍是四核心，插件库是公共基础设施。

## 数据和协议

采用薄目录层，保留官方 `package.json` 的 `dsh`、peerDependencies、Cordis patch 等格式。Joyhouse 增加产品元数据，**不另造一个替代 Harness 的插件包格式**。已从固定官方源码确认 `pluginMarket` 支持自定义 indexes，format 1 安装源只接受 npm 或固定 Git 提交；官方解析器已用于原型检查。实际来源通过原版 CLI 安装测试，发现页 UI 仍需单独验收，不能补丁上游源码实现安装。

资料中心发布包摘要已实物校验，公共 npm 未发布该版本，Git 源未包含编译目录。现在通过自有只读 npm 协议服务提供同一预构建包，不要求发布到 npmjs，也不提交编译目录到源码仓库。该服务只返回固定审核包、版本 metadata 和内容摘要寻址制品，未知包返回 404；安装源指向自有 registry，由官方安装器处理。下载目录构建仍保持空安装索引，直到真实服务部署、HTTPS 地址验证后才供产品配置使用。不要把 release tarball URL 填进不支持它的 source 类型。

| 实体 | 必需字段/约束 |
| --- | --- |
| Plugin | 稳定 ID、package name、publisher、命名空间、领域分类、zh-CN/en-US 名称说明、源码与 license、可见范围 |
| Release | plugin ID + version 唯一、source commit、构建 provenance、声明依赖、不可变 manifest digest、draft/review/published/yanked 状态 |
| Artifact | target（Harness/桌面桥/Web/云执行）、OS/arch、大小、SHA-256、签名/key ID、不可变下载定位、镜像列表；不适用的平台标明 |
| Compatibility | 实测官方 Harness/runtime/API 版本、Joyhouse Desktop/native bridge 要求、测试报告与时间；声明范围和实测版本分开 |
| Capability declaration | 所需文件/网络/模型/MCP/执行能力、可选同步/数据访问、配置项定义；不包含真实 Key、token 或用户路径 |
| Installation | space/device/node、期望版本、实际版本、artifact digest、状态、错误码、时间；以目标节点确认的回执为准 |
| Grant | 谁授权哪个空间/节点使用哪些能力；独立于安装、购买、模型授权和具体任务审批 |

初期目录支持 `harness-plugin`。未来 Skills、MCP 服务、工作流模板可以在同一目录发现，但须明确不同类型、执行方式和安装适配，不能把任意可执行文件都当普通插件。Web 页面在前期随受信任发布部署，不从第三方目录动态执行未审查脚本。

拟定 API：匿名 GET 列表/详情/版本/兼容报告；受保护的发布审核/撤回；设备安装请求和回执分离。发布写入具备幂等键与审计，已发布版本不得原地换包。接口最终 schema 在 M1 contracts 中落地，保留现有 `/v1/vaults`、Capture 和 OAuth 路由。

## 安装、升级与权限

1. 选择**目标设备或云节点**，展示已安装版本、依赖、兼容性与新增能力；设备离线则显示待执行，不能直接报安装成功。
2. 下载固定版本，验证可信清单中的签名/摘要、路径和体积，再通过适配器调用当前官方安装机制。安装后的检测/回执通过才标记可用。
3. 安装不等于允许读取全部资料、调用模型、连接 MCP、访问企业空间或自主执行。任务上下文和能力逐次受既有授权约束。
4. 升级先通过兼容测试再进入候选通道，stable/candidate 分开；MVP 不做静默自动升级。安装前保留上个制品、配置版本及必要数据备份；数据 schema 不兼容时不能只降级包。
5. 插件撤回阻止新增安装并展示原因；处理已安装实例需要明确策略和通知。卸载默认保留用户数据，数据删除是独立动作。
6. 云端只先开放自有、受控插件。第三方执行放在隔离 worker，不进入 API/数据库进程；隔离与授权验收前不得开放第三方任意 Host 代码。

同步服务只保存被用户选中的资料；插件库本身不收集笔记正文、健康/成长记录、模型凭据或本地绝对路径。公开元数据与团队私有制品隔离，签名私钥不下发设备。国内镜像只能改变下载地址，不能改变信任摘要或绕过校验。

## 旧 Cloud Market 的复用边界

已发现旧 Python 项目 `/Users/joyhouse/workspace/joyhouse-cloud` 的 `market_router.py`、`cloud_router.py` 及发布/签名/授权/安装回执相关实现。先盘点并复用可用契约和状态机，再以适配器或显式数据迁移接入新 TS 云端。

- 旧 Market App、安装凭据和 Harness 插件的 ID、manifest、签名语义需要映射，不能简单更名表就宣称兼容。
- 已补查主 Market 使用的共享 `joyhouse` 库，`market_apps`/`market_releases` 也为 0，但它含 OAuth/身份数据。微信依赖 `smartstudy` 库另有 18 个 `market_items`、10 项 `market_entitlements`；不同系统同名前缀不能混成一个插件市场，更不能据一处空表删除共享数据。详见 [依赖证据](migration/evidence/shared-databases.json)。
- 旧市场已有 OAuth/设备/权益概念也不代表与新空间身份已统一；issuer+subject、发布者命名空间和 key ownership 必须验证。
- 免费自有插件先行。支付、抽成、第三方投稿、结算及市场商业化不阻塞插件目录 MVP。

## 交付顺序与验收

| 阶段 | 实际交付 | 必须通过 |
| --- | --- | --- |
| M0 | 现有插件、旧 Market/Catalog、制品与许可盘点 | 明确每项来源、owner、依赖、公开/私有范围 |
| M1 | TS contracts、目录/版本 schema、私有制品存储适配、发布审计 | 不可变 release、命名空间权限、摘要与签名验证、双租户隔离 |
| M2–M3 | app 插件库页面；首批自有条目、版本、下载与兼容说明 | 中英文、无强制云登录的公开下载、真实制品，未实现项无安装按钮 |
| M4 | 本地 Harness 安装适配、设备回执、版本锁定 | 原版兼容插件与 Joyhouse Desktop 分别验证；离线/重试/拒绝/损坏包均有正确状态 |
| M5–M7 | 创作者/健康/成长插件跟随领域发布进入目录 | 按模块完成实际使用与数据迁移验收 |
| M8 | 团队私有目录、云执行节点安装与授权 | 执行隔离、凭据隔离、撤销生效、不能跨空间发现或下载私有包 |

插件库增加的工期需在 M0 完成后重新估算，不沿用旧总工期作为包含新增范围的承诺。当前没有上线插件库，也未创建安装授权或云节点任务。
