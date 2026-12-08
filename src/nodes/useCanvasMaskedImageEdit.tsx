import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow, useUpdateNodeInternals } from '@xyflow/react';
import { nodeNoticeId, useCanvasNotifications } from '../components/CanvasNotificationsContext';
import { GenerationOptionsPanel } from '../components/image-prompt-node/GenerationOptionsPanel';
import { GenerationOptionSelect } from '../components/image-prompt-node/GenerationOptionSelect';
import { finishImageAnalysisScan } from '../components/image-prompt-node/finishImageAnalysisScan';
import { analyzeOutpaint } from './imageOutpaintAnalysis';
import { isApimartExt, sunburstChannels, sunburstChannelLabels, type SunburstChannel } from './sunburst';
import { ImageOutpaintEditor } from '../components/image-prompt-node/ImageOutpaintEditor';
import { ImageInpaintEditor } from '../components/image-prompt-node/ImageInpaintEditor';
import { ImageGenerationSettings } from '../components/image-prompt-node/ImageGenerationOptions';
import { defaultImagePromptModelSelection, gptImage25Channels, inpaintModels, type ImagePromptModelSelection } from '../components/image-prompt-node/imagePromptModels';
import { createLibraryNode } from '../components/libraryCatalog';
import { selectedImageResult } from './annotationGraph';
import { assetResources } from './assetResources';
import { canvasImageBaseSize, canvasImageSize, hasImageDimensions } from './canvasImageGeometry';
import { measureAsset } from './fileMedia';
import { inpaintSettings, prepareMaskedEditInput, type MaskedEdit } from './imageInpaint';
import { changeComposerChannel, composerChannel, composerModelId, changeComposerSettings, composerAspectRatios, composerModelSelection } from './imageComposerSettings';
import { isCanvasImageNode, isNodeLocked, type AppNode, type CanvasImage, type FileAsset, type ImageInpaintInput } from './types';

const initialSettings: CanvasImage['data'] = {
  ...inpaintSettings, imageInputs: 1,
  composer: { prompt: '', quantity: 1, ratio: 'auto', selection: defaultImagePromptModelSelection },
};

