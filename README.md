# KIKYO WAVE

基于 **Tauri 2 + Vue 3 + TypeScript + Vite** 的桌面界面原型，参考酷狗 WAVE 的流动封面墙与空间交互。

当前使用本地封面展示，尚未接入音频播放或在线曲库。

## 效果预览

![KIKYO WAVE 流动封面墙与倾斜效果](resources/1.png)

## 功能

- **流动封面墙**：相邻列反向滚动，悬停卡片时暂停所在列。
- **拖动浏览**：支持横向、纵向和斜向拖动，倾斜随拖动方向变化，松手保留视角。
- **滚轮缩放**：卡片基础尺寸可在 120–360px 之间调整。
- **点击查看**：所选列居中停滚，突出显示选中卡片并切换为直立布局；操作结束、空闲 5 秒后恢复原视角。
- **搜索与收藏**：支持本地封面搜索、收藏、随机排列、场景配色和动效调节。

## 开发环境

- Node.js 22.12+（22 LTS）或 24+。
- Windows 桌面开发需 Rust MSVC 工具链、Visual Studio C++ Build Tools、Windows SDK 和 WebView2 Runtime。

## 启动

在项目根目录执行：

```bash
npm ci
npm run desktop
```

仅预览前端界面：

```bash
npm run dev
```

浏览器访问 `http://127.0.0.1:1420`。原生窗口操作仅在桌面版可用。

## 打包

生成 Windows EXE 和安装包：

```bash
npm run desktop:build
```

输出位置：

- 主程序：`src-tauri/target/release/kikyo-wave.exe`
- 安装包：`src-tauri/target/release/bundle/nsis/`

仅构建前端资源可执行 `npm run build`，产物位于 `dist/`。