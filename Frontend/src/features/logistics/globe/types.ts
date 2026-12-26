/** What the globe is asked to draw. */

/** `idle`: nothing sails there on the day shown. */
export type Tone = 'idle' | 'onTime' | 'late' | 'inbound';

export const STAGE = '#0a2036';
/** Told apart by color-blind readers on the stage color, too. */
export const TONES: Record<Tone, string> = { idle: '#7f9ab8', onTime: '#4c9bef', late: '#e8703a', inbound: '#2aa57c' };

export interface GlobePoint {
  name: string;
  lat: number;
  lon: number;
}

export interface GlobeRoute extends GlobePoint {
  id: string;
  /** towards the factory */
  inbound: boolean;
  tone: Tone;
  tons: number;
}

export interface GlobeShip {
  id: string;
  /** GlobeRoute.id */
  route: string;
  tone: Tone;
  /** 0 = just sailed, 1 = there */
  progress: number;
}
