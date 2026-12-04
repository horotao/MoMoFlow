import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import './projects-page/projects-page.css';
import { ProjectsPrototypeApp } from './projects-page/ProjectsPrototypeApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ProjectsPrototypeApp />
  </StrictMode>,
);
