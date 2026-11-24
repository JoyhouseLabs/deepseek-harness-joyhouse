## 0.17.0 — 视频制作：导演式管线与文字阶段

创作者新增「视频制作」入口，对应方案阶段 2。它把一份简报依次变成策划、剧本和分镜，然后交回现有的画面制作与导出流程；旧的选题、短视频、图文、X、YouTube 和系列流程不变。

- **简报**：标题、产品或服务、卖点、目标人群、投放目标、平台、目标时长、画幅、行动号召、事实与证据、禁用项、语气。提示词只允许模型使用简报里的卖点和事实。
- **两档模式**：定制视频在策划、剧本、分镜每个环节停下，结果只是候选，由你采用；标准视频确认一次后自动采用并生成到分镜。单独重新生成某一环节时，两档模式都停在候选，不会动已采用的结果。
- **导演调度**：Host 内的确定性状态机按顺序启动文字任务、记录结果、推进环节，模型不调用工具。输出必须符合固定结构（创意方向 2 到 4 个；剧本 3 到 10 段，开场钩子在先、行动号召在后，总时长在目标的两成以内），不符合就拒绝。结构不合格会带着原因自动重试一次，超时或模型错误直接停下等人。
- **复用现有约束**：采用创意方向时写入一份计划（核查栏放简报的事实与禁用项），采用剧本时写入一个新的稿件版本，采用分镜沿用现有的分镜采用逻辑。分镜绑定稿件和计划版本、审核绑定三者版本、导出要求审核有效，这些规则原样生效。
- **候选失效**：简报改动或换创意方向后，之前采用的下游内容留在历史里但不再算数，需要重新生成。
- **中断与取消**：取消会放弃当前的模型调用；应用重启后未完成的运行标为中断，不会自动续跑或重发。
- **界面**：阶段栏显示九个环节，运行面板选择模型、填写修改意见并确认发送。出现候选或需要处理的环节会自动打开，有未保存内容时不切换。文字阶段完成后可进入画面制作。

边界：画面、剪辑、后期、成片的自动制作尚未实现，现在到分镜为止，之后逐镜手动完成。所有验证使用模拟文本模型，不代表真实模型输出的质量。

验证：`node --test scripts/creator-pipeline.test.mjs scripts/creator-pipeline-ui.test.mjs`，覆盖结构校验、定制与标准两档、有限重试、内部方法防护、候选失效、取消与重启恢复，以及用真实导演调度驱动界面从简报走到画面制作。

## 0.16.0 — 网关模型目录与首帧图生视频

本版是制作管线重构的地基层，方案见 [管线重构方案](../../docs/creator-pipeline-plan.md)。旧的逐镜手动流程、四步工作区和所有作品类型保持不变。

- **模型目录**：模型清单、能力和价格改为向网关读取（`GET /v1/creator/catalog`，结构 2）。读不到时使用最近一次保存的副本，再退回内置的两个已知模型。设置页的云端模型下拉按目录列出，目录来源（网关、缓存或内置）显示在模型选择下方。网关一旦提供目录，目录就是唯一来源，未列出的模型在云端模式下不可选。
- **内置清单标注为“尚未做真实计费验证”**：`gpt-image-2`、`kling-video-v3` 的能力和限制沿用原表，但网关切换后从未做过计费生成，界面如实标注。
- **家族适配器**：生成请求按模型家族（`openai-image`、`openai-video`、`aiai-image`、`aiai-video`）转换成网关协议，不再依赖连接级的协议开关。新增家族只需增加一个适配器。
- **生成队列**：Host 内新增有上限的并发队列（默认 2）和预算账本。本版只把现有任务接到队列上，逐镜手动入口仍是一次一个；批量排队与预算门在管线的画面阶段启用。
- **首帧图生视频**：所选视频模型在目录中声明支持首帧并接受内联图片时，镜头内出现「用已选图片生成视频」。发送前把已采用的图片转成不超过 1536 像素、2 MiB 的 JPEG 副本，原素材不改写；这张图片会发送到素材网关。`openai-video` 家族使用 `input_reference`，`aiai-video` 家族使用 `image`。
- **提交前校验**：视频时长和画幅按目录中该模型的声明校验；不支持首帧的模型在提交前拒绝。未知模型保持原来的 1–60 秒宽限。
- **目录读取不再让界面报错**：`media.catalog` 在网关不可达时返回缓存的目录和空模型列表；显式的「测试连接」（`media.test`）仍然报告失败。

边界：网关目前没有目录接口，也没有接受首帧的通道（`/v1/videos` 的适配器遇到图片参数会返回 400），所以线上暂时不会出现图生视频按钮。这两项是网关侧的工作，见方案阶段 1B。新增模型若属于已有家族，只需在网关目录里加一条数据。

验证：`node --test scripts/creator-catalog.test.mjs scripts/creator-catalog-ui.test.mjs`，覆盖目录解析与缓存、四个家族的请求格式、队列并发与取消、预算账本、参考图转码，以及用模拟网关和真实 FFmpeg 走通的图生视频任务。模拟网关不代表真实计费生成已验证。

## 0.12.2 — 创作流程复核

