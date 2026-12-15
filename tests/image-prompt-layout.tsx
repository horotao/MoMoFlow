import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ReactFlowProvider } from '@xyflow/react';
import { ModelTasksProvider } from '../src/components/ModelTasksProvider';
import { ImagePromptNode } from '../src/components/image-prompt-node/ImagePromptNode';
import { imagePromptGenerationAspectRatios } from '../src/components/image-prompt-node/imagePromptAspectRatios';
import { canvasImageSize } from '../src/nodes/canvasImageGeometry';
import { imageInputLimit } from '../src/nodes/connectionRules';
import { promptFixture, samples, variants } from './fixtures/imagePromptLayout';
import '../src/nodes/CanvasImageNode.css';
import '../src/index.css';

const modes = { edit: '可编辑', locked: '锁定', linked: '上游文本', running: '生成中', result: '已有结果' };
const sizes: Record<string, string> = Object.fromEntries(imagePromptGenerationAspectRatios.map(r => [r, r]));
sizes.narrow = '320px 容器';
const fonts = { '100': '文字 100%', '125': '文字 125%', '200': '文字 200%' };
const directions = { ltr: 'LTR', rtl: 'RTL' };
const query = new URLSearchParams(location.search);
function option<T extends string>(key: string, options: Record<T, string>, fallback: NoInfer<T>): T {
  const value = query.get(key);
  return value && Object.hasOwn(options, value) ? value as T : fallback;
}

export function Bench() {
  const sample = option('data', samples, 'demo');
  const variant = option('case', variants, 'normal');
  const mode = option('mode', modes, 'edit');
  const size = option('size', sizes, '4:5');
  const dir = option('dir', directions, 'ltr');
  const font = option('font', fonts, '100');
  const ratio = size === 'narrow' ? '4:5' : size;
  const model = ['auto', '8:1', '1:8', '4:1', '1:4'].includes(ratio) ? 'nano-banana-3' : 'midjourney';
  const limit = imageInputLimit([model]);
  const [fixture] = useState(() => promptFixture(sample, variant, limit));
  const [edit, setEdit] = useState(fixture.edit);
  const [title, setTitle] = useState(fixture.title);
  const [locked, setLocked] = useState(mode === 'locked');
  const refs = fixture.candidates.filter(c => c.connected || edit.mentions.some(m => m.nodeId === c.id));
  const geometry = size === 'narrow' ? { width: 320, height: 400 } : canvasImageSize(ratio);
  const go = (key: string, value: string) => {
    query.set(key, value);
    if (key === 'data') query.delete('case');
    history.replaceState(null, '', '?' + query);
    render();
  };
  const choice = (key: string, label: string, selected: string, values: Record<string, string>) =>
    <select aria-label={label} value={selected} onChange={e => go(key, e.target.value)}>
      {Object.entries(values).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>;
  function jump(end: boolean) {
    const area = document.querySelector<HTMLElement>('.stage .image-node-composer-viewport')!;
    area.scrollTop = end ? area.scrollHeight : 0;
  }
  return <div className="bench">
    <header className="settings">
      {choice('size', '节点比例或容器宽度', size, sizes)}
      {choice('case', '边界条件', variant, variants)}
      {choice('mode', '节点状态', mode, modes)}
      {choice('font', '根字号', font, fonts)}
      {choice('dir', '方向', dir, directions)}
      <output>{geometry.width} × {geometry.height} · {edit.prompt.length.toLocaleString('en-US')} 字符</output>
      <button onMouseDown={e => e.preventDefault()} onClick={() => jump(false)}>到开头</button>
      <button onMouseDown={e => e.preventDefault()} onClick={() => jump(true)}>到末尾</button>
    </header>
    <main className="stage">
      <div className="sample canvas-image-node" dir={dir}>
        <div className="canvas-image-mount" style={geometry}>
          <ImagePromptNode title={title} onTitleChange={setTitle} aspectRatio={ratio} onAspectRatioChange={r => go('size', r)}
            defaultModelSelection={{ modelIds: [model], autoSelect: false, multiple: false }}
            locked={locked} onLockedChange={setLocked} promptReadOnly={mode === 'linked'}
            defaultQuantity={fixture.quantity} prompt={edit.prompt} promptMentions={edit.mentions}
            onMentionEdit={next => { setEdit(next); return true; }} onPromptChange={prompt => setEdit({ prompt, mentions: [] })}
            mentionCandidates={fixture.candidates} references={refs} imageInputCount={refs.length} imageInputLimit={limit}
            generation={mode === 'running' ? { id: 'sample', progress: .45, estimatedSeconds: 60 } : null}
            result={mode === 'result' ? <img src={fixture.preview} alt="参考图" /> : null} />
        </div>
      </div>
    </main>
    <footer className="tray"><div className="samples" role="group" aria-label="样例数据">
      {Object.entries(samples).map(([key, text]) => <button key={key} aria-pressed={sample === key} onClick={() => go('data', key)}>{text}</button>)}
    </div></footer>
  </div>;
}
const root = createRoot(document.getElementById('root')!);
function render() {
  document.documentElement.style.fontSize = option('font', fonts, '100') + '%';
  root.render(<ReactFlowProvider><ModelTasksProvider><Bench key={query.toString()} /></ModelTasksProvider></ReactFlowProvider>);
}
if (import.meta.env.DEV) render();
