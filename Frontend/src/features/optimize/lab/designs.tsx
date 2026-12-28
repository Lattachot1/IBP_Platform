/** The component behind each version of the tree. */

import type { ComponentType } from 'react';

import { BoardDesign } from '../designs/BoardDesign';
import { CalendarDesign } from '../designs/CalendarDesign';
import { FocusDesign } from '../designs/FocusDesign';
import { PlantDesign } from '../designs/PlantDesign';
import { QueueDesign } from '../designs/QueueDesign';
import type { PlanSession } from '../PlanSession';
import type { Pick } from './pick';
import { CalendarTwo } from './round2/CalendarTwo';
import { PlanTop as PlanTopTwo } from './round2/PlanTop';
import { RowsTimeline, TimelineDesign } from './round2/TimelineDesign';
import { Calendar } from './round3/Calendar';
import { PlanTop } from './round3/PlanTop';
import { Timeline } from './round3/Timeline';
import { PlanPage } from './round4/PlanPage';

export interface LabDesign {
  /** what the design draws; without a frame of its own it gets the common one */
  Design: ComponentType<{ session: PlanSession; focus: Pick; back: React.ReactNode }>;
  ownRules?: boolean;
  /** the figures with today's facts and the receipt of the changes; with it, saving a trial leaves the current plan alone */
  Top?: ComponentType<{ session: PlanSession; pick: Pick; children?: React.ReactNode }>;
  ownFrame?: boolean;
  /** it says what just happened in a bar at the lower edge, with a way back after "Discard changes" */
  tells?: boolean;
}

export const DESIGNS: Record<string, LabDesign> = {
  F1: { Design: FocusDesign },
  C1: { Design: CalendarDesign },
  T1: { Design: BoardDesign, ownRules: true },
  P1: { Design: PlantDesign },
  Q1: { Design: QueueDesign },
  F2: { Design: TimelineDesign, Top: PlanTopTwo },
  C2: { Design: CalendarTwo, Top: PlanTopTwo },
  T2: { Design: RowsTimeline, Top: PlanTopTwo },
  F3: { Design: Timeline, Top: PlanTop, tells: true },
  C3: { Design: Calendar, Top: PlanTop, tells: true },
  FC4: { Design: PlanPage, ownFrame: true },
  // FC4 with the pains of its test persons solved
  FC5: { Design: PlanPage, ownFrame: true },
  // asks before a change takes another run away
  FC6: { Design: PlanPage, ownFrame: true },
  // the buttons are at hand on a tablet
  FC7: { Design: PlanPage, ownFrame: true },
  // every product at once
  FC8: { Design: PlanPage, ownFrame: true },
};
