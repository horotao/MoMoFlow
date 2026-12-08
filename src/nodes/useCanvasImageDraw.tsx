import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useReactFlow, useUpdateNodeInternals } from '@xyflow/react';
import { nodeNoticeId, useCanvasNotifications } from '../components/CanvasNotificationsContext';
import { ImageDrawEditor } from '../components/image-prompt-node/ImageDrawEditor';
import { selectedImageResult } from './annotationGraph';
import { assetResources } from './assetResources';
import { canvasImageSize, hasImageDimensions } from './canvasImageGeometry';
import { measureAsset } from './fileMedia';
import { renderDrawnImageAsset, type DrawShape } from './imageDraw';
import { createImportedCanvasImage } from './importCanvasImage';
import { isCanvasImageNode, isNodeLocked, type AppNode, type FileAsset } from './types';

export function useCanvasImageDraw(id: string, asset?: FileAsset, disabled = false) {
  const flow = useReactFlow<AppNode>();
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const internals = useUpdateNodeInternals();
  const [source, setSource] = useState<FileAsset>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const noticeKey = `${id}:draw`;
  const operation = useRef(0);
  const mounted = useRef(true);
  const restoreFocus = useRef(false);
  const active = Boolean(source && !disabled && asset?.id === source.id && asset.url === source.url);
  const size = active && source ? canvasImageSize('auto', source) : undefined;

  useEffect(() => {
    const guard = operation;
    mounted.current = true;
    return () => {
      mounted.current = false;
      guard.current++;
    };
  }, []);

  useLayoutEffect(() => {
    internals(id);
  }, [id, internals, active, size?.width, size?.height]);

  useEffect(() => {
    if (source && !active) {
      operation.current++;
      setSource(undefined);
      setSaving(false);
    }
  }, [source, active]);

  useLayoutEffect(() => {
    if (source || !restoreFocus.current) return;
    restoreFocus.current = false;
    document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"] .image-node-tools-label`)?.focus({ preventScroll: true });
  }, [id, source]);

  const matches = useCallback((image: FileAsset) => {
    const node = flow.getNode(id);
    if (!node || !isCanvasImageNode(node) || isNodeLocked(node) || (node.parentId && isNodeLocked(flow.getNode(node.parentId)))) {
      return false;
    }
    const displayed = selectedImageResult(node);
    return displayed?.id === image.id && displayed.url === image.url;
  }, [flow, id]);

  const open = useCallback(async () => {
    if (!asset || disabled || active) return;
    const token = ++operation.current;
    setError('');
    dismissNotice(nodeNoticeId(noticeKey));
    const measured = hasImageDimensions(asset) ? asset : await measureAsset(asset);
    if (!mounted.current || token !== operation.current || !matches(asset)) return;
    if (!hasImageDimensions(measured)) {
      showNotice({ kind: 'node-notice', key: noticeKey, title: '图片绘制失败', description: '无法读取原图，请重试。' });
      return;
    }
    flow.setNodes(nodes => nodes.map(node => ({ ...node, selected: node.id === id })));
    setSource(measured);
  }, [active, asset, disabled, dismissNotice, flow, id, matches, noticeKey, showNotice]);

  const close = useCallback((focus = true) => {
    operation.current++;
    restoreFocus.current = focus;
    setSaving(false);
    setError('');
    setSource(undefined);
  }, []);

  async function apply(shapes: readonly DrawShape[]) {
    if (!source || !size || !active || saving) return;
    if (!shapes.length) {
      close();
      return;
    }
    const token = ++operation.current;
    setSaving(true);
    setError('');
    let drawn: FileAsset | undefined;
    let committed = false;
    try {
      drawn = await renderDrawnImageAsset(source, shapes, size);
      if (!mounted.current || token !== operation.current || !matches(source)) return;
      const bounds = flow.getNodesBounds([id]);
      const x = bounds.x + bounds.width + 64;
      const y = bounds.y;
      const sourceNode = flow.getNode(id);
      const sourceLabel = sourceNode && isCanvasImageNode(sourceNode) ? sourceNode.data.label?.trim() : '';
      const created = createImportedCanvasImage(drawn, { x, y });
      created.data = {
        ...created.data,
        label: sourceLabel ? `${sourceLabel} 绘制` : '绘制',
      };
      flushSync(() => {
        close(false);
        flow.setNodes(nodes => [
          ...nodes.map(current => current.selected ? { ...current, selected: false } : current),
          created,
        ]);
      });
      committed = true;
    } catch (cause) {
      if (mounted.current && token === operation.current) {
        setSaving(false);
        setError(cause instanceof Error ? cause.message : '绘制保存失败，请重试。');
      }
    } finally {
      if (drawn && !committed) assetResources.discard([drawn.url]);
    }
  }

  return {
    open,
    active,
    size,
    label: active ? '绘制中' : undefined,
    editor: active && source && size ? (
      <ImageDrawEditor
        source={source}
        size={size}
        saving={saving}
        error={error}
        onApply={shapes => void apply(shapes)}
        onCancel={close}
        onError={() => {
          close();
          showNotice({ kind: 'node-notice', key: noticeKey, title: '图片绘制失败', description: '无法读取原图，请重试。' });
        }}
      />
    ) : null,
  };
}
