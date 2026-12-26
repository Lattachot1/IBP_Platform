import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

export interface Chapter {
  id: string;
  title: string;
  content: ReactNode;
}

const TYPING = 'input, textarea, select';

/** The chapters of a page one at a time, over the whole screen: arrow keys turn them, Escape ends. */
export function Presenter({ title, chapters, onClose }: { title: string; chapters: Chapter[]; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const last = chapters.length - 1;
  const turn = (by: number) => setStep((now) => Math.min(last, Math.max(0, now + by)));

  useEffect(() => {
    const element = root.current!;
    const before = document.activeElement as HTMLElement | null;
    const { overflow } = document.body.style;
    const { fontSize } = document.documentElement.style;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.fontSize = '112.5%';           // read from the other end of the room
    element.focus();
    let full = false;
    void element.requestFullscreen?.().then(() => { full = true; }, () => undefined);     // without it, the page still fills the window
    const left = () => {
      if (full && !document.fullscreenElement) close.current();
    };
    document.addEventListener('fullscreenchange', left);
    return () => {
      document.removeEventListener('fullscreenchange', left);
      if (document.fullscreenElement) void document.exitFullscreen();
      document.body.style.overflow = overflow;
      document.documentElement.style.fontSize = fontSize;
      before?.focus();
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current();
      if ((event.target as Element | null)?.closest?.(TYPING)) return;
      const by = event.key === 'ArrowRight' || event.key === 'PageDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'PageUp' ? -1 : 0;
      if (!by) return;
      event.preventDefault();
      setStep((now) => Math.min(last, Math.max(0, now + by)));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [last]);
  useEffect(() => { root.current?.querySelector('[data-scroll]')?.scrollTo?.({ top: 0 }); }, [step]);

  return (
    <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-40 flex flex-col bg-slate-50 outline-none print:hidden">
      <div data-scroll className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1600px] px-6 pb-8 pt-6">
          <h1 className="sr-only">{chapters[step].title}</h1>
          {chapters[step].content}
        </div>
      </div>
      <div className="flex items-center justify-between gap-4 bg-ube-800 px-6 py-3 text-white">
        <ol className="flex min-w-0 flex-wrap gap-1">
          {chapters.map((chapter, i) => (
            <li key={chapter.id}>
              <button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)} className={`rounded-md px-3 py-1.5 text-[13px] ${i === step ? 'bg-white/15 font-semibold text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}>
                {chapter.title}
              </button>
            </li>
          ))}
        </ol>
        <div className="flex items-center gap-1.5">
          <button type="button" className="rounded-md p-2 hover:bg-white/10 disabled:opacity-40" aria-label="Back" disabled={step === 0} onClick={() => turn(-1)}><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>
          <button type="button" className="rounded-md p-2 hover:bg-white/10 disabled:opacity-40" aria-label="Next" disabled={step === last} onClick={() => turn(1)}><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>
          <button type="button" className="ml-2 inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] hover:bg-white/10" onClick={onClose}><X className="h-4 w-4" aria-hidden="true" />End</button>
        </div>
      </div>
    </div>
  );
}
