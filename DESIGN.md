---
title: "MoMoFlow Design System"
description: "MoMoFlow 的视觉方向与核心基础规范。具体 Token 数值以 src/index.css 为准，本文档仅约定风格基调、语义层级与复用边界。"
documentation: "design/index.html"
markdown: "DESIGN.md"
---

## Design Principles

- **内容优先，界面克制**：暗色工作台以暖炭黑与暖沙灰为基底，UI Chrome 保持低干扰，让用户的图片、视频和节点内容成为视觉焦点。
- **轻层次，少装饰**：优先用 `1px` 细描边、半透明毛玻璃和明度微差建立空间层次，避免重阴影和高饱和装饰色。
- **语义优先，复用原语**：颜色、排版、圆角和控件尺寸均以 [src/index.css](src/index.css) 中的语义 Token 为唯一事实来源；基础交互优先复用现有共享组件，组件内部细节留给具体场景灵活发挥。

---

## Colors & Surfaces

颜色按 `Foundations (--raw-*)` → `Theme (--theme-*)` → `Semantic Tokens` 单向分层。**组件样式只引用 Theme 或 Semantic Token，不直接引用 `--raw-*`，也不引入冷灰或散装裸色值。**

### Semantic Overview

| 类别 | 核心 Token（含常用 Tailwind 别名） | 使用原则 |
| --- | --- | --- |
| 主题强调 | `--primary` / `--primary-foreground`、`--ring`、`--theme-selection-bg` | 实心主操作使用 `bg-primary` 并成对搭配 `text-primary-foreground`，避免写死纯白/纯黑 |
| 表面层级 | `--canvas-background` → `--background` → `--card` / `--popover` → `--surface-overlay` | 从画布底面、节点底面、实底面板到毛玻璃浮层逐级抬升 |
| 填充与交互 | `--surface-subtle`、`--muted`、`--accent`、`--surface-hover`、`--overlay-backdrop` | 浅层分区、次级容器、悬停态与遮罩 |
| 文字与图标 | `--text-strong / sub / soft / inverse`、`--icon-strong / sub / soft / inverse` | 兼容 `text-foreground`、`text-muted-foreground`、`text-foreground-subtle` |
| 描边 | `--stroke-subtle / default / strong / highlight` | 兼容 `border-border-subtle`、`border-border`、`border-border-strong` |
| 状态色 | `--state-{info,success,warning,error}-{base,text,bg,border}` | 状态不单靠颜色区分，须配合图标或文案，并保持暗底清晰对比度 |
| 浮层效果 | `--blur-sm / md / lg`、`--elevation-{card,control,dropdown,modal}`、`--effect-{focus,selected}` | 浮层与卡片优先复用现成模糊与层次 Token，避免手写散装阴影 |

### Tinted Node Surfaces

需要与普通中性灰媒体节点区分的功能型节点（如批量、导出类节点），优先成套选用 [src/index.css](src/index.css) 中预置的 `--surface-tint-{indigo,blue,teal,violet,amber}-*` 槽位，保持底面、边框与选中态同色系联动。

---

## Typography

项目统一使用两套字体族（定义在 [src/index.css](src/index.css)），不在组件中另起散装字体栈：

- **UI / 正文**：`--font-ui`（`font-sans`，Inter + 中文字体回退）
- **代码 / 快捷键**：`--font-mono-ui`（`font-mono`），仅用于代码片段与 `<kbd>`

### Scale

| Role | Tailwind / Token | Size / Line (px) | 典型用途 |
| --- | --- | --- | --- |
| Title | `text-base font-medium tracking-tight` | `16 / 24` | 弹窗标题、面板主标题 |
| Body（默认） | `text-sm` | `14 / 20` | 正文、菜单项、输入框 |
| Caption | `text-xs` | `12 / 16` | 小按钮、表单标签、Tooltip、状态提示 |
| Micro | `text-micro font-medium` | `11 / 16` | 徽章、快捷键、计数器、分组小标题 |
| Document | `--type-doc-{h1,h2,body}-*` | `24 / 18 / 14` | 仅用于节点内 Markdown 富文本阅读 |

### Guidelines

- **字重克制**：UI 主要使用 `400`（正文）与 `500`（标签、按钮、标题）；`600` 仅用于富文本标题与强调，避免过粗字重。
- **数字与截断**：动态数值与表格数字使用主字体配合 `tabular-nums` 防止抖动；单行控件与菜单项使用 `truncate` 防止撑破布局。
- **标题与长文**：短标题可按需使用 `text-wrap: balance`，长文阅读区注意自然换行与断词；输入与编辑区避免干扰光标的排版修饰。

---

## Radius & Control Sizes

圆角与控件尺寸对齐 **4px 栅格**（定义在 [src/index.css](src/index.css)）：

- **圆角**：`--radius-xs`（`4px`）/ `sm`（`8px`）/ `md`（`12px`）/ `lg`（`16px`）/ `xl`（`24px`）/ `full`（`9999px`）。
- **控件高度**：`--control-xs`（`24px`）/ `sm`（`28px`）/ `md`（`32px`，画布工具主力）/ `lg`（`36px`，表单主力）/ `xl`（`40px`）。
- **结构原则**：嵌套容器尽量遵循**同心圆角**（外圆角 ≈ 内圆角 + 内边距）；外层容器高度优先由内部控件与 padding 自然撑开。

---

## Shared Primitives

- **按钮与视觉对齐**：常规按钮复用 [Button](src/components/ui/button.tsx)（已内置图文光学留白）；自定义图文或图标按钮时留意视觉重心对齐，按实际效果微调即可。
- **滚动与渐隐**：可滚动列表、下拉菜单与面板复用 [ScrollArea](src/components/ui/scroll-area.tsx) 配合 `.fluid-scroll-fade`，保持静默覆盖层滚动条与柔和边缘渐隐，不私造独立滚动条样式；同时尊重 `prefers-reduced-motion`。
