'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { PageShell } from '@/components/PageShell';
import { LabDetails } from '@/features/optimize/lab/LabDetails';
import { LabTree } from '@/features/optimize/lab/LabTree';
import { VERSIONS, versionOf } from '@/features/optimize/lab/tree';

/** The versions of the production plan page as a tree, with what the test persons said about each. */
export default function LabPage() {
  const final = VERSIONS.find((v) => v.status === 'final');
  const [selected, setSelected] = useState((final ?? VERSIONS[0]).id);
  // #T2 opens a version directly
  useEffect(() => {
    const wanted = decodeURIComponent(window.location.hash.slice(1));
    if (versionOf(wanted)) setSelected(wanted);
  }, []);
  const people = VERSIONS.reduce((n, v) => n + v.tests.length, 0);

  function select(id: string) {
    setSelected(id);
    window.history.replaceState(null, '', `#${id}`);
  }

  return (
    <PageShell
      title="ห้องทดลองหน้า Production plan"
      description={`เริ่มจาก ${VERSIONS.filter((v) => v.round === 1).length} แบบ แล้วแตกกิ่งตามจุดที่คนทดลองติด ทดลองไปแล้ว ${people} ครั้ง ${VERSIONS.length} เวอร์ชัน คนทดลองคือ AI ที่เห็นแค่หน้าจอและใช้เมาส์ ไม่ใช่พนักงานจริง`}
      actions={final && <Link href={`/optimize/lab/${final.id}`} className="btn btn-primary">เปิดเวอร์ชันสมบูรณ์<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
    >
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_460px]">
        <section aria-label="ต้นไม้ของเวอร์ชัน" className="card p-5"><LabTree versions={VERSIONS} selected={selected} onSelect={select} /></section>
        <div className="xl:sticky xl:top-4"><LabDetails version={versionOf(selected)!} onSelect={select} /></div>
      </div>
    </PageShell>
  );
}
