# JoyHouse DSH Workbench

JoyHouse 的 DSH 产品插件，同时提供：

- Host face：后续承载身份、entitlement、Market 与受控原生服务；
- Client face：使用 React 和 DSH slot 注册 JoyHouse UI；
- Bundle face：把产品 Host row 组合进标准 DSH Web profile。

P0 Client 将“JoyHouse 工作台”注册到官方 `sidebar.footer.action`，并展示静态内部 Market 原型。它不改动会话、工具、审批、终端或工作区，不访问 JoyHouse API，不安装插件，也不执行 shell。

## 构建

包从 npm 安装与 `upstream.json` runtime pin 完全一致的 DSH 类型和模块依赖，不导入 submodule 中的构建配置或 workspace 源码。

```bash
corepack pnpm --filter @joyhouse/dsh-workbench build
corepack pnpm --filter @joyhouse/dsh-workbench typecheck
```

Client 构建会生成 DSH Module Loader 需要的 closure factory，而不是普通的独立浏览器应用。React 和 DSH Client 服务保持 external，由官方 Web shell 的共享模块表提供。

## 激活

把此包作为 profile bundle dependency 安装会应用 `cordis.patch.yml`。直接 P0 集成也可以应用仓库根目录 `integration/cordis.patch.yml`，但包必须在 profile 依赖图中可解析，且 `lib/client.js` 已构建。
