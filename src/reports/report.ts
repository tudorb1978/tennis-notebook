import { incidents } from '../domain/observations.ts';
import { errorDirections } from '../domain/pointDetails.ts';
import { replayMatch } from '../domain/history.ts';
import type { MatchProjection, MatchTiming } from '../domain/history.ts';
import type { PlayerStats, RecordedPoint } from '../domain/points.ts';
import { questionableCallSources, rallyLengthLabels, rallyLengthOf } from '../domain/pointNotes.ts';
import { callSourceLabel } from './pointNotes.ts';
import { other, stagePointLabels } from '../domain/scoring.ts';
import type { MatchScore, PointStake, Side, StageResult } from '../domain/scoring.ts';
import type { MatchRecord } from '../storage/model.ts';

export const strokeNames = { forehand: 'Forehand', backhand: 'Backhand', volley: 'Volley', overhead: 'Overhead', serve: 'Serve', other: 'Other', unknown: 'Not sure' };
export const endingNames = { winner: 'Winner', 'unforced-error': 'Unforced error', 'forced-error': 'Forced error', ace: 'Ace', 'double-fault': 'Double fault', unknown: 'Outcome only' };
// Keep both chances in the statistics, but avoid repeating “set point”
// when showing a match point. A simultaneous break point is still useful.
const stakeLabels: Record<PointStake, string> = { match: 'Match point', set: 'Set point', break: 'Break point' };
export function pressureLabels(stakes: readonly PointStake[]) {
  return stakes.filter(stake => stake !== 'set' || !stakes.includes('match')).map(stake => stakeLabels[stake]);
}

export const pressurePointExplanation = 'Counts use recorded points. A chance to win both the set and the match counts in both categories.';
export function pressurePointGroups(players: readonly PlayerStats[]) {
  if (!players.some(player => Object.values(player.pressurePoints).some(({ chances, faced }) => chances.won || chances.lost || faced.won || faced.lost))) return [];
  return ([['break', 'Break points'], ['set', 'Set points'], ['match', 'Match points']] as const).map(([stake, label]) => ({
    label,
    values: players.map(player => player.pressurePoints[stake]),
  }));
}
export function pressurePointRows(players: readonly PlayerStats[]) {
  return pressurePointGroups(players).flatMap(({ label, values }) => [
    { label: `${label} · Own chances`, values: values.map(({ chances }) => `${chances.won} won · ${chances.lost} lost`) },
    { label: `${label} · Faced`, values: values.map(({ faced }) => `${faced.won} saved · ${faced.lost} lost`) },
  ]);
}
export function pointScoreBefore({ context }: RecordedPoint, compact = false): string {
  const points = stagePointLabels(context).join('–');
  if (context.phase === 'match-tie-break') return compact ? points : `Before point · Match tie-break ${points}`;
  const games = context.games.join('–');
  if (compact) return `${games} ${points}`;
  const pointLabel = context.phase === 'set-tie-break' ? 'Tie-break' : 'Points';
  return `Before point · Set ${context.stage + 1} · Games ${games} · ${pointLabel} ${points}`;
}
// A missed return can have a known stroke even when the recorder could
// not classify the error. Keep it separate from forced and unforced totals.
export function describeEnding(point: RecordedPoint) {
  if (point.ending === 'unknown' && point.observations?.returnResult === 'error') {
    return { actor: other(point.server), ending: 'Missed return', stroke: point.observations.returnStroke, unknownError: true };
  }
  const ending = point.observations?.returnResult === 'winner' ? 'Return winner' : endingNames[point.ending];
  return { actor: point.actor, ending, stroke: point.stroke, unknownError: false };
}

