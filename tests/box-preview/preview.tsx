import { ReactFlowProvider } from '@xyflow/react';
import { createRoot } from 'react-dom/client';
import { ModelTasksProvider } from '../../src/components/ModelTasksProvider';
import { Preview } from './PreviewCanvas';

createRoot(document.getElementById('root')!).render(<ReactFlowProvider><ModelTasksProvider>
  <Preview />
</ModelTasksProvider></ReactFlowProvider>);
