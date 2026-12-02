import { Schema } from '@tiptap/pm/model';

const imagePlaceholder = new URL('./assets/image.svg', import.meta.url).href;

export const normalizePromptLineEndings = (value: string) => value.replace(/\r\n?/g, '\n');

export const promptMentionSchema = new Schema({
  nodes: {
    doc: { content: 'inline*', whitespace: 'pre' },
    text: { group: 'inline' },
    mention: {
      inline: true,
      group: 'inline',
      atom: true,
      selectable: true,
      attrs: { nodeId: {}, label: {}, url: { default: null } },
      toDOM: node => ['span', { class: 'mention-chip', 'data-node-id': node.attrs.nodeId, contenteditable: 'false', title: node.attrs.label },
        ['span', { class: 'mention-chip-icon-wrap' }, node.attrs.url
          ? ['img', { src: node.attrs.url, alt: node.attrs.label, draggable: 'false' }]
          : ['img', { class: 'mention-chip-placeholder', src: imagePlaceholder, alt: '', draggable: 'false' }]],
        ['span', { class: 'mention-chip-label' }, node.attrs.label]],
      leafText: node => node.attrs.label,
    },
  },
});
