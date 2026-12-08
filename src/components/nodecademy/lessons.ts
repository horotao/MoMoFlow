// Positions are canvas coordinates. A step can revisit an existing node.
export type LessonNode = {
  name: string; x: number; y: number; height: number;
  inputs?: number[]; prompt?: string;
  duration?: number; estimate?: number;
} & ({ kind: 'asset' | 'text' | 'image'; output: string } | { kind: 'color-grade' });
export type Step = { title: string; body: string; node: number; run?: boolean; requires?: 'warmth' | 'saturation' | 'result' };
export type Lesson = {
  id: string; title: string; description: string; cover: string; goals: string[]; summary: string;
  nodes: LessonNode[]; steps: Step[];
};
const asset = (name: string, output: string, x: number, y: number, height: number): LessonNode =>
  ({ name, output, x, y, height, kind: 'asset' });
export { photo } from '../../nodes/lessonImages.ts';

const analysis = `布光与投影

壶身左侧的金属棱面最亮，右侧落入深蓝色阴影，壶底的投影贴着台面向右延伸。亮暗交界清楚，说明主光偏硬，来自左上方。

配色与留白

台面和背景都是饱和的钴蓝色，没有明显的分界线。摩卡壶完整地落在画面中部偏下，上方的大块蓝色留白衬出了壶盖和手柄的轮廓。`;
const stillLifeStyle = '保留原图主体的外形、颜色、材质和可辨认的细节。把主体放在钴蓝色的无缝台面和同色背景前，从左上方打一道硬光，让左侧出现明亮高光，投影沿台面向右延伸。将主体完整放在画面中部偏下，上方留出大片蓝色空间。保持轮廓清晰，呈现极简商业静物摄影的质感。';
const legacyCity = '从河岸望向纽约天际线，钢桥横跨前景。傍晚的金色阳光照亮远处的高楼，水面映出暖色倒影。写实城市摄影，方形构图。';
const legacyStyle = '保留参考图中的人物身份和服装。采用竖幅低机位仰拍，人物身后留出大面积天空。夕阳从侧后方勾勒发丝和肩部，暖橙色高光与冷色阴影形成鲜明对比。让风吹动头发，保持皮肤与织物的真实纹理，呈现自然抓拍的时装摄影质感。';
const canoePrompt = '从正上方俯拍一叶橘红色独木舟，船身斜穿画面中央，船上一名划手正用桨拨开水面。清澈的蓝绿色湖水铺满背景，桨边泛起细小的白色涟漪。自然光下的航拍摄影，画面简洁。';
const city = legacyCity.replace('，方形构图', '');
const style = legacyStyle.replace('竖幅低机位', '低机位');

export function updateLessonPrompt(prompt: string) {
  if (prompt === legacyCity) return city;
  if (prompt === legacyStyle) return style;
  return prompt;
}


