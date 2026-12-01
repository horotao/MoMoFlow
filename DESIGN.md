---
title: "MoMoFlow Design System"
description: "本文件定义 MoMoFlow 的视觉与排版基础规范。所有新增界面与重构样式应严格遵循以下 Token 与规则，存量组件按模块渐进迁移。"
documentation: "design/index.html"
markdown: "DESIGN.md"
---

## Typography

### Font Families

项目统一收敛为两套字体族，定义在 [src/index.css](src/index.css)：

| Role | CSS Token | Tailwind Class | Stack |
| --- | --- | --- | --- |
| UI / Body | `var(--font-ui)` | `font-sans` | `Inter, 'PingFang SC', 'Noto Sans SC', 'Noto Sans CJK SC', 'Source Han Sans SC', 'Noto Sans SC Variable', sans-serif` |
| Mono / Code | `var(--font-mono-ui)` | `font-mono` | `GeistMono, ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace` |

- 禁止在组件 CSS 中自行声明新的 `@font-face` 或手写散装字体栈（如 `GeistSans`、`FloraAddNodeGeist`、`FullscreenGeistMono` 等历史旧值）。
- 禁止使用携带硬编码字体栈的 `font:` 简写（`font: inherit` 除外）。

---

### UI Scale

工作台、工具栏、菜单、弹窗、Inspector 与节点控件**仅允许使用以下 5 档**。不再引入其他任意 `text-[Npx]` 或零散 `font-size` / `line-height` 值。

| Role | Tailwind Class | CSS Tokens (Size / Line) | Size / Line (px) | Weight | 用途 |
| --- | --- | --- | --- | --- | --- |
| Title | `text-base font-medium tracking-tight` | `--type-title-size` / `--type-title-line` | `16 / 24` | `500` | 弹窗标题、面板主标题、大号输入 |
| Body / UI (default) | `text-sm` | `--type-body-size` / `--type-body-line` | `14 / 20` | `400` 或 `500` | 默认正文、菜单项、输入框、Prompt 文本 |
| Caption / Control | `text-xs` | `--type-caption-size` / `--type-caption-line` | `12 / 16` | `400` 或 `500` | 小按钮、表单标签、Tooltip、状态与错误提示 |
| Micro | `text-micro font-medium` | `--type-micro-size` / `--type-micro-line` | `11 / 16` | `500` | 徽章、快捷键、计数器、分组小标题 |
| Mono | `font-mono text-xs` | `--type-mono-size` / `--type-mono-line` | `12 / 16` | `400` 或 `500` | 仅用于 Markdown 代码（`<code>` / `<pre>`）与快捷键（`<kbd>`） |

---

### Document / Markdown Scale（仅限节点富文本内容）

Text 节点内的 Markdown 渲染独立于 UI Chrome，保持文档阅读比例：

| Role | CSS Tokens (Size / Line) | Size / Line (px) | Weight | Tracking |
| --- | --- | --- | --- | --- |
| Doc H1 | `--type-doc-h1-size` / `--type-doc-h1-line` | `24 / 32` | `600` | `--tracking-tight` |
| Doc H2 | `--type-doc-h2-size` / `--type-doc-h2-line` | `18 / 28` | `600` | `--tracking-tight` |
| Doc Body | `--type-doc-body-size` / `--type-doc-body-line` | `14 / 24` | `400` | `--tracking-normal` |

---

### Canvas Exception（画布缩放特例）

- 节点顶部标题（如 `.canvas-image-node .image-node-heading`）需要根据 `--canvas-zoom` 做视觉尺寸反向补偿，允许基于 `--heading-px` 计算动态字号与行高，不归入普通静态 Scale。

---

### Typesetting（中英文排版开关）

| 场景 | CSS 规则 | 作用 |
| --- | --- | --- |
| 全局默认（`body`） | `text-autospace: normal;` `font-synthesis: none;` `-webkit-font-smoothing: antialiased;` | 中英文/数字自动微间距、禁用伪粗体、暗底浅字更清晰 |
| 短标题 / 弹窗标题 | `text-wrap: balance;` | 避免多行标题末尾落单字 |
| 长正文 / Text 节点 Markdown | `text-wrap: pretty;` `line-break: strict;` `hanging-punctuation: first allow-end last;` `overflow-wrap: break-word;` | 避免孤行与中文标点落行首、引号悬挂对齐、防止长 URL 撑破容器 |
| 单行 UI 控件（菜单/节点名/按钮） | `white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`（`truncate`） | 严格单行省略，避免撑破工具栏高度 |
| 动态与表格数字 | `font-variant-numeric: tabular-nums;`（`tabular-nums`） | 数值刷新不抖动、上下列对齐 |

