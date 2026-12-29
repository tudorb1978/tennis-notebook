import type { Side } from './scoring.ts';
import type { PointObservations, RecordedPoint } from './points.ts';

type Tone = 'positive' | 'negative' | 'neutral' | 'severe';
function observation<T extends Tone>(title: string, short: string, definition: string, tone: T) {
  return { title, short, definition, tone };
}

export const incidents = {
  'great-effort': observation('Great fighting spirit', 'Fighting spirit', 'Pursues a difficult ball or keeps competing under pressure.', 'positive'),
  'low-effort': observation('Lack of effort', 'Lack of effort', 'Makes little effort to play a reachable ball or abandons the point.', 'negative'),
  celebration: observation('Positive celebration', 'Celebration', 'Celebrates the point with a fist pump or a cheer.', 'positive'),
  frustration: observation('Frustration', 'Frustration', 'Shows disappointment through a gesture or complaint.', 'negative'),
  'negative-talk': observation('Negative self-talk', 'Negative talk', 'Criticises or discourages themselves out loud.', 'negative'),
  outburst: observation('Angry outburst', 'Outburst', 'Shouts or reacts aggressively.', 'severe'),
  abuse: observation('Racket or ball abuse', 'Racket / ball', 'Deliberately throws or hits equipment in anger.', 'severe'),
  distress: observation('Visible distress', 'Distress', 'Cries or appears overwhelmed after the point.', 'neutral'),
  'positive-talk': observation('Positive self-talk', 'Positive talk', 'Encourages themselves or uses a constructive verbal cue.', 'positive'),
  calming: observation('Uses calming technique', 'Calming', 'Uses deliberate breathing or another calming routine.', 'positive'),
  reset: observation('Positive reset', 'Reset', 'Makes a visible effort to regain composure and prepare for the next point.', 'positive'),
  rushing: observation('Rushing after a setback', 'Rushing', 'Skips the usual preparation and rushes into the next point.', 'negative'),
} as const;

export type Incident = keyof typeof incidents;
export const incidentKeys = Object.keys(incidents) as Incident[];
export const incidentGroups = [
  { title: 'Effort and determination', keys: ['great-effort', 'low-effort'] },
  { title: 'Emotional reactions', keys: ['celebration', 'frustration', 'negative-talk', 'outburst', 'abuse', 'distress'] },
  { title: 'Regulation and resilience', keys: ['positive-talk', 'calming', 'reset', 'rushing'] },
] as const;

export const defaultFavourites: readonly Incident[] = ['great-effort', 'positive-talk', 'reset', 'low-effort', 'frustration', 'negative-talk'];
export function validFavourites(value: unknown): value is Incident[] {
  return Array.isArray(value) && value.length <= 6 && new Set(value).size === value.length && value.every(k => incidentKeys.includes(k));
}

export function toggleIncident(obs: PointObservations, side: Side, key: Incident): PointObservations {
  const pair: [readonly Incident[], readonly Incident[]] = [...(obs.incidents ?? [[], []])];
  const old = pair[side];
  pair[side] = old.includes(key) ? old.filter(k => k !== key) : [...old, key];
  return { ...obs, incidents: pair };
}

export const ongoing = {
  'positive-body': observation('Positive body language', 'Positive posture', 'Sustained, purposeful movement and engaged posture.', 'positive'),
  'negative-body': observation('Negative body language', 'Head down', 'Dropped shoulders, head down or visibly disengaged posture.', 'negative'),
  frustration: observation('Ongoing frustration', 'Frustration', 'Irritation or dwelling on a setback continues between points.', 'negative'),
  distress: observation('Ongoing distress', 'Distress', 'Visible distress continues into the following points.', 'neutral'),
  tired: observation('Looks tired', 'Tired', 'Shows signs of fatigue or unusually slow recovery.', 'neutral'),
  discomfort: observation('Physical discomfort', 'Discomfort', 'Moves with apparent discomfort or restricted movement.', 'neutral'),
} as const;
export type Ongoing = keyof typeof ongoing;
export const ongoingKeys = Object.keys(ongoing) as Ongoing[];
export type ObservationChange = {
  readonly type: 'observation';
  readonly side: Side;
  readonly key: Ongoing;
  readonly active: boolean;
};
export type PeriodEdit = {
  readonly type: 'edit-observation';
  readonly targetId: string;
  // A null range removes a period. A null end keeps an active period open.
  readonly range: { start: number; end: number | null } | null;
};
export function validatePeriodEdit({ range }: PeriodEdit) {
  if (range === null) return;
  if (!range || !Number.isSafeInteger(range.start) || range.start < 0 ||
      (range.end !== null && (!Number.isSafeInteger(range.end) || range.end <= range.start))) {
    throw new Error('Invalid observation range.');
  }
}

