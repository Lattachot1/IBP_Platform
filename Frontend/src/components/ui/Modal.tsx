import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

/** A dialog over the page. The browser keeps the focus inside and closes it on Escape. */
export function Modal({ title, onClose, children, wide = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      if (element.showModal) element.showModal();
      else element.setAttribute('open', '');         // a browser without modal dialogs
    }
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();       // beside the dialog
      }}
      className={`${wide ? 'w-[min(880px,calc(100vw-2rem))]' : 'w-[min(480px,calc(100vw-2rem))]'} max-h-[calc(100vh-2rem)] rounded-xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40`}
    >
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 py-3 pl-5 pr-3">
        <h2 id={heading} className="text-base font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}
