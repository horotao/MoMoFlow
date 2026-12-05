import { createContext, useContext } from 'react';

export type CanvasNotice =
  | { kind: 'model-run' | 'model-markup' | 'model-retry' | 'media-import' | 'node-paste' | 'node-copy' | 'node-copy-png'; description: string }
  | { kind: 'node-download'; description: string; isImage: boolean }
  | { kind: 'tag-download'; description: string; status: 'info' | 'error' }
  | { kind: 'save-failed'; description: string; retry: () => void }
  | { kind: 'viewport-recovery'; reset: () => void; fit: () => void };

type CanvasNotifications = {
  show: (notice: CanvasNotice) => void;
  dismiss: (kind: CanvasNotice['kind']) => void;
};

export const CanvasNotificationsContext = createContext<CanvasNotifications>({
  show: () => {},
  dismiss: () => {},
});

export function useCanvasNotifications() {
  return useContext(CanvasNotificationsContext);
}