export const lessons: Lesson[] = [
  {
    id: 'first', title: '生成你的第一张图片', description: '用一段提示词，生成一张从空中俯拍独木舟的照片。', cover: 'canoe',
    goals: ['从提示词中找出主体和拍摄角度', '运行图片节点', '对照提示词观察水面的细节'],
    summary: '你已经用提示词指定了独木舟的颜色、拍摄角度和水面的细节，完成了第一张图片。',
    nodes: [{ name: '俯拍湖上的独木舟', kind: 'image', x: 0, y: 0, height: 384, output: 'canoe', duration: 4600, estimate: 60,
      prompt: canoePrompt }],
    steps: [
      { node: 0, title: '读懂独木舟的提示词', body: '先读节点里的提示词。「橘红色独木舟」指定了主体，「从正上方俯拍」决定了你会从哪个方向看到它。' },
      { node: 0, title: '运行图片节点', body: '点击节点右下角的运行按钮，等待图片出现。', run: true },
      { node: 0, title: '对照提示词看成图', body: '看看船身在画面中的方向，再双击图片放大，找找船桨拨水时留下的白色涟漪。' },
    ],
  },
  {
    id: 'combine', title: '融合两张参考图', description: '把黄雨衣旅行者放进海边灯塔的风景照。', cover: 'coastwalk',
    goals: ['区分人物参考和场景参考', '理解多张图片如何连接到同一个节点', '用提示词说明每张参考图的用途'],
    summary: '你用第一张图保留了旅行者的雨衣和相机，用第二张图确定了灯塔、步道和光线。',
    nodes: [asset('黄雨衣旅行者', 'traveler', 0, 0, 576), asset('海边灯塔步道', 'lighthouse', 0, 680, 384),
      { name: '灯塔步道上的旅行者', kind: 'image', x: 800, y: 300, height: 512, inputs: [0, 1], output: 'coastwalk', duration: 4600, estimate: 60,
        prompt: '把第一张图里的旅行者放到第二张图的海边石板步道上。保留她的短卷发、芥末黄色雨衣和银色相机，让她全身入镜，站在近景，回头看向镜头。保留远处的红顶白灯塔和左侧的大海，让人物脚下的阴影和衣服上的光线符合海边的阴天环境。写实旅行摄影。' }],
    steps: [
      { node: 0, title: '认识人物参考', body: '观察旅行者的短卷发、黄色雨衣和银色相机。这些是换到海边以后还要认得出的细节。' },
      { node: 1, title: '认识场景参考', body: '沿着石板步道看向远处的红顶灯塔，注意阴天柔和的光线。这张图决定人物站在哪里，以及身上的光应该是什么样子。' },
      { node: 2, title: '融合两张图片', body: '两条连线把人物和场景送入同一个图片节点。读一遍提示词，点击运行，再对照雨衣、相机和远处的灯塔。', run: true },
    ],
  },
  {
    id: 'style', title: '提取并迁移图片风格', description: '从摩卡壶照片中提取布光和配色，用同样的手法拍一只闹钟。', cover: 'blueclock',
    goals: ['从投影判断光源方向', '把布光、配色和构图写成可复用的提示词', '对照原图检查风格迁移的效果'],
    summary: '你把摩卡壶照片里的蓝色背景和硬光长影用到了闹钟上。换一个主体，这段摄影提示词仍然可以使用。',
    nodes: [
      asset('钴蓝背景上的摩卡壶', 'mokapot', 0, 0, 576),
      { name: '观察静物布光', kind: 'text', x: 560, y: 48, height: 384, inputs: [0], duration: 4568, estimate: 35,
        prompt: '观察这张静物照片。根据亮面和投影推断主光的方向及软硬，再描述背景配色、主体位置和留白。说明每个判断对应的画面线索。', output: analysis },
      { name: '写成静物摄影提示词', kind: 'text', x: 1120, y: 48, height: 384, inputs: [1], duration: 4211, estimate: 20,
        prompt: '把分析整理成一段可直接用于另一件物品的摄影指令。写清背景、主光、投影和构图，用「主体」代指物品，并要求保留目标物品的外形、颜色和细节。', output: stillLifeStyle },
      asset('柔光下的橙色闹钟', 'alarmclock', 1120, 580, 576),
      { name: '用硬光重拍闹钟', kind: 'image', x: 1680, y: 350, height: 576, inputs: [2, 3], duration: 4608, estimate: 60, prompt: stillLifeStyle, output: 'blueclock' },
    ],
    steps: [
      { node: 0, title: '观察摩卡壶的投影', body: '先看蓝色台面上的长影，再找壶身最亮的棱面。试着判断光从哪一侧照过来。' },
      { node: 1, title: '从阴影读出布光', body: '运行文本节点，看看分析如何用投影方向、阴影边缘和壶身亮面解释这张照片的布光。', run: true },
      { node: 2, title: '把分析写成拍摄指令', body: '运行第二个文本节点。留意它怎样把「壶」换成「主体」，同时留下光源方向、蓝色背景和留白位置。', run: true },
      { node: 3, title: '观察闹钟原图', body: '记住橙色双铃和浅色表盘，再看看灰色台面上柔和的阴影。等会儿可以用这几处细节对照成图。' },
      { node: 4, title: '给闹钟换一套布光', body: '运行图片节点，对照闹钟原图，看看背景、亮面和投影发生了哪些变化。', run: true },
    ],
  },
  {
    id: 'grade', title: '用色彩校正调整照片', description: '用白盘判断冷暖，再调出橘皮和绿叶的颜色。', cover: 'gradedcitrus',
    goals: ['用白色物体判断偏色', '调整色温与饱和度', '输出一张保留原始尺寸的图片'],
    summary: '你用白盘判断了色温，用橘皮和绿叶检查了饱和度。调色结果已经保存在画布上，可以和原图对照。',
    nodes: [asset('窗边的橘子', 'citrus', 0, 0, 384),
      { kind: 'color-grade', name: '色彩校正', x: 760, y: 0, height: 384, inputs: [0] }],
    steps: [
      { node: 0, title: '从白盘看偏色', body: '先看橘子下方的白瓷盘。盘面带一点冷色，橘皮的颜色也偏淡。下一步用它们作为调色的参照。' },
      { node: 1, title: '用色温校正白盘', body: '原图已接入色彩校正动作节点。在右侧面板把「色温」从 0 向右调，试试 0.30。一边看预览，一边找盘面接近白色的位置。', requires: 'warmth' },
      { node: 1, title: '用饱和度调整果皮', body: '把「饱和度」从 1 向右调，试试 1.2。观察橘皮和叶子的变化，再按自己的喜好微调。', requires: 'saturation' },
      { node: 1, title: '输出校正后的图片', body: '点击动作节点的运行箭头，把当前预览输出成原始尺寸的 PNG。结果节点出现后，点击继续完成课程。', requires: 'result' },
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
