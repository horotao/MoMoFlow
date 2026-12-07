# Action Node

[Action Tokens](./actionTokens.css) 是动作节点的共享视觉入口。修改 `--action-*` 会同时影响模糊、色彩校正、颜色着色、着色器效果、图像滤镜、覆盖图片、分离文本和拼接文本。只调整一个节点时，可以在对应的节点样式中覆盖变量。

| 要修改的内容 | 文件 |
| --- | --- |
| 卡片颜色、描边、圆角、毛玻璃、检查器尺寸、滑块和动效 | [actionTokens.css](./actionTokens.css) |
| 卡片尺寸、预览比例、端口落点、结果间距 | [shared/geometry.ts](./shared/geometry.ts) |
| 卡片和参数面板 | [ActionCard.tsx](./shared/ActionCard.tsx)、 [ImageActionNode.tsx](./shared/ImageActionNode.tsx)、[ImageActionInspector.tsx](./shared/ImageActionInspector.tsx)、[action.css](./shared/action.css) |
| 输入行、图标和磁吸端口 | [ActionInput.tsx](./shared/ActionInput.tsx) |
| 放大、退出、平移和缩放 | [focus.ts](./shared/focus.ts)、[navigation.ts](./shared/navigation.ts) |
| 发送、结果连线和历史 | [sendMotion.ts](./shared/sendMotion.ts)、[result.ts](./shared/result.ts) |
| 模糊参数、画笔、蒙版和滤镜 | [blur](./blur/README.md) |
| 调色参数、WebGL 算法和示波器 | [colorGrade](./colorGrade/README.md) |
| 着色参数和逐像素混合 | [colorTint](./colorTint/README.md) |
| 图像滤镜参数、像素计算和半调网点 | [imageFilter](./imageFilter/) |
| 双图合成、混合模式、预览选框和变换 | [overlayImage](./overlayImage/) |
| 着色器参数和八种效果 | [shaderEffect](./shaderEffect/README.md) |

## 按模块调整外观和动效

在 [actionTokens.css](./actionTokens.css) 搜索下表中的变量前缀。卡片、检查器、菜单和结果浮层分别挂载，局部覆盖时请放在对应元素上。

| 模块 | 常用变量 |
| --- | --- |
| 标题、卡片、选中描边 | `--action-title-*`、`--action-card-*`、`--action-selection-width` |
| 输入端口、输入行和缩略图 | `--action-port-*`、`--action-input-*`、`--action-thumb*` |
| 预览空态和双击提示 | `--action-empty-*`、`--action-hint-*`、`--action-expand`、`--action-text-*` |
| 文本预览、分界线和片段排版 | `--action-text-preview-*`、`--action-text-boundary*`、`--action-text-close-gap`、`--action-part-*` |
| 文本结果标题、内边距和滚动渐隐 | 结果节点上的 `--action-text-result-*` |
| 放大、背景淡化和关闭按钮 | `--action-focus-*`、`--action-close-*` |
| 运行按钮、进度和结果 | `--action-run-*`、`--action-button-*`、`--action-spin-*`、`--action-progress-*`、`--action-result-*`、`--action-refresh-*` |
| 检查器、说明和重置按钮 | `--action-panel-*`、`--action-info-*`、`--action-reset-*` |
| 标签、文本、滑块、数值、颜色和开关 | `--action-string-*`、`--action-label-*`、`--action-range-*`、`--action-knob*`、`--action-value-*`、`--action-color-width`、`--action-toggle-*` |
| Blur 画笔圆环 | `--action-brush-*` |
| 图片编辑选框、缩放点、旋转手柄和连接线 | `--action-transform-*` |
| Color Grade 示波器、工具栏、拖拽手柄和绘图配色 | `--action-scope-*` |

- `--action-quick` 是多个短过渡的共同默认时长。只调运行按钮悬停时，改 `--action-run-ring-duration` 和 `--action-run-ring-ease`。开关位移默认随轨道宽度、滑块宽度和内边距计算。
- CSS 时长带单位。供脚本读取的 `-ms` 变量填写毫秒数字。刷新动画最暗时刻在同文件的 `@keyframes action-refresh-empty` 中调整，默认 55%。CSS 关键帧百分比需要直接填写。
- 示波器布局和绘图在显示时读取变量。修改后可关闭再打开示波器，或刷新页面。绘图颜色、工具栏和画笔只影响界面，图像处理参数仍由各动作管理。
- 卡片尺寸与端口落点需要在 DOM 创建前计算，继续由 [geometry.ts](./shared/geometry.ts) 生成共用变量。
- 图片编辑手柄的点击区域 `--action-transform-hit-size` 和旋转偏移 `--action-transform-rotation-offset` 使用 px。修改后重新进入编辑，手柄靠近边缘时会按新尺寸判断是否移到框内。
- 数值输入框随数字长度调整宽度，背景始终透明。用 `--action-value-focus-*` 调整焦点框的线宽、颜色、圆角和水平、垂直留白。

拼接和分离文本的预览在缩小到 40% 以下时隐藏，放大至 50% 时恢复，中间区间保持先前状态。

可在开发服务器打开 [/tests/text-actions.html](../../../tests/text-actions.html) 复验排序、预览、参数布局和运行期间改名。

## 参数布局

所有动作节点共用 [actionTokens.css](./actionTokens.css) 中的布局变量。新增动作时，首行按控件类型自动对齐，无需按节点名称覆盖间距。

