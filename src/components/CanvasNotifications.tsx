import { useCallback, useMemo, type ReactNode } from 'react';
import { CanvasNotificationsContext, type CanvasNotice } from './CanvasNotificationsContext';
import { AnimatedToastStack, type ToastInput } from './ui/beui-toast-stack/animated-toast-stack';
import { useAnimatedToastStack } from './ui/beui-toast-stack/use-animated-toast-stack';
import './canvas-notifications.css';

const noticeAppearance = {
  'model-run': { title: '无法运行模型', status: 'error' },
  'model-markup': { title: '当前模型不支持标注', status: 'error' },
  'model-retry': { title: '无法重试任务', status: 'error' },
  'save-failed': { title: '画布保存失败', status: 'error', duration: 0 },
  'media-import': { title: '媒体导入失败', status: 'error', duration: 0 },
  'node-paste': { title: '粘贴节点失败', status: 'error', duration: 0 },
  'node-copy': { title: '复制节点失败', status: 'error', duration: 0 },
  'node-copy-png': { title: '复制 PNG 失败', status: 'error', duration: 0 },
  'node-download': { title: '下载失败', status: 'error', duration: 0 },
  'tag-download': { title: '颜色标记下载提示', status: 'info', duration: 0 },
  'viewport-recovery': {
    title: '画布内容已移出视野', status: 'info', duration: 0, dismissible: false,
    titleOnly: true, actionPlacement: 'inline',
  },
} satisfies Record<CanvasNotice['kind'], ToastInput>;

const stackLimit = Object.keys(noticeAppearance).length;
const labels = { dismiss: '关闭通知', region: '画布通知', more: '还有 {count} 条通知' };
const classNames = {
  surface: 'canvas-notification-surface',
  item: 'canvas-notification-row',
  description: 'line-clamp-none wrap-anywhere',
  action: 'canvas-notification-action',
};

export function CanvasNotificationsProvider({ children }: { children: ReactNode }) {
  const { toasts, showToast, dismissToast, pause, resume } = useAnimatedToastStack({ limit: stackLimit });
  const show = useCallback((notice: CanvasNotice) => {
    const toast: ToastInput = { ...noticeAppearance[notice.kind], id: notice.kind };
    if ('description' in notice) toast.description = notice.description;
    if (notice.kind === 'tag-download') toast.status = notice.status;
    if (notice.kind === 'node-download' && notice.isImage) toast.title = '下载图片失败';
    if (notice.kind === 'save-failed') {
      toast.action = { label: '重试保存', onClick: notice.retry };
      toast.secondaryAction = { label: '稍后', onClick: () => dismissToast('save-failed') };
    }
    if (notice.kind === 'viewport-recovery') {
      toast.action = { label: '重置视图', onClick: notice.reset };
      toast.secondaryAction = { label: '适应画布', onClick: notice.fit };
    }
    showToast(toast);
  }, [dismissToast, showToast]);
  const actions = useMemo(() => ({ show, dismiss: dismissToast }), [show, dismissToast]);

  return <CanvasNotificationsContext.Provider value={actions}>
    {children}
    <AnimatedToastStack className="canvas-notification-stack" toasts={toasts} position="top-center" placement="fixed"
      maxVisible={stackLimit} onDismiss={dismissToast} onPause={pause} onResume={resume}
      labels={labels} classNames={classNames} />
  </CanvasNotificationsContext.Provider>;
}
