import { canvasRunSelectionEvent } from '../../selectionGeneration';
import { createPortal } from 'react-dom';
import { wireCurve } from '../../../edges/wireGeometry';
import { useModelTaskStore } from '../../../components/useModelTasks';
import { syncImageReferenceRatios } from '../../imageReferenceRatio';
import { isActiveTask } from '../../taskQueue';
import { connectedResult, appendResult, resultBounds, resultHandles } from './result';
import { cardGeometry } from './geometry';
import {
  Handle,
  Position,
  useEdges,
  useNodesData,
  useReactFlow,
  useStore,
  type NodeProps,
} from '@xyflow/react';
import {
  ArrowRight,
  Check,
  Blend,
  PaintBucket,
  Palette,
  Droplet,
  Image,
  Layers,
  LoaderCircle,
  MousePointerClick,
  X,
} from 'lucide-react';
import { useCallback, useMemo, useLayoutEffect, useRef, useState } from 'react';
import { ImagePromptIcon } from '../../../components/image-prompt-node/ImagePromptIcon';
import { ImageNodeTitle } from '../../../components/image-prompt-node/ImageNodeTitle';
import { InputPortRing } from '../../../components/image-prompt-node/InputPortRing';
import { useMagneticPorts } from '../../../components/image-prompt-node/useMagneticPorts';
import { selectedImageResult } from '../../annotationGraph';
import { assetResources } from '../../assetResources';
import { canvasImageSize } from '../../canvasImageGeometry';
import { createImportedCanvasImage } from '../../importCanvasImage';
import { routedEdges } from '../../router';
import type {
  AppNode,
  CanvasBlur,
  CanvasGrade,
  CanvasTint,
  CanvasShader,
  CanvasFilter,
  CanvasOverlay,
  CanvasImage,
  FileAsset,
} from '../../types';
import { GradePreview } from '../colorGrade/GradePreview';
import { gradeDefaults, gradeKeys } from '../colorGrade/settings';
import { drawGrade } from '../colorGrade/render';
import { ImagePreview } from './ImagePreview';
import { filterRenderKey, filterSettings, visibleFilterKeys } from '../imageFilter/settings';
import { drawFilter, filterSizeError } from '../imageFilter/render';
import { shaderSettings, visibleShaderKeys } from '../shaderEffect/settings';
import { drawShader } from '../shaderEffect/render';
import { tintDefaults, tintKeys } from '../colorTint/settings';
import { drawTint } from '../colorTint/render';
import { overlayKeys, overlaySettings } from '../overlayImage/settings';
import { drawOverlay } from '../overlayImage/render';
import { OverlayPreview } from '../overlayImage/OverlayPreview';
import { readImage, renderPng } from './image';
import { BlurPreview } from '../blur/BlurPreview';
import { usePreviewFocus } from './focus';
import { startSendMotion, waitForStage } from './sendMotion';
import { renderResult } from '../blur/render';
import { defaults, visibleKeys, type Stroke } from '../blur/settings';
import './action.css';

// Keep React Flow's type and data paired when narrowing the action variant.
type ActionProps =
  | NodeProps<CanvasBlur>
  | NodeProps<CanvasGrade>
  | NodeProps<CanvasTint>
  | NodeProps<CanvasOverlay>
  | NodeProps<CanvasFilter>
  | NodeProps<CanvasShader>;
