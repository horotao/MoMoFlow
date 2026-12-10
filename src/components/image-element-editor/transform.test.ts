import assert from 'node:assert/strict';
import test from 'node:test';
import { composerExecutionNode } from '../../nodes/imageComposerSettings.ts';
import { nanoBanana3ExtModel } from '../../nodes/nanoBanana.ts';
import {
  buildElementEditNodeData,
  createReferenceModifiers,
  boxRadius,
  placement,
  editPrompt,
  elementActionPrompt,
  elementEdits,
  selectBox,
  selectReferences,
} from './transform.ts';

const box = { label:'猴子', x_min:100, y_min:200, x_max:400, y_max:800 };

test('an element reference identifies the subject without a move instruction', () => {
  const edits = elementEdits(new Map([[box,box]]));
  assert.deepEqual(edits,[{label:'猴子',source:[200,100,800,400]}]);
  assert.doesNotMatch(editPrompt(edits), /green TARGET|move and uniformly resize/);
});

test('mixed references keep their order and only moved objects have destinations', () => {
  const other = {...box,x_min:500,x_max:800};
  const refs = new Map([[box,box],[other,other]]);
  refs.set(other,{...other,y_min:100,y_max:700});
  const edits = elementEdits(refs);
  assert.deepEqual(edits,[{label:'猴子',source:[200,100,800,400]},
    {label:'猴子',source:[200,500,800,800],target:[100,500,700,800]}]);
  assert.match(editPrompt(edits), /green TARGET/);
});

test('plain clicks replace the selection and modified clicks toggle individual boxes', () => {
  const other = {...box,x_min:500,x_max:800};
  assert.deepEqual(selectBox([box],other,false),[other]);
  assert.deepEqual(selectBox([box,other],box,false),[box]);
  assert.deepEqual(selectBox([box],box,false),[]);
  assert.deepEqual(selectBox([box],other,true),[box,other]);
  assert.deepEqual(selectBox([box,other],box,true),[other]);
});

test('box corners scale with the displayed short side and stay capped on large objects', () => {
  assert.equal(boxRadius(50,300),10.546875);
  assert.equal(boxRadius(300,50),10.546875);
  assert.equal(boxRadius(20,20),4.6875);
  assert.equal(boxRadius(80,300),15);
  assert.equal(boxRadius(160,300),20);
  assert.equal(boxRadius(200,300),20);
  assert.equal(placement({...box,x_max:200},500,500).borderRadius,boxRadius(50,300));
});

test('plain click switches references, Ctrl toggles even after blur, and moves survive switching', () => {
  const cabin = { ...box, label: '木屋' };
  const tree = { ...box, label: '树' };
  const first = selectReferences({ queued: new Map(), selected: [] }, box, false);
  const blurred = { ...first, selected: [] };
  assert.deepEqual([...selectReferences(blurred, cabin, false).queued.keys()], [cabin]);
  const both = selectReferences(blurred, cabin, true);
  assert.deepEqual([...both.queued.keys()], [box, cabin]);
  assert.deepEqual(both.selected, [box, cabin]);
  const one = selectReferences({ ...both, selected: [] }, box, true);
  assert.deepEqual([...one.queued.keys()], [cabin]);
  assert.deepEqual(one.selected, [cabin]);
  const moved = { ...box, x_min: 50 };
  both.queued.set(box, moved);
  assert.deepEqual([...selectReferences(both, tree, false).queued], [[box, moved], [tree, tree]]);
});

test('releasing Ctrl or Command before the third click keeps both earlier references', () => {
  const branch = { ...box, label: '松枝' };
  const cabin = { ...box, label: '木屋' };
  const plain = { ctrlKey: false, metaKey: false };
  const first = selectReferences({ queued: new Map(), selected: [] }, box, false);
  const both = selectReferences(first, branch, true);
  const { multiple } = createReferenceModifiers();
  for (const key of ['ctrlKey', 'metaKey'] as const) {
    const down = multiple({ ...plain, [key]: true });
    const third = selectReferences(both, cabin, multiple(plain, down));
    assert.deepEqual([...third.queued.keys()], [box, branch, cabin]);
    assert.deepEqual(third.selected, [box, branch, cabin]);
    const single = selectReferences(third, branch, multiple(plain, multiple(plain)));
    assert.deepEqual([...single.queued.keys()], [branch]);
  }
});

test('held keyboard modifiers preserve all references even when pointerdown and click omit both flags', () => {
  const plain = { ctrlKey: false, metaKey: false };
  const branch = { ...box, label: '松枝' };
  const cabin = { ...box, label: '木屋' };
  for (const key of ['Control', 'Meta']) {
    const keys = createReferenceModifiers();
    const first = selectReferences({ queued: new Map(), selected: [] }, box, false);
    keys.keyDown({ key });
    const second = selectReferences(first, branch, keys.multiple(plain));
    const down = keys.multiple(plain);
    const third = selectReferences(second, cabin, keys.multiple(plain, down));
    assert.deepEqual([...third.queued.keys()], [box, branch, cabin]);
    assert.deepEqual(third.selected, [box, branch, cabin]);
    keys.keyUp({ key });
    assert.equal(keys.multiple(plain), false);
    keys.keyDown({ key });
    keys.reset();
    assert.equal(keys.multiple(plain), false);
  }
});

