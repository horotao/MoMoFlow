import { createContext, type ReactNode } from 'react';
import type { FileAsset } from '../../nodes/types';

export const ImageElementEditorContext = createContext<((asset: FileAsset, nodeId: string) => {
  button: ReactNode;
  overlay: ReactNode;
}) | null>(null);
