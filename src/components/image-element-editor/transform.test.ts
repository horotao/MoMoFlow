import assert from 'node:assert/strict';
import test from 'node:test';
import { boxRadius, placement, editPrompt, elementEdits, selectBox } from './transform.ts';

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
