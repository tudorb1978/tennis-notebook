import { errorDirections } from '../domain/pointDetails.ts';
import { playerNoteGroups, playerNoteLabels, countPointNotes, questionableCallSources, rallyLengthLabels, rallyLengthOf } from '../domain/pointNotes.ts';
import type { CallSource, NoteCounts } from '../domain/pointNotes.ts';
import type { PointObservations, RecordedPoint } from '../domain/points.ts';

export function callSourceLabel(source: CallSource, names: readonly [string, string]) {
  return typeof source === 'number' ? names[source] : source === 'official' ? 'Official' : 'Not known';
}

export interface PointNoteDetail {
  // Only measurements may be shared without opting in to observations.
  measurement: boolean;
  text: string;
  tone: 'rally' | 'positive' | 'negative' | 'neutral';
}

export function pointNoteDetails(observations: PointObservations | undefined, names: readonly [string, string]): PointNoteDetail[] {
  if (!observations) return [];
  const labels: PointNoteDetail[] = [];
  const rally = rallyLengthOf(observations);
  if (rally) labels.push({ measurement: true, text: rallyLengthLabels[rally], tone: 'rally' });
  if (observations.errorDirection && observations.secondServe !== 'fault') labels.push({ measurement: true, text: `Unforced error · ${errorDirections[observations.errorDirection]}`, tone: 'neutral' });
  for (const source of questionableCallSources(observations)) {
    labels.push({ measurement: false, text: `Questionable call by ${callSourceLabel(source, names)}`, tone: 'neutral' });
  }
  const callOutcomes: string[] = [];
  if (observations.disputed) callOutcomes.push('disputed');
  if (observations.callIncorrect) callOutcomes.push('incorrect');
  if (callOutcomes.length) {
    const source = observations.callBy;
    const callMaker = source === null || source === 'unknown' ? '' : ` · Call by ${callSourceLabel(source, names)}`;
    labels.push({ measurement: false, text: `Call was ${callOutcomes.join(' and ')}${callMaker}`, tone: 'neutral' });
  }
  for (const side of [0, 1] as const) {
    for (const note of observations.playerNotes?.[side] ?? []) {
      const group = playerNoteGroups.find(({ notes }) => notes.includes(note));
      labels.push({ measurement: false, text: `${names[side]} · ${playerNoteLabels[note]}`, tone: group?.title === 'Positive' ? 'positive' : 'negative' });
    }
  }
  return labels;
}

export function pointNoteLabels(observations: PointObservations | undefined, names: readonly [string, string]): string[] {
  return pointNoteDetails(observations, names).map(({ text }) => text);
}

export function pointNoteSummary(points: readonly RecordedPoint[], names: readonly [string, string]) {
  return formatNoteSummary(countPointNotes(points), names);
}

export function formatNoteSummary({ rallies, callTallies, mindset }: NoteCounts, names: readonly [string, string]) {
  const sections: { title: string; lines: string[] }[] = [];
  if (rallies.long || rallies['very-long'] || rallies.legacy) {
    const lines = (['long', 'very-long'] as const).map(rally => `${rallyLengthLabels[rally]} · ${rallies[rally]}`);
    if (rallies.legacy) lines.push(`${rallyLengthLabels.legacy} · ${rallies.legacy}`);
    sections.push({ title: 'Rally estimates', lines });
  }
  for (const [title, calls] of Object.entries(callTallies)) {
    if (!Object.values(calls).some(Boolean)) continue;
    const lines = [`${names[0]} · ${calls[0]}`, `${names[1]} · ${calls[1]}`];
    if (calls.official) lines.push(`Official · ${calls.official}`);
    if (calls.unknown) lines.push(`Unattributed · ${calls.unknown}`);
    sections.push({ title, lines });
  }
  for (const { title, notes } of playerNoteGroups) {
    if (!notes.some(note => mindset[0][note] || mindset[1][note])) continue;
    const lines = notes.map(note => `${playerNoteLabels[note]} · ${names[0]} ${mindset[0][note]} · ${names[1]} ${mindset[1][note]}`);
    sections.push({ title: `${title} player observations`, lines });
  }
  return sections;
}
