import { Merge, Zap } from 'lucide-react';
import { BatchCollectionIcon } from '../BatchIcon';

const tools = {
  actions: { label: '动作', icon: Zap },
  batch: { label: '批量', icon: BatchCollectionIcon },
  router: { label: '路由', icon: Merge },
};
export type Tool = keyof typeof tools;

export function ToolIcon({ tool, size }: { tool: Tool; size: number }) {
  const Icon = tools[tool].icon;
  return <Icon size={size} fill={tool === 'actions' ? 'currentColor' : 'none'} aria-hidden="true" />;
}

export function ToolTile({ tool, count, onEditQuantity, onSelect }: {
  tool: Tool;
  count: number;
  onEditQuantity?: () => void;
  onSelect: () => void;
}) {
  return <button type="button" role="menuitem" className="flora-add-node-item flora-tool-tile"
    data-tool={tool} data-type={tool === 'actions' ? undefined : tool}
    aria-description={tool === 'actions' ? '打开动作列表' : onEditQuantity ? '右键或按方向右键设置创建数量' : undefined}
    onContextMenu={onEditQuantity} onClick={onSelect}>
    <span className="flora-add-node-badge"><ToolIcon tool={tool} size={14} /></span>
    <span className="flora-add-node-title">
      {tools[tool].label}{tool === 'actions' && <span className="flora-add-node-new" />}{count > 1 && ` ×${count}`}
    </span>
  </button>;
}
