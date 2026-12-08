// Positions are canvas coordinates. A step can revisit an existing node.
export type LessonNode = {
  name: string; x: number; y: number; height: number;
  kind: 'asset' | 'text' | 'image'; inputs?: number[]; prompt?: string; output: string;
  duration?: number; estimate?: number;
};
export type Step = { title: string; body: string; node: number; run?: boolean };
export type Lesson = {
  id: string; title: string; description: string; cover: string; goals: string[]; summary: string;
  nodes: LessonNode[]; steps: Step[];
};
const asset = (name: string, output: string, x: number, y: number, height: number): LessonNode =>
  ({ name, output, x, y, height, kind: 'asset' });
export { photo } from '../../nodes/lessonImages.ts';

const analysis = `摄影方向

低机位仰拍，人物轮廓从开阔的天空中分离出来。画面采用竖幅构图，头顶留白，衣服延伸至画面边缘。

光线与色彩

低角度夕阳从侧后方照亮发丝和衣服边缘。暖橙色与冷蓝色天空形成对比。阴影深而清晰，保留皮肤和织物的细节。

质感与动态

风吹起的头发带来自然的动势。主体清晰，背景简洁，整体像一张在自然光下抓拍的时装照片。`;
const legacyCity = '从河岸望向纽约天际线，钢桥横跨前景。傍晚的金色阳光照亮远处的高楼，水面映出暖色倒影。写实城市摄影，方形构图。';
const legacyStyle = '保留参考图中的人物身份和服装。采用竖幅低机位仰拍，人物身后留出大面积天空。夕阳从侧后方勾勒发丝和肩部，暖橙色高光与冷色阴影形成鲜明对比。让风吹动头发，保持皮肤与织物的真实纹理，呈现自然抓拍的时装摄影质感。';
const city = legacyCity.replace('，方形构图', '');
const style = legacyStyle.replace('竖幅低机位', '低机位');

export function updateLessonPrompt(prompt: string) {
  if (prompt === legacyCity) return city;
  if (prompt === legacyStyle) return style;
  return prompt;
}


