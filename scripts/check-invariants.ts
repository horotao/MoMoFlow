import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';
import { isMain, projectRoot } from './quality.ts';
import { discoverTestFiles } from './run-tests.ts';

const FORBIDDEN_LOCKFILES = ['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'];
// These nodes require existing canvas content and are created outside the add menu.
const STRUCTURAL_NODE_TYPES = new Set(['canvas-group', 'technique']);
const NODE_TYPE_TO_MENU_TYPE: Record<string, string> = { sunburst: 'image' };
const TAILWIND_RAW_PALETTE_RE = /\b(?:bg|text|border|ring|from|to|via)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}\b/;
const RAW_TOKEN_RE = /--raw-[a-z0-9-]+/;
const CUSTOM_SCROLLBAR_RE = /::-webkit-scrollbar-(?:thumb|track|corner)|\bscrollbar-color\s*:/;
const FONT_FAMILY_RE = /font-family\s*:\s*([^;{}]+)/g;
const ALLOWED_FONT_VALUES = new Set(['var(--font-ui)', 'var(--font-mono-ui)', 'inherit']);
const CSS_MOTION_RE = /@keyframes\b|\banimation(?:-name)?\s*:|\btransition\s*:/;
const FORWARD_REF_UI_FILES = ['src/components/ui/button.tsx', 'src/components/ui/scroll-area.tsx'];

function stripCssComments(source: string) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

export function checkRuntimeAndLockfiles(root: string): string[] {
  const errors: string[] = [];
  const nvmrcPath = resolve(root, '.nvmrc');
  const pkgPath = resolve(root, 'package.json');
  if (existsSync(nvmrcPath) && existsSync(pkgPath)) {
    const nvmrcMajor = readFileSync(nvmrcPath, 'utf8').trim();
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { engines?: { node?: string } };
    const engineNode = pkg.engines?.node ?? '';
    if (!engineNode.startsWith(`${nvmrcMajor}.`) && engineNode !== nvmrcMajor) {
      errors.push(`.nvmrc (${nvmrcMajor}) 与 package.json engines.node (${engineNode || '未设置'}) 不一致。`);
    }
  }
  if (!existsSync(resolve(root, 'package-lock.json'))) {
    errors.push('缺少 npm 锁文件 package-lock.json。');
  }
  for (const lockfile of FORBIDDEN_LOCKFILES) {
    if (existsSync(resolve(root, lockfile))) {
      errors.push(`禁止保留非 npm 锁文件或工作区配置：${lockfile}（统一使用 package-lock.json）。`);
    }
  }
  const workflowPath = resolve(root, '.github/workflows/quality.yml');
  if (existsSync(workflowPath)) {
    const workflow = readFileSync(workflowPath, 'utf8');
    if (!workflow.includes('node-version-file: .nvmrc')) {
      errors.push('.github/workflows/quality.yml 必须读取 .nvmrc 指定 Node.js 版本。');
    }
    if (!workflow.includes('cache-dependency-path: package-lock.json')) {
      errors.push('.github/workflows/quality.yml 必须使用 package-lock.json 作为缓存锁文件。');
    }
  }
  return errors;
}