- `--action-first-label-center` 控制从「参数」标题底部到首行标签中心的距离，默认 30 px。
- 下拉和颜色使用 `--action-single-row-height`，默认 52 px。滑块行高为 45 px，顶部标签高 20 px。
- 所有动作节点的开关行高由 `--action-compact-toggle-height` 控制，默认 28 px。与文本框或滑块之间额外留出 `--action-compact-toggle-gap`，默认 6 px。
- 首行留白等于目标中心距离减去标签所在区域高度的一半。默认下拉和颜色留白 4 px，开关留白 16 px，滑块留白 20 px。
- 面板左右及底部留白使用 `--action-panel-padding`（12 px），行内控件间距使用 `--action-control-gap`（8 px）。

## 下拉菜单与展开收起

在 [actionTokens.css](./actionTokens.css) 的下拉菜单分组统一调整。下拉菜单通过 Portal 渲染，共享变量同时作用于检查器和浮层。

| 调整内容 | 变量 | 默认值 |
| --- | --- | --- |
| 下拉入口的文字、间距和箭头 | `--action-select-*` | 高 40 px，字号 12 px，箭头 10 px |
| 浮层底色、描边、圆角、模糊和阴影 | `--action-menu-bg`、`-border`、`-radius`、`-glass`、`-shadow` | 圆角 12 px，模糊 16 px |
| 选项及选中对勾 | `--action-menu-item-*`、`--action-menu-check-*` | 行高至少 40 px，悬停即时高亮，对勾 16 px |
| 菜单与入口、视口边缘的距离 | `--action-menu-offset`、`--action-menu-edge-gap` | 4 px、10 px，每次打开时读取，填写 px 值 |
| 菜单入场和退场 | `--action-menu-enter-duration`、`--action-menu-exit-duration` | 150 ms、80 ms |
| 菜单缩放中心、收起时的缩放和透明度 | `--action-menu-origin`、`--action-menu-closed-scale`、`--action-menu-closed-opacity` | 中心、0.97、0 |
| 参数面板展开和收起 | `--action-disclosure-duration` | 双向 250 ms |

修改 `--action-controls-ease` 可同时调整面板和菜单的缓动曲线。只调菜单时，修改 `--action-menu-ease`。系统开启减少动态效果时，两处均跳过动画。

## 分离文本

[分离规则和参数](./splitText/settings.ts) 同时用于预览和运行。分隔符按字面匹配，支持 `\n`、`\r`、`\t` 和 `\\` 转义。源文本与解码后的分隔符统一换行格式，LF、CR 和 CRLF 均可匹配换行。留空时保留整段。段落按空行分隔，列表按行首标记分隔，行数按固定行数分组。按字符数分离时，每个 Unicode 字素簇计为一个字符，组合 Emoji、国旗和带组合音标的字母会完整保留。分离结果详情使用相同的计数规则。先按需清理首尾空白、过滤空片段，再取最大分离数量以内的片段。

预览以两倍尺寸排版，缩放到节点内，显示总数、序号和独立片段。双击进入交互预览，可滚动、选取文字。参数复用动作检查器，两种文本动作共用输入框、开关与行距。

[结果节点](./shared/textResults.ts) 使用 Text 的纯文本形态，直接编辑正文并向下游输出，不参与模型生成。专用连线 `split-result → split-origin` 的 `data.partIndex` 记录从 0 开始的序号。再次运行按序号更新并保留历史，非空片段缺少连线时新建对应节点，多余的旧节点保留。关闭「跳过空片段」时，空片段保留预览序号。全部片段为空字符串时仍可查看预览，运行按钮禁用。若该序号没有结果，画布跳过建节点和连线，不留空位。若已有结果，则保留原文、历史和连线，下游仍能读取原文。开启时先过滤空片段，再按剩余顺序分配序号。

分离结果默认在动作右侧 256 px 处排成一列，卡片间留 64 px，整列与动作垂直居中。重新运行时，自动排列的列按片段序号补位，计入仍保留的旧结果后整体居中。结果记录自动排列时相对动作的纵向偏移，便于区分手动移动和删除造成的空位。打开旧画布时，仅自动修正仍符合旧版紧贴布局的整列。已手动调整、锁定或编组的结果保留位置。

## 拼接文本

[拼接规则和参数](./concatText/settings.ts) 同时用于预览和运行。左侧文本端口可连接多个来源，默认按接入顺序排列。无需选中节点即可拖动整行排序，移动超过 5 个屏幕像素后开始拖动，松手时更新正文，顺序保存在输入连线的 `data.concatIndex` 中。普通文本和已编辑的结果为空或只有空白时暂时隐藏，保留连线和位置。上游没有提供片段时，关闭「跳过空片段」也不会多插入分隔符。

同名输入悬停时显示来源正文摘要。聚焦可排序的输入行后，按空格开始，按上下方向键调整顺序，再按空格确认或 Esc 取消。排序期间不会移动选中的画布节点。

默认以换行拼接，空分隔符直接相连。分隔符、前缀和后缀支持与分离文本相同的转义。可去除每段首尾空白，在每段前另起一行显示来源名称，并选择给整体或每段加前后缀。绿色分界线只用于预览。双击可滚动和选取正文。运行后生成一个可编辑的文本结果，再次运行更新同一节点并保留历史。

## 保留的差异

- 画笔圆环由 [brush.css](./blur/brush.css) 应用样式，示波器由 [scope.css](./colorGrade/scope.css) 和 [scopes.ts](./colorGrade/scopes.ts) 使用同一份变量。
- 图片动作保存的节点类型为 `blur`、`color-grade`、`color-tint`、`shader-effect`、`image-filter` 和 `overlay-image`。六者沿用 `blur-result`、`blur-origin` 端口标识，以便旧画布恢复来源连线并继续追加结果。