export function pointEndingLabel(point: RecordedPoint, names: readonly [string, string]): string {
  const { actor, ending, stroke, unknownError } = describeEnding(point);
  if (actor === null) return 'Ending not recorded';
  return [names[actor], ending, stroke && strokeNames[stroke], unknownError && 'Error type unknown'].filter(Boolean).join(' · ');
}
export interface ResultPart { score: string; setTieBreak: string }
export function setTieBreakLabel(result: StageResult): string {
  return result.kind === 'set' && result.tieBreakPoints ? `[${Math.min(...result.tieBreakPoints)}]` : '';
}
export function resultParts(score: MatchScore): ResultPart[] {
  const parts = score.completedStages.map(result => ({
    score: (result.kind === 'set' ? result.games : result.points).join('–'),
    setTieBreak: setTieBreakLabel(result),
  }));
  if (score.current) parts.push({
    score: (score.current.phase === 'match-tie-break' ? score.current.points : score.current.games).join('–'),
    setTieBreak: '',
  });
  return parts.length ? parts : [{ score: '0–0', setTieBreak: '' }];
}
export function resultLabel(score: MatchScore): string {
  return resultParts(score).map(part => part.score + part.setTieBreak).join('  ');
}
export function timingLabels(timing: MatchTiming | null): string[] {
  if (!timing) return [];
  const dateTime = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium' });
  const labels = [`Started ${dateTime.format(new Date(timing.startedAt))}`];
  if (timing.endedAt) labels.push(`Finished ${dateTime.format(new Date(timing.endedAt))}`);
  if (timing.playingMs !== null && timing.pausedMs !== null) {
    const duration = (ms: number) => {
      const seconds = Math.floor(ms / 1000);
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor(seconds / 60) % 60;
      return [hours ? `${hours}h` : '', hours || minutes ? `${minutes}m` : '', `${seconds % 60}s`].filter(Boolean).join(' ');
    };
    labels.push(`Playing time ${duration(timing.playingMs)}`, `Paused ${duration(timing.pausedMs)}`);
  }
  return labels;
}
export function adjustmentSummary({ adjustments, hasScoreCorrections }: MatchProjection) {
  const changes = adjustments.filter(entry => entry.type === 'server-change').length;
  return [
    hasScoreCorrections ? 'The score was adjusted. Statistics use recorded points only.' : '',
    changes ? `Service order changed ${changes === 1 ? 'once' : changes + ' times'}.` : '',
  ].filter(Boolean).join(' ');
}

export function replayMatchForReport(record: MatchRecord) {
  if (record.firstServer === null) throw new Error('Start the match before opening a report.');
  return replayMatch(record.format, record.firstServer, record.events, record.timingStartedAt);
}
function csvCell(value: unknown): string {
  let text = String(value ?? '');
  // Spreadsheet apps must treat names and notes as text, never as formulas.
  if (/^[=+@\-\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
export function reportCSV(record: MatchRecord): string {
  const { pointEntries } = replayMatchForReport(record);
  const names = [record.players[0].name, record.players[1].name] as const;
  const name = (side: Side | null) => side === null ? '' : record.players[side].name;
  // Preserve the original raw Points before column and append its tennis equivalent.
  const rows: unknown[][] = [['Point', 'Date', 'Group', 'Stage', 'Games before', 'Points before', 'Server', 'Winner', 'Ending player', 'Ending', 'Stroke', 'First serve', 'Second serve', 'Return stroke', 'Return result', 'Long rally', 'Questionable call', 'Disputed', 'Call by', 'Notes', 'Rally length estimate', 'Questionable call by', 'Tracked player observations', 'Opponent observations', 'Incorrect call', 'Tennis score before', 'Unforced error type', 'First serve fault type', 'Second serve fault type']];
  pointEntries.forEach(({ point: p }, index) => {
    const { actor, ending, stroke } = describeEnding(p);
    const obs = p.observations;
    const rally = rallyLengthOf(obs);
    const calls = questionableCallSources(obs);
    rows.push([index + 1, record.date, record.group, p.context.stage + 1, p.context.games.join('-'), p.context.points.join('-'), name(p.server), name(p.winner), name(actor), ending, stroke ? strokeNames[stroke] : '', obs?.firstServe, obs?.secondServe, obs?.returnStroke, obs?.returnResult, obs ? !!rally && rally !== 'under-5' && rally !== '5-10' : undefined, obs ? calls.length > 0 : undefined, obs?.disputed, typeof obs?.callBy === 'number' ? name(obs.callBy) : obs?.callBy, obs?.notes,
      rally ? rallyLengthLabels[rally] : '',
      calls.map(source => callSourceLabel(source, names)).join(' | '),
      ...([0, 1] as const).map(side => obs?.incidents?.[side].map(note => incidents[note].title).join(' | ')),
      obs?.callIncorrect, stagePointLabels(p.context).join('–'), obs?.errorDirection ? errorDirections[obs.errorDirection] : '',
      p.server === 0 && obs?.firstServe === 'fault' ? errorDirections[obs.firstFaultDirection ?? 'unknown'] : '',
      p.server === 0 && p.ending === 'double-fault' ? errorDirections[obs?.errorDirection ?? 'unknown'] : '',
    ]);
  });
  return rows.map(row => row.map(csvCell).join(',')).join('\r\n');
}
