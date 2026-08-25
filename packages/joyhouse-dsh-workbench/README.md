# @joyhouse/dsh-workbench

JoyHouse 在 DeepSeek Harness 中的产品包。一个版本同时提供：

- Host face：未来承载身份、entitlement、Market 与受控原生能力；
- Client face：通过官方 `sidebar.footer.action` 注册 JoyHouse 工作台；
- bundle face：把 Host 与 Client row 作为 profile dependency 原子组合。

当前工作台是只读 P0 产品界面。Agent 工作区继续复用官方会话、工具、审批和 workspace surfaces；Research 与 Growth 明确标记为规划中。浏览器代码不访问 JoyHouse API、不安装包、不执行 shell，也不保存长期凭证。

该包必须从发布依赖独立构建，不能 import 或 link `upstream/deepseek-harness` 的 workspace 文件。桌面构建会把 `npm pack` 风格的确定性 tarball 和 SHA-256 写入产品资源。