- 空白字段也能按明确要求起草，章节口播发送可见章节标题、目标时长及有界大纲摘要；采用和保存仍由用户决定。返回长度遵守实际编辑字段限制。
- 编辑中的章节与 AI 分镜目标共用选择；更换目标或基础分镜版本会清除上一次生成确认。采用单章候选后仍停留在该章节。
- 仅保存空章节计划时不显示可进入素材的“下一步”；仍可通过阶段导航检查待完成项，且允许先制作已完成的单章。
- 合成前客户端和 Host 共用预检：列出空章节、未采用/失效画面、失效旁白与录音延长后的实际预计总时长。预检失败不创建渲染任务；空章节不能生成空图卡任务。旧短视频、图文及公众号保留各自流程。
- 自动交互回归覆盖四种项目类型，以及空白起草、章节双向同步、未保存状态、实际 FFmpeg 预览/导出和身份/审核约束。不将模拟模型或录音事件视为真实付费模型、真实麦克风验收。

## 0.12.1 — YouTube 长视频制作

入口：创作者 → 选题库 → 创作形式选择「YouTube 长视频」→ 创建项目。独立四步流程：选题与章节提纲 → 章节脚本与分镜 → 素材 → 成片与发布资料。旧短视频与公众号项目保持原流程。

- 默认 16:9、目标 15 分钟，支持最多 30 分钟、20 章、180 镜；单镜规划 1–60 秒。长视频输出 1920×1080。AI 视频素材仍受所选模型的单次时长限制，不是一次生成半小时视频。
- 章节有独立标题、口播脚本、目标时长和顺序；字段支持 AI 微调。AI 分镜一次只处理选定的一章，保存候选后才能采用，并检查稿件/大纲/分镜基础版本。改章节脚本不会静默覆盖已编辑的镜头口播。
- 每章使用既有逐镜图片/视频生成、导入、录音、旁白裁剪及延迟功能；可生成本章图卡和章节预览。全部章节有镜头后才能审核、制作完整成片。修改某章的镜头不会使其他未改动镜头的素材失效；改整体稿件、大纲或视觉连续性仍要求重新确认素材。
- FFmpeg 持久化已完成镜头片段，显示完成/复用进度；中断或失败后点击重试，复用匹配的缓存。整片和章节预览共用片段缓存。配乐与 Logo 沿用个人本地素材库；Logo 使用独立合成步骤避免多路无限图片输入阻塞。
- 渲染文件直接复制保存，最多 2 GiB，避免整片读为 Base64。固定 Host 路由提供已鉴权 GET/HEAD/Range 流式预览与下载；项目归属、最终审核和成片配方仍校验，不接受任意文件路径。
- 发布字段：标题、简介、标签、缩略图文案。审核后导出 MP4、实际镜头时间 SRT、含成片章节时间戳的发布 JSON，以及本地图文模板缩略图；规划 JSON 同时保留章节、脚本和发布字段。当前不自动上传 YouTube，不包含整段录音自动分章或逐字 ASR 对齐。

验证：`pnpm check`；`node --test scripts/creator-youtube.test.mjs`；完整长片可运行 `CREATOR_LONG_QUALIFY=1 node --test --test-name-pattern=30-minute scripts/creator-youtube.test.mjs`。`node scripts/qualify-creator-youtube.mjs` 用临时私有目录和已安装的同哈希插件检查官方运行时、匿名拒绝、身份隔离、Range 预览、审核下载与时间戳，不接触真实创作资料或调用付费模型。真实摄像头/麦克风和付费素材生成不由这些检查证明。

## 0.11.1 — 网关授权与按镜头生成

- 全局入口位于「设置 → 素材生成网关」，创作页保留折叠的快捷设置。网关与默认模型为当前本机档案共用，仍只有自定义和云端默认两种来源。
- 复用现有网关账号与令牌管理：在控制台创建专用设备令牌后连接，Host 向固定网关校验有效性再保存。支持检查有效期、令牌/账号额度、替换授权和本机断开；这是显式令牌连接，不是 Joyhouse 账号自动签发。完全撤销需在网关禁用令牌。每次新授权使用不可变凭据引用，旧任务不会串用新令牌。
- 云端模型用下拉选择；自定义模型可从发现列表选择或手动填写。模型连通检查同时报告当前选择是否存在。未知自定义模型不宣称通过了生成能力验证。
- 视频默认使用镜头时长，当前 Kling 范围为 4–15 秒，可明确覆盖本次生成时长。超范围在提交前拒绝；短素材定格、长素材截取的行为在镜头旁说明。生成参数随任务冻结；旧任务保留原参数和查询路径。
- 1:1 视频正确映射到 720×720。图片按方向请求 1024×1024 / 1024×1792 / 1792×1024；模型尺寸与作品比例略有差异时，最终画幅由 FFmpeg 等比适配。网关校验尺寸并按尺寸计费，不再强制所有图片为方形。
- 云端参考报价读取同域名 `/v1/creator/catalog`，可见时每分钟刷新；获取失败不显示伪造的零价。报价是当前公布的基准价，实际扣费受网关账号/分组设置影响。自定义网关未提供报价时只展示用量和费用提示。
- `media.state` 不再回传任务的内部网关配置和摘要；上游/设备密钥始终不包含在 RPC 返回中。重新选网关、模型、替换凭据或费用变化会清除镜头的生成确认；配置公开版本与凭据引用独立。

## 0.10.2 — 两种素材网关来源

