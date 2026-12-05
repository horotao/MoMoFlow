import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { spring } from '@/lib/springs';

interface FolderDialogProps {
  open: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  submitLabel?: string;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onSubmit: (name: string) => void;
}

export function FolderDialog({
  open,
  mode,
  initialName = '',
  submitLabel,
  busy = false,
  error,
  onClose,
  onSubmit,
}: FolderDialogProps) {
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement>(null);
  const reduceMotion = useReducedMotion() ?? false;

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open, initialName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    onSubmit(trimmed);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="projects-modal-backdrop"
          role="presentation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: spring.moderate.exit }}
          transition={spring.moderate.exit}
          onPointerDown={event => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            className="projects-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="folder-dialog-title"
            initial={{
              opacity: 0,
              transform: reduceMotion ? 'scale(1)' : 'scale(0.96)',
            }}
            animate={{ opacity: 1, transform: 'scale(1)' }}
            exit={{
              opacity: 0,
              transform: reduceMotion ? 'scale(1)' : 'scale(0.97)',
              transition: spring.moderate.exit,
            }}
            transition={spring.moderate}
          >
            <div className="projects-modal-header">
              <h2 id="folder-dialog-title" className="projects-modal-title">
                {mode === 'create' ? '新建文件夹' : '重命名文件夹'}
              </h2>
              <button
                type="button"
                className="projects-icon-btn"
                onClick={onClose}
                aria-label="关闭弹窗"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="projects-modal-body">
              <label className="projects-field">
                <span className="projects-field-label">文件夹名称</span>
                <input
                  ref={inputRef}
                  type="text"
                  className="projects-input"
                  placeholder="例如：品牌视觉、Q4 海报方案"
                  value={name}
                  onChange={event => setName(event.target.value)}
                  disabled={busy}
                  maxLength={36}
                />
              </label>

              {error && <div role="alert">{error}</div>}
              <div className="projects-modal-footer">
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                  取消
                </Button>
                <Button type="submit" size="sm" disabled={busy || !name.trim()}>
                  {submitLabel ?? (mode === 'create' ? '创建文件夹' : '保存更改')}
                </Button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
