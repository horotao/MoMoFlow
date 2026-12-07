export const addNodeEntries = [
  { type: 'image', label: '图片', description: '生成和编辑图片', key: 'I' },
  { type: 'text', label: '文本', description: '生成文本与 Markdown', key: 'T' },
  { type: 'video', label: '视频', description: '生成和编辑视频', key: 'V' },
  { type: 'audio', label: '音频', description: '生成和编辑音频', key: 'A' },
  { type: 'blur', label: '模糊', description: '整图或画笔局部模糊，支持高斯、移轴和散景等效果', key: '' },
  { type: 'color-grade', label: '色彩校正', description: '调整色温、明暗、饱和度和色相，实时查看色彩示波器', key: '' },
  { type: 'color-tint', label: '颜色着色', description: '选择颜色、强度和混合模式，为图片着色', key: '' },
  { type: 'shader-effect', label: '着色器效果', description: '为图片添加色差、故障、边缘检测、老式电视、水波纹、万花筒、辉光或像素化效果', key: '' },
  { type: 'image-filter', label: '图像滤镜', description: '为图片应用灰度、双色调、局部留色、半调网点等 16 种滤镜', key: '' },
  { type: 'overlay-image', label: '覆盖图片', description: '将第二张图片叠加到底图上，调整位置、尺寸、旋转、不透明度和混合模式', key: '' },
  { type: 'split-text', label: '分离文本', description: '按分隔符、段落、列表项、行数或字符数拆分文本', key: '' },
  { type: 'concat-text', label: '拼接文本', description: '按输入顺序拼接多个文本，可设置分隔符、前后缀和标题', key: '' },
  { type: 'batch', label: '批量', description: '批量处理图片、文本、视频或音频', key: '' },
  { type: 'router', label: '路由', description: '向下游转接输入', key: '' },
  { type: 'export', label: '导出', description: '批量重命名并下载图片', key: '' },
] as const;

export type AddNodeType = typeof addNodeEntries[number]['type'];