> 注意：`text-wrap: balance / pretty` 不全局作用于 `*`（避免画布重排开销）；`hanging-punctuation` 与 `text-wrap: balance` 不用于输入框与富文本编辑器，以免干扰光标定位。

### Rules

- **字重仅限 3 档**：
  - `400`（`--font-weight-regular` / `font-normal`）：正文、输入内容、次要说明。
  - `500`（`--font-weight-medium` / `font-medium`）：标签、按钮、控件文字、UI 标题。
  - `600`（`--font-weight-semibold` / `font-semibold`）：仅用于 Markdown 标题与强调（`strong`）。
  - 禁止使用 `575`、`700` 及以上字重，禁止使用 `!important` 强行覆盖字重。
- **行高与字号强绑定**：
  - 所有默认行高对齐 4px 基线网格（`16 / 20 / 24 / 28 / 32`）。
  - 组件中不要手写独立的小数或零散行高；单行紧凑标签/快捷键（如 `kbd`、徽章）如需严格贴合文字高度，仅允许使用 `line-height: 1`（`leading-none`），通过 `height` / `padding` 与 `flex` 控制居中。
- **字距（Tracking）**：
  - 标题（`Title`、`Doc H1/H2`）使用 `var(--tracking-tight)`（`tracking-tight`）；正文与常规控件保持 `normal`。
- **动态数字与 Mono 边界**：
  - 所有 UI 数值与动态数字（画布缩放百分比、视频时间码、任务进度、积分、尺寸读数）继续使用主字体 `Inter`（`--font-ui`）配合 `font-variant-numeric: tabular-nums`（`tabular-nums`），避免数值变化时抖动且保持设计工具的统一观感。
  - `Mono`（`--font-mono-ui`）严格限定在 Markdown 代码片段与快捷键 `<kbd>`，不用于常规 UI 数字。
- **废弃清单（新增代码禁止使用）**：
  - 废弃字号：`9px`、`10px`（收编至 `11px`）、`13px`（按层级收编至 `12px` 或 `14px`）、`15px`。
  - 废弃行高：`13.5px`、`15px`、`17px`、`17.5px`、`26px`、`27px`、`1.25`。
  - 废弃字重：`575`。

---

## Colors & Surfaces

MoMoFlow 暗色界面统一以**暖炭黑 / 暖沙灰**为基底，所有颜色在 [src/index.css](src/index.css) 中按**单向三层架构**流动：

`01 Foundations (--raw-*)` → `02 Theme (--theme-*)` → `03 Semantic Tokens` → 组件与图层

> 组件与业务样式**只能引用 Theme 或 Semantic Tokens，禁止直接引用 `--raw-*` 基础色阶**。

### 01 Foundations（基础原始色阶，禁止组件直接引用）

| 分组 | CSS Token | 作用 |
| --- | --- | --- |
| Warm Neutral | `--raw-neutral-950` (`#090908`)、`900` (`#111110`)、`850` (`#191918`)、`600` (`#7c7b74`)、`400` (`#b5b3ad`)、`50` (`#eeeeec`) | 锁定暖炭黑 / 暖沙灰基调，防止冷灰混入 |
| Warm Sand Alpha | `--raw-sand-5` / `6` / `8` / `14` / `17` / `32`（基于 `rgb(250 250 242 / N%)`） | 暗底半透明填充、细边框、顶边微高光与焦点环 |
| Black Alpha | `--raw-black-30` / `35` / `50` / `65` | 投影与弹窗遮罩 |
| Status & Accent | `--raw-blue-*`、`--raw-indigo-*`、`--raw-green-*`、`--raw-amber-*`、`--raw-red-*`、`--raw-violet-400`、`--raw-teal-400` | 仅由状态色与功能节点着色槽位引用 |

