import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMParser } from '@tiptap/pm/model';
import { normalizePromptLineEndings, promptMentionSchema } from './image-prompt-node/promptMentionSchema.ts';

function fakeDomElement(text: string): HTMLElement {
  const textNode = { nodeType: 3, nodeValue: text, nextSibling: null, previousSibling: null };
  return {
    nodeType: 1,
    nodeName: 'DIV',
    childNodes: [textNode],
    firstChild: textNode,
    lastChild: textNode,
    hasAttribute: () => false,
    getAttribute: () => null,
    style: {},
  } as unknown as HTMLElement;
}

test('promptMentionSchema uses pre whitespace so ProseMirror DOM re-parses keep all newlines', () => {
  const doc = promptMentionSchema.nodes.doc.create();
  assert.equal(doc.type.whitespace, 'pre');

  // Mirrors prosemirror-view's parseBetween() during readDOMChange (e.g. Backspace on an empty line).
  const afterBackspace = 'Line 1\nLine 2\nLine 3\nLine 4\n\nParagraph 2\nLine 5';
  const parser = DOMParser.fromSchema(promptMentionSchema);
  const preserveWhitespace = doc.type.whitespace === 'pre' ? 'full' : true;

  const reparsed = parser.parse(fakeDomElement(afterBackspace), {
    topNode: doc,
    preserveWhitespace,
  });
  assert.equal(reparsed.textContent, afterBackspace);
});

test('normalizePromptLineEndings converts bare CR and CRLF to LF before entering the editor', () => {
  assert.equal(normalizePromptLineEndings('a\rb\r\nc\nd'), 'a\nb\nc\nd');
  assert.equal(normalizePromptLineEndings('a\r\n\r\nb'), 'a\n\nb');
});
