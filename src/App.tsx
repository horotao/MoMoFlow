import { isTechnique, type TechniqueData, type TechniqueSourceGraph } from './nodes/technique.ts';
import { applyTechniqueUpdate, createTechniqueSourceGraph } from './nodes/techniqueSource.ts';
import { dismissEmptyImageElementEditors } from './components/image-prompt-node/ImageElementEditorContext';
import { ImageElementEditorProvider } from './components/image-element-editor/ImageElementEditorProvider';
import { ActionInspector } from './nodes/actionNode/shared/ImageActionInspector';
import { CanvasNodeActions, type NodeMenuLocation } from './components/CanvasNodeActions';
import { isNodeClipboard, readNodeGraph } from './nodes/nodeClipboard';
import { CanvasPortPointerContext, useCanvasPortPointer } from './components/image-prompt-node/canvasPortPointer';
import { CanvasColorTags } from './components/CanvasColorTags';
import { CanvasNotificationsProvider } from './components/CanvasNotifications';
import { nodeNoticeId, useCanvasNotifications } from './components/CanvasNotificationsContext';
import './components/canvas-right-panels.css';
import { CanvasColorTagContext } from './components/CanvasColorTagContext';
import { changeColorTags, changeSelectedColorTags, nodeColorTags, type ColorTag } from './nodes/colorTags';
import { toggleSelectionLock } from './nodes/nodeLocks';
import { useCanvasNodeContents } from './nodes/useCanvasNodeContents';
import { CanvasMentionContext } from './nodes/CanvasMentionContext';
import { editPromptMentions, pruneChangedInputMentions, type MentionEdit, type MentionSources } from './nodes/promptMentions';
import { animateMentionWire } from './edges/mentionWireAnimation';
import { preventCanvasImageDrag, withCanvasImageDrag } from './components/canvasImageDrag';
import { useCanvasModalPointerBlock } from './components/useCanvasModalPointerBlock';
import { ImageInspector } from './components/image-prompt-node/ImageInspector';
import { ImageInspectorElement } from './components/image-prompt-node/ImageInspectorContext';
import { TextInspector } from './components/image-prompt-node/TextInspector';
import { restoreSunburstData } from './nodes/sunburstClipboard';
import { CanvasNavigation, canvasMinZoom, canvasMaxZoom, type ZoomTarget } from './components/CanvasNavigation';
import { CanvasViewportRecovery } from './components/CanvasViewportRecovery';
import { TechniqueDetails } from './components/technique/TechniqueNode';
import { useTechniqueLibrary } from './components/technique/useTechniqueLibrary';
import { insertTechnique } from './components/technique/techniqueLibrary';
import { TechniqueEditCanvas } from './components/technique/TechniqueEditCanvas';
import { TechniqueBuilder } from './components/technique/TechniqueBuilder';
import { TechniqueSourceOverlay } from './components/technique/TechniqueSourceOverlay';
import { CanvasSidebar, type CanvasTool } from './components/CanvasSidebar';
import { CanvasNodeSearch } from './components/CanvasNodeSearch';
import { GenerationHistory } from './components/generation-history/GenerationHistory';
import { placeHistory } from './components/generation-history/historyActions';
import type { HistoryItem } from './components/generation-history/history';
import type { SelectionConnectionMenu } from './components/CanvasSelectionOutput';
import { selectionConnectionChoices, selectionTargetSize } from './nodes/selectionConnections';
import { CanvasSelectionOutline, CanvasSelectionToolbar } from './components/CanvasSelectionToolbar';
import { groupSelectedNodes, settleGroupDrop } from './nodes/canvasGroups';
import { duplicateDragChanges, duplicateNodes } from './nodes/duplicateNodes';
import { requestCanvasRun } from './nodes/selectionGeneration';
import { alignSelectedNodes, arrangeSelectedNodes, isArrangeShortcut } from './components/canvasLayout';
import { CanvasBackground } from './components/CanvasBackground';
import { hasOpenCanvasModal, hasOpenCanvasOverlay, isInsideCanvasOverlay } from './components/modalGuards';
import { canvasGridOrigin, readGridSnap, saveGridSnap, snapDragChanges, type GridDragAnchor } from './components/canvasGrid';
import { ApiSettingsDialog } from './components/ApiSettingsDialog';
import { testApiConnection } from './components/apiSettings';
import { addNodeEntries } from './components/add-node-menu/addNodeEntries';
import { AddNodeMenu, type AddNodeRequest } from './components/add-node-menu/AddNodeMenu';
import { canConnect, withoutReplacedInput } from './nodes/connectionRules';
import { connectionChoices, choiceConnection, type PendingConnection } from './nodes/connectionRecommendations';
import { defaultRouterLabel, routerLabel } from './nodes/router';
import { createLibraryNode } from './components/libraryCatalog';
import { createImportedVideo, isMp4File, readCanvasVideo } from './nodes/importCanvasVideo';
import { clipboardMediaFiles, createImportedCanvasImage, readCanvasImage } from './nodes/importCanvasImage';
import { assetResources, nodeAssetUrls } from './nodes/assetResources';
import { canvasImageSize } from './nodes/canvasImageGeometry';
import { composerAspectRatio } from './nodes/imageComposerSettings';
import { connectImageReferenceRatio } from './nodes/imageReferenceRatio';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  useStore,
  useStoreApi,
  addEdge,
  useNodesState,
  useEdgesState,
  type OnConnect,
  type OnConnectStart,
  type OnConnectEnd,
  type IsValidConnection,
  type NodeMouseHandler,
  type OnEdgesChange,
  type OnMoveStart,
  type OnMoveEnd,
  type Edge,
  type NodeChange,
  type OnNodeDrag,
  type XYPosition,
} from '@xyflow/react';

import { DescriberPanel } from './components/DescriberPanel';
import { ModelTasksProvider } from './components/ModelTasksProvider';
import { CanvasHistoryContext, useCanvasHistory } from './components/useCanvasHistory';
import { initialNodes, nodeTypes } from './nodes';
import { isCanvasGroup, isCanvasImageNode, isCanvasRouter, isNodeLocked, type AppNode } from './nodes/types';
import { initialEdges, edgeTypes } from './edges';
import { ConnectionLine } from './edges/ConnectionLine';
import { WireSelectionProvider } from './edges/WireSelectionProvider';
import { useConnectionGesture } from './edges/useConnectionGesture';

import { WorkflowStorage, type Workflow } from './persistence/workflowStorage';
import { migrateLegacyImageGraph } from './persistence/legacyImageMigration';
import { useWorkflowPersistence, type WorkflowSaveResult } from './persistence/useWorkflowPersistence';
import { ProjectLibrary, type CanvasProject, type ProjectFolder } from './persistence/projectLibrary';
import { ProjectNameContext } from './components/ProjectNameContext';
import { CanvasNodeMenuContext } from './components/CanvasNodeMenuContext';
import { FolderDialog } from './components/projects/FolderDialog';
import { CanvasProjectHeader, type CanvasProjectActions } from './components/CanvasProjectHeader';
import { LessonGuide, LessonPlayback } from './components/nodecademy/LessonCanvas';
import { useNodecademy } from './components/nodecademy/useNodecademy';
import { ProjectsPage } from './components/projects/ProjectsPage';

const defaultEdgeOptions = { type: 'default' };
const canvasDeleteKeys = ['Backspace', 'Delete'];
const panButtons = { select: [1, 2], hand: [0, 1, 2] };
type PendingNodeMenu = PendingConnection | SelectionConnectionMenu | (Pick<PendingConnection, 'screen' | 'position'> & { origin: 'pane' | 'dock'; keyboard?: boolean; techniques?: boolean });