### 02 Theme（可换肤强调层）

| Role | CSS Token | 兼容别名 / Tailwind | Value | 用途 |
| --- | --- | --- | --- | --- |
| Primary | `--theme-primary` | `--primary` / `bg-primary` | `var(--raw-neutral-50)` (`#eeeeec`) | 主操作实心按钮、激活态反白 |
| Primary Foreground | `--theme-primary-foreground` | `--primary-foreground` / `text-primary-foreground` | `var(--raw-neutral-900)` (`#111110`) | 主按钮上的反白文字与图标 |
| Focus / Selection Ring | `--theme-ring` | `--ring` / `ring-ring` | `var(--raw-sand-32)` | 输入框聚焦、键盘焦点环、选中描边 |
| Selection Fill | `--theme-selection-bg` | — | `var(--raw-sand-14)` | 选中项底色 |

### 03 Semantic Tokens（按职责隔离的语义层）

#### Surfaces & Overlay

| Role | CSS Token | Tailwind Class | Value | 用途 |
| --- | --- | --- | --- | --- |
| Canvas | `--canvas-background` | — | `#090908` | 无限画布最底层 |
| Background / Node | `--background` | `bg-background` | `#111110` | 节点卡片底面、基础页面底 |
| Card / Panel | `--card` / `--popover` | `bg-card` / `bg-popover` | `#191918` | 弹窗、侧边栏、实底面板 |
| Overlay (Glass) | `--surface-overlay` | — | `rgb(25 25 24 / 90%)` | 悬浮工具栏、下拉菜单、Tooltip（配毛玻璃） |
| Subtle Fill | `--surface-subtle` | — | `rgb(250 250 242 / 5%)` | 极弱分区底、空态槽位 |
| Muted Fill | `--muted` | `bg-muted` | `rgb(250 250 242 / 8%)` | 次级容器填充、代码底色 |
| Control / Hover | `--accent` | `bg-accent` | `rgb(250 250 242 / 14%)` | 控件浅填充与常规 Hover 态 |
| Strong Hover | `--surface-hover` | — | `rgb(251 251 239 / 17%)` | 强调 Hover / 按下态 |
| Backdrop | `--overlay-backdrop` | — | `rgb(0 0 0 / 50%)` | 弹窗与全屏预览遮罩 |

#### Text, Icon & Stroke

| Scope | Role | CSS Token | 兼容别名 / Tailwind | Value | 用途 |
| --- | --- | --- | --- | --- | --- |
| **Text** | Strong | `--text-strong` | `--foreground` / `text-foreground` | `#eeeeec` | 主文字、标题 |
| **Text** | Sub | `--text-sub` | `--muted-foreground` / `text-muted-foreground` | `#b5b3ad` | 次级文案、辅助说明 |
| **Text** | Soft / Disabled | `--text-soft` / `--text-disabled` | `--foreground-subtle` / `text-foreground-subtle` | `#7c7b74` | 占位符、禁用态、极弱提示 |
| **Text** | Inverse | `--text-inverse` | `--primary-foreground` | `#111110` | 浅色实心按钮上的反白文字 |
| **Icon** | Strong | `--icon-strong` | — | `#eeeeec` | 高亮/激活态图标 |
| **Icon** | Sub (Default) | `--icon-sub` | — | `#b5b3ad` | 默认静态图标 |
| **Icon** | Soft / Disabled | `--icon-soft` / `--icon-disabled` | — | `#7c7b74` | 弱提示或禁用图标 |
| **Icon** | Inverse | `--icon-inverse` | — | `#111110` | 浅色实心按钮上的图标 |
| **Stroke** | Subtle | `--stroke-subtle` | `border-border-subtle` | `rgb(250 250 242 / 8%)` | 卡片内极弱分割线 |
| **Stroke** | Default | `--stroke-default` | `--border` / `border-border` | `rgb(250 250 242 / 14%)` | 面板、节点、输入框常规细边框 |
| **Stroke** | Strong | `--stroke-strong` | `--border-strong` / `border-border-strong` | `rgb(250 250 242 / 32%)` | 聚焦描边、强分割边框 |
| **Stroke** | Highlight | `--stroke-highlight` | — | `rgb(250 250 242 / 6%)` | 暗色浮层顶边 `1px` 微高光 |

