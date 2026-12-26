'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { PageShell } from '@/components/PageShell';
import { useFocus } from '@/features/optimize/designs/useFocus';
import { DESIGNS } from '@/features/optimize/lab/designs';
import { BackToTree, LabFrame } from '@/features/optimize/lab/LabFrame';
import { usePick } from '@/features/optimize/lab/pick';
import { useToday } from '@/features/optimize/lab/SidePanel';
import { usePlanSession } from '@/features/optimize/PlanSession';

import '@/features/optimize/designs/designs.css';

/** One version of the production plan page, as a whole page. `?test` leaves out the link to the tree. */
export default function LabVersionPage({ params }: { params: { version: string } }) {
  const session = usePlanSession();
  const pick = usePick(useFocus(session), session.plan?.draft, useToday(session));
  const [testing, setTesting] = useState(false);
  useEffect(() => setTesting(new URLSearchParams(window.location.search).has('test') || !!window.sessionStorage.getItem('lab')), []);
  const design = DESIGNS[params.version];
  if (!design) return <PageShell title="Production plan"><p className="card px-5 py-4 text-sm">There is no design {params.version}. <Link href="/optimize/lab" className="link">See the tree</Link></p></PageShell>;
  const back = testing ? null : <BackToTree id={params.version} />;
  const { Design } = design;
  if (design.ownFrame) return <Design session={session} focus={pick} back={back} />;
  return (
    <LabFrame session={session} pick={pick} back={back} ownRules={!!design.ownRules} top={!!design.top}>
      {session.plan && <Design session={session} focus={pick} back={back} />}
    </LabFrame>
  );
}
