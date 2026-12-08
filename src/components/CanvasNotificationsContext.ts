import { createContext, useContext } from 'react';
import type { ToastInput } from './ui/AnimatedToastStack';

export function nodeNoticeId(key: string): string {
  return `node-notice:${key}`;
}

export type CanvasNotice =
  | { kind: 'model-run' | 'model-markup' | 'model-retry' | 'media-import' | 'node-paste' | 'node-copy' | 'node-copy-png'; description: string }
  | { kind: 'selection-run'; key?: string; description: string }
  | { kind: 'node-download'; description: string; isImage: boolean }
  | { kind: 'tag-download'; description: string; status: 'info' | 'error' }
  | { kind: 'save-failed'; description: string; retry: () => void }
  | { kind: 'viewport-recovery'; reset: () => void; fit: () => void }
  | {
      kind: 'node-notice';
      key: string;
      title: string;
      description?: string;
      status?: 'info' | 'warning' | 'error';
      duration?: number;
    }
  | { kind: 'custom'; toast: ToastInput };

type CanvasNotifications = {
  show: (notice: CanvasNotice) => string;
  update: (id: string, patch: Partial<ToastInput>) => void;
  dismiss: (id: string) => void;
  dismissByPrefix: (prefix: string) => void;
};

export const CanvasNotificationsContext = createContext<CanvasNotifications>({
  show: () => '',
  update: () => {},
  dismiss: () => {},
  dismissByPrefix: () => {},
});

export function useCanvasNotifications() {
  return useContext(CanvasNotificationsContext);
}
