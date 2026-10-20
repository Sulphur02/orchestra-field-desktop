# ORCHESTRA FIELD 0.4.0

乐团声部二维布局与简化相对声能探索工具。当前版本增加桌面应用封装、平面视图专注模式和基础撤销/重做。

## 环境要求

- Node.js 22 LTS 或更新的兼容版本
- 首次安装依赖需要网络连接

## 本地开发

```bash
npm install
npm run desktop:dev
```

只启动浏览器开发版：

```bash
npm run dev
```

构建网页资源：

```bash
npm run build
```

## 打包桌面应用

### macOS

在 Mac 上执行：

```bash
npm install
npm run dist:mac
```

生成文件位于 `release/`，目标包括 Apple Silicon（arm64）和 Intel（x64）的 DMG 与 ZIP。

### Windows

在 Windows 上执行：

```powershell
npm install
npm run dist:win
```

生成文件位于 `release/`，包括 NSIS 安装程序和便携版 EXE。

### 一次构建 Mac + Windows

项目包含 `.github/workflows/build-desktop.yml`。将整个项目上传到 GitHub 仓库后，在仓库的 **Actions** 页面手动运行 `Build ORCHESTRA FIELD Desktop Apps`，会分别在 macOS 和 Windows 运行器构建，并提供下载产物。推送 `v*` 格式的 Git 标签（例如 `v0.4.0`）会自动创建 GitHub Release 并附上安装包。手动运行产生的 Actions 产物保留 90 天；Release 资产会保留到用户删除 Release 或仓库为止。

## v0.4.0 变更

- “平面视图专注模式”按钮现在可切换大画布专注模式；按 Esc 退出。
- 加入最多 50 步的布局操作撤销/重做。
- 支持 macOS `⌘+S` 和 Windows/Linux `Ctrl+S` 保存方案；支持 `Ctrl/⌘+Z` 撤销与 `Ctrl/⌘+Shift+Z` 或 `Ctrl/⌘+Y` 重做。
- 为 Electron 配置了隔离的渲染环境、桌面菜单、应用标题、外部链接拦截，以及相对资源路径。
- 配置 Apple Silicon / Intel Mac 包以及 Windows 安装包和便携包的构建目标。

## 安全与签名说明

当前项目未配置 Apple Developer ID 或 Windows 代码签名证书。发布的安装包将是未签名版本：macOS 可能显示开发者无法验证的提示，Windows 可能显示 SmartScreen 未知发布者提示。这不影响本项目源码构建，但正式公开分发时建议配置签名与公证。

## 模型边界

模型只用于二维布局探索，基于声部位置、用户设置的相对权重和距离衰减。它没有模拟房间反射、混响、遮挡、乐器指向性、频率响应、相位干涉或真实乐器辐射特征，不能用于预测真实声压级、可听度或真实听感。
