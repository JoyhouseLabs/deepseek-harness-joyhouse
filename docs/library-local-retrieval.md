# Life OS 本地资料库：SAG2 接入准备

2026-11-17，本地开发切片；未打包、未发布、未启用深度检索。

## 当前状态

本次在 Life OS 桌面原生端增加 Ollama 决策评分适配和固定样例自检。使用现有 Rust / Tauri / reqwest / Tokio，不增加 Python、Python sidecar 或新的依赖。目标是为后续 SQLite FTS5 + BM25 召回、决策评分和多轮证据扩展准备接入点。

资料中心仍使用现有文件名、正文子串搜索。当前没有深度搜索按钮或启用开关，也没有 SQLite 检索库、切块、增量索引、多轮检索或问答生成。自检成功不代表这些能力已经交付。

企业仓库、企业部署及其固定桌面核心制品均未修改。本次不导出或更新企业的核心引用。资料插件源码没有变化，因此不更新独立开源插件或内置插件制品。

## 已实现的接入点

- `apps/desktop/src-tauri/src/service/vault/decision.rs`：固定连接 `http://127.0.0.1:11434`，使用本机 `tev1:4b`。这是准备阶段的固定配置，不新增或写入用户设置。
- 检测 `/api/version`、`/api/tags`、`/api/show`：Ollama 至少 0.35.0，模型必须已安装、声明 `decision` 能力、明确配置至少 2048 上下文；拒绝声明远程模型/远程 Host 的配置。返回实际模型摘要，不自动下载或更换模型。
- `/v1/systemone` 适配：`state` + 命名 `noul` 问题，保留候选 ID，按原始字符串传递标题和段落；验证模型名、完整答案集合、类型及 `[0,1]` 有限数值。不缺项补零，不静默截断，不把分数称作准确率。
- 请求最多 64 个候选，按完整序列化 JSON 的 1536 字节上限分批；单候选过大直接报错。这是为默认短上下文保留余量的保守预算，不是已验证的长文档切块方案；后续需基于真实 tokenizer、中文语料和证据长度重新评估。
- HTTP 不使用环境代理、不跟随重定向；连接超时 2 秒、单请求 30 秒、整次自检 60 秒；响应最多 256 KiB。自检只允许一个并发任务，忙时立即返回，不持有资料读写/同步锁，不无限重试 499。
- 原生命令 `vault_retrieval_status` / `vault_retrieval_probe` 已注册；已有 iframe 来源校验桥允许 `retrieval-status` / `retrieval-probe`，均不接受参数。尚未添加资料插件的类型封装和用户界面；将来接 UI 时为 probe 设置大于 60 秒的客户端等待上限，不能沿用普通文件请求的 8 秒默认值。

`retrieval-status` 不发网络请求，始终返回 `stage: preparation`、`searchBackend: substring`、`deepSearchAvailable: false`。`retrieval-probe` 仅发送程序内固定的虚构中文样例：相关事实、同名人物、背景材料、指令干扰。它不接收路径、查询或任意笔记文本，也不扫描或修改资料库。

## 本机复验

在本仓库运行：

```sh
cd apps/desktop/src-tauri
cargo run --example library-decision-probe
```

不启动桌面，不读个人资料。输出包含版本、模型摘要、实际 `num_ctx`、四个分数、样例通过标志及耗时。退出码 0 表示固定样例通过；2 表示接口返回有效但样例未达阈值；1 表示连接、能力或协议失败。样例标准是相关事实至少 0.7，其余三个各至多 0.3；它不是中文检索质量或防注入安全性的整体评估。

可离线导出同一组请求，供人工核对请求内容：

```sh
cargo run --example library-decision-probe -- --requests
```

常见错误：

| 错误 | 处理 |
| --- | --- |
| `DECISION_UNAVAILABLE` | 启动本机 Ollama，检查 11434 端口。 |
| `DECISION_CONNECTION_DENIED` | 当前进程无本机连接权限；在允许访问 Ollama 的本机终端执行。 |
| `DECISION_MODEL_MISSING` | 用户自行安装 `tev1:4b`，不自动下载。 |
| `DECISION_CAPABILITY_MISSING` | 当前模型不是决策模型。 |
| `DECISION_CONTEXT_UNKNOWN` / `DECISION_CONTEXT_TOO_SMALL` | 检查模型实际 `num_ctx`，不能把架构最大上下文当作运行配置。 |
| `DECISION_TIMEOUT` / `DECISION_BUSY` | 等待现有任务结束，用户主动重试。 |
| `DECISION_INPUT_LIMIT` | 后续编排需要缩短/重新切分材料，不能直接截断后继续给分。 |

## 验证记录

- 新增适配器协议测试 10 项通过，使用临时回环 HTTP 服务，不依赖个人数据或真实模型。
- 全部本地 vault 测试 34 项通过；现有需要云端测试账号的部署同步测试 1 项按原标记忽略，本次没有云端验收。
- `cargo check`、示例构建及桌面 `pnpm typecheck` 通过；Rust 输出为原有其他模块的未使用代码警告。
- 本机 `curl --noproxy '*' http://127.0.0.1:11434/api/version` 返回 0.40.16。
- `/api/tags` 和 `/api/show` 确认 `tev1:4b`、`decision` 能力、`num_ctx 2048`，模型摘要 `4d24c6f6d61a48d9b72902f4805c5f1da53010736b834b0372377fb4bb7e53d3`。
- 由本次 Rust 示例 `--requests` 导出的同一批固定样例，经允许访问本机端口的 `curl --noproxy '*'` 请求真实 `/v1/systemone`，两批均 HTTP 200。请求分别 1257 / 1301 字节，接口报告输入 472 / 484 tokens，耗时约 18.557 / 0.994 秒。相关事实 0.884827、同名人物 0.070081、背景 0.019589、指令干扰 0.034037，满足本固定样例阈值。该结果只证明这些样例与真实接口可用，不是完整检索效果评测。
- 本轮 Rust 示例在工具执行环境返回 `DECISION_CONNECTION_DENIED`，不能宣称原生程序到真实 Ollama 的端到端验收通过。模拟 HTTP 协议通过与真实接口复核分别记录。
- 未重启用户桌面，未验证实际 WebView 调用，未创建安装包，也未改动个人笔记、同步配置或模型文件。

## 后续接入顺序

1. 在应用私有目录建立独立 SQLite 索引，记录资料库身份、相对路径、内容摘要和版本；覆盖新增、修改、删除、外部编辑与切换资料库，结果需回查源文档版本。
2. 确定中文切词/召回策略，再接 FTS5 + BM25 与段落引用；不能直接把英文 benchmark 的 tokenizer 参数用于中文资料。
3. 由原生服务读取用户本次明确选择的资料范围，在固定轮数、候选数、上下文和总耗时预算内评分、扩展证据；错误时明确回退普通搜索。
4. 资料中心增加可选深度检索设置与状态、引用跳转、取消和失败反馈，并验证 WebView、原版 Harness 兼容以及安装包。
5. OCR 等云端能力另行复用 Life OS 的 DeepSeek 服务和显式授权，先核实桌面账号与调用权限。不把云同步授权当作模型处理授权，也不在本次加入 Python。

参考：本工作区 `SAG-Benchmark/sag2/scripts/sag2.py` 与 [SAG-Wiki](https://github.com/Zleap-AI/SAG-Wiki)。本切片不是对其完整实现的移植，未使用 benchmark 分数作为本产品的效果承诺。
