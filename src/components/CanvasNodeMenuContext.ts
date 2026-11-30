import { createContext } from 'react';
import type { PendingConnection } from '../nodes/connectionRecommendations';

export type OpenConnectionNodeMenu = (menu: PendingConnection) => void;

export const CanvasNodeMenuContext = createContext<OpenConnectionNodeMenu | null>(null);
