import { WandSparkles } from 'lucide-react';
import { flushSync } from 'react-dom';
import { createLibraryNode } from '../libraryCatalog';
import { nanoBanana3ExtModel } from '../../nodes/nanoBanana';
import { useReactFlow } from '@xyflow/react';
import { useRef, useState, type ReactNode } from 'react';
import { BackgroundRemovalScan } from '../image-prompt-node/BackgroundRemovalScan';
import { ImageElementEditorContext } from '../image-prompt-node/ImageElementEditorContext';
import { canvasImageBaseSize, canvasImageSize } from '../../nodes/canvasImageGeometry';
import type { AppNode, FileAsset } from '../../nodes/types';
import { defaultSunburstSettings } from '../../nodes/sunburst';
import { editPrompt, type Edit } from './transform';
import { cachedDetection } from './detectionCache';
import { HoverBoxes } from './HoverBoxes';
import { parseDetection, type Detection, type Box } from './detection';
import { useCanvasNotifications } from '../CanvasNotificationsContext';
import { apiCredentialHeaders } from '../apiSettings';

const noBoxes: Box[] = [];
async function imageCanvas(asset: FileAsset) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = asset.url;
  await image.decode();
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function detectionImage(asset: FileAsset) {
  const canvas = await imageCanvas(asset);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .95));
  if (!blob) throw new Error('图片编码失败。');
  return blob;
}

async function detect(blob: Blob) {
  const response = await fetch('/api/image-elements', { method: 'POST', headers: apiCredentialHeaders('openai'), body: blob });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? '识别失败。');
  return parseDetection(data);
}

function Scan({ finishing }: { finishing: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  return <BackgroundRemovalScan canvasRef={canvas} finishing={finishing} />;
}

type EditState = { phase: 'loading' | 'scanning' | 'finishing' | 'active' | 'off'; result?: Detection };
export function ImageElementEditorProvider({ children }: { children: ReactNode }) {
  const flow = useReactFlow<AppNode>();
  const { show } = useCanvasNotifications();
  const [states, setStates] = useState<Map<string, EditState>>(new Map());
  const pending = useRef(new Set<string>());
  function report(description: string) { show({kind:'node-notice',key:'image-elements',title:'图片元素识别',description}); }
  function update(key: string, state: EditState) {
    setStates(current => new Map(current).set(key, state));
  }
  async function edit(asset: FileAsset, key: string) {
    if (pending.current.has(key)) return;
    const previous = states.get(key);
    if (previous?.result) {
      update(key, { ...previous, phase: previous.phase === 'active' ? 'off' : 'active' });
      return;
    }
    pending.current.add(key);
    update(key, { phase: 'loading' });
    try {
      const image = await detectionImage(asset);
      let scanned = false;
      const result = await cachedDetection(image, () => detect(image), () => {
        scanned = true;
        update(key, { phase: 'scanning' });
      }, () => report('选框可继续使用，但未能保存到浏览器，刷新后可能需要重新识别。'));
      if (scanned) {
        update(key, { phase: 'finishing', result });
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise(resolve => setTimeout(resolve, 450));
      }
      update(key, { phase: 'active', result });
      if (!result.boxes.length) report('未识别到可独立选取的物体。');
    } catch (error) {
      update(key, { phase: 'off' });
      report(error instanceof Error ? error.message : '识别失败，请重试。');
    } finally { pending.current.delete(key); }
  }
  async function apply(asset: FileAsset, nodeId: string, edits: Edit[], instruction: string) {
    const bounds = flow.getNodesBounds([nodeId]);
    const size = canvasImageSize('auto', asset);
    let x = bounds.x + bounds.width + 64;
    const y = bounds.y;
    const occupied = flow.getNodes().filter(n=>!n.hidden && n.type !== 'canvas-group').map(n=>flow.getNodesBounds([n.id]));
    for (const other of occupied.sort((a,b)=>a.x-b.x)) {
      if (y < other.y+other.height && y+size.height > other.y && x < other.x+other.width+32 && x+size.width+32 > other.x)
        x = other.x+other.width+64;
    }
    const next = createLibraryNode('image', { x: x+(size.width-canvasImageBaseSize)/2, y });
    const prompt = [edits.length ? editPrompt(edits) : 'Edit the original photograph according to the user request.',
      instruction && 'Additional user instruction: '+instruction].filter(Boolean).join('\n');
    next.data = { ...defaultSunburstSettings, imageInputs:16, provider:'apimart', variant:'Sunburst',
      elementEdits:edits, label:asset.name+' · 改图', composer: {
        prompt, quantity: 1, ratio: 'auto',
        selection: { modelIds: ['nano-banana-3'], autoSelect: false, multiple: false },
        modelSettings: { 'nano-banana-3': { channel: nanoBanana3ExtModel } },
      } };
    flushSync(()=>{
      flow.setNodes(nodes=>[...nodes.map(n=>n.selected ? {...n,selected:false} : n),next]);
      flow.setEdges(edges=>[...edges,{id:crypto.randomUUID(),source:nodeId,sourceHandle:'result',target:next.id,targetHandle:'image-0'}]);
    });
    window.dispatchEvent(new CustomEvent('describer-run',{detail:next.id}));
    requestAnimationFrame(()=>{ void flow.fitView({nodes:[{id:nodeId},{id:next.id}],padding:.1,duration:250}); });
  }
  return <ImageElementEditorContext.Provider value={(asset, nodeId) => {
    const key = JSON.stringify([nodeId, asset.id, asset.url]);
    const state = states.get(key);
    const scanning = state?.phase === 'scanning' || state?.phase === 'finishing';
    return {
      button: <button type="button" className="image-node-toolbar-label" style={{ paddingRight: 8 }} disabled={scanning || state?.phase === 'loading'} aria-pressed={state?.phase === 'active'}
        onClick={() => void edit(asset, key)}>
        <WandSparkles size={16} aria-hidden="true" style={{ marginInlineEnd: 4 }} />
        <span>{scanning ? '识别中…' : '编辑'}</span>
      </button>,
      overlay: (scanning || state?.phase === 'active') && <>
        {scanning && <Scan finishing={state?.phase === 'finishing'} />}
        <HoverBoxes key={key} asset={asset} boxes={state?.result?.boxes ?? noBoxes} scanning={scanning}
          apply={(edits,instruction) => apply(asset,nodeId,edits,instruction)} />
      </>,
    };
  }}>
    {children}
  </ImageElementEditorContext.Provider>;
}
