# @joyhouse/dsh-knowledge

JoyHouse 的独立资料中心插件。自己拥有 Host、Client、bundle、语言资源和版本；不依赖 Workbench 源码或包。通过官方侧栏插槽添加「资料中心」，与工作台上下排列。

## 当前功能

- 选择已有资料文件夹或建立新库，继续使用已有 Markdown 文件和附件，不迁移或覆盖旧资料。
- 笔记编辑、预览、搜索、标签、双链、反向链接与大纲。
- 「今日工作日志」使用本地日期创建或打开 `notes/work-log-YYYY-MM-DD.md`；已有库没有 `notes/` 时放根目录。再次打开保留已写内容。
- 「添加图片」支持 PNG、JPEG、GIF、WebP，每张最多 10 MB。文件保存在 `attachments/`，生成唯一名称。打开笔记时追加图片引用；否则可直接在文件树选择图片预览。
- 编辑区支持 Ctrl+V（Mac：⌘V）粘贴截图，保存到附件后在光标处插入；选中文字时替换选区。普通文字仍走原生粘贴，点击「预览」查看图片。仅响应用户粘贴，不后台读取剪贴板。
- 顺序保存，防止较慢的旧写入覆盖新内容；保存失败时保留编辑状态，不自动关闭或切换。

## 边界

资料存在用户选择的本地文件夹，不上传到岛屿或模型服务。文件操作由 JoyHouse Desktop 的 `joyhouse://vault/request` 桥与 Rust vault 服务执行，保留路径校验、扩展名限制和大小限制。

独立插件包不等于任意桌面外壳都能直接使用：当前读写依赖 JoyHouse Desktop 的 vault 能力。在普通 Harness 浏览器环境中显示宿主不可用提示。未实现 PDF／任意文件管理、云同步、OCR 或语义检索。

产品默认内置此插件；桌面清单逐包记录 tarball 和 SHA-256。后续可以单独升级版本。目前尚未发布到 npm。

## 开发

```sh
corepack pnpm --filter @joyhouse/dsh-knowledge build
corepack pnpm --filter @joyhouse/dsh-knowledge typecheck
node --test scripts/library.test.mjs
```

资料中心测试命令在仓库根目录执行。
