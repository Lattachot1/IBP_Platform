/** The component behind each version of the tree. */

import type { ComponentType } from 'react';

import { BoardDesign } from '../designs/BoardDesign';
import { CalendarDesign } from '../designs/CalendarDesign';
import { FocusDesign } from '../designs/FocusDesign';
import { PlantDesign } from '../designs/PlantDesign';
import { QueueDesign } from '../designs/QueueDesign';
import type { PlanSession } from '../PlanSession';
import { CalendarTwo } from './CalendarTwo';
import type { Pick } from './pick';
import { RowsTimeline, TimelineDesign } from './TimelineDesign';

export interface LabDesign {
  /** what the design draws; without a frame of its own it gets the common one */
  Design: ComponentType<{ session: PlanSession; focus: Pick; back: React.ReactNode }>;
  ownRules?: boolean;
  /** the figures with today's facts and the receipt of the changes; saving a trial leaves the current plan alone */
  top?: boolean;
  ownFrame?: boolean;
}

export const DESIGNS: Record<string, LabDesign> = {
  F1: { Design: FocusDesign },
  C1: { Design: CalendarDesign },
  T1: { Design: BoardDesign, ownRules: true },
  P1: { Design: PlantDesign },
  Q1: { Design: QueueDesign },
  F2: { Design: TimelineDesign, top: true },
  C2: { Design: CalendarTwo, top: true },
  T2: { Design: RowsTimeline, top: true },
};
