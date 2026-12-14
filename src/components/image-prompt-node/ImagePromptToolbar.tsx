import { ImportedMediaToolbar } from './ImportedMediaToolbar';
import { NodeToolbarTooltip, NodeToolbarTooltipScope } from '../NodeToolbarTooltip';
import { NodeColorTagButton } from '../NodeColorTagButton';
import { ImagePromptAspectRatioMenu } from './ImagePromptAspectRatioMenu';
import { ImagePromptModelMenu, ImagePromptModelBrand } from './ImagePromptModelMenu';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useControllableValue } from './useControllableValue';
import { defaultPinnedImageModelIds, imagePromptModels, inpaintModels, defaultImagePromptModelSelection, type ImagePromptModelSelection, type ImagePromptModelId } from './imagePromptModels';
import { ImagePromptIcon } from './ImagePromptIcon';
import { Zap } from 'lucide-react';
import { ImageToolsMenu } from './ImageToolsMenu';
import type { ImageGridMode, ImageGridSize } from '../../nodes/imageGridSplit';
import type { ImageActionNodeType } from '../../nodes/imageQuickActions';
import './image-prompt-toolbar.css';

function stopToolbarNavigation(event: KeyboardEvent<HTMLDivElement>) {
  if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape'].includes(event.key)) {
    event.stopPropagation();
  }
}

export interface ImagePromptToolbarProps {
  editButton?: ReactNode;
  textModelPicker?: ReactNode;
  textHasOutput?: boolean;
  modelLabel?: string;
  modelSelection?: ImagePromptModelSelection;
  defaultModelSelection?: ImagePromptModelSelection;
  pinnedModels?: ImagePromptModelId[];
  onPinnedModelsChange?: (models: ImagePromptModelId[]) => void;
  onModelSelectionChange?: (selection: ImagePromptModelSelection) => void;
  onModelMenuOpenChange?: (open: boolean) => void;
  aspectRatio?: string;
  aspectRatioChoices?: readonly string[];
  defaultAspectRatio?: string;
  onAspectRatioChange?: (ratio: string) => void;
  onAspectRatioMenuOpenChange?: (open: boolean) => void;
  hidden?: boolean;
  locked?: boolean;
  onLockedChange?: (locked: boolean) => void;
  onModelClick?: () => void;
  onAspectRatioClick?: () => void;
  onToolsClick?: () => void;
  onCrop?: () => void;
  onDraw?: () => void;
  onUpscale?: () => void;
  onSplitGrid?: (size: ImageGridSize, mode: ImageGridMode) => void;
  onAddAction?: (type: ImageActionNodeType) => void;
  onRemoveBackground?: () => void;
  onOutpaint?: () => void;
  outpaintActive?: boolean;
  onInpaint?: () => void;
  cropActive?: boolean;
  drawActive?: boolean;
  removeBackgroundActive?: boolean;
  inpaintActive?: boolean;
  cropDisabled?: boolean;
  inpaintOnly?: boolean;
  onReplaceImage?: () => void;
  onPreviewImage?: () => void;
  replaceDisabled?: boolean;
  onDownload?: () => void;
  downloadDisabled?: boolean;
  className?: string;
}

