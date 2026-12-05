import { useRef, useState, type KeyboardEvent } from 'react';
import { batchSlots } from '../../nodes/batch';
import { imageGridLimit, type ImageGridMode, type ImageGridSize } from '../../nodes/imageGridSplit';

const grid = Array.from({ length: imageGridLimit * imageGridLimit }, (_, index) => ({
  rows: Math.floor(index / imageGridLimit) + 1,
  columns: index % imageGridLimit + 1,
}));
const modes = [{ id: 'nodes', label: '独立节点' }, { id: 'batch', label: '批量' }] as const;
const directions = {
  ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0],
} as const;

export function ImageGridPicker({ onSelect }: { onSelect: (size: ImageGridSize, mode: ImageGridMode) => void }) {
  const [mode, setMode] = useState<ImageGridMode>('nodes');
  const [preview, setPreview] = useState<ImageGridSize>();
  const cells = useRef<HTMLDivElement>(null);
  const limit = batchSlots.length;
  const exceedsLimit = (size: ImageGridSize) => mode === 'batch' && size.rows * size.columns > limit;

  function onGridKeyDown(event: KeyboardEvent<HTMLButtonElement>, { rows, columns }: ImageGridSize) {
    const direction = directions[event.key as keyof typeof directions];
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    const nextRow = Math.max(1, Math.min(imageGridLimit, rows + direction[0]));
    const nextColumn = Math.max(1, Math.min(imageGridLimit, columns + direction[1]));
    cells.current?.querySelectorAll('button')[(nextRow - 1) * imageGridLimit + nextColumn - 1]?.focus();
  }

  return <div onKeyDown={event => {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    if (cells.current?.contains(event.target as Node)) {
      event.currentTarget.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    } else {
      cells.current?.querySelector('button')?.focus();
    }
  }}>
    <div className="image-grid-modes" role="group" aria-label="切分模式">
      {modes.map(({ id, label }) => <button key={id} type="button" aria-pressed={id === mode}
        onClick={() => setMode(id)} onFocus={() => setPreview(undefined)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            event.stopPropagation();
            cells.current?.querySelector('button')?.focus();
          } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            const other = event.key === 'ArrowRight' ? 'batch' : 'nodes';
            event.preventDefault();
            event.stopPropagation();
            setMode(other);
            event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-mode="${other}"]`)?.focus();
          }
        }} data-mode={id}>{label}</button>)}
    </div>
    <div ref={cells} className="image-grid-cells" role="group" aria-label="选择网格尺寸"
      style={{ gridTemplateColumns: `repeat(${imageGridLimit}, minmax(0, 1fr))` }}
      onPointerLeave={() => setPreview(undefined)}>
      {grid.map((size, index) => {
        const { rows, columns } = size;
        const disallowed = exceedsLimit(size);
        const highlighted = preview && rows <= preview.rows && columns <= preview.columns;
        return <button key={index} type="button" tabIndex={index === 0 ? 0 : -1}
          aria-label={`${rows} 行 ${columns} 列`} aria-disabled={disallowed || undefined}
          data-highlighted={highlighted || undefined}
          onPointerEnter={() => setPreview(size)} onFocus={() => setPreview(size)}
          onKeyDown={event => onGridKeyDown(event, size)}
          onClick={() => { if (!disallowed) onSelect(size, mode); }} />;
      })}
    </div>
    <div className="image-grid-caption">
      {preview ? `${preview.rows} × ${preview.columns}${exceedsLimit(preview) ? ` · 批量最多 ${limit} 项` : ''}` : '选择网格尺寸'}
    </div>
  </div>;
}