#### State Colors（4 状态 × 4 职责位）

每种状态均拆分为 `base`（图标/圆点/主描边）、`text`（暗底彩色文字，保证 ≥ 4.5:1 对比度）、`bg`（徽章/Toast/提示条浅底）、`border`（状态提示框细描边）：

| State | `base`（兼容别名） | `text` | `bg` | `border` | 用途 |
| --- | --- | --- | --- | --- | --- |
| Info | `--state-info-base` (`#7eb6f6`) | `--state-info-text` (`#99c7fa`) | `--state-info-bg` (`12%`) | `--state-info-border` (`28%`) | 信息提示、运行中、进度状态 |
| Success | `--state-success-base` / `--success` (`#7bcfa0`) | `--state-success-text` (`#95dbb3`) | `--state-success-bg` (`12%`) | `--state-success-border` (`28%`) | 连接成功、生成完成、导出成功 |
| Warning | `--state-warning-base` / `--warning` (`#e1bc7c`) | `--state-warning-text` (`#ebd09e`) | `--state-warning-bg` (`12%`) | `--state-warning-border` (`28%`) | 排队提醒、非致命警告 |
| Error | `--state-error-base` / `--destructive` (`#f19797`) | `--state-error-text` (`#f6b0b0`) | `--state-error-bg` (`12%`) | `--state-error-border` (`28%`) | 错误提示、危险操作、API 失败 |

#### Tinted Node Surfaces（功能节点着色槽位）

用于需要在暗色画布上与普通中性灰媒体节点区分开来的功能型节点（如批量节点、导出节点等）。选中态遵循「底面微提亮 + 同色系描边环加粗提亮 + 内部控件联动」原则，避免彩色底面配灰白选中框的割裂感：

| Family | 底面 (`-bg` / `-bg-selected`) | 常态边框 (`-border`) | 悬停/选中边框 (`-border-strong`) | 内部控件与主按钮 (`-divider` / `-control-*` / `-button-*`) |
| --- | --- | --- | --- | --- |
| Indigo（批量节点） | `--surface-tint-indigo-bg` (`#232d4d`) / `-bg-selected` (`#29355a`) | `--surface-tint-indigo-border` (`#425690`) | `--surface-tint-indigo-border-strong` (`#5c78cc`) | `-divider` / `-control-*` / `-row-hover` / `-row-border` / `-button-*` |
| Blue | `--surface-tint-blue-bg` | `--surface-tint-blue-border` | `--surface-tint-blue-border-strong` | `--surface-tint-blue-accent` |
| Teal | `--surface-tint-teal-bg` | `--surface-tint-teal-border` | `--surface-tint-teal-border-strong` | `--surface-tint-teal-accent` |
| Violet | `--surface-tint-violet-bg` | `--surface-tint-violet-border` | `--surface-tint-violet-border-strong` | `--surface-tint-violet-accent` |
| Amber | `--surface-tint-amber-bg` | `--surface-tint-amber-border` | `--surface-tint-amber-border-strong` | `--surface-tint-amber-accent` |

Batch 空态使用 24px 列表循环箭头图标、40px 无描边 `--accent` 底座与 `--icon-sub` 前景，空态主体使用 `plus-lighter` 混合。上传按钮使用 `--surface-overlay` 底色，悬停切换 `--surface-tint-indigo-action-bg`（`#3D70FF52`）与 90% 不透明度。下游批量引用和运行按钮使用 SquareStack 图标及 `--surface-tint-indigo-foreground`（`#9EB1FF`）；运行按钮底色为 `--surface-tint-indigo-action-bg`，悬停 90% 不透明度。

### 04 Effects（Elevation, Glass & Interaction Rings）

Batch 输出连线使用 `--connector-batch`（`#577EFD78`，约 47% 不透明度）；选中连线或任一端节点、键盘聚焦以及拖线预览使用 `--connector-batch-selected`（`#3E63DD`）。拖线与选中实线同色，线宽和虚线动效沿用共享连线规则。

浮层与卡片优先用 `1px` 描边环 + 顶边微高光 + 投影组合表达层次，统一收口以下 Token：