export interface ObservationPeriod {
  id: string;
  side: Side;
  key: Ongoing;
  // Boundaries count completed points. Starting after point 5 and stopping
  // after point 7 includes only points 6 and 7, i.e. points.slice(5, 7).
  start: number;
  end: number | null;
}

// A sparse index for player reports. Keep only tag positions and ranges from
// the effective history, never the text of notes or a copy of the point log.
export function indexBehaviour(points: readonly RecordedPoint[], periods: readonly ObservationPeriod[]) {
  const tags = new Map<number, readonly Incident[]>();
  points.forEach((point, i) => {
    const own = point.observations?.incidents?.[0];
    if (own?.length) tags.set(i, own);
  });
  return { tags, periods: periods.filter(p => p.side === 0 && (p.end ?? points.length) > p.start) };
}

export function validateObservation(event: ObservationChange) {
  if ((event.side !== 0 && event.side !== 1) || !ongoingKeys.includes(event.key) || typeof event.active !== 'boolean') {
    throw new Error('Invalid ongoing observation.');
  }
}

// Replay changes in event order. Deleting a point moves subsequent boundaries
// with it. A posture switch is one action, so undo restores the previous one.
export function observationTimeline() {
  const periods: ObservationPeriod[] = [];
  const open = new Map<string, ObservationPeriod>();
  const slotOf = (side: Side, key: Ongoing) =>
    side + ':' + (key === 'positive-body' || key === 'negative-body' ? 'posture' : key);
  function change(event: ObservationChange & { id: string }, count: number) {
    validateObservation(event);
    const { id, side, key, active } = event;
    const slot = slotOf(side, key);
    const previous = open.get(slot);
    const alreadyActive = previous?.key === key;
    if (alreadyActive === active) throw new Error('This observation has already changed.');
    if (previous) {
      previous.end = count;
      open.delete(slot);
    }
    if (active) {
      const period = { id, side, key, start: count, end: null };
      open.set(slot, period);
      periods.push(period);
    }
  }
  function edit(event: PeriodEdit, count: number) {
    validatePeriodEdit(event);
    const period = periods.find(p => p.id === event.targetId);
    if (!period) throw new Error('Observation no longer available.');
    const slot = slotOf(period.side, period.key);
    const { range } = event;
    if (range === null) {
      if (period.end === null) open.delete(slot);
      periods.splice(periods.indexOf(period), 1);
      return;
    }
    if (range.end === null && period.end !== null) throw new Error('Cannot reopen a past observation.');
    // Removing the last point also shortens earlier edits that included it.
    const start = Math.min(range.start, count);
    const end = range.end === null ? null : Math.min(range.end, count);
    if (periods.some(p => p !== period && slotOf(p.side, p.key) === slot
        && start < (p.end ?? Infinity) && p.start < (end ?? Infinity))) {
      throw new Error('This overlaps another observation. Check the point numbers.');
    }
    if (period.end === null && end !== null) open.delete(slot);
    period.start = start;
    period.end = end;
  }
  function finish(count: number, finished: boolean) {
    if (finished) for (const period of open.values()) period.end = count;
    return periods.filter(period => period.end !== period.start).sort((a, b) => a.start - b.start);
  }
  return { change, edit, finish };
}