- 创作界面使用“生成图片 / 生成视频”。个人版托管档案默认读取 Joyhouse 账号下发的素材授权，默认云端地址为 `https://gateway.joyhouse.chat/v1`。已有手动连接继续使用，也可以在高级设置配置自定义网关。
- 旧配置和 `JOYHOUSE_CREATOR_AIAI_API_KEY` 保留为自定义模式，不重新索要密钥。自定义新密钥按不可变引用保存，任务冻结地址、协议、模型与凭据引用；切换模式或修改地址后，旧任务仍可查询原网关。
- 自定义支持原异步接口与 OpenAI 媒体接口两种适配；接口兼容方式在高级选项选择。模型列表连通不代表所有模型的生成接口兼容。视频当前仍按明确标注的 5 秒提交。
- 云端仅使用独立的 `JOYHOUSE_CREATOR_CLOUD_API_KEY` 设备网关凭据，不能复用上游密钥；客户端不能覆盖默认地址或写入云端密钥。未配设备凭据时明确显示“尚未授权”。本机开发档案已配独立且限制模型的令牌；账号自动领取授权和额度展示尚未实现，其他安装不会自动获得本机授权。
- 2026-11-15 已在用户提供的源站 `47.97.254.14` 配置图片/视频上游并验证独立令牌的模型列表及视频参数校验。本机默认云端配置可保存仅 Host 使用的源站地址，保留 `gateway.joyhouse.chat` 的 SNI 与证书校验，绕过错误 DNS；该地址不进入 Client RPC、不允许客户端修改。OpenAI 同步图片请求允许等待 180 秒。付费图片/视频生成尚未实测。
- 配置在页面重新显示及可见时刷新，已编辑表单保留；密钥不回显但显示“已保存”。模型检查需要先保存配置。OpenAI 视频成片通过固定鉴权内容端点读取，跳转到资产地址时不携带网关凭据。
- FFmpeg 复杂滤镜使用单线程调度，修复多层 Logo 叠加在回归测试中偶发等待超时；字幕、配乐与透明度仍以实际渲染验证。
- 验收包含网关模式与凭据隔离、切换后原任务查询、协议路由、视频下载边界及打包后的界面操作。云端真实生成尚未验证。

# 自媒体创作者 · Creator Studio

`@joyhouse/dsh-creator` 是 Joyhouse Life OS 的独立 TypeScript 插件，通过 Harness 的 Host、Client、bundle 和 `sidebar.footer.action` 接口装配。兼容当前锁定的 Harness `0.2.2-rc.2`，不修改上游源码。

## 0.9.0：提示词生成入口、成片历史、音乐与 Logo 库

第 3 步的图片/视频生成按钮直接位于当前镜头提示词下方，继续使用已保存提示词和逐镜生成授权。未配置服务时有直接展开配置的入口。导入、采用素材及自己的录音仍位于同一镜头内。

第 4 步默认只显示最新一次成片，其他结果收进「历史成片」。每次生成显示时间和短编号。服务提供当前制作设置摘要，前端区分需要重新生成、需要完成核查、可以导出三种状态；最终导出仍由 Host 重新校验。

「背景音乐与 Logo」支持同一创作者跨项目复用本地素材。导入音乐或 PNG/WebP/JPEG Logo 后可试听/预览，再明确选择用于当前视频。已有项目音乐可以收藏入库。素材按创作者隔离，文件位于固定私有 `media/library/<identity-id>/<opaque-id>`，不读取任意客户端路径。使用时创建项目自己的素材副本；库内音频复用不再次有损编码。当前库最多 200 项，单次导入最多 32 MB；导入后的完整素材保留。此版本没有云端曲库、自动下载、音乐版权授权服务或多贴图动画时间线。

整片配乐继续支持音量、自动循环和片尾淡出。Logo 为一张静态图片贯穿所有镜头，可选四角、最大宽度 5%–30%、不透明度；透明通道保留，图片高度限制在画面 15% 以内。默认右下，底部位置自动避开字幕区域。调整配乐或 Logo 会让旧成片无法作为当前设置导出，需要重新生成；旧项目无 Logo 时的制作摘要保持兼容。

验证包括实际 FFmpeg 帧中的 Logo 位置、透明边缘与半透明混合、短音乐循环到片尾、跨项目复用和身份隔离、素材不重复有损编码、旧成片失效，以及按钮位于提示词下方和历史默认折叠的界面行为。测试素材为临时合成夹具，未给用户项目自动添加配乐或 Logo，也未调用付费生成服务。

## 0.8.0：专注创作与局部 AI 修改

本轮重写创作流程：作品列表负责选择作品，进入作品后隐藏创作者二级导航，页头显示作品名称。原生侧栏及手动专注模式仍保留。工作区分四步，只有当前步骤显示；切换步骤保留编辑器 DOM 与未保存内容。

| 步骤 | 主任务 | 辅助内容 |
| --- | --- | --- |
| 稿件 | 写作、选段微调、保存稿件 | 核查与大纲、整稿生成、版本和来源收起 |
| 分镜／排版 | 逐镜或逐页调整标题、口播、正文和提示词 | 模板、画幅、全片设置、整套 AI 候选收起 |
| 画面与声音 | 当前镜头生成/导入画面、采用素材、录音与对齐 | 配置与批量文字卡片放在制作设置中 |
| 预览导出 | 配乐、FFmpeg 预览、内容核查、导出 | 制作清单、预估字幕和任务历史收起 |

一次只显示一个镜头，新增镜头后自动选中它。步骤不自动丢弃表单；未保存内容会阻止下一步的主按钮和素材生成。可直接返回其他步骤保存。素材显示已采用画面/旁白数量；缺少当前版本画面时给出返回第 3 步的指引。成功提示短暂显示，存在未保存内容时不会同时显示全局“已保存”。

各文本字段旁的「AI 微调」支持整字段或选中文字：写要求/选快捷指令 → 选择现有 Harness 模型 → 生成建议 → 对比原文 → 只采用这一处 → 按原有保存按钮提交版本。覆盖稿件、大纲、核查笔记、镜头标题/口播/画面/字幕/提示词、全片风格与配乐方向，以及图文标题/正文/配图提示词。

