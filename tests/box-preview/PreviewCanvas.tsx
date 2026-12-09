import { useReactFlow } from '@xyflow/react';
import { useRef, useState } from 'react';
import { Flow } from '../../src/App';
import { createImportedCanvasImage, readCanvasImage } from '../../src/nodes/importCanvasImage';
import { canvasImageSize } from '../../src/nodes/canvasImageGeometry';
import type { AppNode, FileAsset } from '../../src/nodes/types';
import { WorkflowStorage } from '../../src/persistence/workflowStorage';
import '../../src/index.css';
const storage = new WorkflowStorage('momoflow-box-preview');
const sample: FileAsset = { id: 'citrus', name: '原图', kind: 'image', url: '/nodecademy/citrus.jpg', width: 1536, height: 1024 };
const node = createImportedCanvasImage(sample, { x: 0, y: 0 });
const size = canvasImageSize('auto', sample);
const zoom = Math.min(1, (innerWidth - 84) / size.width, (innerHeight - 160) / size.height);
const viewport = { x: (innerWidth - size.width * zoom) / 2, y: (innerHeight - size.height * zoom) / 2 + 20, zoom };

export function Preview() {
  const flow = useReactFlow<AppNode>();
  const input = useRef<HTMLInputElement>(null);
  const [message,setMessage] = useState('');
  async function upload(file: File) {
    try {
      const asset = await readCanvasImage(file);
      const size = canvasImageSize('auto', asset);
      const center = flow.screenToFlowPosition({ x: innerWidth / 2, y: innerHeight / 2 });
      const imported = createImportedCanvasImage(asset, { x: center.x - size.width / 2, y: center.y - size.height / 2 });
      flow.setNodes(nodes => [...nodes.map(n => ({ ...n, selected: false })), imported]);
      setMessage('');
    } catch { setMessage('图片读取失败，请重新选择。'); }
  }
  return <>
    <Flow storage={storage} saved={{ nodes: [node], edges: [], viewport, colorMode: 'dark' }} />
    <aside id="panel">
      <input ref={input} type="file" accept="image/*" hidden onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void upload(file);
      }} />
      <button type="button" onClick={() => input.current?.click()}>上传图片</button>
      <output aria-live="polite">{message}</output>
    </aside>
  </>;
}