export function checkDesignTokensAndStyles(root: string): string[] {
  const errors: string[] = [];
  const srcFiles = globSync('src/**/*.{ts,tsx,css}', { cwd: root }).sort();
  for (const file of srcFiles) {
    if (file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;
    const rawContent = readFileSync(resolve(root, file), 'utf8');
    const content = file.endsWith('.css') ? stripCssComments(rawContent) : rawContent;
    if (file !== 'src/index.css') {
      const rawMatch = content.match(RAW_TOKEN_RE);
      if (rawMatch) {
        errors.push(`${file} 直接引用了基础色板 token ${rawMatch[0]}（请改用语义或主题 token）。`);
      }
    }
    const paletteMatch = content.match(TAILWIND_RAW_PALETTE_RE);
    if (paletteMatch) {
      errors.push(`${file} 使用了硬编码 Tailwind 色板类 ${paletteMatch[0]}（请改用语义 token）。`);
    }
    if (file.endsWith('.css')) {
      if (file !== 'src/index.css') {
        for (const match of content.matchAll(FONT_FAMILY_RE)) {
          const value = match[1].trim();
          if (!ALLOWED_FONT_VALUES.has(value)) {
            errors.push(`${file} 声明了非规范字体族 "${value}"（仅允许 var(--font-ui)、var(--font-mono-ui) 或 inherit）。`);
          }
        }
      }
      if (file !== 'src/components/ui/scroll-area.css' && CUSTOM_SCROLLBAR_RE.test(content)) {
        errors.push(`${file} 私造了自定义滚动条样式（请复用 src/components/ui/scroll-area.tsx）。`);
      }
      if (CSS_MOTION_RE.test(content) && !content.includes('prefers-reduced-motion')) {
        errors.push(`${file} 包含 CSS 过渡或动画，但缺少 @media (prefers-reduced-motion: reduce) 降级规则。`);
      }
    }
  }
  return errors;
}

export function checkUiContracts(root: string): string[] {
  const errors: string[] = [];
  const tsFiles = globSync('src/**/*.{ts,tsx}', { cwd: root }).sort();
  for (const file of tsFiles) {
    if (file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;
    const content = readFileSync(resolve(root, file), 'utf8');
    if (/\bfrom\s+['"]sonner['"]/.test(content)) {
      errors.push(`${file} 导入了 sonner（通知须使用 AnimatedToastStack）。`);
    }
    // Check that buttons directly inside <NodeToolbarTooltip> don't also carry native title=.
    for (const match of content.matchAll(/<NodeToolbarTooltip\b[^>]*>([\s\S]*?)<\/NodeToolbarTooltip>/g)) {
      const inner = match[1];
      if (/\btitle=/.test(inner)) {
        errors.push(`${file} 在 NodeToolbarTooltip 内使用了原生 title 属性，会导致重复提示。`);
      }
    }
    // Check native <dialog> elements: must isolate canvas gestures (nodrag nopan nowheel)
    // and must not attach static role="dialog" on an always-mounted <dialog> (use dialog[open] via modalGuards).
    if (file.endsWith('.tsx')) {
      for (const match of content.matchAll(/<dialog\b([^>]*)>/g)) {
        const attrs = match[1];
        if (/\brole\s*=\s*['"]dialog['"]/.test(attrs)) {
          errors.push(`${file} 在原生 <dialog> 上硬编码了静态 role="dialog"（关闭态会误触发弹层守卫，请依赖原生 dialog[open] 与 modalGuards）。`);
        }
        if (file.startsWith('src/components/') || file.startsWith('src/nodes/')) {
          if (!attrs.includes('nodrag') || !attrs.includes('nopan') || !attrs.includes('nowheel')) {
            errors.push(`${file} 的原生 <dialog> 缺少 nodrag / nopan / nowheel 画布手势隔离类名。`);
          }
        }
      }
      // Custom non-<dialog> elements with aria-modal="true" must declare role="dialog" or role="alertdialog".
      for (const match of content.matchAll(/<(?!dialog\b)[A-Za-z][A-Za-z0-9._-]*\b([^>]*\baria-modal\s*=\s*["'{][^>]*)/g)) {
        const attrs = match[1];
        if (!/\brole\s*=\s*['"](?:dialog|alertdialog)['"]/.test(attrs)) {
          errors.push(`${file} 声明了 aria-modal 但缺少 role="dialog" 或 role="alertdialog"。`);
        }
      }
      // Tabs declaring aria-controls must pair with role="tabpanel" in the component.
      if (/\brole\s*=\s*['"]tab['"]/.test(content) && /\baria-controls\s*=/.test(content) && !/\brole\s*=\s*['"]tabpanel['"]/.test(content)) {
        errors.push(`${file} 的 role="tab" 使用了 aria-controls，但缺少对应的 role="tabpanel"。`);
      }
    }
  }
  for (const uiFile of FORWARD_REF_UI_FILES) {
    const abs = resolve(root, uiFile);
    if (existsSync(abs)) {
      const content = readFileSync(abs, 'utf8');
      if (!/\bforwardRef\b/.test(content)) {
        errors.push(`${uiFile} 必须保留 React 18 的 forwardRef 接口。`);
      }
    }
  }
  return errors;
}

function extractNodeTypes(root: string): string[] {
  const indexPath = resolve(root, 'src/nodes/index.ts');
  const source = ts.createSourceFile('index.ts', readFileSync(indexPath, 'utf8'), ts.ScriptTarget.Latest, true);
  const registered: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'nodeTypes' && node.initializer) {
      let value = node.initializer;
      while (ts.isSatisfiesExpression(value) || ts.isAsExpression(value) || ts.isParenthesizedExpression(value)) value = value.expression;
      if (!ts.isObjectLiteralExpression(value)) throw new Error('nodeTypes 必须为可检查的对象注册表。');
      for (const property of value.properties) {
        if (!ts.isPropertyAssignment(property) || (!ts.isIdentifier(property.name) && !ts.isStringLiteral(property.name))) {
          throw new Error('发现无法识别的节点注册项，请同步更新不变量检查器。');
        }
        registered.push(property.name.text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!registered.length) throw new Error('未找到 nodeTypes，不能确认节点注册完整性。');
  return registered;
}

function extractAddNodeEntryTypes(root: string): string[] {
  const entriesPath = resolve(root, 'src/components/add-node-menu/addNodeEntries.ts');
  const source = ts.createSourceFile('addNodeEntries.ts', readFileSync(entriesPath, 'utf8'), ts.ScriptTarget.Latest, true);
  const types: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'addNodeEntries' && node.initializer) {
      let value = node.initializer;
      while (ts.isAsExpression(value) || ts.isSatisfiesExpression(value) || ts.isParenthesizedExpression(value)) value = value.expression;
      if (!ts.isArrayLiteralExpression(value)) throw new Error('addNodeEntries 必须为字面量数组。');
      for (const element of value.elements) {
        if (!ts.isObjectLiteralExpression(element)) continue;
        for (const prop of element.properties) {
          if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name) && prop.name.text === 'type' && ts.isStringLiteral(prop.initializer)) {
            types.push(prop.initializer.text);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!types.length) throw new Error('未找到 addNodeEntries，不能确认添加菜单完整性。');
  return types;
}

export function checkNodeRegistryWiring(root: string): string[] {
  const errors: string[] = [];
  if (!existsSync(resolve(root, 'src/nodes/index.ts')) || !existsSync(resolve(root, 'src/components/add-node-menu/addNodeEntries.ts'))) {
    return errors;
  }
  const registered = extractNodeTypes(root);
  const menuTypes = extractAddNodeEntryTypes(root);
  const expectedMenuTypes = registered
    .filter(name => !STRUCTURAL_NODE_TYPES.has(name))
    .map(name => NODE_TYPE_TO_MENU_TYPE[name] ?? name);

  for (const name of expectedMenuTypes) {
    if (!menuTypes.includes(name)) {
      errors.push(`已注册节点 "${name}" 缺少 addNodeEntries 菜单入口（请更新 src/components/add-node-menu/addNodeEntries.ts）。`);
    }
  }
  for (const name of menuTypes) {
    if (!expectedMenuTypes.includes(name)) {
      errors.push(`addNodeEntries 中的菜单项 "${name}" 未在 src/nodes/index.ts 的 nodeTypes 中注册。`);
    }
  }
  for (const [index, name] of menuTypes.entries()) {
    if (menuTypes.indexOf(name) !== index) {
      errors.push(`addNodeEntries 包含重复类型：${name}`);
    }
  }
  return errors;
}

export function checkTestDiscovery(root: string): string[] {
  const discovered = new Set(discoverTestFiles(root));
  const allUnitTests = globSync('{src,server,scripts}/**/*.test.ts', { cwd: root }).sort();
  return allUnitTests
    .filter(file => !discovered.has(file))
    .map(file => `测试文件未接入 npm test：${file}`);
}

export function checkMarkdownLinks(root: string): string[] {
  const errors: string[] = [];
  const candidates = [
    ...['AGENTS.md', 'DESIGN.md', 'README.md'].filter(f => existsSync(resolve(root, f))),
    ...globSync('docs/*.md', { cwd: root }),
    ...globSync('src/**/*.md', { cwd: root }),
  ].sort();

  for (const file of candidates) {
    const content = readFileSync(resolve(root, file), 'utf8');
    for (const match of content.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const link = match[1].trim();
      if (/^(?:https?:|mailto:|#)/.test(link)) continue;
      const target = decodeURIComponent(link.split('#')[0]);
      if (!target) continue;
      if (!existsSync(resolve(root, dirname(file), target))) {
        errors.push(`${file} 本地链接失效：${link}`);
      }
    }
  }
  return errors;
}

export function checkInvariants(root: string): string[] {
  return [
    ...checkRuntimeAndLockfiles(root),
    ...checkDesignTokensAndStyles(root),
    ...checkUiContracts(root),
    ...checkNodeRegistryWiring(root),
    ...checkTestDiscovery(root),
    ...checkMarkdownLinks(root),
  ];
}

if (isMain(import.meta.url)) {
  try {
    const errors = checkInvariants(projectRoot);
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('仓库架构、设计 Token、节点注册、测试发现与文档链接检查全部通过。');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
