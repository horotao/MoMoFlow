import { Joystick } from 'lucide-react';
import { useMemo } from 'react';
import { characterLockListing } from '../../nodes/characterLockListing';
import type { CanvasTechnique } from '../../nodes/technique';
import { characterLockGraph } from '../technique/characterLock';
import { depthMapId, depthMapTemplate } from '../technique/depthMap';
import { normalMapId, normalMapTemplate } from '../technique/normalMap';
import { techniqueTemplate } from '../technique/techniqueLibrary';
import reference from './assets/character-lock/reference.webp';
import swapPoster from './assets/swap-background/poster.jpg';
import { swapBackgroundId } from '../../nodes/swapBackgroundExample';
import { swapBackgroundTemplate } from '../technique/swapBackground';
import { TechniquePreview } from './TechniquePreview';

const mapTechniques = new Map([
  [normalMapId, { template: normalMapTemplate, aliases: ['normal map', 'normalmap'] }],
  [depthMapId, { template: depthMapTemplate, aliases: ['depth map', 'depthmap'] }],
]);

export type TechniqueMenu = {
  items: CanvasTechnique[];
  initial?: boolean;
  insert: (item: CanvasTechnique) => void;
  build: () => void;
};

export function TechniqueList({ menu, term, close }: { menu: TechniqueMenu; term: string; close: () => void }) {
  const featured = useMemo(() => {
    const items: CanvasTechnique[] = [];
    if (!menu.items.some((item) => item.id === 'character-lock' || item.data.name === characterLockListing.name)) {
      const { data, id } = characterLockGraph();
      items.push(techniqueTemplate(data, id));
    }
    if (!menu.items.some((item) => item.id === swapBackgroundId)) {
      items.push(swapBackgroundTemplate(window.location.origin));
    }
    for (const [id, { template }] of mapTechniques) {
      if (!menu.items.some((item) => item.id === id)) items.push(template(window.location.origin));
    }
    return items;
  }, [menu.items]);
  const matches = (item: CanvasTechnique) =>
    [
      item.data.name,
      item.data.description,
      ...(item.id === swapBackgroundId ? ['swap background'] : []),
      ...(mapTechniques.get(item.id)?.aliases ?? []),
      ...item.data.inputs.map((slot) => slot.name),
      ...item.data.outputs.map((slot) => slot.name),
    ].some((text) => text.toLowerCase().includes(term));
  const saved = menu.items.filter(matches);
  const builtins = featured.filter(matches);
  function group(label: string, items: CanvasTechnique[], offset: number) {
    if (!items.length) return null;
    return (
      <div className="flora-add-node-group" role="group" aria-label={label}>
        <div className="flora-technique-heading">{label}</div>
        {items.map((item, index) => {
          const number = offset + index + 1;
          const shortcut = number <= 9 ? String(number) : undefined;
          const characterLock =
            item.id === 'character-lock' ||
            (item.data.name === characterLockListing.name && item.data.description === characterLockListing.description);
          const cover = item.id === swapBackgroundId && item.data.cover?.endsWith('/techniques/swap-background/result.jpg')
            ? swapPoster
            : item.data.cover || item.data.outputs.find((slot) => slot.kind === 'image')?.presets[0] ||
            (characterLock ? reference : undefined);
          const row = (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className="flora-add-node-item flora-add-node-action flora-technique-item"
              aria-keyshortcuts={shortcut}
              onClick={() => {
                menu.insert(item);
                close();
              }}
            >
              <span className="flora-technique-cover">
                {cover ? <img src={cover} alt="" draggable={false} /> : <Joystick size={18} />}
              </span>
              <span className="flora-technique-name">{item.data.name}</span>
              {shortcut && <span aria-hidden="true">{shortcut}</span>}
            </button>
          );
          const isMap = mapTechniques.has(item.id);
          if (!isMap && item.id !== swapBackgroundId && !characterLock) return row;
          const demo = isMap ? 'map' : item.id === swapBackgroundId ? 'swap' : 'character';
          return <TechniquePreview key={item.id} item={item} demo={demo}>{row}</TechniquePreview>;
        })}
      </div>
    );
  }
  return (
    <>
      {group('最近使用', saved, 0)}
      {group('精选', builtins, saved.length)}
      {!saved.length && !builtins.length && (
        <div className="flora-add-node-empty" role="status">
          未找到匹配的技法
        </div>
      )}
    </>
  );
}