| Role | CSS Token | Value / Composition | 用途 |
| --- | --- | --- | --- |
| Blur Small | `--blur-sm` | `8px` | 轻量遮罩、小型悬浮徽章 |
| Blur Default | `--blur-md` | `16px` | 悬浮工具栏、下拉菜单、Tooltip（主力） |
| Blur Large | `--blur-lg` | `24px` | 顶部栏、导航栏、大型侧边浮层 |
| Overlay Shadow | `--shadow-overlay` | `0 4px 6px -1px #00000059, 0 2px 4px -2px #0000004d` | 下拉菜单、悬浮面板投影 |
| Modal Shadow | `--shadow-modal` | `0 16px 36px -8px var(--raw-black-65), 0 6px 14px -4px var(--raw-black-50)` | 大弹窗、Toast、全屏浮层投影 |
| Elevation Card | `--elevation-card` | `0 0 0 1px var(--stroke-default)` | 静态卡片与节点描边环 |
| Elevation Control | `--elevation-control` | `1px ring + 轻投影` | 输入框、次级按钮 |
| Elevation Dropdown | `--elevation-dropdown` | `1px ring + 顶边微高光 + --shadow-overlay` | 下拉菜单、悬浮工具栏、Tooltip |
| Elevation Modal | `--elevation-modal` | `1px ring + 顶边微高光 + --shadow-modal` | 弹窗、命令面板、Toast |
| Effect Focus | `--effect-focus` | `0 0 0 1px var(--theme-ring)` | 键盘焦点环 |
| Effect Selected | `--effect-selected` | `0 0 0 1.5px var(--theme-ring)` | 选中项 / 选中节点高亮环 |

### Content Palette（内容标记域，独立于 UI Chrome）

- 扩图编辑区用 `--outpaint-grip` 绘制手柄与外框，`--outpaint-fill` 和 `--outpaint-pattern` 绘制扩展区域的深绿底与交错加号。
- 节点颜色标签（[src/nodes/colorTags.ts](src/nodes/colorTags.ts)）与分组颜色（[src/nodes/CanvasGroupNode.tsx](src/nodes/CanvasGroupNode.tsx)）属于用户数据标记色，不混入 UI 系统色板。

### Rules

- **单向分层引用**：新增样式只能使用 `02 Theme`、`03 Semantic Tokens` 或 `04 Effects`，严禁直接引用 `--raw-*` 基础色阶或手写裸色值（如 `#fafaf223`、`#191918e6`、`emerald-500/10`）。
- **前景与背景成对使用**：`bg-primary` 必须配 `text-primary-foreground`（`--text-inverse`），禁止写死 `#fff` 或 `#000`。
- **对比度与状态无障碍（WCAG 2.2 AA）**：正文与状态文字在对应底面上对比度 ≥ `4.5:1`，图标与交互边框 ≥ `3:1`；状态绝不能仅靠颜色区分，必须同时提供图标或文案；状态图标用 `--state-*-base`，状态文字用 `--state-*-text`，浅底用 `--state-*-bg`。
- **功能节点着色约束**：需要打破灰色的功能型节点（如批量、导出）优先从 `Tinted Node Surfaces` 选取成套的 `-bg / -border / -border-strong / -accent`，禁止逐处手写高饱和裸色底面。
- **统一暖炭黑色温**：新组件不再引入纯冷灰（如 `#262626`、`#303030`、`#383838`、`#666`、`#858585`、`#e4e4e4`）与重复的组件私有颜色前缀变量。
- **模糊与阴影收口**：毛玻璃仅允许 `8px / 16px / 24px` 三档，废弃 `10.8px`、`18px`、`20px`、`40px`；浮层统一使用 `--elevation-*` / `--shadow-overlay` / `--shadow-modal`，禁止手写散装 `shadow-2xl` 或硬编码 `inset 0 1px 0`。

---

## Radius & Control Sizes

圆角与控件高度统一对齐 **4px 栅格**，定义在 [src/index.css](src/index.css)。

### Radius