`edit.suggest` 是 owner-only 的无持久化建议接口，不改 SQLite。发送当前片段（最多 8000 字符）、最多 2000 字符相邻上下文和作品冻结的语气/受众/边界，不读取其他身份、整篇稿件或全部参考资料。复用 Harness 模型路由和工具禁用/超时/取消机制；无隐式调用。模型输出仅允许一个有长度限制的 `text` 字段。用户继续编辑原文或保存新版本后，旧建议不能覆盖；切换步骤、镜头或离开工作区时取消未完成请求并忽略迟到结果。

资格：类型与构建通过，111 项 Node 测试和 16 项桌面 Vitest 通过，包括片段替换、其余文字保留、过期建议拒绝、导航取消、项目隔离和模型错误脱敏。浏览器控制环境不可用，尚未完成运行中桌面视觉验收或真实模型付费请求。2026-11-14 已修复启动校验中不完整的 React 模拟对象，改用插件实际安装的 React 验证 Client factory。完整 pnpm check 和 6 项 Rust 产品测试通过；本地安装已更新为 0.8.0，Host/Client 文件与构建结果一致，原生启动健康检查为 200。

## 0.7.1：三套内置模板与镜头内制作

视频分镜上方提供「专业科技新闻」「AI 趋势深度解说」「产品演示图解」三套带版本的本地模板。它们设置全片提示词、配乐方向、文字卡片配色/装饰布局、字幕颜色/字号/位置，以及静态图是否缓慢推进。模板预览是样式示意，非模型生成结果。模板引用写入分镜版本和制作清单；版本 1 参数保持不可变，未来更改需新版本。未知模板版本拒绝保存。

应用模板只修改编辑表单，保留原镜头内容、提示词、口播和时长；保存分镜后生效。已有素材不会重新生成，旧素材依照原有版本规则处理。云端目录、下载、用户自建模板尚未接通；配乐方向不会自动生成音乐。

每个镜头卡片内直接提供 AI 图片/视频生成、素材导入、预览与采用；使用该镜头已保存的提示词，不再重复编辑两份提示词。AIAI 配置和全片配乐/合成仍在下方制作区。付费生成仍需该镜头的显式授权。镜头内「我的录音与对齐」展开本镜头录音和非破坏性裁切界面，不再另选一次镜头。全项目同时只打开一个录音编辑器，未保存录音/对齐会阻止切换，顶层导航继续保留片段。

测试覆盖模板引用保存/导出、旧项目兼容、镜头内容不被覆盖、三套模板实际卡片和 FFmpeg 帧配色/字幕样式，以及在第二镜头生成图片和录音后切换模块仍保留正确归属。真实付费生成、桌面视觉与麦克风权限仍需单独验收。

## 0.6.0：自己的录音与镜头对齐

视频项目保存分镜后，在对应镜头的「我的录音与对齐」中，按口播稿录音（0.6 初版入口位于制作区，0.7 已移至镜头内）。首次点击开始时申请麦克风权限，可选输入设备并查看音量。每次最长 2 分钟；停止后试听，可重录、下载原始片段，或保存为候选。不会自动上传 AI 或替换已采用的旁白。

录音保存后与导入的 MP3/WAV/M4A/WebM 等音频统一转换为本地 AAC 播放素材，保留完整录音。点「采用」后可查看波形，设置开始/结束裁切点、镜头开始后的开口延迟和音量；也可把播放位置设为裁切点。勾选「镜头长度跟随裁切后的录音」，可去掉原计划时长带来的尾部空白。试听画面与录音，再保存对齐设置并重新生成视频。

裁切为制作参数，不改写保存的完整录音。换旁白会重置裁切参数，改对齐会使旧成片过期。FFmpeg 和 SRT 使用同一语音起止范围；字幕仍是整段显示，**不含整篇录音自动分镜、语音识别或逐字强制对齐**。切换模块、隐藏页面或窗口失焦会停止捕获；已完成片段保留在当前项目窗口，离开项目时需保存或确认丢弃。

验证覆盖 WebM 音频规范化、实际成片解码后的前置静音/语音、字幕时间、录音文件不被裁切改写、过期版本拒绝、权限拒绝/迟到授权释放，以及界面中第二镜头录音在切换模块后仍绑定正确镜头。自动测试使用模拟麦克风；真实设备授权与录音质量需要用户首次试录确认。无需启用语音转写插件，不修改原生权限配置。

## 0.5.0：AIAI + FFmpeg 制作

从「创作者 → 大眼老韩 → 项目 → 继续」进入，保存稿件及分镜/排版后使用「素材与成片制作」。

- **图文 / 公众号**：逐页或分节编辑正文、提示词、来源及主题，保存历史版本；Harness 文本模型可生成结构化排版候选。逐页生成/导入图片、预览、显式采用；文章导出带内嵌图片和来源的独立 HTML，图卡可导出 PNG。
- **AIAI**：复用旧 `generation-provider` 的异步图片/视频协议。进入制作区的 AIAI 设置填写 API 地址、图片/视频模型和密钥，保存后检查模型列表。默认地址 `https://aiai.ac/api/v1`，示例模型 `gpt-image-2` / `kling-video-v3`，须按实际账号模型列表调整。检查连接不发起付费生成；每次生成需确认提示词发送。视频请求当前为 5 秒、720p。
- **FFmpeg**：本地文字卡片或导入图片/视频均可制作。macOS 提供系统中文旁白（Tingting，输出 AAC）；也可导入旁白和背景音乐，分别采用、调整配乐音量。成片含字幕，输出 H.264/AAC MP4 和实际镜头时间 SRT。旁白长于镜头时延长画面；短视频补末帧，原片音轨不混入。无逐字对齐、口型同步或 AI 音乐生成。
- **风格**：本地支持浅色编辑、深色纪实、暖色图卡；动画图解对静态画面添加缓慢缩放。分镜表达风格和全片连续性进入 AIAI 提示词，不代表所有生成模型都达到同样效果。
- **候选与审核**：生成、导入与渲染保留历史；素材需要逐页采用。修改稿件、大纲或排版后旧候选不能当作当前素材采用。更换画面、旁白或配乐后旧渲染不能作为当前成片导出。成片先预览，正式导出要求当前内容审核；本地操作不会自动发布。
- **恢复**：远端任务持久化编号，重启后人工「继续查询原任务」，不会重发 POST。提交结果未知时阻止重复生成，先在 AIAI 核实，再填写原任务编号恢复或确认远端已结束。停止本机查询不会取消远端计费任务。

