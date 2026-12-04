# KIKYO WAVE

基于 Vue 3、TypeScript、Vite 与 Tauri 2 的桌面音乐探索界面原型。使用 `public/covers/1.jpg` 至 `12.jpg` 的本地人物封面，离线展示不依赖图片服务。

当前只有封面与界面交互，没有音频文件或在线音源。播放、进度拖动和音量控件处于禁用状态，不提供虚假的播放进度、时长或计时。封面标题是原型展示文案，不对应真实音乐曲目。

## 界面操作

- 封面墙各列交替流动：初始第一列向下、第二列向上、第三列向下，依此类推；横向拖动回收后仍保持相邻列方向相反。闲置时只对鼠标实际命中的卡片显示悬停效果并暂停其所在列，卡片间隙不暂停；点击封面更新底部信息。键盘 Tab 可浏览独立的封面选择入口，聚焦时暂停全墙。
- 在封面墙按住鼠标左键，可横向、纵向或斜向连续拖动；拖动和松手后的短暂惯性期间，各列自动流动继续，卡片悬停效果暂时隐藏，交互结束后恢复原生悬停；用户暂停、后台暂停和减少动态效果仍优先。
- 在封面墙视觉区域内，滚轮向上放大卡片、向下缩小，默认边长 280px，范围 120–360px（卡片布局 CSS 像素），卡片圆角 8px、横纵间距固定为 12px。行列数量随视口和卡片大小补齐，尺寸变化尽量保留中央排列；缩放会停止已有惯性；若鼠标仍按住，则保留按住会话和松手监听，等真正松手后再开始空闲恢复计时。不改变自动流动速度。在顶部导航、播放器、弹层、键盘选择卡片和空状态按钮上滚动不会缩放封面墙。
- 倾斜以本次按下位置和当时姿态为基准，由累计拖动位移控制：左、右、上、下分别朝鼠标移向的方位偏转，斜向叠加两轴。同一起始姿态和相同位移得到相同目标倾角，快慢只影响松手后的内容惯性；按住停住时平滑到达目标并保持，松手也不回正，下一次从当前姿态继续。滚动轴随当前两轴姿态轻微斜向偏转，相邻列仍沿该轴反向运动。
- 点击封面墙中的卡片会进入直立查看态：所选列居中并停止自动滚动，整列宽度放大为基础宽度的 1.8 倍，只有选中卡片同时增加高度，同列其他卡片保持普通高度。拖动只平移内容，滚轮仍控制 120–360px 的基础尺寸，直立与放大样式保持；操作结束且连续空闲 5 秒后，恢复进入前保留的倾斜视角及原有滚动。按住拖动及松手后的短暂惯性期间不计时，滚轮每次输入重新计算空闲时间，尺寸已达边界也视为操作。普通倾斜浏览的拖动或缩放不会进入查看态。再次点击会切换目标并重新开始空闲计时，左上角返回按钮可立即退出。
- 移动超过约 6px 才按拖动处理，拖动松手不会同时选择封面；普通单击和键盘选择保留。键盘选择、播放器切换到其他封面或源列表变化会退出旧查看态。
- 搜索支持演示标题、封面编号和标签；左侧按钮切换全部封面与收藏，收藏会保存在本机。
- “尝新”重新打乱排列，“熟悉”优先展示收藏；“场景”切换暮色、深夜和森系氛围。
- 右上角设置可暂停流动或调整速度；隐藏、最小化或系统启用减少动态效果时暂停动画。关闭动效或启用减少动态效果时仍可直接拖动内容，但不启动惯性和新的姿态跟随，保留当前静态视角。
- 播放器的上一张、下一张及列表用于切换当前封面；音频播放尚未接入。

拖动阈值、惯性衰减和跟随参数集中在 `src/composables/useCoverWallDrag.ts` 顶部的具名常量中；`TILT_DISTANCE_RATIO` 控制达到倾角上限所需的位移（默认视口宽/高的 35%）。`src/utils/coverWallView.ts` 统一配置基础视角、X/Y 动态倾角上限（14°/30°）、轻微滚动轴斜度（最大 3°）、透视和缩放系数，并计算允许姿态范围内的覆盖边界。速度采样仅用于内容惯性，不用于倾角目标。`src/components/CoverWall.vue` 顶部的 `MIN_CARD_SIZE`、`MAX_CARD_SIZE`、`DEFAULT_CARD_SIZE` 控制尺寸范围和默认值，`CARD_GAP` 控制固定卡片间距，`WHEEL_SIZE_PER_PIXEL` 控制滚轮灵敏度（默认滚动 1px 改变边长 0.18px），`WHEEL_LINE_PIXELS` 将行单位换算为 16px，页单位按封面墙高度换算，触摸板小增量直接累计。

