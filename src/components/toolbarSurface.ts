import { createContext, useContext } from 'react';

// React context follows portalled menus and tips even when CSS inheritance stops.
export const ToolbarScope = createContext(false);

export function useToolbarSurface() {
  return useContext(ToolbarScope) ? 'glass' : undefined;
}