const actions = {
  blur: { name: '模糊', icon: Droplet, suffix: '-blur.png' },
  'color-grade': { name: '色彩校正', icon: Palette, suffix: '-graded.png' },
  'color-tint': { name: '颜色着色', icon: PaintBucket, suffix: '-tinted.png' },
  'overlay-image': { name: '覆盖图片', icon: Layers, suffix: '-overlay.png' },
  'image-filter': { name: '图像滤镜', icon: Blend, suffix: '-filtered.png' },
  'shader-effect': { name: '着色器效果', icon: Blend, suffix: '-shaded.png' },
};
const empty: Stroke[] = [];
export function ImageActionNode({ id, type, data, selected, isConnectable, deletable }: ActionProps) {
  const edges = useEdges();
  const routed = useMemo(() => routedEdges(edges), [edges]);
  const overlay = useMemo(() => type === 'overlay-image' ? overlaySettings(data.settings) : undefined, [type, data]);
  const upper = overlay && routed.find(edge => edge.target === id && edge.targetHandle === 'image-1');
  const upperSource = useNodesData<CanvasImage>(upper?.source ?? '');
  const layer = upperSource?.type === 'sunburst' ? selectedImageResult(upperSource) : undefined;
  const incoming = routed.find((edge) => edge.target === id && edge.targetHandle === 'image-0');
  const source = useNodesData<CanvasImage>(incoming?.source ?? '');
  const asset = source?.type === 'sunburst' ? selectedImageResult(source) : undefined;
  const ready = !!asset && (!overlay || !!layer);
  const inputs = [{ label: overlay ? '底图' : '源图片', edge: incoming, file: asset }];
  if (overlay) inputs.push({ label: '叠加图', edge: upper, file: layer });
  const ports = useMagneticPorts();
  const { updateNodeData, setNodes, setEdges, getEdges, getNode, getNodesBounds, getIntersectingNodes } =
    useReactFlow<AppNode>();
  const single = useStore((state) => selected && !state.nodes.some((n) => n.selected && n.id !== id));
  const locked = !!data.locked || !deletable;
  const blur = type === 'blur' ? data : undefined;
  const grade = type === 'color-grade' ? data : undefined;
  const tint = type === 'color-tint' ? data : undefined;
  const filter = type === 'image-filter' ? data.settings : undefined;
  const filterValues = useMemo(() => filter && filterSettings(filter), [filter]);
  const shader = type === 'shader-effect' ? data : undefined;
  const shaderValues = useMemo(() => shaderSettings(shader?.settings), [shader?.settings]);
  const { name: action, icon: Icon, suffix } = actions[type];
  const tintSettings = useMemo(() => ({ ...tintDefaults, ...tint?.settings }), [tint?.settings]);
  const settings = { ...defaults, ...blur?.settings };
  const strokes = blur && blur.paintedAsset === asset?.id ? blur.strokes : empty;
  const gradeSettings = useMemo(() => ({ ...gradeDefaults, ...grade?.settings }), [grade?.settings]);
  // Only changes to the rendered pixels should invalidate a pending PNG.
  const renderKey = grade
    ? gradeKeys
        .filter((k) => k !== 'showScope')
        .map((k) => gradeSettings[k])
        .join(',')
    : filterValues ? filterRenderKey(filterValues) : data.settings;
  const preview = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [renderError, report] = useState('');
  // Older assets can lack dimensions. Prefer the decoded input when available.
  const [decoded, setDecoded] = useState<{ url: string; width: number; height: number }>();
  const sizeError = filterValues && asset
    ? filterSizeError(filterValues, decoded?.url === asset.url ? decoded : asset)
    : '';
  const error = sizeError || renderError;
  const root = useStore((state) => state.domNode);
  const tasks = useModelTaskStore();
  const { feedback } = tasks;
  const wire = connectedResult(id, edges, getNode);
  const output = useNodesData<CanvasImage>(wire?.target ?? '');
  const outputLocked = !!output?.data.locked;
  // Cover only the existing image. Keep its real frame, title and wires mounted
  // and reveal it once React Flow has committed the decoded replacement.
  const [refresh, setRefresh] = useState<string>();
  const card =
    refresh && root?.querySelector(`.react-flow__node[data-id="${CSS.escape(refresh)}"] .image-node-card`);
  const fill = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{
    box: ReturnType<typeof resultBounds>;
    curve: string;
    url?: string;
  }>();
  const resultLabel = '图片 · ' + data.label;
  const runButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    function retry(event: Event) {
      const ids = (event as CustomEvent<string[] | undefined>).detail;
      if (ids?.length === 1 && ids[0] === id) runButton.current?.click();
    }
    window.addEventListener(canvasRunSelectionEvent, retry);
    return () => window.removeEventListener(canvasRunSelectionEvent, retry);
  }, [id]);
  const operation = useRef<AbortController>();
  const close = useCallback(() => setEditing(false), []);
  const active = editing && ready && single && !locked;
  usePreviewFocus(active, preview, close);
  useLayoutEffect(() => {
    if (!active) close();
  }, [active, close]);
  useLayoutEffect(() => {
    report('');
    setBusy(false);
    setPending(undefined);
    setRefresh(undefined);
    return () => {
      operation.current?.abort();
      operation.current = undefined;
    };
  }, [asset?.url, asset?.id, layer?.url, layer?.id, locked, renderKey, strokes]);
  useLayoutEffect(() => {
    // Browsing a saved version leaves the pending export intact. Editing the images cancels it.
    operation.current?.abort();
  }, [wire?.id, wire?.target, outputLocked, output?.data.results]);
  function open() {
    if (!ready || locked || !isConnectable) return;
    if (!single) setNodes((nodes) => nodes.map((n) => ({ ...n, selected: n.id === id })));
    setEditing(true);
  }
  async function run() {
    if (!asset || !ready || locked || sizeError || operation.current) return;
    if (outputLocked) return;
    setRefresh(undefined);
    preview.current?.focus({ preventScroll: true });
    const abort = new AbortController();
    operation.current = abort;
    const place = (bounds: ReturnType<typeof getNodesBounds>, size: ReturnType<typeof canvasImageSize>) =>
      resultBounds(bounds, size, (rect) =>
        getIntersectingNodes(rect, true).some((n) => n.type !== 'canvas-group')
      );
    setBusy(true);
    const motion = startSendMotion(fill.current!, abort.signal);
    let staged: string | undefined;
    let committed = false;
    const finish = feedback.begin(id, 'image', data.label, abort.signal, () => abort.abort(), {
      local: true,
    });
    report('');
    try {
      const showCard = async () => {
        await waitForStage(wire ? motion.refreshDelay : motion.showCard, abort.signal);
        abort.signal.throwIfAborted();
        if (wire) return;
        const sourceBounds = getNodesBounds([id]);
        const target = place(sourceBounds, canvasImageSize('auto', asset));
        const box = { ...target, x: target.x - sourceBounds.x, y: target.y - sourceBounds.y };
        setPending({
          box,
          curve: wireCurve(
            { x: sourceBounds.width, y: sourceBounds.height / 2 },
            { x: box.x, y: box.y + box.height / 2 },
            1
          ),
        });
        await waitForStage(motion.showImage, abort.signal);
      };
      const render = async () => {
        if (overlay && layer) {
          const foreground = await readImage(layer, abort.signal);
          return renderPng(asset, overlay, (base, values, out) => drawOverlay(base, foreground, values, out), abort.signal);
        }
        if (filterValues) return renderPng(asset, filterValues, drawFilter, abort.signal);
        if (shader) return renderPng(asset, shaderValues, drawShader, abort.signal);
        if (tint) return renderPng(asset, tintSettings, drawTint, abort.signal);
        if (grade) return renderPng(asset, gradeSettings, drawGrade, abort.signal);
        return renderResult(asset, settings, strokes, abort.signal);
      };
      const [{ blob, width, height }] = await Promise.all([render(), showCard()]);
      abort.signal.throwIfAborted();
      const url = assetResources.create(blob);
      staged = url;
      const image = new window.Image();
      image.src = url;
      await image.decode();
      abort.signal.throwIfAborted();
      const next: FileAsset = {
        id: crypto.randomUUID(),
        name: asset.name.replace(/\.[^.]+$/, '') + suffix,
        kind: 'image',
        url,
        width,
        height,
        size: blob.size,
        mimeType: blob.type,
        createdAt: Date.now(),
      };
      if (wire) {
        // Keep the old image visible through slow exports and decoding.
        if (motion.refreshEmpty) setRefresh(wire.target);
        await waitForStage(motion.refreshEmpty, abort.signal);
        abort.signal.throwIfAborted();
        const currentEdges = getEdges();
        const busyNodes = new Set(
          tasks
            .getSnapshot()
            .filter(isActiveTask)
            .map((task) => task.nodeId)
        );
        setNodes((nodes) =>
          syncImageReferenceRatios(
            appendResult(nodes, wire.target, next),
            currentEdges,
            wire.target,
            busyNodes
          )
        );
      } else {
        setPending((current) => current && { ...current, url });
        await waitForStage(motion.settle, abort.signal);
        abort.signal.throwIfAborted();
        const pos = place(getNodesBounds([id]), canvasImageSize('auto', next));
        const result = createImportedCanvasImage(next, pos);
        result.data.label = resultLabel;
        const edge = {
          id: crypto.randomUUID(),
          source: id,
          target: result.id,
          ...resultHandles,
          reconnectable: false,
        };
        setNodes((nodes) => [...nodes, { ...result, selected: false }]);
        setEdges((edges) => [...edges, edge]);
      }
      committed = true;
      finish('done');
    } catch {
      if (!abort.signal.aborted) {
        const message = `无法生成${action}结果，请检查输入图片或尺寸后重试`;
        report(message);
        finish('failed', message);
        abort.abort();
      }
    } finally {
      if (!committed && staged) assetResources.discard([staged]);
      motion.finish(committed);
      if (operation.current === abort) {
        if (!committed) setRefresh(undefined);
        setBusy(false);
        operation.current = undefined;
        setPending(undefined);
      }
    }
  }
  return (
    <section
      style={cardGeometry}
      ref={ports.node}
      className={'image-node action-node' + (selected ? ' is-selected' : '') + (locked ? ' is-locked' : '')}
      data-editing={active || undefined}
    >
      <header className="image-node-heading">
        <h1>
          <Icon className="action-icon" />
          <ImageNodeTitle
            title={data.label}
            editable={single}
            locked={locked}
            onChange={(label) => updateNodeData(id, { label })}
          />
        </h1>
        <span className="image-node-model">
          <span>
            {overlay ? overlayKeys.length : filterValues
              ? visibleFilterKeys(filterValues.filter).length
              : shader
              ? visibleShaderKeys(shaderValues.effect).length
              : tint
              ? tintKeys.length
              : grade
              ? gradeKeys.length
              : visibleKeys(settings).length}{' '}
            项参数
          </span>
        </span>
      </header>
      {active && (
        <button className="action-close nodrag nopan" type="button" onClick={close}>
          <X />
          关闭<kbd>esc</kbd>
        </button>
      )}
      <div className="action-card" data-unconnected={!incoming || undefined}>
        <div
          className={'action-preview' + (active ? ' nodrag nopan nowheel' : '')}
          ref={preview}
          tabIndex={ready && !locked ? 0 : -1}
          aria-label={ready ? action + (overlay ? '，双击或按 Enter 编辑叠加图' : '图片，双击或按 Enter 交互') : undefined}
          onDoubleClick={(e) => {
            e.stopPropagation();
            open();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !active) {
              e.stopPropagation();
              open();
            }
          }}
        >
          {overlay ? (
            asset && layer ? (
              <OverlayPreview
                key={JSON.stringify([asset.id, asset.url, layer.id, layer.url])}
                base={asset} layer={layer} settings={overlay} active={active} report={report}
                change={(next) => updateNodeData(id, { settings: next })}
              />
            ) : <p className="action-preview-empty">连接底图和叠加图后即可预览</p>
          ) : sizeError ? null : asset && filterValues ? (
            <ImagePreview
              key={asset.id + asset.url}
              label={action}
              asset={asset}
              settings={filterValues}
              draw={drawFilter}
              report={report}
            />
          ) : asset && shader ? (
            <ImagePreview
              key={asset.id + asset.url}
              label={action}
              asset={asset}
              settings={shaderValues}
              draw={drawShader}
              report={report}
            />
          ) : asset && tint ? (
            <ImagePreview
              key={asset.id + asset.url}
              label={action}
              asset={asset}
              settings={tintSettings}
              draw={drawTint}
              report={report}
              readPixels
            />
          ) : asset && grade ? (
            <GradePreview
              key={asset.id + asset.url}
              asset={asset}
              settings={gradeSettings}
              scope={grade.scope}
              locked={locked}
              report={report}
              onScope={(scope) => updateNodeData(id, { scope })}
              hide={() => updateNodeData(id, { settings: { ...grade.settings, showScope: false } })}
            />
          ) : asset ? (
            <BlurPreview
              key={asset.id + asset.url}
              asset={asset}
              settings={settings}
              strokes={strokes}
              active={active}
              report={report}
              commit={(stroke) =>
                updateNodeData(id, { paintedAsset: asset.id, strokes: [...strokes, stroke] })
              }
            />
          ) : incoming ? (
            <Image />
          ) : (
            <p className="action-preview-empty">连接图片后即可预览</p>
          )}
          {ready && !active && !locked && (
            <div className="action-hint">
              <span>
                <MousePointerClick />
              </span>
              <span>双击进行交互</span>
            </div>
          )}
        </div>
        <div className="action-inputs">
          输入
          {inputs.map(({ label, edge, file }) => (
            <div key={label} className="action-file" data-empty={!edge || undefined}>
              {file ? (
                <>
                  <img src={file.url} alt="" draggable={false}
                    onLoad={filterValues ? ({ currentTarget: image }) => {
                      setDecoded({ url: file.url, width: image.naturalWidth, height: image.naturalHeight });
                    } : undefined}
                  />
                  <span title={file.name}>{overlay && label + ' · '}{file.name}</span>
                  <Check />
                </>
              ) : edge ? (
                <span>{overlay && label + ' · '}等待上游图片</span>
              ) : (
                <>
                  <div className="action-source-icon" aria-hidden="true"><Image /></div>
                  <span>{label}</span>
                </>
              )}
            </div>
          ))}
        </div>
        <footer>
          <button
            type="button"
            ref={runButton}
            className="action-run nodrag nopan"
            aria-label={'运行' + action}
            title={outputLocked ? '请先解锁已连接的结果图片' : sizeError || '运行' + action}
            aria-busy={busy}
            disabled={locked || outputLocked || !ready || !!sizeError || busy}
            onClick={run}
          >
            {busy ? (
              <LoaderCircle className="action-spinner" />
            ) : (
              <ArrowRight />
            )}
          </button>
        </footer>
        <div
          className="action-progress"
          role={busy ? 'progressbar' : undefined}
          aria-label={busy ? '正在处理' + action + '图片' : undefined}
        >
          <div ref={fill} />
        </div>
      </div>
      <div className="image-node-ports">
        <div className="image-node-inputs">
          {inputs.map(({ label, edge }, index) => (
            <button
              key={label}
              type="button"
              ref={index ? ports.secondInput : ports.input}
              className="image-node-input"
              data-connection-port="image"
              data-connected={!!edge}
              aria-label={action + (overlay ? label : '图片') + '输入'}
              disabled={!isConnectable || locked}
            >
              <span className="image-node-port-label"><Image />{label}</span>
              <InputPortRing />
              <Handle type="target" position={Position.Left} id={'image-' + index}
                isConnectable={isConnectable && !locked} />
            </button>
          ))}
        </div>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        id={resultHandles.sourceHandle}
        isConnectable={false}
        className="action-result-anchor"
      />
      {refresh &&
        card &&
        wire?.target === refresh &&
        createPortal(
          <div
            className="action-refresh"
            aria-hidden="true"
            data-ready={!busy}
            onAnimationEnd={() => setRefresh(undefined)}
          />,
          card
        )}
      {pending && (
        <div className="action-pending" role="status" aria-label={'正在生成' + action + '图片'}>
          <svg width="1" height="1">
            <path d={pending.curve} />
          </svg>
          <div
            style={{
              left: pending.box.x,
              top: pending.box.y,
              width: pending.box.width,
              height: pending.box.height,
            }}
          >
            <header className="image-node-heading">
              <h1>
                <ImagePromptIcon name="image" />
                <span>{resultLabel}</span>
              </h1>
            </header>
            {pending.url && <img src={pending.url} alt="" />}
          </div>
        </div>
      )}
      {error && (
        <div className="canvas-image-error" role="alert">
          {error}
        </div>
      )}
    </section>
  );
}