test('staged extract and remove actions strip move targets, survive plain-click switches, and build Nano Banana 3 EXT nodes', () => {
  const cabin = { ...box, label: '木屋', x_min: 500, x_max: 800 };
  const movedCabin = { ...cabin, y_min: 100, y_max: 700 };

  // Committed quick action survives switching to another reference with a plain click.
  const withExtract = selectReferences(
    { queued: new Map([[box, box]]), selected: [box], actions: new Map([[box, 'extract']]) },
    cabin,
    false,
  );
  assert.deepEqual([...withExtract.queued.keys()], [box, cabin]);
  assert.equal(withExtract.actions.get(box), 'extract');

  // elementEdits emits action entries without target while preserving order.
  const removeEdits = elementEdits(new Map([[box, box]]), new Map([[box, 'remove']]));
  assert.deepEqual(removeEdits, [{ label: '猴子', source: [200, 100, 800, 400], action: 'remove' }]);

  const removeData = buildElementEditNodeData('photo.png', removeEdits, '保留背景雪地');
  assert.equal(removeData.label, 'photo.png · 移除');
  assert.deepEqual(removeData.elementEdits, removeEdits);
  assert.equal(
    removeData.composer?.prompt,
    `${elementActionPrompt('remove', removeEdits)}\nAdditional user instruction: 保留背景雪地`,
  );
  assert.match(removeData.composer!.prompt, /completely removing the selected object/);
  assert.doesNotMatch(removeData.composer!.prompt, /green TARGET/);
  assert.deepEqual(removeData.composer?.selection, { modelIds: ['nano-banana-3'], autoSelect: false, multiple: false });
  const removeExec = composerExecutionNode({ id: 'n-remove', type: 'sunburst', position: { x: 0, y: 0 }, data: removeData });
  assert.equal(removeExec.type, 'nano-banana');
  assert.equal(removeExec.data.model, nanoBanana3ExtModel);
  assert.equal(removeExec.data.background, 'auto');
  assert.equal(removeExec.data.outputFormat, 'png');
  assert.deepEqual(removeExec.data.elementEdits, removeEdits);

  const extractEdits = elementEdits(new Map([[box, movedCabin]]), new Map([[box, 'extract']]));
  assert.deepEqual(extractEdits, [{ label: '猴子', source: [200, 100, 800, 400], action: 'extract' }]);

  const extractData = buildElementEditNodeData('photo.png', extractEdits, '');
  assert.equal(extractData.label, 'photo.png · 提取');
  assert.deepEqual(extractData.elementEdits, extractEdits);
  assert.equal(extractData.composer?.prompt, elementActionPrompt('extract', extractEdits));
  assert.match(extractData.composer!.prompt, /transparent background with true alpha transparency/);
  assert.doesNotMatch(extractData.composer!.prompt, /green TARGET/);
  const extractExec = composerExecutionNode({ id: 'n-extract', type: 'sunburst', position: { x: 0, y: 0 }, data: extractData });
  assert.equal(extractExec.type, 'nano-banana');
  assert.equal(extractExec.data.model, nanoBanana3ExtModel);
  assert.equal(extractExec.data.background, 'transparent');
  assert.equal(extractExec.data.outputFormat, 'png');
  assert.deepEqual(extractExec.data.elementEdits, extractEdits);

  // Mixed move + remove keeps both instructions under the shared edit prompt.
  const mixedEdits = elementEdits(new Map([[box, box], [cabin, movedCabin]]), new Map([[box, 'remove']]));
  const mixedData = buildElementEditNodeData('photo.png', mixedEdits, '');
  assert.equal(mixedData.label, 'photo.png · 改图');
  assert.match(mixedData.composer!.prompt, /action "remove"/);
  assert.match(mixedData.composer!.prompt, /green TARGET/);
});

test('staged hex recolors survive reference switches, combine with moves, and emit hex Nano Banana 3 prompts', () => {
  const cabin = { ...box, label: '木屋', x_min: 500, x_max: 800 };
  const movedCabin = { ...cabin, y_min: 100, y_max: 700 };

  // Committed color survives plain-click switch to another element.
  const withColor = selectReferences(
    { queued: new Map([[box, box]]), selected: [box], colors: new Map([[box, '#FF6B35']]) },
    cabin,
    false,
  );
  assert.deepEqual([...withColor.queued.keys()], [box, cabin]);
  assert.equal(withColor.colors.get(box), '#FF6B35');

  const recolorEdits = elementEdits(new Map([[box, box]]), undefined, new Map([[box, '#FF6B35']]));
  assert.deepEqual(recolorEdits, [{ label: '猴子', source: [200, 100, 800, 400], color: '#FF6B35' }]);
  const recolorData = buildElementEditNodeData('photo.png', recolorEdits, '');
  assert.equal(recolorData.label, 'photo.png · 改色');
  assert.deepEqual(recolorData.elementEdits, recolorEdits);
  assert.match(recolorData.composer!.prompt, /#FF6B35/);
  assert.match(recolorData.composer!.prompt, /exact hexadecimal color/);
  const recolorExec = composerExecutionNode({ id: 'n-recolor', type: 'sunburst', position: { x: 0, y: 0 }, data: recolorData });
  assert.equal(recolorExec.type, 'nano-banana');
  assert.equal(recolorExec.data.model, nanoBanana3ExtModel);
  assert.deepEqual(recolorExec.data.elementEdits, recolorEdits);

  // Move + recolor preserves both target and color on the same entry.
  const movedRecolor = elementEdits(
    new Map([[cabin, movedCabin]]),
    undefined,
    new Map([[cabin, '#22C55E']]),
  );
  assert.deepEqual(movedRecolor, [{ label: '木屋', source: [200, 500, 800, 800], target: [100, 500, 700, 800], color: '#22C55E' }]);
  const movedRecolorData = buildElementEditNodeData('photo.png', movedRecolor, '');
  assert.equal(movedRecolorData.label, 'photo.png · 改图');
  assert.match(movedRecolorData.composer!.prompt, /green TARGET/);
  assert.match(movedRecolorData.composer!.prompt, /exact hexadecimal color/);
});