export function useCanvasMaskedImageEdit(id: string, asset?: FileAsset, disabled = false) {
  const flow = useReactFlow<AppNode>();
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const internals = useUpdateNodeInternals();
  const noticeKey = `${id}:masked-edit`;
  const [session, setSession] = useState<{ source: FileAsset; mode: MaskedEdit['mode'] }>();
  const source = session?.source;
  const outpainting = session?.mode === 'outpaint';
  const [settings, setSettings] = useState(initialSettings);
  const scanCanvas = useRef<HTMLCanvasElement>(null);
  const [finishingScan, setFinishingScan] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef<AbortController>();
  const focus = useRef(false);
  const active = Boolean(source && !disabled && asset?.id === source.id && asset.url === source.url);
  const size = active ? canvasImageSize('auto', source) : undefined;

  useEffect(() => () => operation.current?.abort(), []);
  useLayoutEffect(() => { internals(id); }, [id, internals, active, size?.width, size?.height]);
  useEffect(() => {
    if (source && !active) {
      operation.current?.abort();
      setSession(undefined);
      setSaving(false);
    }
  }, [source, active]);
  useLayoutEffect(() => {
    if (source || !focus.current) return;
    focus.current = false;
    document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .image-node-tools-label`)?.focus({ preventScroll: true });
  }, [id, source]);

  function matches(image: FileAsset) {
    const node = flow.getNode(id);
    if (!node || !isCanvasImageNode(node) || isNodeLocked(node) || (node.parentId && isNodeLocked(flow.getNode(node.parentId)))) return false;
    const displayed = selectedImageResult(node);
    return displayed?.id === image.id && displayed.url === image.url;
  }

  async function open(mode: MaskedEdit['mode']) {
    if (!asset || disabled || active) return;
    operation.current?.abort();
    const controller = new AbortController();
    operation.current = controller;
    setError('');
    dismissNotice(nodeNoticeId(noticeKey));
    const measured = hasImageDimensions(asset) ? asset : await measureAsset(asset);
    if (controller.signal.aborted || !matches(asset)) return;
    if (!hasImageDimensions(measured)) {
      showNotice({
        kind: 'node-notice',
        key: noticeKey,
        title: mode === 'outpaint' ? '扩图失败' : '局部重绘失败',
        description: '无法读取图片，请重试。',
      });
      return;
    }
    flow.setNodes(nodes => nodes.map(node => ({ ...node, selected: node.id === id })));
    setSettings(initialSettings);
    setSession({ source: measured, mode });
  }

  function close(restoreFocus = true) {
    operation.current?.abort();
    focus.current = restoreFocus;
    setSaving(false);
    setError('');
    setSession(undefined);
  }

  async function submit(prompt: string, edit: MaskedEdit, quantity: number) {
    if (!source || !size || !active || saving || operation.current === undefined || !matches(source)) return;
    const { signal } = operation.current;
    const release = assetResources.retain([source.url]);
    setFinishingScan(false);
    setSaving(true);
    setError('');
    let prepared: ImageInpaintInput | undefined;
    let committed = false;
    try {
      prepared = await prepareMaskedEditInput(source, edit, size, signal);
      if (signal.aborted || !matches(source)) return;
      if (edit.mode === 'outpaint') {
        prompt = await analyzeOutpaint(source.url, size, edit.margins, prompt, signal);
        if (signal.aborted || !matches(source)) return;
        await finishImageAnalysisScan(scanCanvas.current, () => setFinishingScan(true));
        if (signal.aborted || !matches(source)) return;
      }
      const targetSize = canvasImageSize('auto', prepared.image);
      const bounds = flow.getNodesBounds([id]);
      let x = bounds.x + bounds.width + 64;
      const y = bounds.y;
      const occupied = flow.getNodes().filter(node => !node.hidden && node.type !== 'canvas-group')
        .map(node => flow.getNodesBounds([node.id]));
      for (const other of occupied.sort((a, b) => a.x - b.x)) {
        if (y < other.y + other.height && y + targetSize.height > other.y && x < other.x + other.width + 32 && x + targetSize.width + 32 > other.x) {
          x = other.x + other.width + 64;
        }
      }
      const node = createLibraryNode('image', { x: x + (targetSize.width - canvasImageBaseSize) / 2, y });
      node.data = {
        ...settings, label: outpainting ? '扩图' : '局部重绘', inpaint: prepared,
        ...(outpainting && { size: isApimartExt(composerChannel(settings)) ? 'auto' : `${prepared.image.width}x${prepared.image.height}` }),
        composer: { ...settings.composer, prompt, quantity },
      };
      flushSync(() => {
        close(false);
        flow.setNodes(nodes => [...nodes.map(current => current.selected ? { ...current, selected: false } : current), node]);
        flow.setEdges(edges => [...edges, { id: crypto.randomUUID(), source: id, target: node.id, sourceHandle: 'result', targetHandle: 'image-0' }]);
      });
      committed = true;
      window.dispatchEvent(new CustomEvent('describer-run', { detail: node.id }));
    } catch (cause) {
      if (!signal.aborted) setError(cause instanceof Error ? cause.message : '无法准备图片编辑，请重试。');
    } finally {
      release();
      if (prepared && !committed) assetResources.discard([prepared.image.url, prepared.mask.url]);
      if (!signal.aborted) setSaving(false);
    }
  }

  return {
    openInpaint: () => open('inpaint'), openOutpaint: () => open('outpaint'), active, size,
    inpainting: active && !outpainting, outpainting: active && outpainting,
    label: active ? (outpainting ? '扩图中' : '局部重绘中') : undefined,
    controls: {
      modelSelection: composerModelSelection(settings),
      onModelSelectionChange: (selection: ImagePromptModelSelection) => {
        if (!saving) setSettings(current => ({ ...current, ...changeComposerSettings(current, { selection }) }));
      },
      aspectRatio: settings.composer.ratio,
      aspectRatioChoices: composerAspectRatios(settings),
      onAspectRatioChange: (ratio: string) => {
        if (!saving) setSettings(current => ({ ...current, ...changeComposerSettings(current, { ratio }) }));
      },
    },
    editor: active && source && size && (outpainting ? <ImageOutpaintEditor scanCanvas={scanCanvas} finishingScan={finishingScan} source={source} size={size} saving={saving} error={error}
      advancedOptions={<GenerationOptionsPanel label="高级参数" className="image-outpaint-options">
        <div className="generation-option-row"><span>渠道商</span><GenerationOptionSelect label="渠道商" value={composerChannel(settings)}
          choices={composerChannel(settings).startsWith('gpt-image-2.5') ? gptImage25Channels : sunburstChannels} labels={(composerChannel(settings).startsWith('gpt-image-2.5') ? gptImage25Channels : sunburstChannels).map(channel => sunburstChannelLabels[channel])} disabled={saving}
          onChange={channel => setSettings(current => ({ ...current, ...changeComposerChannel(current, channel as SunburstChannel) }))} /></div>
        <div className="generation-option-row"><span>模型</span><GenerationOptionSelect label="模型" value={composerModelId(settings)}
          choices={inpaintModels.map(model => model.id)} labels={inpaintModels.map(model => model.name)} disabled={saving}
          onChange={value => {
            const model = inpaintModels.find(item => item.id === value);
            if (model) setSettings(current => ({ ...current, ...changeComposerSettings(current, {
              selection: { ...defaultImagePromptModelSelection, modelIds: [model.id] },
            }) }));
          }} /></div>
      </GenerationOptionsPanel>}
      onSubmit={(prompt, margins, quantity) => void submit(prompt, { mode: 'outpaint', margins }, quantity)} onCancel={close}
      onError={() => { close(); showNotice({ kind: 'node-notice', key: noticeKey, title: '扩图失败', description: '无法显示扩图原图，请重试。' }); }} /> : <ImageInpaintEditor source={source} size={size} saving={saving} error={error}
      generationOptions={(prompt, quantity) => <ImageGenerationSettings className="image-inpaint-draft-options" inpaintOnly referenceCount={1}
        data={{ ...settings, composer: { ...settings.composer, prompt, quantity }, locked: saving }}
        onChange={patch => setSettings(current => ({ ...current, ...patch }))} />}
      onSubmit={(prompt, strokes, quantity) => void submit(prompt, { mode: 'inpaint', strokes }, quantity)} onCancel={close}
      onError={() => { close(); showNotice({ kind: 'node-notice', key: noticeKey, title: '局部重绘失败', description: '无法显示重绘图片，请重试。' }); }} />),
  };
}