export function ImagePromptToolbar({
  modelLabel, modelSelection, defaultModelSelection = defaultImagePromptModelSelection, onModelSelectionChange, onModelMenuOpenChange, aspectRatio: aspectRatioValue, defaultAspectRatio = '1:1', onAspectRatioChange, onAspectRatioMenuOpenChange, locked = false,
  hidden = false, aspectRatioChoices, onLockedChange, onModelClick, onAspectRatioClick, onToolsClick,
  pinnedModels, onPinnedModelsChange, onDownload, downloadDisabled = true, onReplaceImage, onPreviewImage, replaceDisabled = false,
  className = '',
  editButton, textModelPicker, textHasOutput = false,
  onCrop, onDraw, onUpscale, onSplitGrid, onAddAction, onRemoveBackground, onInpaint, onOutpaint, outpaintActive = false, cropActive = false, drawActive = false, removeBackgroundActive = false, inpaintActive = false, cropDisabled = false, inpaintOnly = false,
}: ImagePromptToolbarProps) {
  const [selection, setSelection] = useControllableValue(modelSelection, defaultModelSelection, onModelSelectionChange);
  const [aspectRatio, setAspectRatio] = useControllableValue(aspectRatioValue, defaultAspectRatio, onAspectRatioChange);
  const [openMenu, setOpenMenu] = useState<'model' | 'aspect' | null>(null);
  const menuOpen = openMenu === 'model';
  const aspectMenuOpen = openMenu === 'aspect';
  const aspectTrigger = useRef<HTMLButtonElement>(null);
  const aspectMenuId = useId();
  const aspectTriggerId = useId();
  const [localPins, setLocalPins] = useState<ImagePromptModelId[]>(() => [...defaultPinnedImageModelIds]);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const activeModel = imagePromptModels.find(model => model.id === selection.modelIds[0]);
  const label = modelLabel ?? (selection.autoSelect ? '自动选择模型' : selection.modelIds.length > 1 ? `${selection.modelIds.length} 个模型` : activeModel?.name);
  const closeMenu = useCallback((restoreFocus = false) => {
    setOpenMenu(null);
    onModelMenuOpenChange?.(false);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }, [onModelMenuOpenChange]);
  const closeAspectMenu = useCallback((restoreFocus = false) => {
    setOpenMenu(null);
    onAspectRatioMenuOpenChange?.(false);
    if (restoreFocus) aspectTrigger.current?.focus({ preventScroll: true });
  }, [onAspectRatioMenuOpenChange]);
  function openModelMenu() {
    if (aspectMenuOpen) closeAspectMenu();
    setOpenMenu('model');
    onModelMenuOpenChange?.(true);
  }
  function openAspectMenu() {
    if (menuOpen) closeMenu();
    setOpenMenu('aspect');
    onAspectRatioMenuOpenChange?.(true);
  }
  useEffect(() => {
    if (locked || hidden) {
      if (menuOpen) closeMenu();
      if (aspectMenuOpen) closeAspectMenu();
    }
  }, [locked, hidden, menuOpen, aspectMenuOpen, closeMenu, closeAspectMenu]);
  if (hidden) return null;
  const imageTools = <ImageToolsMenu onCrop={onCrop} onDraw={onDraw} onUpscale={onUpscale} onSplitGrid={onSplitGrid} onAddAction={onAddAction} onRemoveBackground={onRemoveBackground} onInpaint={onInpaint} onOutpaint={onOutpaint}
    active={outpaintActive ? 'outpaint' : cropActive ? 'crop' : drawActive ? 'draw' : inpaintActive ? 'inpaint' : removeBackgroundActive ? 'remove-background' : undefined} disabled={locked || cropDisabled} />;
  const imageToolsWithEdit = <>{imageTools}{editButton && <><span className="image-node-separator" />{editButton}</>}</>;
  const modelPicker = <><NodeToolbarTooltip label="选择图像模型"><button ref={trigger} type="button" className="image-node-toolbar-label" aria-label={`选择图像模型：${label}`} aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls={menuOpen ? menuId : undefined} disabled={locked}
    onClick={() => { onModelClick?.(); if (menuOpen) closeMenu(); else openModelMenu(); }}
    onKeyDown={event => { if (event.key === 'ArrowDown' && !menuOpen) { event.preventDefault(); openModelMenu(); } }}>
    <ImagePromptModelBrand brand={activeModel?.brand ?? 'openai'} />{label}<ImagePromptIcon name="chevron" />
  </button></NodeToolbarTooltip>
    {menuOpen && !locked && <ImagePromptModelMenu models={inpaintOnly ? inpaintModels : imagePromptModels}
      singleSelection={inpaintOnly} id={menuId} anchor={trigger} selection={selection} onChange={setSelection}
      pinned={pinnedModels ?? localPins} onPinnedChange={onPinnedModelsChange ?? setLocalPins} onClose={closeMenu} />}</>;
  if (onReplaceImage) return <ImportedMediaToolbar kind="image" className={className}
    tools={<>{inpaintOnly && <>{modelPicker}<span className="image-node-separator" /></>}{imageToolsWithEdit}</>}
    onReplace={onReplaceImage} replaceDisabled={locked || replaceDisabled} onPreview={onPreviewImage}
    onDownload={downloadDisabled ? undefined : onDownload} />;
  return (
    <NodeToolbarTooltipScope><div className={`image-node-toolbar ${className}`} role="toolbar" aria-label={textModelPicker ? 'Text node tools' : 'Image node tools'} onKeyDown={stopToolbarNavigation}>
      {!outpaintActive && (textModelPicker ?? <>{modelPicker}
      <span className="image-node-separator" />
      <NodeToolbarTooltip label="画面比例"><button ref={aspectTrigger} id={aspectTriggerId} type="button" className="image-node-toolbar-label" aria-label={`选择画面比例：${aspectRatio === 'auto' ? '自动' : aspectRatio}`} aria-haspopup="menu" aria-expanded={aspectMenuOpen} aria-controls={aspectMenuOpen ? aspectMenuId : undefined} disabled={locked}
        onClick={() => { onAspectRatioClick?.(); if (aspectMenuOpen) closeAspectMenu(); else openAspectMenu(); }}
        onKeyDown={event => { if (event.key === 'ArrowDown' && !aspectMenuOpen) { event.preventDefault(); openAspectMenu(); } }}>
        {aspectRatio === 'auto' ? '自动' : aspectRatio}<ImagePromptIcon name="chevron" />
      </button></NodeToolbarTooltip>
      {aspectMenuOpen && !locked && <ImagePromptAspectRatioMenu id={aspectMenuId} labelledBy={aspectTriggerId} anchor={aspectTrigger} value={aspectRatio} choices={aspectRatioChoices} onChange={setAspectRatio} onClose={closeAspectMenu} />}</>)}
      {!outpaintActive && <span className="image-node-separator" />}
      {textModelPicker ? <NodeToolbarTooltip label="工具"><button type="button" className="image-node-toolbar-label image-node-tools-label" aria-disabled="true" onClick={onToolsClick}><ImagePromptIcon name="tools" />Tools<ImagePromptIcon name="chevron" /></button></NodeToolbarTooltip>
        : imageToolsWithEdit}
      <span className="image-node-separator" />
      {textModelPicker && !textHasOutput && <NodeToolbarTooltip label="运行选项"><button type="button" aria-label="运行选项" aria-disabled="true"><Zap size={16} aria-hidden="true" /></button></NodeToolbarTooltip>}
      <NodeToolbarTooltip label={locked ? '解锁节点' : '锁定节点'}><button type="button" aria-label="Lock node" aria-pressed={locked} onClick={() => onLockedChange?.(!locked)}><ImagePromptIcon name="unlock" /></button></NodeToolbarTooltip>
      <span className="image-node-separator" />
      <NodeColorTagButton />
      {textModelPicker ? <><span className="image-node-separator" /><NodeToolbarTooltip label="添加到素材库"><button type="button" aria-label="添加到素材库" aria-disabled="true"><ImagePromptIcon name="folder" /></button></NodeToolbarTooltip>{textHasOutput && <NodeToolbarTooltip label="发送文本"><button type="button" aria-label="发送文本" aria-disabled="true"><ImagePromptIcon name="send-image" /></button></NodeToolbarTooltip>}<span className="image-node-separator" /><NodeToolbarTooltip label="评论"><button type="button" aria-label="评论" aria-disabled="true"><ImagePromptIcon name="comment" /></button></NodeToolbarTooltip></>
        : <NodeToolbarTooltip label="下载图片"><button type="button" className="image-node-download" aria-label="Download" onClick={onDownload} disabled={downloadDisabled}><ImagePromptIcon name="download" /></button></NodeToolbarTooltip>}
    </div></NodeToolbarTooltipScope>
  );
}