媒体在 `$DSH_HOME/joyhouse/creator/media/<project-id>/`，索引在同一私有 SQLite 的 production 表，凭证通过 Harness `JOYHOUSE_CREATOR_AIAI_API_KEY` 引用保存。未提取旧 Electron 加密密钥；新界面需配置一次。媒体下载仅接受公网 HTTPS，不转发密钥或跟随重定向。导入最大 32 MB，生成素材最大 100 MB，最长成片 11 分钟。图文最多 20 页、分镜最多 30 镜。

本机需有 `ffmpeg` / `ffprobe`；优先查找 Homebrew / 系统目录，其次 PATH。图片与字幕使用 sharp 0.35.5（Apache-2.0）和可用中文字体，无需 FFmpeg drawtext/libass。FFmpeg 并未捆绑进安装包，按本机版本及编译选项遵守其许可。Windows/Linux 可导入旁白；系统配音只验证 macOS。Remotion/fal 不作为运行依赖。

本轮测试覆盖真实本地 FFmpeg、配音/配乐、媒体隔离、旧版本拒绝、SRT/HTML 导出，以及模拟 AIAI 提交/恢复/重复请求、Kling 参数和网关编号。已制作大眼老韩约 61 秒本地预览、5 页图文和公众号示例，仍未审核/发布。真实 AIAI 付费生成和运行中桌面视觉验收需单独验证，不能用模拟测试替代。

## 使用

构建最新桌面资源后启动开发版：

```bash
pnpm desktop:prepare
pnpm desktop:dev
```

页面默认显示在右侧，页头可进入／退出专注模式；切换工作台或资料中心会保留当前表单和进行中的辅助请求。返回同一表单后可以继续编辑，仍需点击「保存」才持久化。

1. 在侧栏「创作者」新建身份，填写定位、受众、语气、边界及平台。各身份拥有独立资料和项目。
   可展开「AI 辅助完善档案」，选择整份或单个创作字段，补充自己的背景与编辑要求并选择 Harness 模型。建议逐项「填入」，仍需点击表单底部「保存」才写入数据库；新建时无需先保存身份。
2. 在「参考资料」粘贴笔记，或导入 TXT / Markdown；注明自有作品或他人参考。URL 仅记录来源，不会自动抓取网页。选中最多 10 份资料。
3. 选择 Harness 已配置的模型，确认本次发送内容，分析风格或生成选题。风格分析需要主动「采纳」才修改档案；选题候选可复制到选题表单中保存。
4. 从选题新建项目，选择小红书图文稿、文章或短视频脚本。项目保存当时的身份、选题和资料快照，后续档案修改不改变旧项目。
5. 在项目的「创作流程」记录资料核查（来源、日期、已知与未知），保存内容大纲；可分次保存，历史版本保留。
6. 生成候选稿，确认后采纳，再编辑保存。改稿会带上当前保存的核查、大纲和最新正文；生成后这些输入发生变化时拒绝采纳旧候选，避免覆盖新工作。
7. 核查当前稿件的事实、来源和账号表达后，勾选三项并确认审核；随后可导出 Markdown。稿件或大纲改变后重新审核。导出对应最新已保存且审核通过的版本，仍为本地未发布稿件。

可不配置模型直接整理资料和手写稿件。生成调用已有 Harness `ctx.llm` 路由，不需要再次填写 Key；每轮明确选择模型和确认资料发送。模型结果首先保存在任务记录中，不自动覆盖稿件。

档案辅助是临时编辑请求：仅发送当前表单与本次补充，不读取其他身份或参考资料，也不保存生成记录。在创作者内部离开表单会取消请求并丢弃未保存建议；切换顶层模块只是隐藏页面，不取消请求。专用提示词位于 `src/profile-assist.ts`：围绕定位、读者、语气、事实边界和风格生成结构化建议；信息不足时提问，禁止根据昵称编造身份经历。生成期间修改过的字段，在填入建议前会再次确认替换。

## 数据与边界

- 数据位于 `$DSH_HOME/joyhouse/creator/creator.sqlite`。桌面开发版通常是 `~/.dsh.dev`，正式版通常是 `~/.dsh`。使用 Node 内置 SQLite，无额外数据库服务；关闭 Harness 后备份整个 creator 目录。
- Host 仅维护这个固定的私有数据目录；浏览器经官方 Connection RPC 访问领域操作，不能提供任意文件路径或执行命令。通用文件、凭证和 shell 权限仍归原生 Host 管理。
- 插件要求 Harness Web Server 绑定 loopback，RPC 也限制为 loopback authority；不能直接作为公开云端服务使用。
- 资料不会自动同步到资料中心、Island 或 cloud.joyhouse.chat。只有用户选定的档案、参考文本及本次要求会在发起生成后提交给所选模型服务。
- 保存采用事务、版本检查和操作幂等键。失败、取消、超时及不完整生成不进入已采纳稿件。重启后未完成任务标为中断，不自动重试产生费用。
- 文字模型与 AIAI 媒体模型分开配置；文字分析不会自动读取图片/视频。没有社交账号登录、网页自动采集或平台发布功能。
- 参考分析是模型建议，保留来源和输入快照供人工核实，不保证实时趋势或平台效果。

