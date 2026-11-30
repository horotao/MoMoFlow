import test from 'node:test';
import assert from 'node:assert/strict';
import { exportNames, defaultNaming } from './exportNames.ts';
import type { FileAsset } from './types';

const image: FileAsset = { id: 'test', name: '原图.样片.png', kind: 'image', url: 'blob:test', width: 1920, height: 1080 };
const date = new Date(2026, 10, 30, 9, 8, 7);

test('export previews preserve extensions, strip path separators and reserve unique filenames', () => {
  const files = [image, image, { ...image, name: '原图.样片-2.png' }];
  assert.deepEqual(exportNames(files, defaultNaming, '', date), ['原图.样片.png', '原图.样片-2.png', '原图.样片-2-2.png']);
  assert.deepEqual(exportNames(files.slice(0, 2), { prefix: 'serial', name: 'custom', text: { name: '图/集' }, suffix: 'ratio', separator: '_' }, '', date),
    ['001_图_集_16x9.png', '002_图_集_16x9.png']);
  assert.deepEqual(exportNames([image], { prefix: 'date', name: 'project', suffix: 'time', separator: ' ' }, '项目', date), ['2026-11-30 项目 09-08-07.png']);
});
