# Action Node

[Action Tokens](./actionTokens.css) 是动作节点的共享视觉入口。修改 `--action-*` 会同时影响模糊、色彩校正、颜色着色和着色器效果。只调整一个节点时，可以在对应的节点样式中覆盖变量。

| 要修改的内容 | 文件 |
| --- | --- |
| 卡片颜色、描边、圆角、毛玻璃、检查器尺寸、滑块和动效 | [actionTokens.css](./actionTokens.css) |
| 卡片尺寸、预览比例、端口落点 | [shared/geometry.ts](./shared/geometry.ts) |
| 卡片和参数面板 | [ImageActionNode.tsx](./shared/ImageActionNode.tsx)、[ImageActionInspector.tsx](./shared/ImageActionInspector.tsx)、[action.css](./shared/action.css) |
| 放大、退出、平移和缩放 | [focus.ts](./shared/focus.ts)、[navigation.ts](./shared/navigation.ts) |
| 发送、结果连线和历史 | [sendMotion.ts](./shared/sendMotion.ts)、[result.ts](./shared/result.ts) |
| 模糊参数、画笔、蒙版和滤镜 | [blur](./blur/README.md) |
| 调色参数、WebGL 算法和示波器 | [colorGrade](./colorGrade/README.md) |
| 着色参数和逐像素混合 | [colorTint](./colorTint/README.md) |
| 着色器参数和八种效果 | [shaderEffect](./shaderEffect/README.md) |

## 保留的差异

- 参数区顶部留白由 `--action-controls-top` 控制。Blur 为 4 px，色彩校正、颜色着色和着色器效果为 12 px。
- 画笔圆环在 [brush.css](./blur/brush.css) 中维护，示波器在 [scope.css](./colorGrade/scope.css) 中维护。
- 画布保存的节点类型为 `blur`、`color-grade`、`color-tint` 和 `shader-effect`。四者沿用 `blur-result`、`blur-origin` 端口标识，以便旧画布恢复来源连线并继续追加结果。