| Role | CSS Token | Tailwind Class | Value | 用途 |
| --- | --- | --- | --- | --- |
| XS | `--radius-xs` | `rounded-xs` | `4px` | 行内 `code`、`<kbd>`、极小徽章与微缩图 |
| SM | `--radius-sm` | `rounded-sm` | `8px` | 表单输入框、常规按钮、下拉菜单行 |
| MD | `--radius-md` | `rounded-md` | `12px` | 画布工具栏内按钮、节点内子控件、嵌套卡片 |
| LG | `--radius-lg` | `rounded-lg` | `16px` | 悬浮工具栏、下拉面板、节点卡片、Toast |
| XL | `--radius-xl` | `rounded-xl` | `24px` | 大弹窗、预览大卡 |
| Full | `--radius-full` | `rounded-full` | `9999px` | 圆形图标钮、药丸开关、徽章、滚动条 |

### Control Sizes

| Role | CSS Token | Value | 用途 |
| --- | --- | --- | --- |
| XS | `--control-xs` | `24px` | 行内微图标钮、清除/折叠小操作 |
| SM | `--control-sm` | `28px` | 紧凑按钮、Toast 按钮、弹窗关闭钮 |
| MD | `--control-md` | `32px` | 画布工具栏按钮、小型按钮、紧凑菜单项（画布主力） |
| LG | `--control-lg` | `36px` | 表单输入框、默认按钮、生成主按钮（表单主力） |
| XL | `--control-xl` | `40px` | 左侧 Dock 工具按钮、全屏关闭钮、大号按钮 |

### Rules

- **同心圆角原则**：嵌套容器满足 `外层圆角 = 内层圆角 + 内边距`（如悬浮工具栏 `16px` = 内部按钮 `12px` + `4px` padding）。
- **容器高度由内容撑开**：外层工具栏、弹窗头部与列表行由「内部控件高度 + padding」自然撑开，不再手写 `34.5px`、`42px`、`45px`、`51px` 等固定高度。
- **保留极小特例**：滑块轨道 `2px`、画布缩放标题 `calc(4 * var(--heading-px))`。
- **废弃清单（新增代码禁止使用）**：
  - 废弃圆角：`3px`、`5px`、`6px`、`7px`、`10px`、`14px`、`20px`（以及混用的 `50%` / `999px`，统一用 `var(--radius-full)`）。
  - 废弃高度：`22px`、`30px`、`34.5px`、`38px`、`42px`、`45px`、`46px`、`51px`、`53px`。

---

## Optical Alignment

按钮与图标按实际笔画边缘和视觉重心对齐，默认自动补偿定义在 [src/components/ui/button.tsx](src/components/ui/button.tsx)。

### Optical Padding（图文按钮）

图标自带内留白，单侧有图标时对该侧减 `2px` 或对文字侧加 `2px`：

| 场景 | 做法 |
| --- | --- |
| 左侧图标 + 文字 | `padding-inline: 12px 14px;` 或 `has-[>svg:first-child:not(:last-child)]:pl-3.5` |
| 文字 + 右侧图标 | `padding-inline: 18px 16px;` 或 `has-[>svg:last-child:not(:first-child)]:pr-3.5` |
| 固定宽图文按钮 | 文字侧补 `padding-inline: 0 2px;` |

### Optical Centring（纯图标按钮）

不对称图标按视觉重心反向 `translate` 微调：

| 图标 | 微调 |
| --- | --- |
| `Play ▶` | `14px`: `translateX(0.75px)` / `16px`: `translateX(1px)` / `32px`: `translateX(2px)` |
| `SquarePen` | `translate(0.5px, -0.5px)` |
| `Delete` | `translateY(-0.25px)` |

### Rules

- 通用按钮用 CSS `:has()` 或 props 自动补偿，不逐处手写；用 `:not(:last-child)` / `:not(:first-child)` 排除纯图标按钮。
- 需保持文字左对齐（如原位编辑标题）时，优先缩减图标侧 `2px`。
- 亚像素（`0.25px` / `0.5px`）在 HiDPI 屏有效，1x 屏易发虚，按尺寸取舍。

---

## Scrollbars & Scroll Fade

所有可滚动列表、菜单、面板与节点内容区统一复用 [ScrollArea](src/components/ui/scroll-area.tsx) 与 [scroll-area.css](src/components/ui/scroll-area.css) 的覆盖层滚动条与滚动渐隐体系。滚动条在不触碰时保持安静，仅在交互时增强存在感；滚动边缘通过渐隐柔化截断边界。