## 代码与验证

- `src/store.ts`：身份、资料、选题、项目快照、稿件版本和任务持久化。
- `src/service.ts` / `src/index.ts`：生成生命周期、Harness 模型路由、Host RPC。
- `src/client/`：独立 React 页面，中英文及 Harness 浅色、深色、系统主题。
- `scripts/creator.test.mjs`（仓库根目录）：身份隔离、快照、冲突、采纳、取消、错误、恢复和 Host 适配测试。

运行 `pnpm check` 验证构建、类型、插件装配及测试；桌面扩展白名单还需执行 Rust 检查。自动化使用模拟模型流，不等于真实模型或运行中桌面的验收。

设计参考旧 `/Users/joyhouse/workspace/joyhouse-lifeos` 的创作者工作流、ADR 0033 和 ADR 0037；只迁移领域原则，不搬迁 Electron/Vue 外壳及旧发布链路。

## 文字流水线 0.3.1

流程为「选题确认 → 资料核查 → 大纲 → 撰写与修改 → 审核 → 可导出」。阶段由实际保存内容计算，不支持任意拖动状态冒充完成。核查记录是编辑记录，不代表系统自动核实网页。历史项目无需重建；缺少核查和大纲时从补充这些资料开始，原稿和来源快照保留。

`project.plan` 保存核查及大纲版本，`project.review` 把三项明确确认绑定到准确的稿件和大纲版本；二者均要求身份归属、全局版本和基础版本检查。`export` 拒绝未审核或审核已过期的稿件。旧版没有输入版本的 AI 候选保留可查看，但不能直接采纳覆盖新稿，可复制合并后另存。

本次借鉴旧项目 ADR 0033 的阶段流程及 ADR 0037 的版本冻结原则。创作方法库、发布回执、提词器及发布回执处理尚未迁移（视频素材导入已在 0.5.0 支持）；ADR 0045 的提案不当作已经实现的能力。

## 多媒体能力对照（2026-11-14 核查）

文字流水线不是旧版多媒体流水线的完整迁移。后续保持同一选题可派生多个交付项目，但按作品类型分别建模：

- 图文：逐页文案、视觉提示词、单页图片候选/重生成与选定版本、封面和图文导出。
- 公众号：独立文章正文、段落配图和封面、文章预览与排版导出；不能拿视频 ScriptVersion 代替文章。
- 视频：脚本章节/镜头、口播与字幕、镜头提示词/风格、图片或视频候选、配音/背景音乐、时间线、预览渲染与成片。

旧版可借鉴的实际代码包括 `life-core/src/p4/creative-engine.ts` 的脚本结构与封面候选、`content-studio-service.ts` 的 ShotRequest/视频候选审核、`timeline-generator.ts` 和 `timeline-renderer.ts` 的素材匹配与 FFmpeg 路径，以及 `generation-provider` 的图片/视频端口。旧版视频真实测试记录只证明一次 9:16、5 秒镜头生成与导入，不证明所有风格、整条成片和发布均已验证。

旧版图片 Provider 接口不等于逐页图片制作 UI 已完成；音乐素材分类与原片音轨不等于完整背景音乐编排；表达 StyleCard 不等于多种视频视觉模板均可生成。0.5.0 已迁入 AIAI 适配并实现本地制作，具体边界见文首。媒体接入需使用明确的图片/视频能力，文本 `ctx.llm` 路由不能充当图片或视频生成服务。


## 逐步迁移：0.4.0 视频分镜

第一阶段已实现：视频脚本项目在已保存稿件后增加「分镜设计」。每镜可编辑标题、口播、画面、字幕、生成提示词、预计时长和本项目来源，支持增删排序、历史载入和另存版本。表达方向提供科技新闻解说、人物口播、纪实叙事、动画图解和自定义；全片视觉连续性与配乐方向单独保存。目前这些是制作规划，不是已接通的视觉生成模板或音乐服务。

「AI 生成或修改分镜」通过现有 Harness 文本模型，发送本项目冻结档案/参考、已保存核查/大纲/稿件/分镜及本次要求，返回经过校验的 JSON 候选；需显式采纳后进入分镜编辑。生成期间任一基础版本变动会拒绝过期采纳；无法解析的输出标为失败，不写入分镜。每次最多 30 镜、每镜整数 1–60 秒、合计最多 10 分钟。

审核绑定稿件、大纲和分镜三者。审核通过后可导出稿件 Markdown、`joyhouse.video-plan.v1` 制作清单 JSON 或 SRT。JSON 用整数帧表达顺序、起点和长度；SRT 按整镜时间预估，尚未与真实配音对齐。导出不包含媒体、远端生成请求、发布操作或 Remotion 可执行代码。旧文本项目及视频稿件保留；旧视频项目补充分镜后才能通过新版审核。

0.4.0 当时列出的后续顺序（前 3 项已在 0.5.0 接通，Remotion、逐字对齐和发布回执除外）：

