import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { StatusMark } from './LabTree';
import type { LabPain, LabVersion } from './tree';

const SEVERITY: Record<LabPain['severity'], { label: string; className: string }> = {
  3: { label: 'ติดหนัก', className: 'bg-rose-700 text-white' },
  2: { label: 'เสียเวลา', className: 'bg-amber-100 text-amber-900' },
  1: { label: 'เล็กน้อย', className: 'bg-slate-100 text-slate-700' },
};

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-slate-200 px-5 py-4">
      <h3 className="mb-2 text-[13px] font-semibold text-slate-900">{title}</h3>
      {children}
    </section>
  );
}

/** One version: what is new in it, where the test persons got stuck, and why it went on or not. */
export function LabDetails({ version, onSelect }: { version: LabVersion; onSelect: (id: string) => void }) {
  const { id, name, status, idea, changes, pains, liked, tests, verdict, parents } = version;
  return (
    <article className="card" aria-label={`${id} ${name}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">{id} {name}</h2>
          <StatusMark status={status} />
        </div>
        <Link href={`/optimize/lab/${id}`} className="btn btn-primary">เปิดใช้เวอร์ชันนี้<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        <p className="w-full text-sm leading-6 text-slate-700">{idea}</p>
      </div>
      {changes.length > 0 && (
        <Part title={parents.length ? `เปลี่ยนอะไรจาก ${parents.join(' และ ')}` : 'มีอะไรบ้าง'}>
          <ul className="list-disc space-y-1 pl-5 text-[13px] leading-5 text-slate-700">{changes.map((text) => <li key={text}>{text}</li>)}</ul>
        </Part>
      )}
      {pains.length > 0 && (
        <Part title="สิ่งที่คนทดลองติด">
          <ul className="space-y-3">
            {pains.map((pain) => (
              <li key={pain.text} className="grid grid-cols-[72px_minmax(0,1fr)] gap-2 text-[13px] leading-5">
                <span><span className={`chip ${SEVERITY[pain.severity].className}`}>{SEVERITY[pain.severity].label}</span></span>
                <span>
                  <span className="text-slate-900">{pain.text}</span>
                  {pain.answer && (
                    <span className="mt-0.5 block text-slate-600">
                      {pain.fixedIn && <button type="button" className="link mr-1" onClick={() => onSelect(pain.fixedIn!)}>แก้ใน {pain.fixedIn}</button>}{pain.answer}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {liked.length > 0 && (
        <Part title="สิ่งที่ชอบ">
          <ul className="list-disc space-y-1 pl-5 text-[13px] leading-5 text-slate-700">{liked.map((text) => <li key={text}>{text}</li>)}</ul>
        </Part>
      )}
      {tests.length > 0 && (
        <Part title="คนทดลอง">
          <div className="table-scroll -mx-5">
            <table className="data-table text-[13px] [&_td]:px-3 [&_th]:px-3 [&_td:first-child]:pl-5 [&_th:first-child]:pl-5">
              <thead><tr><th>ใคร</th><th className="num">ตอบถูก</th><th className="num">คลิกต่องาน</th><th className="num">ใช้ง่าย</th><th className="num">สวย</th></tr></thead>
              <tbody>
                {tests.map((t) => (
                  <tr key={t.who + t.screen}>
                    <td>{t.who}<span className="block text-xs text-slate-500">{t.screen}</span></td>
                    <td className="num whitespace-nowrap">{t.right} จาก {t.tasks}</td>
                    <td className="num">{(t.steps / t.tasks).toFixed(1)}</td>
                    <td className="num whitespace-nowrap">{t.easy} จาก 7</td>
                    <td className="num whitespace-nowrap">{t.beauty} จาก 7</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Part>
      )}
      {verdict && <Part title={status === 'cut' ? 'ทำไมถึงตัด' : 'ไปต่ออย่างไร'}><p className="text-[13px] leading-5 text-slate-700">{verdict}</p></Part>}
    </article>
  );
}
