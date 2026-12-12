import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { assetResources, nodeAssetUrls } from '../../nodes/assetResources';
import { isTechnique, type CanvasTechnique, type TechniqueData } from '../../nodes/technique';
import type { AppNode } from '../../nodes/types';
import { WorkflowStorage } from '../../persistence/workflowStorage';
import { useCanvasNotifications } from '../CanvasNotificationsContext';
import { mergeTechniques, techniqueTemplate } from './techniqueLibrary';
import { seedTechniqueSettings } from './techniquePreferences';

// Separate from project storage so deleting a canvas node cannot remove a saved technique.
export function useTechniqueLibrary(initialNodes: AppNode[]) {
  const { show } = useCanvasNotifications();
  const [items, setItems] = useState(() => mergeTechniques([], initialNodes));
  const owner = useRef(Symbol('technique library'));
  const write = useRef<(item: CanvasTechnique) => void>();
  useLayoutEffect(() => {
    const key = owner.current;
    assetResources.adopt(key, nodeAssetUrls(items));
    return () => assetResources.release(key);
  }, [items]);

  useEffect(() => {
    seedTechniqueSettings(initialNodes);
    const storage = new WorkflowStorage('momoflow-techniques');
    let live = true;
    let library: CanvasTechnique[] = [];
    const report = () => {
      if (live)
        show({
          kind: 'node-notice',
          key: 'node-action',
          title: '技法库同步失败',
          description: '请检查浏览器存储空间后刷新页面。当前画布上的技法仍可使用。',
        });
    };
    const persist = () =>
      storage.save({
        nodes: library,
        edges: [],
        colorMode: 'dark',
        viewport: { x: 0, y: 0, zoom: 1 },
      });
    const load = storage.load().then(async (snapshot) => {
      const saved = snapshot?.nodes.filter(isTechnique) ?? [];
      library = mergeTechniques(saved, initialNodes);
      if (!live) return;
      setItems(library);
      if (library.length !== saved.length) await persist();
    });
    let queue = load.catch(report);
    write.current = (item) => {
      const release = assetResources.retain(nodeAssetUrls([item]));
      queue = queue
        .then(async () => {
          await load;
          library = [item, ...library.filter((other) => other.id !== item.id)];
          if (live) setItems(library);
          await persist();
        })
        .catch(report)
        .finally(release);
    };
    return () => {
      live = false;
      write.current = undefined;
      void queue.finally(() => storage.dispose());
    };
  }, [initialNodes, show]);

  const save = useCallback((data: TechniqueData) => {
    write.current?.(techniqueTemplate(data, data.techniqueId ?? crypto.randomUUID()));
  }, []);
  return { items, save };
}