1. **逐页图文与公众号专用结构**：卡片/段落/配图槽位与提示词、文章排版和独立交付，避免把文章当视频脚本。
2. **镜头与图片候选**：迁移旧 `GenerationProvider`、任务恢复和候选审核原则，接入明确的媒体服务能力，再开放逐镜或逐页生成、重生成与采纳。
3. **音频与制作时间线**：导入/选择音乐、配音与字幕实际对齐，复用 FFmpeg 合成；Remotion 作为图解动画的可选渲染后端评估，先验证固定版本与适用许可。
4. **预览、质检与导出成片**：内容版本、资产来源和渲染结果一一对应；再迁移提词器、外部成片及发布回执。

### 视频 skills 参考（检索于 2026-11-14）

本次通过 find-skills 流程检查 skills.sh 与原仓库，仅作为设计参考，没有安装技能、运行其 CLI 或上传用户素材。热度不代替实现验证。

| 来源 | 当前观察 | 借鉴范围与结论 |
| --- | --- | --- |
| [Remotion 官方 skills](https://github.com/remotion-dev/skills) / [技能页](https://skills.sh/remotion-dev/skills/remotion-best-practices) | 约 81.83 万安装；GitHub 7,001 stars；仓库最近提交 2026-11-11 | 优先参考编辑单元、帧时间线、字幕与渲染的分工；本轮只采用整数帧制作清单思路，未引入渲染依赖。 |
| [fal 社区 storytelling](https://github.com/fal-ai-community/skills/blob/ca79376d624d244e601f9182fa80b5bf66efec9c/skills/storytelling/SKILL.md) / [UGC](https://github.com/fal-ai-community/skills/tree/ca79376d624d244e601f9182fa80b5bf66efec9c/skills/ugc) | 269 stars；最近提交 2026-11-07；MIT；安装数未核实 | 参考多镜头叙事、主体连续性和单镜动作；其服务路由、模型优劣与费用不作为本产品默认配置，也未执行素材上传。 |
| [ericmjl/remotion-video](https://github.com/ericmjl/skills/blob/189a1299b8f259a0fd899332c2ec340305ee28f5/skills/remotion-video/SKILL.md) | 42 stars；最近提交 2026-11-10；安装数未核实 | 次级案例参考：解说、产品演示、数据可视化等形式分流；成熟度证据较少，不作默认依赖。 |

检索快照：Remotion `7e541aa4d7361dfaca0780a565a47307eb7bdfbb`；fal `ca79376d624d244e601f9182fa80b5bf66efec9c`；ericmjl `189a1299b8f259a0fd899332c2ec340305ee28f5`。未复制外部技能代码；Remotion skills 仓库的许可证未由 GitHub API 识别，真正引入代码或渲染依赖前另核查具体许可。

如以后单独安装参考技能，可用 `npx skills add remotion-dev/skills --skill remotion-best-practices`；fal 对应 `npx skills add fal-ai-community/skills --skill storytelling`，本次未执行。项目实际生成继续由 Host 能力与明确模型选择承担，不能把网上 SKILL.md 当成执行授权。


## X posts and threads (0.13.0)

Choose **X 单条推文 / X 推文串** when creating a project, or use **派生为 X 内容** in an existing saved article/video project. Derivation copies the current edited article or narration, frozen sources/profile and source revision IDs into a new project; it never edits the original. Unsaved edits must be saved first; stale layouts/storyboards must be updated before deriving. Large sources exceeding the existing 60,000-character draft limit require a smaller source project.

The focused flow is source draft → individual posts → optional images → review/export. Posts have local AI editing, explicit candidate adoption, insertion/removal/reordering and history. Three immutable content templates (`news-v1`, `analysis-v1`, `highlights-v1`) guide AI arrangement; save template changes before generating. Single posts allow exactly one item, threads up to 20. Overlength drafts can be saved, but review/export requires every post to pass pinned official `twitter-text@3.1.0` standard 280-weight validation (NFC, CJK/emoji, URLs). Internal titles and source IDs are not appended to published text. Put public source URLs in the body so they are counted.

Images are optional, one per post in this version. Generate/import/reuse an image from the same creator, then explicitly select the candidate. Reuse creates an independent file; changing layout revisions invalidates existing image selections. Re-select current assets or use **本条不用配图** before export. Pure text can complete without media credentials or FFmpeg. Final preview shows current selected images. Export TXT, ordered JSON with provenance/attachment manifest, individual post text and selected PNGs. TXT `---` separators are not part of posts. Posting and attaching files on X are manual; no OAuth, paid publishing calls, Premium long posts, multi-image attachments or automated posting are implemented.

Validation: `node --test scripts/creator-x.test.mjs scripts/creator-workflow-ui.test.mjs`; built Client must be current for the UI suite. The installed-runtime qualifier also exercises X derivation, review, weighted validation, text-only exports and image reuse via authenticated owner HTTP. Bundled dependency licenses are in `THIRD-PARTY-NOTICES.txt`.


## Reference browsing (0.13.1)

The reference page has local search across title, body and source URL, original/third-party/selected filters, newest/oldest/title sorting and 10/20/50-item client pagination. Searches and page changes preserve the selected reference IDs (up to 10); a selected-items tray exposes off-page selections. These controls operate on the current identity's existing local reference collection; the Host's 200-reference-per-identity limit remains unchanged. New projects continue to freeze selected references at creation.

The top **添加参考资料** action opens a persistent form for pasted text, source URLs, original/reference ownership and TXT/Markdown imports. Adding a source resets filters and shows the newest item. File reads cannot overwrite edits made while the file loads. Search, paging, collapsing the form and opening browser search do not discard an unsaved reference.

**联网查找** opens an explicit Bing/Google search in a browser and sends only the keywords entered there. It does not fetch pages into the app or perform an LLM search. Paste relevant text and the source URL into the reference form to save it. Style analysis is collapsed separately from browsing.

Checks: `scripts/creator-reference-query.test.mjs`, `scripts/creator-references-ui.test.mjs`, existing workflow UI and artifact-loader checks. Desktop visual and real external-browser handoff acceptance are separate from DOM checks.


## 系列创作（0.14.2）

入口：创作者 → 选择身份 → **系列创作**。可从空白建立母题、季度和单集，或使用“AI 辅助决策”第一季 7 集可编辑模板。逐集填写问题、核心判断、事实证据、待核实项、演示计划/状态和参考资料；支持排序、历史版本及恢复后另存。模板是用户提出的编辑方向，事实资料需要自行补充，不包含已完成实测或未经核实的平台算法数据。

保存系列后，每集可分别创建 **视频号判断版（目标 60–90 秒）** 和 **小红书过程版（目标 120–180 秒）**。两个版本分别进入既有稿件 → 分镜 → 图片/视频/个人录音 → FFmpeg/审核导出的工作流，独立保存与 AI 微调；不是从同一成片自动剪切。分镜时间线和包含旁白延长的成片时间线分别限制在 90 / 180 秒内；低于目标时长会提示但不阻断。普通短视频、公众号、X 和 YouTube 项目保持原有规则。

项目冻结单集和参考资料快照。系列修订只提示受影响的平台项目；点击“更新单集资料”后新增核查/大纲版本，保留已有稿件、分镜和审核历史，要求重新确认分镜与审核。另一平台的版本不会被自动改写。删除规划中的单集不会删除已有项目，旧资料快照仍可查阅。每个身份最多 20 个系列，每系列最多 12 季/100 集、每季 24 集、保留 30 次规划修订；沿用身份项目总数 100 和每集最多 10 份参考资料限制。

系列角标目前是制作规划，可沿用已有 logo 功能人工制作统一视觉；不自动绘制合集封面、不创建平台合集。自动排期发布、评论回收与下一季需求分析尚未接入。创建模板不会触发模型调用；个人录音与媒体生成仍在镜头中按需操作。

验证：`scripts/creator-series.test.mjs`、`scripts/creator-series-ui.test.mjs`；全量 `pnpm check`。官方运行时隔离验证使用合成系列数据，验证创建、平台限制、FFmpeg 成片及受审核保护的导出；不接触真实资料、不调用付费模型。


## 一期内容工作台（0.15.0）

从“系列创作”进入单集，使用 **实验记录 → 视频号／小红书视频／小红书图文 → 发布准备**。新增小红书图文版本复用原有图卡排版、局部 AI 微调、图片生成和导出能力。视频号维持 60–90 秒，小红书视频维持 120–180 秒；开场、结尾定调和旁白延长都计入既有成片时间线限制。旧项目和系列修订保留，不自动改写已有作品。

实验记录保存 A/B 选项、初始倾向、期望清单、事实清单、未知项、三轮输入/输出原文及每轮判断、实际结果、翻车点、概率依据/局限和复用模板。状态由用户标记为计划、已记录、已核实；这不是 AI 自动事实核查。输入/输出每轮各限 6,000 字，总实验记录 36,000 字，较长对话请保留相关原文片段。第一集模板改为“个人决策实验：期望清单与事实清单”，真实结果留空，不预设选择 B，也不生成实验宣言。

“同时准备两个平台稿件”选择模型与小红书视频/图文形式，明确勾选发送资料后，按顺序生成视频号和小红书两个独立候选；不会自动采纳。已有平台版本必须先同步更新的共同资料。停止或离开单集页会取消当前文本任务、停止后续生成；已经完成的候选保留在生成记录。每个平台继续使用现有的局部 AI 编辑，发布标题、正文、封面文字、标签、置顶评论、结尾定调也可局部修改。实验原文由用户记录，避免将生成的新提示词冒充原始对话。

“本期共用素材”支持本机导入截图/图片、录屏和音频，也可把镜头候选存入共用素材。每集最多 100 个文件，导入单文件最多 32 MB；使用固定私有目录和独立 SQLite 索引。敏感信息由用户预先打码，勾选检查不会自动修改图片。复制到平台镜头/图文页后仍需明确采用；文件独立、时长和录音对齐各自保存。共用素材不会自动发送给模型；原文记录进入文本模型前仍须明确同意。生成素材保留来源标记，不能当作真实实测截图。

“发布准备”分别保存各平台的文案修订和确认状态。导出发布文案 TXT、清单 JSON，并按平台/标题下载完整成片或顺序图卡；不是 ZIP，也不会自动发布。发布包要求当前内容已审核、发布文案已确认、所有图卡已采用图片或存在当前完整成片；实验型项目还要求补齐并核实实验记录。文案确认不是平台审核。共同资料更新、稿件/分镜/布局变化或素材配方变化后，相关导出会要求重新检查。封面文字和结尾文案不会自动叠加到成片，确认时需检查实际封面及口播。

验证：`scripts/creator-episode.test.mjs` 覆盖记录校验、三个独立版本、素材隔离/复用、真实 FFmpeg、发布文案及下载失效；`scripts/creator-episode-ui.test.mjs` 覆盖两平台候选、单独采纳、停止后续生成、图文和发布入口；现有系列与所有制作流程继续回归。`scripts/qualify-creator-youtube.mjs` 以隔离的官方运行时验证共用素材、图文版本及受审核保护的发布包。真实付费模型、真实麦克风和桌面视觉验收不由模拟测试证明。