type ProjectSession = Omit<CanvasProjectActions, 'create' | 'duplicate' | 'goHome'> & {
  library: ProjectLibrary;
  create: (workflow: Workflow) => Promise<void>;
  duplicate: (workflow: Workflow) => Promise<void>;
  goHome: (workflow: Workflow) => Promise<void>;
  autoName: (prompt: string) => Promise<void>;
};

type FlowProps = { storage: WorkflowStorage; saved: Workflow | null; projectSession?: ProjectSession };

export function Flow(props: FlowProps) {
  return <CanvasNotificationsProvider><ImageElementEditorProvider><CanvasFlow {...props} /></ImageElementEditorProvider></CanvasNotificationsProvider>;
}

function CanvasFlow({ storage, saved, projectSession }: FlowProps) {
  const [imageInspector, setImageInspector] = useState<HTMLElement | null>(null);
  const [techniqueBuilder, setTechniqueBuilder] = useState<{ editing: TechniqueSourceGraph | null; packaged?: TechniqueData['graph'] } | null>(null);
  const building = techniqueBuilder !== null;
  const [techniqueSources, setTechniqueSources] = useState<TechniqueSourceGraph[]>(() => saved?.techniqueSources ?? []);
  const [apiSettingsOpen, setApiSettingsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [generationHistoryOpen, setGenerationHistoryOpen] = useState(false);
  const { show: showNotice, dismiss: dismissNotice } = useCanvasNotifications();
  const [gridSnap, setGridSnap] = useState(() => readGridSnap());
  const colorMode = 'dark' as const;
  const [viewport, setViewport] = useState(saved?.viewport ?? { x: 0, y: 0, zoom: 1 });
  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  const academy = useNodecademy();
  const [initialGraph] = useState(() => {
    const graph = migrateLegacyImageGraph(saved?.nodes ?? initialNodes, saved?.edges ?? initialEdges);
    return { ...graph, nodes: academy.restore(graph.nodes) };
  });
  const { items: techniques, save: rememberTechnique } = useTechniqueLibrary(initialGraph.nodes);
  const [nodes, setNodes, onNodesChange] = useNodesState(initialGraph.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialGraph.edges);
  const [activeColorTags, setActiveColorTags] = useState<ColorTag[]>([]);
  const nodeContents = useCanvasNodeContents();
  const colorTagContext = useMemo(() => ({
    nodes: new Map(nodeContents.map(node => [node.id, { tags: nodeColorTags(node), locked: isNodeLocked(node) }])),
    active: activeColorTags,
    change: (id: string, color?: ColorTag) => setNodes(nodes => changeColorTags(nodes, [id], color)),
  }), [nodeContents, activeColorTags, setNodes]);
  const changeActiveColorTags = useCallback((colors: ColorTag[]) => {
    if (colors.some(color => !activeColorTags.includes(color))) {
      setNodes(current => current.map(node => node.selected ? { ...node, selected: false } : node));
      setEdges(current => current.map(edge => edge.selected ? { ...edge, selected: false } : edge));
    }
    setActiveColorTags(colors);
  }, [activeColorTags, setNodes, setEdges]);
  const workflow = useMemo(
    () => ({ nodes, edges, viewport, colorMode, ...(techniqueSources.length ? { techniqueSources } : {}) }),
    [nodes, edges, viewport, colorMode, techniqueSources],
  );
  const onSaveResult = useCallback((result: WorkflowSaveResult) => {
    if (result.state === 'failed') showNotice({ kind: 'save-failed', description: result.message, retry: result.retry });
    else dismissNotice('save-failed');
  }, [showNotice, dismissNotice]);
  const persistence = useWorkflowPersistence(storage, workflow, onSaveResult);
  const withSavedWorkflow = async (action: (snapshot: Workflow) => Promise<void>) => {
    // Keep edits from arriving after the final flush while the destination loads.
    const canvas = canvasRef.current;
    canvas?.setAttribute('inert', '');
    try {
      if (!await persistence.flush()) throw new Error('当前画布尚未保存，请重试保存后再切换项目。');
      await action(workflow);
    } finally { canvas?.removeAttribute('inert'); }
  };
  const { setCenter, getZoom, screenToFlowPosition, getIntersectingNodes, getNodes, getEdges, getNodesBounds } = useReactFlow<AppNode>();
  const { start: startConnectionEffects, cancel: clearConnectionEffects, cancelled: connectionCancelled, connectionRadius,
    startClick: startClickConnection, end: endConnectionGesture, withinRadius: withinConnectionRadius } = useConnectionGesture(40, true);
  const [tool, setTool] = useState<CanvasTool>('select');
  const [pendingNodeMenu, setPendingNodeMenu] = useState<PendingNodeMenu | null>(null);
  const [actionMenu, setActionMenu] = useState<NodeMenuLocation | null>(null);
  const selectionMenu = pendingNodeMenu && 'sourceIds' in pendingNodeMenu ? pendingNodeMenu : undefined;
  const [menuGeneration, setMenuGeneration] = useState(0);
  const openNodeMenu = useCallback((menu: PendingNodeMenu) => {
    setActionMenu(null);
    setMenuGeneration(generation => generation + 1);
    setPendingNodeMenu(menu);
  }, []);
  const canvasMenu = pendingNodeMenu && 'origin' in pendingNodeMenu ? pendingNodeMenu : null;
  const dockMenu = canvasMenu?.origin === 'dock';
  const importPicker = useRef<HTMLInputElement>(null);
  const importPosition = useRef<XYPosition | null>(null);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const dismissNodeMenu = useCallback(() => {
    if (document.activeElement?.closest('.node-add-menu')) {
      const dock = pendingNodeMenu && 'origin' in pendingNodeMenu && pendingNodeMenu.origin === 'dock';
      (dock ? addTrigger.current : canvasRef.current)?.focus({ preventScroll: true });
    }
    setPendingNodeMenu(null);
  }, [pendingNodeMenu]);
  const restore = useCallback((snapshot: { nodes: AppNode[]; edges: typeof edges; techniqueSources: TechniqueSourceGraph[] }) => {
    clearConnectionEffects();
    setNodes(snapshot.nodes);
    setEdges(snapshot.edges);
    setTechniqueSources(snapshot.techniqueSources);
  }, [setNodes, setEdges, clearConnectionEffects]);
  const history = useCanvasHistory(nodes, edges, restore, techniqueSources);
  useLayoutEffect(() => { storage.releaseRestoredAssets(); }, [storage]);
  const canvasRef = useRef<HTMLDivElement>(null);
  useCanvasModalPointerBlock(canvasRef);
  const zoomScope = useId();
  const canvasPointer = useRef<XYPosition | null>(null);
  const contextPress = useRef<XYPosition | null>(null);
  const canvasStore = useStoreApi();
  const registerPortPointer = useCanvasPortPointer();
  useEffect(() => {
    // The pointer scopes these shortcuts even when a canvas control still has focus.
    const addNodeShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      const techniqueShortcut = event.shiftKey && event.key.toLowerCase() === 't' && !academy.session;
      const entry = !event.shiftKey && addNodeEntries.find(item => item.key === event.key.toUpperCase());
      if (!entry && !techniqueShortcut) return;

      const canvas = canvasRef.current;
      const pointer = canvasPointer.current;
      if (building || !canvas || !pointer || canvas.hasAttribute('inert') || apiSettingsOpen || pendingNodeMenu) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], .image-edit-mode')) return;
      const hit = document.elementFromPoint(pointer.x, pointer.y);
      if (!canvas.contains(hit?.closest('.react-flow__pane') ?? null) || hit?.closest('.image-edit-mode')) return;
      if (hasOpenCanvasOverlay()) return;

      const state = canvasStore.getState();
      if (canvas.querySelector('.canvas-selection-output[data-dragging]') || state.paneDragging || state.userSelectionActive || state.connection.inProgress || state.connectionClickStartHandle
        || state.nodes.some(node => node.dragging || node.resizing)) return;

      const position = screenToFlowPosition(pointer);
      if (!entry) {
        event.preventDefault();
        openNodeMenu({ origin: 'pane', screen: pointer, position, techniques: true });
        return;
      }
      const node = createLibraryNode(entry.type, position);
      if (!node) return;
      // The factory stores a top-center anchor. Match the actual preset width.
      if (node.type === 'sunburst') node.position.x = position.x + canvasImageSize(composerAspectRatio(node.data)).width / 2;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      setNodes(current => [...current.map(item => ({ ...item, selected: false })), node]);
    };
    window.addEventListener('keydown', addNodeShortcut, true);
    return () => window.removeEventListener('keydown', addNodeShortcut, true);
  }, [building, academy.session, apiSettingsOpen, canvasStore, pendingNodeMenu, screenToFlowPosition, openNodeMenu, setNodes]);
  const gridOrigin = useRef(canvasGridOrigin);
  const gridDragAnchor = useRef<GridDragAnchor | null>(null);
  const duplicateDrag = useRef<{ ids: Map<string, string>; active: boolean } | null>(null);
  const updateGridOrigin = useCallback((origin: number) => { gridOrigin.current = origin; }, []);
  const startGridDrag = useCallback<OnNodeDrag<AppNode>>((event, node, dragged) => {
    duplicateDrag.current = null;
    if ('altKey' in event && event.altKey) {
      const copies = duplicateNodes(getNodes(), getEdges(), dragged.map(item => item.id));
      if (copies.nodes.length) {
        duplicateDrag.current = { ids: copies.ids, active: true };
        setNodes(current => [...current.map(item => ({ ...item, selected: false })), ...copies.nodes]);
        setEdges(current => [...current.map(edge => ({ ...edge, selected: false })), ...copies.edges]);
      }
    }
    if (!gridSnap) return;
    const absolute = canvasStore.getState().nodeLookup.get(node.id)?.internals.positionAbsolute;
    if (absolute) {
      gridDragAnchor.current = { id: node.id, offset: { x: absolute.x - node.position.x, y: absolute.y - node.position.y } };
    }
  }, [canvasStore, gridSnap, getNodes, getEdges, setNodes, setEdges]);
  const finishCanvasDrag = useCallback<OnNodeDrag<AppNode>>((event, _node, dragged) => {
    gridDragAnchor.current = null;
    const copies = duplicateDrag.current;
    duplicateDrag.current = null;
    if (event.type === 'touchcancel' && !copies) return;
    const ids = copies ? [...copies.ids.values()] : dragged.map(node => node.id);
    // React Flow queues the final position changes before this callback.
    setNodes(current => settleGroupDrop(copies
      ? current.map(node => ids.includes(node.id) ? { ...node, dragging: false } : node) : current, ids));
  }, [setNodes]);
  const changeCanvasNodes = useCallback((changes: NodeChange<AppNode>[]) => {
    const anchor = gridDragAnchor.current;
    const snapped = anchor ? snapDragChanges(changes, anchor, gridOrigin.current) : changes;
    const copies = duplicateDrag.current;
    onNodesChange(copies?.active ? duplicateDragChanges(snapped, copies.ids) : snapped);
    if (copies?.active && changes.some(change => change.type === 'position' && copies.ids.has(change.id) && change.dragging === false)) {
      copies.active = false;
    }
    // React Flow can send a final position batch without a stop callback when a drag is aborted.
    if (anchor && changes.some(change => change.type === 'position' && change.id === anchor.id && change.dragging === false)) {
      gridDragAnchor.current = null;
    }
  }, [onNodesChange]);
  const toggleGridSnap = () => {
    const enabled = !gridSnap;
    setGridSnap(enabled);
    saveGridSnap(enabled);
  };
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Limit zoom-dependent styles to controls that use them. Inheriting a changing
    // variable from the canvas invalidates every image, editor and hidden toolbar.
    const style = document.createElement('style');
    const scope = `[data-zoom-scope="${CSS.escape(zoomScope)}"]`;
    style.textContent = `${scope} :is(
      .image-node-heading, .image-node-port-ring, .image-node-port-dot, .midjourney-variations, .action-close, .concat-input, .grade-toolbar,
      .workflow-wire-hit, .canvas-group, .canvas-group-resize-frame, .canvas-text-resize-frame, .image-edit-mode, .image-node-reference,
      .tb-source-frame, .tb-source-header
    ) {}
    ${scope} .canvas-image-node .image-node-toolbar-bridge {}`;
    canvas.append(style);
    const rule = style.sheet!.cssRules[0] as CSSStyleRule;
    const toolbarRule = style.sheet!.cssRules[1] as CSSStyleRule;
    const updateZoom = (zoom: number) => {
      // Scale the bridge itself without invalidating inherited styles in every toolbar.
      toolbarRule.style.scale = String(1 / zoom);
      rule.style.setProperty('--canvas-zoom', String(zoom));
      const percent = Math.round(zoom * 100);
      const heading = percent <= 7 ? 'hidden' : percent <= 14 ? 'icon' : 'labels';
      if (canvas.dataset.nodeHeading !== heading) canvas.dataset.nodeHeading = heading;
    };
    updateZoom(canvasStore.getState().transform[2]);
    const unsubscribe = canvasStore.subscribe((current, previous) => {
      const zoom = current.transform[2];
      if (zoom !== previous.transform[2]) updateZoom(zoom);
    });
    return () => { unsubscribe(); style.remove(); };
  }, [canvasStore, zoomScope]);
  const pendingZoom = useRef<ZoomTarget | null>(null);
  const focusSearchResult = useRef<(id: string) => void>(null);
  // React Flow publishes each changed handler to its store. Keep those subscriptions
  // stable when a controlled node position changes during a drag.
  const startCanvasConnection = useCallback<OnConnectStart>((event, params) => {
    startConnectionEffects(event, params);
    dismissNodeMenu();
  }, [startConnectionEffects, dismissNodeMenu]);
  const startCanvasClickConnection = useCallback(() => {
    startClickConnection();
    dismissNodeMenu();
  }, [startClickConnection, dismissNodeMenu]);
  const isValidConnection = useCallback<IsValidConnection>(connection =>
    withinConnectionRadius(connection) && canConnect(connection, getNodes(), getEdges()),
  [withinConnectionRadius, getNodes, getEdges]);
  const changeCanvasEdges = useCallback<OnEdgesChange>(changes => {
    const ids = new Set(changes.filter(change => change.type === 'remove').map(change => change.id));
    if (ids.size) {
      const before = getEdges(), after = before.filter(edge => !ids.has(edge.id));
      setNodes(current => pruneChangedInputMentions(current, before, after));
    }
    onEdgesChange(changes);
  }, [getEdges, setNodes, onEdgesChange]);
  const startCanvasMove = useCallback<OnMoveStart>(event => {
    if (event) { pendingZoom.current = null; setActionMenu(null); }
    dismissNodeMenu();
  }, [dismissNodeMenu]);
  const finishCanvasMove = useCallback<OnMoveEnd>((_event, next) => {
    // The temporary action preview zoom must never replace the saved canvas view.
    if (!canvasRef.current?.dataset.actionFocus) setViewport(next);
  }, []);
  const onConnect: OnConnect = useCallback(connection => {
    if (connectionCancelled.current || !withinConnectionRadius(connection)) return;
    const nodes = getNodes(), previous = getEdges();
    if (!canConnect(connection, nodes, previous)) return;
    const target = nodes.find(node => node.id === connection.target);
    const next = addEdge(connection, withoutReplacedInput(connection, previous, target?.type));
    setNodes(current => connectImageReferenceRatio(pruneChangedInputMentions(current, previous, next), previous, next, connection.target));
    setEdges(next);
  }, [connectionCancelled, withinConnectionRadius, getNodes, getEdges, setNodes, setEdges]);

  const onConnectEnd: OnConnectEnd = useCallback(
    (event, connectionState) => {
      endConnectionGesture();
      const { fromNode, fromHandle, isValid } = connectionState;
      if (connectionCancelled.current || isValid || !fromNode || !fromHandle || event.type === 'touchcancel') {
        return;
      }

      const pointer = 'changedTouches' in event ? event.changedTouches[0] : event;
      if (!pointer) return;

      // Touch events retain their starting target, so hit-test the release point.
      const dropTarget = document.elementFromPoint(pointer.clientX, pointer.clientY);
      if (!dropTarget?.classList.contains('react-flow__pane')) return;

      const pending: PendingConnection = {
        nodeId: fromNode.id, handleId: fromHandle.id ?? null, direction: fromHandle.type,
        screen: { x: pointer.clientX, y: pointer.clientY },
        position: screenToFlowPosition({ x: pointer.clientX, y: pointer.clientY }),
      };
      if (connectionChoices(pending, getNodes(), getEdges()).length) openNodeMenu(pending);
    },
    [screenToFlowPosition, openNodeMenu, connectionCancelled, endConnectionGesture, getNodes, getEdges],
  );

  function addNodes({ type, quantity }: AddNodeRequest) {
    if (!pendingNodeMenu) return;
    const pending = 'nodeId' in pendingNodeMenu ? pendingNodeMenu : null;
    const currentNodes = getNodes(), currentEdges = getEdges();
    const batchChoice = selectionMenu && selectionConnectionChoices(currentNodes, selectionMenu.sourceIds, currentEdges).find(item => item.itemId === type);
    const choice = pending && connectionChoices(pending, currentNodes, currentEdges).find(item => item.itemId === type);
    if ((pending && !choice) || (selectionMenu && !batchChoice)) return;
    const created: AppNode[] = [], connections: Edge[] = [];
    const dropPoints = new Map<string, XYPosition>();
    for (let i = 0; i < quantity; i++) {
      const position = {
        x: pendingNodeMenu.position.x - (choice?.portX ?? 0) + (i % 4) * 512,
        y: pendingNodeMenu.position.y - (choice?.portY ?? 0) + Math.floor(i / 4) * 512,
      };
      const node = createLibraryNode(type, position);
      if (!node) return;
      if (node.type === 'router') {
        const labels = new Set([...currentNodes, ...created].filter(isCanvasRouter).map(item => routerLabel(item.data)));
        let number = 1;
        while (labels.has(node.data.label)) node.data.label = defaultRouterLabel + ' ' + number++;
      }
      if (selectionMenu) dropPoints.set(node.id, position);
      const links = batchChoice ? batchChoice.links.map(link => ({ ...link, target: node.id }))
        : pending && choice ? [choiceConnection(pending, choice, node.id)] : [];
      for (const link of links) {
        if (!canConnect(link, [...currentNodes, ...created, node], [...currentEdges, ...connections])) return;
        connections.push({ ...link, id: crypto.randomUUID() });
      }
      created.push(node);
    }
    const retainedEdges = pending?.direction === 'target'
      ? withoutReplacedInput(connections[0], currentEdges, currentNodes.find(node => node.id === pending.nodeId)?.type)
      : currentEdges;
    const nextEdges = [...retainedEdges, ...connections];
    setNodes(current => {
      let next = [...pruneChangedInputMentions(current, currentEdges, nextEdges).map(node => ({ ...node, selected: false })), ...created];
      for (const target of new Set(connections.map(link => link.target))) next = connectImageReferenceRatio(next, currentEdges, nextEdges, target);
      if (selectionMenu) {
        const sources = current.filter(node => selectionMenu.sourceIds.includes(node.id));
        next = next.map(node => {
          const drop = dropPoints.get(node.id);
          if (!drop) return node;
          const size = selectionTargetSize(node, sources, next, nextEdges);
          return { ...node, position: { x: drop.x + size.width / 2, y: drop.y - size.height / 2 } };
        });
      }
      return next;
    });
    if (connections.length) setEdges(nextEdges);
  }

  function addFromHistory(items: HistoryItem[]) {
    const canvas = canvasRef.current?.getBoundingClientRect();
    if (!canvas || !items.length) return;
    const center = screenToFlowPosition({ x: canvas.left + canvas.width / 2, y: canvas.top + canvas.height / 2 });
    const { nodes: added, bounds } = placeHistory(items, center, getNodes().map(node => getNodesBounds([node.id])));
    setGenerationHistoryOpen(false);
    setActiveColorTags([]);
    setEdges(current => current.map(edge => edge.selected ? { ...edge, selected: false } : edge));
    setNodes(current => [...current.map(node => node.selected ? { ...node, selected: false } : node), ...added]);
    canvasStore.setState({ nodesSelectionActive: false });
    const zoom = Math.max(canvasMinZoom, Math.min(1, canvas.width / (bounds.width + 200), canvas.height / (bounds.height + 240)));
    void setCenter(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, {
      zoom, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500,
    });
  }

  const addMediaFiles = useCallback(async (files: File[], position: XYPosition, canvas: HTMLDivElement) => {
    dismissNotice(nodeNoticeId('node-action'));
    dismissNotice('media-import');
    const settled = await Promise.allSettled(files.map(file => isMp4File(file) ? readCanvasVideo(file) : readCanvasImage(file)));
    const assets = settled.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
    if (canvasRef.current !== canvas || canvas.hasAttribute('inert')) {
      assetResources.discard(assets.map(asset => asset.url));
      return;
    }
    const failures = files.length - assets.length;
    if (failures) {
      const only = settled.length === 1 ? settled[0] : undefined;
      showNotice({
        kind: 'media-import',
        description: only?.status === 'rejected' && only.reason instanceof Error
          ? only.reason.message : `${failures} 个文件无法导入。请选择浏览器支持的图片或 MP4 视频。`,
      });
    }
    if (!assets.length) return;
    let x = position.x;
    const imported = assets.map(asset => {
      const item = asset.kind === 'video' ? createImportedVideo(asset, { x, y: position.y }) : createImportedCanvasImage(asset, { x, y: position.y });
      x += canvasImageSize('auto', asset).width + 64;
      return item;
    });
    setNodes(current => [...current.map(node => ({ ...node, selected: false })), ...imported]);
  }, [setNodes, showNotice, dismissNotice]);

  const pasteText = useCallback((plain: string, position: XYPosition, canvas: HTMLDivElement, atMenu = false) => {
    if (isNodeClipboard(plain)) {
      void readNodeGraph(plain, position).then(graph => {
        if (canvasRef.current !== canvas || canvas.hasAttribute('inert')) {
          assetResources.discard(nodeAssetUrls(graph.nodes));
          return;
        }
        setNodes(current => [...current.map(n => n.selected ? { ...n, selected: false } : n), ...graph.nodes]);
        setEdges(current => [...current.map(e => e.selected ? { ...e, selected: false } : e), ...graph.edges]);
      }).catch(error => {
        if (canvasRef.current !== canvas || canvas.hasAttribute('inert')) return;
        showNotice({ kind: 'node-paste', description: error instanceof Error ? error.message : '粘贴节点失败。' });
      });
      return true;
    }
    if (plain) {
      try {
        const saved = JSON.parse(plain);
        if (saved?.format === 'momoflow-sunburst-node' && saved.node?.type === 'sunburst'
          && Number.isFinite(saved.node.position?.x) && Number.isFinite(saved.node.position?.y)) {
          const data = restoreSunburstData(saved.node.data);
          if (data) {
            const { nodes: pasted } = migrateLegacyImageGraph([{
              id: crypto.randomUUID(), type: 'sunburst', position: { x: saved.node.position.x + 40, y: saved.node.position.y + 40 },
              origin: saved.node.origin?.[0] === 0.5 && saved.node.origin?.[1] === 0 ? [0.5, 0] : undefined, data,
            }], []);
            setNodes(current => [...current.map(node => ({ ...node, selected: false })), ...pasted.map(node => ({ ...node, selected: true, position: atMenu ? position : node.position }))]);
            return true;
          }
        }
      } catch { /* Clipboard text can accompany an image. */ }
    }
    return false;
  }, [setNodes, setEdges, showNotice]);

  const pasteClipboardData = useCallback((clipboard: DataTransfer, position: XYPosition, atMenu = false) => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.hasAttribute('inert')) return false;
    if (pasteText(clipboard.getData('text/plain'), position, canvas, atMenu)) return true;
    const files = clipboardMediaFiles(clipboard);
    if (!files.length) return false;
    void addMediaFiles(files, position, canvas);
    return true;
  }, [addMediaFiles, pasteText]);

  async function pasteAtMenu(position: XYPosition) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!navigator.clipboard?.read) {
      const plain = await navigator.clipboard?.readText();
      if (canvas !== canvasRef.current || canvas.hasAttribute('inert')) return;
      if (plain && pasteText(plain, position, canvas, true)) return;
      throw new Error('请在画布上使用粘贴快捷键。');
    }
    const items = await navigator.clipboard.read();
    const files: File[] = [];
    for (const item of items) {
      if (item.types.includes('text/plain')) {
        const plain = items.length === 1 && item.types.length === 1 && navigator.clipboard.readText
          ? await navigator.clipboard.readText() : await (await item.getType('text/plain')).text();
        if (canvas !== canvasRef.current || canvas.hasAttribute('inert')) return;
        if (pasteText(plain, position, canvas, true)) return;
      }
      const type = item.types.find(type => type.startsWith('image/') || type === 'video/mp4');
      if (type) files.push(new File([await item.getType(type)], 'Clipboard.' + type.split('/')[1], { type }));
    }
    if (files.length) await addMediaFiles(files, position, canvas);
    else throw new Error('剪贴板中没有可粘贴的节点、图片或 MP4 视频。');
  }

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (building) return;
      const canvas = canvasRef.current;
      const clipboard = event.clipboardData;
      const target = event.target;
      if (!canvas || !clipboard || event.defaultPrevented || canvas.hasAttribute('inert')) return;
      if (target instanceof Element) {
        if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') || isInsideCanvasOverlay(target)) return;
        if (target !== document.body && target !== document.documentElement && !canvas.contains(target)) return;
      }
      if (hasOpenCanvasModal() || canvas.querySelector('.image-edit-mode')) return;

      const pointer = canvasPointer.current;
      const surface = pointer && document.elementFromPoint(pointer.x, pointer.y)?.closest('.react-flow__pane, .react-flow__node');
      const bounds = canvas.getBoundingClientRect();
      const screen = pointer && canvas.contains(surface || null)
        ? pointer : { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
      if (!pasteClipboardData(clipboard, screenToFlowPosition(screen))) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [building, pasteClipboardData, screenToFlowPosition]);

  const selecting = useStore(state => state.userSelectionActive);
  const selectedNodes = nodes.filter(node => node.selected);
  const multiple = selectedNodes.length > 1;
  const actionNode = selectedNodes.length === 1 ? selectedNodes[0] : undefined;
  const hideSelectedPorts = selecting || multiple;
  const [decoratedNodes] = useState(() => new WeakMap<AppNode, AppNode>());
  const canvasNodes = useMemo(() => {
    const lockedGroups = new Set(nodes.filter(node => node.parentId && isNodeLocked(node)).map(node => node.parentId));
    const selectedGroups = new Set(nodes.filter(node => isCanvasGroup(node) && node.selected).map(node => node.id));
    return nodes.map(node => {
      const locked = isNodeLocked(node) || lockedGroups.has(node.id);
      const editable = !building && !locked && tool === 'select';
      const group = isCanvasGroup(node);
      const memberClass = node.parentId && selectedGroups.has(node.parentId) && !node.selected ? ' canvas-group-member-in-selected-frame' : '';
      const portsClass = hideSelectedPorts && node.selected ? ' canvas-node-ports-hidden' : '';
      const className = group ? 'canvas-group-node' : `canvas-image-node${memberClass}${portsClass}`;
      // React Flow uses input object identity to skip updates to stationary nodes.
      const previous = decoratedNodes.get(node);
      if (previous?.className === className && previous.draggable === editable && previous.deletable === !locked) return previous;
      const props = { draggable: editable, deletable: !locked, className };
      const decorated = group ? { ...node, ...props, connectable: false, ariaLabel: node.data.label }
        : withCanvasImageDrag({ ...node, ...props, connectable: editable });
      decoratedNodes.set(node, decorated);
      return decorated;
    });
  }, [nodes, tool, building, hideSelectedPorts, decoratedNodes]);
  const selectOnlyNode = useCallback((id: string) => {
    setEdges(current => current.map(edge => edge.selected ? { ...edge, selected: false } : edge));
    setNodes(current => current.map(node => Boolean(node.selected) === (node.id === id) ? node : { ...node, selected: node.id === id }));
    canvasStore.setState({ nodesSelectionActive: false });
  }, [canvasStore, setEdges, setNodes]);
  const openNodeActions = useCallback((event: React.MouseEvent, id: string) => {
    if (event.button !== 2 && !event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    const start = contextPress.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4) return;
    if (canvasStore.getState().connection.inProgress || canvasRef.current?.querySelector('.image-edit-mode')) return;
    dismissNodeMenu();
    selectOnlyNode(id);
    setActionMenu({ id, screen: { x: event.clientX, y: event.clientY } });
  }, [canvasStore, dismissNodeMenu, selectOnlyNode]);
  // This handler is forwarded to every memoized node wrapper.
  const onNodeContextMenu = useCallback<NodeMouseHandler<AppNode>>((event, node) => {
    if (event.target instanceof Element && event.target.closest('.react-flow__node')
      && !event.target.closest('input, textarea, [contenteditable=true], [role=menu], [role=dialog], .image-edit-mode')) openNodeActions(event, node.id);
  }, [openNodeActions]);
  const arrangeSelection = () => {
    setNodes(current => arrangeSelectedNodes(current, getEdges(), gridSnap ? gridOrigin.current : undefined));
  };

  const openTechniqueBuilder = useCallback((editing: TechniqueSourceGraph | null = null) => {
    dismissNodeMenu();
    setActionMenu(null);
    setNodes(current => current.map(node => node.selected ? { ...node, selected: false } : node));
    setEdges(current => current.map(edge => edge.selected ? { ...edge, selected: false } : edge));
    setTechniqueBuilder({ editing });
  }, [dismissNodeMenu, setNodes, setEdges]);

  const editTechniqueNode = (id: string, data: TechniqueData) => {
    dismissNodeMenu();
    setActionMenu(null);
    const techniqueId = data.techniqueId ?? id;
    const source = techniqueSources.find(item => item.techniqueId === techniqueId);
    setTechniqueBuilder({
      editing: createTechniqueSourceGraph(source?.id ?? id, techniqueId, data),
      packaged: data.graph,
    });
  };

  const saveTechnique = useCallback((data: TechniqueData, editing?: TechniqueSourceGraph | null) => {
    const placeNewTechnique = (nextData: TechniqueData) => {
      const bounds = [...canvasStore.getState().nodeLookup.values()].map(node => ({
        right: node.internals.positionAbsolute.x + (node.measured.width ?? 384),
        top: node.internals.positionAbsolute.y,
      }));
      const position = bounds.length
        ? { x: Math.max(...bounds.map(b => b.right)) + 992, y: Math.min(...bounds.map(b => b.top)) }
        : { x: 0, y: 0 };
      const id = crypto.randomUUID();
      setNodes(current => [...current.map(node => node.selected ? { ...node, selected: false } : node),
        { id, type: 'technique', data: nextData, position, origin: [0.5, 0], selected: true }]);
      const zoom = Math.min(1, Math.max(0.65, getZoom()));
      void setCenter(position.x + 150 / zoom, position.y + 131, { zoom, duration: 250 });
    };

    if (editing) {
      const nextData: TechniqueData = { ...data, techniqueId: editing.techniqueId };
      rememberTechnique(nextData);
      const updatedSource = createTechniqueSourceGraph(editing.id, editing.techniqueId, nextData);
      const updated = applyTechniqueUpdate(getNodes(), getEdges(), editing.techniqueId, nextData);
      if (updated.updatedIds.length) {
        setNodes(updated.nodes);
        setEdges(updated.edges);
      } else {
        placeNewTechnique(nextData);
      }
      setTechniqueSources(current => current.map(item => item.id === editing.id ? updatedSource : item));
      return;
    }

    const techniqueId = crypto.randomUUID();
    const nextData: TechniqueData = { ...data, techniqueId };
    rememberTechnique(nextData);
    const source = createTechniqueSourceGraph(crypto.randomUUID(), techniqueId, nextData);
    placeNewTechnique(nextData);
    setTechniqueSources(current => [...current, source]);
  }, [canvasStore, getEdges, getNodes, getZoom, rememberTechnique, setCenter, setEdges, setNodes]);

  const unlinkTechniqueSource = useCallback((source: TechniqueSourceGraph) => {
    setTechniqueSources(current => current.filter(item => item.id !== source.id));
    history.purgeTechniqueSource(source.id);
  }, [history]);

  const commitMention = useCallback((id: string, edit: MentionEdit, sourceId?: MentionSources) => {
    const result = editPromptMentions(id, edit, getNodes(), getEdges(), sourceId, crypto.randomUUID());
    if (!result) return false;
    result.addedEdges.forEach(edge => animateMentionWire(edge.id));
    setNodes(result.nodes); setEdges(result.edges);
    return true;
  }, [getNodes, getEdges, setNodes, setEdges]);

  const packaged = techniqueBuilder?.packaged;
  const builder = !academy.session && techniqueBuilder && <TechniqueBuilder
    key={techniqueBuilder.editing?.id ?? 'new'}
    save={saveTechnique}
    editing={techniqueBuilder.editing}
    packaged={Boolean(packaged)}
    nodes={packaged?.nodes ?? nodes}
    edges={packaged?.edges ?? edges}
    close={() => { setTechniqueBuilder(null); canvasRef.current?.focus({ preventScroll: true }); }}
  />;

  return (
    <><CanvasPortPointerContext.Provider value={registerPortPointer}><CanvasColorTagContext.Provider value={colorTagContext}><CanvasMentionContext.Provider value={commitMention}><CanvasHistoryContext.Provider value={history}><ImageInspectorElement.Provider value={imageInspector}><ProjectNameContext.Provider value={projectSession?.project.name ?? '未命名项目'}><CanvasNodeMenuContext.Provider value={openNodeMenu}><LessonPlayback session={academy.session}>
    <WireSelectionProvider nodes={nodes} setEdges={setEdges}>
    <ReactFlow
      ref={canvasRef}
      data-zoom-scope={zoomScope}
      tabIndex={0}
      onDragStartCapture={preventCanvasImageDrag}
      onPointerMoveCapture={event => {
        if (event.pointerType === 'mouse') canvasPointer.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerLeave={event => { if (event.pointerType === 'mouse') canvasPointer.current = null; }}
      onPointerDownCapture={event => {
        contextPress.current = event.button === 2 || event.ctrlKey ? { x: event.clientX, y: event.clientY } : null;
        if ((event.target as HTMLElement).classList.contains('react-flow__pane')) canvasRef.current?.focus({ preventScroll: true });
      }}
      minZoom={canvasMinZoom}
      maxZoom={canvasMaxZoom}
      deleteKeyCode={building ? null : canvasDeleteKeys}
      data-building={building || undefined}
      zoomOnDoubleClick={!building}
      proOptions={{ hideAttribution: true }}
      colorMode={colorMode}
      className={`canvas-tool-${tool} canvas-selection`}
      data-multiple={multiple}
      panOnDrag={building ? true : panButtons[tool]}
      selectionOnDrag={!building && tool === 'select'}
      selectionMode={SelectionMode.Partial}
      paneClickDistance={tool === 'select' ? 4 : undefined}
      nodesDraggable={!building && tool === 'select'}
      nodesConnectable={!building && tool === 'select'}
      elementsSelectable={!building && tool === 'select'}
      nodes={canvasNodes}
      nodeTypes={nodeTypes}
      onNodesChange={changeCanvasNodes}
      onNodeDragStart={startGridDrag}
      onNodeDragStop={finishCanvasDrag}
      onSelectionEnd={() => setNodes(current => current.some(node => isCanvasGroup(node) && node.selected)
        ? current.map(node => isCanvasGroup(node) && node.selected ? { ...node, selected: false } : node)
        : current)}
      edges={edges}
      edgeTypes={edgeTypes}
      defaultEdgeOptions={defaultEdgeOptions}
      connectionLineComponent={ConnectionLine}
      connectionRadius={connectionRadius}
      onEdgesChange={changeCanvasEdges}
      isValidConnection={isValidConnection}
      onDragOver={event => {
        if (event.dataTransfer.types.includes('application/x-momoflow-library') || event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDrop={event => {
        event.preventDefault();
        if (building) return;
        if (!(event.target instanceof Element)) return;
        const files = [...event.dataTransfer.files];
        if (files.length) {
          if (event.target.closest('.react-flow__pane, .react-flow__node')) {
            dismissNodeMenu();
            void addMediaFiles(files, screenToFlowPosition({ x: event.clientX, y: event.clientY }), event.currentTarget);
          }
          return;
        }
        if (!event.target.classList.contains('react-flow__pane')) return;
        const node = createLibraryNode(event.dataTransfer.getData('application/x-momoflow-library'),
          screenToFlowPosition({ x: event.clientX, y: event.clientY }));
        if (node) setNodes(current => [...current.map(item => ({ ...item, selected: false })), node]);
      }}
      onNodeContextMenu={onNodeContextMenu}
      onSelectionContextMenu={event => {
        // The multi-selection drag surface intercepts events over selected nodes.
        const point = screenToFlowPosition({ x: event.clientX, y: event.clientY });
        const hit = getIntersectingNodes({ ...point, width: 1, height: 1 }, true).reverse().find(n => n.selected);
        if (hit) openNodeActions(event, hit.id);
      }}
      onPaneClick={() => canvasRef.current?.dispatchEvent(new Event(dismissEmptyImageElementEditors))}
      onPaneContextMenu={event => {
        if (building) { event.preventDefault(); return; }
        if (!(event.target instanceof Element) || !event.target.classList.contains('react-flow__pane')) return;
        event.preventDefault();
        const screen = { x: event.clientX, y: event.clientY };
        openNodeMenu({ origin: 'pane', screen, position: screenToFlowPosition(screen) });
      }}
      onConnectStart={startCanvasConnection}
      onClickConnectStart={startCanvasClickConnection}
      onMoveStart={startCanvasMove}
      onConnect={onConnect}
      onConnectEnd={onConnectEnd}
      onKeyDown={(event) => {
        if (building) return;
        if ((event.target as HTMLElement).closest('input, textarea, [contenteditable="true"]') || event.nativeEvent.isComposing) return;
        if (!(event.metaKey || event.ctrlKey) && (event.target as HTMLElement).closest('.image-node-reference-viewport')) return;
        if (nodes.some(node => node.resizing)) return;
        if (isArrangeShortcut({ ...event, isComposing: event.nativeEvent.isComposing })) {
          const state = canvasStore.getState();
          const blockedTarget = (event.target as HTMLElement).closest('button, select, [contenteditable], .react-flow__panel') || isInsideCanvasOverlay(event.target);
          if (blockedTarget || apiSettingsOpen || pendingNodeMenu || state.connection.inProgress
            || state.userSelectionActive || nodes.some(node => node.dragging)
            || hasOpenCanvasOverlay()) return;
          event.preventDefault();
          arrangeSelection();
          return;
        }
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
          event.preventDefault();
          if (event.shiftKey) history.redo(); else history.undo();
        } else if (!event.metaKey && !event.ctrlKey && !event.altKey) {
          if (event.key.toLowerCase() === 's') setTool('select');
          if (event.key.toLowerCase() === 'h') setTool('hand');
        }
        if (event.key === 'Escape' && !event.defaultPrevented) {
          setNodes((currentNodes) => currentNodes.map((node) =>
            node.selected ? { ...node, selected: false } : node,
          ));
          setEdges(currentEdges => currentEdges.map(edge => edge.selected ? { ...edge, selected: false } : edge));
          if ((event.target as HTMLElement).closest('.react-flow__nodesselection-rect, .canvas-selection-toolbar, .canvas-group-node')) {
            canvasRef.current?.focus({ preventScroll: true });
          }
        }
      }}
      defaultViewport={saved?.viewport}
      onMoveEnd={finishCanvasMove}
      fitView={!saved && initialGraph.nodes.length > 0}
    >
      <CanvasBackground onGridOriginChange={updateGridOrigin} />
      {!building && selectedNodes.length === 1 && isTechnique(selectedNodes[0]) && <TechniqueDetails
        id={selectedNodes[0].id} key={'technique-details-' + selectedNodes[0].id} data={selectedNodes[0].data}
        onEdit={academy.session ? undefined : editTechniqueNode}
      />}
      {!academy.session && <TechniqueSourceOverlay
        sources={techniqueSources}
        building={building}
        editingSourceId={techniqueBuilder?.editing?.id ?? null}
        onUpdate={source => openTechniqueBuilder(source)}
        onUnlink={unlinkTechniqueSource}
      />}
      {!packaged && builder}
      {!selectionMenu && <CanvasSelectionOutline />}
      <CanvasSelectionToolbar enabled={tool === 'select'} nodes={nodes} output={{ menu: selectionMenu, onOpen: openNodeMenu }}
        onAlign={action => setNodes(current => alignSelectedNodes(current, action))}
        onArrange={arrangeSelection} onChangeTags={color => setNodes(current => changeSelectedColorTags(current, color))}
        onGroup={() => {
          canvasRef.current?.focus({ preventScroll: true });
          const id = crypto.randomUUID();
          setNodes(current => groupSelectedNodes(current, id));
          setEdges(current => current.map(edge => edge.selected ? { ...edge, selected: false } : edge));
        }}
        onToggleLock={() => setNodes(toggleSelectionLock)}
        onRun={() => requestCanvasRun()} />
      <CanvasColorTags nodes={nodes} active={activeColorTags} onActiveChange={changeActiveColorTags} setNodes={setNodes} onRestoreCanvasFocus={() => canvasRef.current?.focus({ preventScroll: true })} />
      {projectSession && <CanvasProjectHeader project={projectSession.project} folderName={projectSession.folderName}
        newFolder={projectSession.newFolder} loadFolders={projectSession.loadFolders} moveToFolder={projectSession.moveToFolder} rename={projectSession.rename}
        create={() => withSavedWorkflow(projectSession.create)}
        duplicate={() => withSavedWorkflow(projectSession.duplicate)}
        goHome={() => withSavedWorkflow(projectSession.goHome)} />}
      {actionNode && <CanvasNodeActions key={actionNode.id} node={actionNode} nodes={nodes} edges={edges} canvas={canvasRef}
        location={actionMenu?.id === actionNode.id ? actionMenu : null} onClose={() => setActionMenu(null)}
        onError={(message, action) => {
          if (action === 'paste') showNotice({ kind: 'node-paste', description: message });
          else if (action === 'copy') showNotice({ kind: 'node-copy', description: message });
          else if (action === 'png') showNotice({ kind: 'node-copy-png', description: message });
          else if (action === 'download') showNotice({ kind: 'node-download', description: message, isImage: isCanvasImageNode(actionNode) });
          else showNotice({ kind: 'node-notice', key: 'node-action', title: '节点操作失败', description: message });
        }} onPaste={screen => pasteAtMenu(screenToFlowPosition(screen))} />}
      <input ref={importPicker} type="file" accept="image/*,video/mp4,.mp4" multiple hidden aria-label="导入图片或 MP4 视频"
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          const position = importPosition.current;
          const canvas = canvasRef.current;
          event.currentTarget.value = '';
          importPosition.current = null;
          if (files.length && position && canvas) void addMediaFiles(files, position, canvas);
        }} />
      {pendingNodeMenu && <AddNodeMenu key={menuGeneration} position={pendingNodeMenu.screen}
        allowedTypes={selectionMenu ? selectionConnectionChoices(nodes, selectionMenu.sourceIds, edges).map(choice => choice.itemId)
          : 'nodeId' in pendingNodeMenu ? connectionChoices(pendingNodeMenu, nodes, edges).map(choice => choice.itemId) : undefined}
        techniques={canvasMenu && !academy.session && !building ? {
          items: techniques,
          initial: canvasMenu.techniques,
          build: () => openTechniqueBuilder(),
          insert: template => {
            const node = insertTechnique(template, canvasMenu.position, dockMenu ? getZoom() : undefined);
            setNodes(current => [...current.map(n => n.selected ? { ...n, selected: false } : n), node]);
            setEdges(current => current.map(e => e.selected ? { ...e, selected: false } : e));
            rememberTechnique(template.data);
          },
        } : undefined}
        canvasActions={canvasMenu ? {
          import: () => { importPosition.current = canvasMenu.position; importPicker.current?.click(); },
          paste: canvasMenu.origin === 'pane' ? {
            run: () => { void pasteAtMenu(canvasMenu.position).catch(error => showNotice({
              kind: 'node-paste',
              description: error instanceof Error && error.name !== 'NotAllowedError'
                ? error.message : '无法读取剪贴板，请在画布上使用粘贴快捷键。',
            })); },
            fromData: clipboard => pasteClipboardData(clipboard, canvasMenu.position, true),
          } : undefined,
        } : undefined}
        triggerRef={dockMenu ? addTrigger : undefined}
        allowQuantity={!('direction' in pendingNodeMenu) || pendingNodeMenu.direction === 'source'}
        onSelect={addNodes}
        onClose={restoreFocus => {
          dismissNodeMenu();
          if (restoreFocus) (dockMenu ? addTrigger.current : canvasRef.current)?.focus({ preventScroll: true });
        }} />}
      {generationHistoryOpen && <GenerationHistory nodes={nodes} workspace={projectSession}
        onClose={() => setGenerationHistoryOpen(false)} onAdd={addFromHistory} />}
      {searchOpen && <CanvasNodeSearch nodes={nodes} onClose={() => setSearchOpen(false)}
        onSelect={id => {
          selectOnlyNode(id);
          canvasRef.current?.focus({ preventScroll: true });
          focusSearchResult.current?.(id);
        }} />}
      {!building && <CanvasSidebar tool={tool} onToolChange={setTool} addTrigger={addTrigger}
        search={{ open: searchOpen, onOpen: () => { dismissNodeMenu(); setActionMenu(null); setSearchOpen(true); } }}
        generationHistory={{ open: generationHistoryOpen, onOpen: () => { dismissNodeMenu(); setActionMenu(null); setGenerationHistoryOpen(true); } }}
        gridSnap={{ enabled: gridSnap, toggle: toggleGridSnap }}
        onApiSettings={() => { dismissNodeMenu(); setApiSettingsOpen(true); }}
        menuOpen={Boolean(dockMenu)}
        onAddMenu={keyboard => {
          if (dockMenu) {
            setPendingNodeMenu(null);
            return;
          }
          const anchor = addTrigger.current?.getBoundingClientRect();
          const bounds = canvasRef.current?.getBoundingClientRect();
          if (!anchor || !bounds) return;
          openNodeMenu({ origin: 'dock', keyboard, screen: { x: anchor.right + 12, y: anchor.top - 90 },
            position: screenToFlowPosition({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }) });
        }} />}
      <DescriberPanel onImageGenerated={projectSession?.autoName} />
      <ImageInspector panelRef={setImageInspector} />
      {academy.session && <LessonGuide session={academy.session} setNodes={setNodes} setEdges={setEdges} />}
      <TextInspector />
      <ActionInspector />
      <CanvasViewportRecovery pendingZoom={pendingZoom} focusNodeRef={focusSearchResult} />
      <CanvasNavigation pendingZoom={pendingZoom} academy={academy.button} />
      <ApiSettingsDialog open={apiSettingsOpen} onClose={() => setApiSettingsOpen(false)} onTestConnection={testApiConnection} />
    </ReactFlow>
    </WireSelectionProvider>
    {packaged && <TechniqueEditCanvas graph={packaged} canvas={canvasRef}>{builder}</TechniqueEditCanvas>}
    </LessonPlayback></CanvasNodeMenuContext.Provider></ProjectNameContext.Provider></ImageInspectorElement.Provider></CanvasHistoryContext.Provider></CanvasMentionContext.Provider></CanvasColorTagContext.Provider></CanvasPortPointerContext.Provider>{academy.content}</>
  );
}

export default function App({ projectLibrary }: { projectLibrary?: ProjectLibrary } = {}) {
  const [library] = useState(() => projectLibrary ?? new ProjectLibrary());
  const [projects, setProjects] = useState<CanvasProject[]>([]);
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [loaded, setLoaded] = useState<{ project: CanvasProject; storage: WorkflowStorage; saved: Workflow | null }>();
  const [folderDraft, setFolderDraft] = useState<{ name: string; restoreFocus: () => void } | null>(null);
  const closeFolderDialog = () => {
    setFolderDraft(null);
    folderDraft?.restoreFocus();
  };
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [folderError, setFolderError] = useState('');
  const [view, setView] = useState<'canvas' | 'projects'>('canvas');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const refreshProjects = useCallback(async () => {
    const restored = await library.restore();
    setProjects(restored.projects);
    setFolders(restored.folders);
    return restored.folders;
  }, [library]);
  useEffect(() => library.watchNames(() => { void refreshProjects().catch(() => {}); }), [library, refreshProjects]);
  useEffect(() => {
    let storage: WorkflowStorage | undefined;
    let cancelled = false;
    setError('');
    void library.restore().then(async restored => {
      if (cancelled) return;
      setProjects(restored.projects);
      setFolders(restored.folders);
      const next = library.storage(restored.active);
      storage = next;
      const saved = await next.load();
      if (cancelled) { next.dispose(); return; }
      setLoaded({ project: restored.active, storage: next, saved });
    }).catch(cause => {
      storage?.dispose();
      if (!cancelled) setError(cause instanceof Error ? cause.message : '无法读取本地画布。');
    });
    return () => { cancelled = true; };
  }, [attempt, library]);
  useEffect(() => () => loaded?.storage.dispose(), [loaded]);
  useEffect(() => {
    if (!loaded?.saved) return;
    void library.backfillName(loaded.project, loaded.saved).then(async project => {
      if (project) await refreshProjects();
    }).catch(() => { /* The saved canvas stays usable if metadata cannot be updated. */ });
  }, [library, loaded, refreshProjects]);

  const projectId = loaded?.project.id;
  const autoName = useCallback(async (prompt: string) => {
    if (projectId && await library.autoName(projectId, prompt)) await refreshProjects();
  }, [library, projectId, refreshProjects]);

  const refresh = async (workflow: Workflow) => {
    if (!loaded) return;
    await library.updatePreview(loaded.project.id, workflow);
    await refreshProjects();
  };
  const open = async (project: CanvasProject) => {
    const storage = library.storage(project);
    try {
      const saved = await storage.load();
      if (!saved && project.id !== 'current') throw new Error('无法读取此项目的画布，原有数据已保留。');
      await library.select(project.id);
      await refreshProjects();
      setLoaded({ project, storage, saved });
    } catch (cause) { storage.dispose(); throw cause; }
  };

  if (view === 'projects') {
    return (
      <ProjectsPage
        library={library}
        onProjectsSynced={setProjects}
        onOpenProject={async project => {
          await open(project);
          setView('canvas');
        }}
      />
    );
  }

  if (!loaded) return <div className="canvas-loading" role={error ? 'alert' : 'status'}>
    <p>{error ? `无法恢复画布：${error}` : '正在恢复画布…'}</p>
    {error && <><p>原有数据不会被覆盖。请检查浏览器存储权限后重试。</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)}>重试恢复</button></>}
  </div>;
  const currentProject = projects.find(project => project.id === loaded.project.id) ?? loaded.project;
  return (
    <ReactFlowProvider key={loaded.project.id}>
      <ModelTasksProvider><Flow storage={loaded.storage} saved={loaded.saved} projectSession={{
        library,
        project: currentProject,
        folderName: folders.find(folder => folder.id === currentProject.folderId)?.name,
        autoName,
        newFolder: (name, restoreFocus) => { setFolderError(''); setFolderDraft({ name, restoreFocus }); },
        loadFolders: refreshProjects,
        moveToFolder: async folderId => {
          await library.updateMeta(loaded.project.id, { folderId });
          await refreshProjects();
        },
        goHome: async workflow => {
          await refresh(workflow);
          setView('projects');
        },
        duplicate: async workflow => {
          await refresh(workflow);
          const copy = await library.duplicate(loaded.project.id);
          if (!copy) throw new Error('无法复制此项目。');
          await open(copy);
        },
        create: async workflow => { await refresh(workflow); await open(await library.create()); },
        rename: async name => {
          await library.rename(loaded.project.id, name);
          await refreshProjects();
        },
      }} /></ModelTasksProvider>
      <FolderDialog open={folderDraft !== null} mode="create" initialName={folderDraft?.name ?? ''}
        submitLabel="创建并移入" busy={creatingFolder} error={folderError}
        onClose={() => { if (!creatingFolder) closeFolderDialog(); }}
        onSubmit={async name => {
          setCreatingFolder(true); setFolderError('');
          try {
            await library.createFolderAndMove(loaded.project.id, name);
            closeFolderDialog();
            await refreshProjects();
          } catch (cause) {
            setFolderError(cause instanceof Error ? cause.message : '无法创建文件夹。');
          } finally { setCreatingFolder(false); }
        }} />
    </ReactFlowProvider>
  );
}
