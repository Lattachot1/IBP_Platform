/** The look every chart shares. Series colors are the group tokens of globals.css, or these. */

export const TICK = { fontSize: 12, fill: '#475569' };
export const GRID = '#e2e8f0';
export const AXIS = '#cbd5e1';

/** One measure, one color: dashed where it is a forecast. */
export const PRIMARY = '#0052a3';
/** a second measure beside it */
export const NEUTRAL = '#64748b';

/** Orders that are ready on their loading date, and the others. */
export const PUNCTUALITY = { onTime: '#0052a3', late: '#d9480f' };

/** The three versions of a plan that pages compare. The current plan is the grey reference. */
export const VERSION = { current: '#64748b', kept: '#d9480f', fresh: '#0052a3' };