export const lessons: Lesson[] = [
  {
    id: 'first', title: '生成你的第一张图片', description: '用一段准备好的提示词生成图片。', cover: 'bridge',
    goals: ['认识图片节点中的提示词', '运行图片节点', '查看生成结果'],
    summary: '你已经了解了提示词如何描述画面，并完成了第一次图片节点运行。',
    nodes: [{ name: '日落时的城市', kind: 'image', x: 0, y: 0, height: 384, output: 'bridge', duration: 4600, estimate: 60,
      prompt: city }],
    steps: [
      { node: 0, title: '认识图片节点', body: '提示词描述了画面中的主体、光线和构图。先读一遍，看看你能想象出怎样的画面。' },
      { node: 0, title: '运行图片节点', body: '点击节点右下角的运行按钮，等待图片出现。', run: true },
      { node: 0, title: '查看你的图片', body: '对照提示词，看看桥梁、城市和夕阳是如何组合在一起的。双击图片可以放大查看。' },
    ],
  },
  {
    id: 'combine', title: '融合两张参考图', description: '用一段提示词，将人物和场景组合到同一张图片中。', cover: 'field',
    goals: ['区分人物参考和场景参考', '理解多张图片如何连接到同一个节点', '用提示词说明每张参考图的用途'],
    summary: '你已经学会将两张参考图连接到图片节点，并用提示词分别指定人物和场景。',
    nodes: [asset('人物参考', 'person', 0, 0, 480), asset('场景参考', 'landscape', 0, 600, 288),
      { name: '融合两张参考图', kind: 'image', x: 580, y: 180, height: 514, inputs: [0, 1], output: 'field', duration: 4600, estimate: 60,
        prompt: '让第一张图中的人物站在第二张图的山间小路上。保留人物的面容和黑色外套，拍摄全身，使用与草坡一致的傍晚侧光。' }],
    steps: [
      { node: 0, title: '认识人物参考', body: '第一张图提供人物的面容和服装。接下来我们会给他安排一个场景。' },
      { node: 1, title: '认识场景参考', body: '第二张图提供环境、光线和色调。这两张参考图分别截取了同一张照片的人物和环境，方便你观察它们各自的作用。' },
      { node: 2, title: '融合两张图片', body: '两张图已经连接到同一个图片节点。提示词分别说明了它们的用途。点击运行，查看组合效果。', run: true },
    ],
  },
  {
    id: 'style', title: '提取并迁移图片风格', description: '用可复用的提示词，将一张图片的摄影风格应用到另一张图片。', cover: 'result',
    goals: ['描述一张图片的摄影风格', '将分析结果提炼成可复用的风格提示词', '将这种风格应用到另一张图片'],
    summary: '你已经学会分析参考图的摄影风格，将它提炼成可复用的提示词，并把这种风格应用到一张新图片上。',
    nodes: [
      asset('风格参考图', 'reference', 0, 0, 480),
      { name: '分析图片风格', kind: 'text', x: 560, y: 48, height: 384, inputs: [0], duration: 4568, estimate: 35,
        prompt: '分析参考图的摄影风格，重点描述构图、清晰度、色温、色彩和对比度。只描述拍摄方式，不描述具体人物和环境。', output: analysis },
      { name: '提炼风格提示词', kind: 'text', x: 1120, y: 48, height: 384, inputs: [1], duration: 4211, estimate: 20,
        prompt: '将上面的分析整理成一段可以用于其他图片的摄影风格提示词。保留新图片中的人物身份和服装。', output: style },
      asset('目标参考图', 'target', 1120, 580, 563),
      { name: '应用提取的风格', kind: 'image', x: 1680, y: 350, height: 572, inputs: [2, 3], duration: 4608, estimate: 60, prompt: style, output: 'result' },
    ],
    steps: [
      { node: 0, title: '认识风格参考图', body: '我们为你准备了一张参考图。接下来，你将提取它的摄影风格，并应用到另一张图片上。' },
      { node: 1, title: '分析图片的摄影风格', body: '参考图已连接到文本节点。我们填好了分析构图、色温和对比度的提示词。点击运行，等待分析完成。', run: true },
      { node: 2, title: '提炼可复用的风格提示词', body: '刚才的分析针对这张参考图。第二个文本节点会把分析提炼成适用于其他图片的摄影指令。点击运行。', run: true },
      { node: 3, title: '认识需要改变风格的图片', body: '这就是我们要处理的图片。接下来，我们会保留人物主体，用刚才的提示词改变画面的摄影风格。' },
      { node: 4, title: '应用提取的风格', body: '风格提示词和目标图片已经连接到这个图片节点。点击运行，看看摄影风格发生了什么变化。', run: true },
    ],
  },
];

export type Progress = { session?: string; step: number; reached: number; done: boolean; finished: boolean };
export const initial: Progress = { step: 0, reached: 0, done: false, finished: false };
export function readProgress(lesson: Lesson, value: Partial<Progress> | undefined): Progress {
  if (!value || !Number.isInteger(value.step) || !Number.isInteger(value.reached)) return initial;
  const { step = 0, reached = 0 } = value;
  if (step < 0 || step > reached || reached >= lesson.steps.length) return initial;
  const done = value.done === true;
  return { ...(typeof value.session === 'string' && /^[a-f0-9-]{36}$/.test(value.session) ? { session: value.session } : {}), step, reached, done, finished: done && step === lesson.steps.length - 1 && value.finished !== false };
}
export function resume(progress: Progress): Progress {
  return progress.finished ? { ...initial, done: true } : progress;
}
export function advance(lesson: Lesson, progress: Progress): Progress {
  const step = progress.step + 1;
  return step === lesson.steps.length ? { ...progress, done: true, finished: true }
    : { ...progress, step, reached: Math.max(step, progress.reached) };
}
