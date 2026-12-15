import type { MentionCandidate, MentionEdit } from '../../src/nodes/promptMentions';

const preview = new URL('./image-hover-light.webp', import.meta.url).href;
const names = [
  '森林系列 · 欧洲经典童话绘本水彩参考图 — 第二版（定稿）.png',
  'J', '👩🏽‍💻 Priya', 'Đặng Thị Ngọc Hân', 'نور الهدى عبد الرحمن',
  'IMG_20250914_183022_HDR_portrait_edited_edited.HEIC', '色板', '色板',
  '林间小路', '溪流', '木屋', '晨雾', '山谷', '苔藓', '松果', '叶脉',
];
const demo = [
  '欧洲经典童话绘本，手绘水彩。',
  '清晨的森林，远处松树隐在青灰色晨雾中。',
  '小木屋的窗台边摆着一盆铃兰，',
  '一只红褐色的松鼠蹲在木栏上。',
  '小路从屋前一直通向溪流，',
  '浅浅的水面映出天空的颜色。',
  '远景的山坡上有一排风车，',
  '用极淡的蓝灰色勾勒轮廓。',
  '近景用细碎的笔触画出野花，',
  '几只蝴蝶停在开花的浆果灌木上。',
  '女孩在林间的空地上停下脚步，',
  '弯腰观察一只刚刚睡醒的小刺猬。',
  '阳光落在红色斗篷和脚边的野花上。',
  '画面以暖金色与森林绿为主色，',
  '保留粗糙的纸张纹理和水彩晕染。',
  '画面温暖中带一点神秘感，竖版构图。',
];
const email = 'bartholomew.fitzgerald@northwind-industries-holdings.example.com';
const scenes = ['林间小径', '山间木屋', '白桦树林', '古老石桥', '山麓溪流'];
const light = ['清晨薄雾', '午后逆光', '日落余晖', '雨后晴光'];
const shots = ['远景', '中景', '近景', '特写'];

// 1,000 lines, 31 UTF-16 units each plus separators and a final period.
function shotList() {
  return Array.from({ length: 1000 }, (_, i) =>
    `镜头 ${String(i + 1).padStart(4, '0')} ｜ ${scenes[i % 5]}，${shots[i % 4]}，${light[Math.floor(i / 5) % 4]}，保留树叶上的露水`
  ).join('\n') + '。';
}

export const samples = {
  demo: 'Demo data', worst: 'Worst case', empty: 'Empty', one: 'One', huge: '1,000 行',
};
export type Sample = keyof typeof samples;
export const variants = {
  normal: '普通', fit: '13 行', extra: '14 行', mail: '邮箱', trailing: '末尾空行', spaces: '纯空白',
  broken: '缩略图失效', limit: '超限 1 字', many: '1,000 个候选',
};
export type Variant = keyof typeof variants;

export function promptFixture(sample: Sample, variant: Variant, limit: number) {
  const mixed = sample === 'worst' || variant === 'broken';
  const candidates: MentionCandidate[] = Array.from({ length: variant === 'many' ? 1000 : mixed ? names.length : sample === 'empty' ? 0 : sample === 'one' ? 1 : names.length }, (_, i) => ({
    id: 'source-' + i, name: names[i] ?? `林间小径 · 分镜 ${i + 1}`, connected: mixed && i < limit,
    url: i === 0 && variant === 'broken' ? '/tests/fixtures/unavailable-thumbnail.png' : i % 2 ? undefined : preview,
  }));
  const edit: MentionEdit = { prompt: '', mentions: [] };
  if (mixed) {
    const insert = (index: number) => {
      const { name, id } = candidates[index];
      const from = edit.prompt.length;
      edit.prompt += name;
      edit.mentions.push({ nodeId: id, from, to: edit.prompt.length });
    };
    edit.prompt = '主视觉参考 ';
    insert(0);
    edit.prompt += '\n';
    insert(0);
    edit.prompt += ' 与 ';
    insert(1);
    edit.prompt += '，参考下面的多语言署名。\n';
    for (const i of [2, 3, 4, 5, 6, 7]) { insert(i); edit.prompt += ' '; }
    edit.prompt += [
      '', '中文不加空格排版，保留雾气间透下来的晨光。', '👩🏽‍💻 🌳 👨‍👩‍👧‍👦 • Cafe\u0301 • Đặng Thị Ngọc Hân',
      'กรุงเทพฯ ท้องฟ้ายามค่ำคืน • غابة في ضوء الصباح',
      'Benachrichtigungseinstellungen', '副标题   A  &  B\t留白', '', '图中印刷字样 <b>水彩</b> &amp; **封面**',
      '联系 ' + email, 'https://example.com/workspaces/art/projects/forest/9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f?tab=storyboard&filter=approved',
      '文件名 IMG_20250914_183022_HDR_portrait_edited_edited.HEIC',
      '色彩参考：',
    ].join('\n');
    insert(3);
    edit.prompt += '\n';
    insert(0);
    edit.prompt += '\n';
    insert(5);
    edit.prompt += '\n保留画面右下角的签名。';
  } else {
    edit.prompt = sample === 'huge' ? shotList() : sample === 'empty' ? '' : sample === 'one' ? '雾' : demo.join('\n');
  }
  const overrides = {
    fit: demo.slice(0, 13).join('\n'), extra: demo.slice(0, 14).join('\n'),
    mail: '请在海报底部印上\n' + email, spaces: '   \n  ', trailing: demo.join('\n') + '\n\n',
    limit: variant === 'limit' ? shotList() + '完' : '',
  };
  if (variant in overrides) {
    edit.prompt = overrides[variant as keyof typeof overrides];
    edit.mentions = [];
  }
  const title = mixed ? '👩🏽‍💻 森林系列 · 水彩手稿 2026 — FINAL (revised) v12 [approved by legal].png'
    : sample === 'one' ? 'J' : 'Image';
  return { edit, title, candidates, preview, quantity: mixed ? 20 : 1 };
}
