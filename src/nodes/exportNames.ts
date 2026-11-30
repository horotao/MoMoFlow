import type { FileAsset } from './types';

export const namingLabels = {
  none: '无', name: '原文件名', custom: '自定义文本', sequence: '序号', serial: '三位序号',
  upper: '大写字母', lower: '小写字母', size: '尺寸', dimensions: '宽高', aspect: '比例',
  ratio: '宽高比', project: '项目名', date: '日期', time: '时间',
};
export type NameToken = keyof typeof namingLabels;
export type NamePart = 'prefix' | 'name' | 'suffix';
export type ExportNaming = Record<NamePart, NameToken> & { separator: string; text?: Partial<Record<NamePart, string>> };
export const defaultNaming: ExportNaming = { prefix: 'none', name: 'name', suffix: 'none', separator: ' ' };
export const nameParts: NamePart[] = ['prefix', 'name', 'suffix'];

function gcd(a: number, b: number): number { return b ? gcd(b, a % b) : a; }
const pad = (value: number) => String(value).padStart(2, '0');

export function exportNames(assets: FileAsset[], rule: ExportNaming, project: string, date: Date) {
  const used = new Set<string>();
  return assets.map((asset, index) => {
    const ext = asset.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '';
    const stem = asset.name.slice(0, asset.name.length - ext.length);
    const { width: w, height: h } = asset;
    const divisor = w && h ? gcd(w, h) : 1;
    const ratio = w && h ? [w / divisor, h / divisor] : [];
    const letter = String.fromCharCode(65 + index); // The canvas supports 16 image slots.
    const values = {
      none: '', name: stem, sequence: String(index + 1), serial: String(index + 1).padStart(3, '0'),
      upper: letter, lower: letter.toLowerCase(), size: w && h ? `${w}x${h}` : '',
      dimensions: w && h ? `${w}w-${h}h` : '', aspect: ratio.join('-'), ratio: ratio.join('x'), project,
      date: [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-'),
      time: [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join('-'),
    };
    const parts = nameParts.map(part => rule[part] === 'custom' ? rule.text?.[part]?.trim() : values[rule[part]]);
    const base = (parts.filter(Boolean).join(rule.separator) || stem).replace(/[\\/:*?"<>|\p{Cc}]/gu, '_').trim().replace(/[. ]+$/, '') || 'image';
    let name = base + ext;
    for (let n = 2; used.has(name.normalize().toLowerCase()); n++) name = base + '-' + n + ext;
    used.add(name.normalize().toLowerCase());
    return name;
  });
}