循环以完整封面序列为一个周期，按覆盖区域加入所需副本，保留左右各 2 列回收缓冲。透视覆盖只在视口或卡片尺寸变化时重算，拖动角度不触发布局重建，节点数量不随拖动时长累积。较大倾角需要更多覆盖内容，总 DOM 数量不承诺少于小角度版本。滚轮连续输入按一帧合并；缩放和窗口尺寸变化会重置瞬时位移及惯性，保留当前视角、已选卡片大小，并保留尚未释放的有效指针会话。

`FOCUS_DURATION_MS` 和 `FOCUS_CARD_SCALE` 控制点击后的自动恢复时长、焦点列宽度及所点卡片高度的额外放大。每行高度与偏移分别记录，循环长度按实际高度求和；同列其他卡片不会被拉高。查看态只覆写显示变换并禁止新倾角输入，不另存或重置相机姿态；它与普通选中状态分开，重复封面不会导致所有列一起放大。

点击进入和恢复倾斜时使用约 500ms 的连续几何过渡：墙面逐步转正或恢复原倾斜，所点列平移到中央并展开，卡片位置和高度衔接变化；没有截图叠层或整墙透明度淡入淡出，导航与播放器不参与。该过渡只在查看态切换时创建有限的 Web Animations，不接管自动滚动轨道；普通拖动、缩放或布局重排会结束旧过渡，按当前规范布局继续操作。系统减少动态效果或页面隐藏时直接切换。

悬停使用原生 CSS `:hover`，列暂停通过 `:has(.cover-card:hover)` 与同一卡片状态关联，不维护额外的命中缓存或重试循环。拖动和缩放的动画时间恢复统一到非负的周期内时间，保持相同的视觉相位。

12 张原图已经复制到项目内，运行时不再读取原 Downloads 目录。

## 环境

- Node.js 22.12 或更新的 Node.js 22 LTS，或 Node.js 24 及以上。
- Windows 桌面开发需 Rust MSVC 稳定工具链、Visual Studio C++ Build Tools 与 Windows SDK，以及 Microsoft Edge WebView2 Runtime。
- 所有 npm 依赖安装在本工程内，Tauri CLI 使用本地版本，无需全局安装。

## 安装与启动

先进入工程目录，再执行依赖安装：

```powershell
Set-Location "G:/KikyoDemo/KikyoShaw/KikyoWave"
npm ci --ignore-scripts --no-audit --no-fund
```

后续带 `--prefix` 的启动与编译命令可在任意目录执行。

浏览器预览开发界面：

```powershell
npm --prefix "G:/KikyoDemo/KikyoShaw/KikyoWave" run dev
```

开发地址固定为 `http://127.0.0.1:1420`。端口被占用时直接报错，不切换端口。浏览器中不提供原生窗口操作。

启动 Tauri 桌面开发窗口：

```powershell
npm --prefix "G:/KikyoDemo/KikyoShaw/KikyoWave" run desktop
```

`desktop` 等价于 `tauri dev`，会自动启动上述 Vite 服务。默认窗口为 1440 × 936，最小 960 × 640，居中显示，采用无系统标题栏的深色不透明窗口。

## 编译与打包

仅生成前端静态资源（命令包含 Vue / TypeScript 类型检查）：

```powershell
npm --prefix "G:/KikyoDemo/KikyoShaw/KikyoWave" run build
```

产物目录：`G:/KikyoDemo/KikyoShaw/KikyoWave/dist`。构建后可预览静态资源：

```powershell
npm --prefix "G:/KikyoDemo/KikyoShaw/KikyoWave" run preview
```

生成 Windows 桌面程序与 NSIS 安装包：

```powershell
npm --prefix "G:/KikyoDemo/KikyoShaw/KikyoWave" run desktop:build
```

该命令自动执行前端编译和 Rust 编译；首次编译会下载 Rust crate 与打包所需工具。NSIS 安装包位于 `G:/KikyoDemo/KikyoShaw/KikyoWave/src-tauri/target/release/bundle/nsis`。

其他 Tauri CLI 操作可通过 `npm --prefix "G:/KikyoDemo/KikyoShaw/KikyoWave" run tauri -- <command>` 调用。

## 图标与宿主

`public/favicon.svg` 是本项目独立绘制的银色波形图标，也是桌面图标的生成源。重新生成 PNG / ICO：

```powershell
npm --prefix "G:/KikyoDemo/KikyoShaw/KikyoWave" run tauri -- icon "G:/KikyoDemo/KikyoShaw/KikyoWave/public/favicon.svg" --output "G:/KikyoDemo/KikyoShaw/KikyoWave/src-tauri/icons"
```

宿主只使用 Tauri 默认 Builder，没有额外插件或业务命令。能力文件仅针对 `main` 窗口开放默认核心能力，以及关闭、最小化、最大化切换、标题栏拖动和窗口状态查询；默认核心能力提供事件订阅与取消。

## 当前交付边界

已编写工程配置与最小宿主，已安装项目本地 npm 依赖、复制封面并生成图标。按本次授权只做源码自检，没有运行构建、测试、lint、typecheck、桌面客户端、开发服务、截图或性能测量；上述命令是使用说明，不代表已运行通过。