### Scrollbar Tokens

参考 Fluid Functionalism Scrollbars 体系，基于暖白基色 `--scrollbar-thumb-rgb: 238 238 236`，滑块圆角统一为 `var(--radius-full)`：

| State / Role | CSS Token | Value | 行为说明 |
| --- | --- | --- | --- |
| Rest（静默可见） | `--scrollbar-thumb-size` / `--scrollbar-thumb-rest` | `4px` / `rgb(238 238 236 / 8%)` | 默认窄而低对比度；无交互时自动隐藏（`opacity: 0`），悬停容器、点击或滚动时淡入（`160ms` 淡入 / 延迟 `160ms` 后 `120ms` 淡出，让滑块先缩回再淡出） |
| Hover（悬停滑块） | `--scrollbar-thumb-hover-size` / `--scrollbar-thumb-hover` | `6px` / `rgb(238 238 236 / 12%)` | 悬停轨道时变宽、变深，光标切换为 `grab` |
| Active（拖拽中） | `--scrollbar-thumb-active-size` / `--scrollbar-thumb-active` | `6px` / `rgb(238 238 236 / 16%)` | 按下拖动时保持 `6px` 并进一步加深对比度，全局锁定 `grabbing` |
| Track Hit Area | `--scrollbar-track-size` | `14px` | 覆盖层轨道贴齐容器边缘的交互热区宽度，不占用内容布局宽度 |
| Edge Inset | `--scrollbar-thumb-edge-inset` | `4px` | 滑块相对容器外缘内缩 `4px`（对齐 4px 栅格），轨道热区保持贴边 |
| Track Padding | `--scrollbar-track-padding` | `8px` | 轨道首尾统一安全内缩，充分避让容器圆角 |

### Scroll Fade Tokens

通过 `.fluid-scroll-fade`（基于 CSS `mask-image` 与 `animation-timeline: scroll(self)`）在滚动视口边缘生成动态渐隐：滚离顶端时上缘渐隐，未滚到底端时下缘渐隐，抵达尽头或无溢出时自动收起。

| Scene | Class / CSS Token | Value | 用途 |
| --- | --- | --- | --- |
| 常规长内容区 / 面板 | `.fluid-scroll-fade` / `--scroll-fade-size` | `48px` | 弹窗正文、侧边面板、长文本输出等默认渐隐范围 |
| 长列表 / 下拉菜单 | `.fluid-scroll-fade` / `--scroll-fade-size` | `24px` | 节点添加菜单、模型列表、项目列表、右键菜单等紧凑列表 |

### Rules

- **统一 Token，禁止私造滚动条**：所有需要滚动条的长列表、下拉菜单、侧边面板与弹窗必须使用同一套 `ScrollArea` 与上述 Token；禁止在组件 CSS 中手写独立的 `::-webkit-scrollbar` 尺寸、颜色或私有间距变量。
- **有滚动条必有滚动渐隐**：只要列表或菜单存在可滚动区域（出现滚动条），就必须在滚动视口（`viewportClassName`）上启用 `.fluid-scroll-fade`，禁止内容在容器上下边界生硬裁切。
- **统一容器间距，禁止裁切滚动条**：
  - 滚动条在所有容器中遵循同一套 `--scrollbar-thumb-edge-inset`（`4px`）与 `--scrollbar-track-padding`（`8px`），不得贴死边框或伸入圆角导致滑块两端被截断。
  - 滚动视口内容区需按轨道热区预留一致的避让内边距（右侧留白对齐 `16px`，相对 `6px` 悬停滑块 + `4px` 边缘内缩保留 `6px` 呼吸间隙），避免滑块压住文字、勾选态或快捷键。
  - `.fluid-scroll-fade` 的 `mask-image` 仅作用于内部滚动视口（`.shared-scroll-viewport`），绝不施加在包含覆盖层滚动条的外层容器上，确保滑块本身不被渐隐淡化或被外层 `overflow` 裁切。
- **触屏与减少动态效果**：粗指针触屏设备回退原生惯性滚动；开启 `prefers-reduced-motion: reduce` 时取消滚动条显隐与宽度过渡动画。
