# Joyhouse 插件目录原型

M0 中用于验证现有插件、发布制品与官方索引协议的 TypeScript 原型。**未部署，不是已完成的云端插件市场**；没有服务器监听器、发布/安装写接口、私有插件存储或运行权限管理。M1 通过后再移入新云端仓库。

## 已实现

- 读取经过审核的资料中心 v0.5.0 Release 描述，先验证 204,743 字节发布包的 SHA-256，再只读检查 manifest、入口与 Cordis patch。不会执行插件、安装依赖或运行 lifecycle scripts。
- 检查包名/版本/许可、private、双语信息、HTTPS 地址、精确 runtime peer 要求及编译文件存在。
- 生成 `catalog.json`：一个可下载、已校验的公开资料中心发布包；不包含工作台/创作者等 private 包，不暴露本地路径、账户或个人数据。
- 生成官方格式 `index.json`，使用**已固定版本的官方 `@deepseek-ai/dsh-plugin-market-index`** 校验。
- 提供 Fetch 风格只读 handler：GET/HEAD `/api/v1/plugins`、`/api/v1/plugins/%40joyhouse%2Fdsh-knowledge`、`/plugins/index.json`。支持 ETag/304；未知路径/查询返回 404，写方法返回 405。只在未来控制面挂载，不直接改变当前 Nginx。

## 构建与检查

先按现有仓库 frozen lock 安装开发依赖。目录检查只用合成数据，不需要启动端口、读取用户资料或访问生产数据库：

```sh
pnpm catalog:check
```

从已发布的 [v0.5.0 Release](https://github.com/JoyhouseLabs/joyhouse-dsh-knowledge/releases/tag/v0.5.0) 下载 `joyhouse-dsh-knowledge-0.5.0.tgz`，然后：

```sh
pnpm catalog:build /absolute/path/joyhouse-dsh-knowledge-0.5.0.tgz /absolute/path/catalog-preview
```

SHA-256：`1446bf2917e25329cf8779625818539de025e085b42ff8b393a4c22dd4f1c3f8`。输出目录只含公开元数据，不复制下载包。校验摘要来自已核实的 Release 资产记录；这不是签名透明日志或可重复构建证明。未来发布者密钥、签名、存储不可变性由正式发布服务负责。

## 为什么官方 index 目前为空

本仓库固定的 Harness `0.2.2-rc.1` 官方源码已确认：`pluginMarket` 可读取自定义索引；format 1 的安装源仅支持 npm 与固定 Git commit，安装交给 `pluginManager.installBundle`。

资料中心目前有已测试的 `.tgz` 发布包，但 npm 查询返回 E404；源码仓库忽略 `lib/`，直接从 Git 安装不等于安装已编译包。因此原型保留**发布包下载**，不编造 npm 版本、Git 可安装性或一键安装成功。`index.json` 的空数组明确表示暂时没有已核实的官方索引安装源，不代表资料中心插件不存在。

首次上架门禁：为公开插件准备可重复安装的 npm 或固定 Git 来源 → 对该确切来源执行官方 Harness 独立安装、启用、回滚与数据保留检查 → 将来源纳入目录 → 再开放官方发现页安装条目。官方安装器可接受 tarball 不代表官方索引格式支持 tarball。

## 已验证与未覆盖

2026-11-12：`pnpm catalog:check`（TS 类型检查 + 4 项测试）与真实发布包构建通过；官方 parser 版本为 0.2.2-rc.1。可复现的构建输出：`verifiedDownloads=1`、`officialInstallEntries=0`。

未验证/未实现：公网部署、Web 页面、真实网络 handler 集成、签名发行、OSS 镜像、私有团队授权、在线安装/更新/卸载和原版 Harness 发现页 UI。已有插件的 CI 报告只覆盖它实际测试的平台与版本，不能代表这些新增路径通过。
