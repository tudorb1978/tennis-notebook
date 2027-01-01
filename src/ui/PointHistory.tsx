import { PeriodHistory } from './PlayerObservations.tsx';
import { View } from 'react-native';
import { other } from '../domain/scoring.ts';
import { serverReasons } from '../domain/serviceOrder.ts';
import { hasPointNotes } from '../domain/pointNotes.ts';
import type { PointObservations } from '../domain/points.ts';
import { pointEntry } from '../reports/pointByPoint.ts';
import { Button, Card, Eyebrow, Heading, Notice, Row, Stack, T, useTheme } from './kit.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

type PointControls = Pick<NotebookController, 'canRecord' | 'busy' | 'openPointPanel'>;

export function PointActions({ state, id, observations }: {
  state: PointControls;
  id: string;
  observations?: PointObservations | undefined;
}) {
  const { canRecord, busy, openPointPanel } = state;
  return <Row style={{ gap: 6 }}>
    {canRecord && <Button compact icon="edit" disabled={busy} onPress={() => openPointPanel('edit-point', id)}>Edit point</Button>}
    <Button compact icon="note" disabled={busy} onPress={() => openPointPanel('point-notes', id)}>{hasPointNotes(observations) ? 'Edit notes' : 'Add notes'}</Button>
    <Button compact quiet icon="sliders" label="Point details" disabled={busy} onPress={() => openPointPanel('point-extras', id)}>Details</Button>
  </Row>;
}

export function PointHistory({ state }: { state: PointControls & Pick<NotebookController, 'projection' | 'record' | 'setPanel'> }) {
  const c = useTheme();
  const { projection, record } = state;
  if (!projection || !record) return null;
  const names = [record.players[0].name, record.players[1].name] as const;
  const actions = record.events.filter(event => event.type !== 'point' && event.type !== 'observation' && event.type !== 'edit-observation');
  return <Stack>
    <View style={{ gap: 2 }}>
      <Heading>Point history</Heading>
      <T small muted>{projection.points.length} {projection.points.length === 1 ? 'point' : 'points'} recorded · Newest first</T>
    </View>
    <PeriodHistory periods={projection.periods} count={projection.points.length} names={names}
      onEdit={state.canRecord && !state.busy ? periodId => state.setPanel({ kind: 'period', periodId }) : undefined} />
    {projection.hasScoreCorrections && <Notice>The score was adjusted. Statistics use recorded points only.</Notice>}
    {[...projection.pointEntries].reverse().map(({ id, point }, index) => {
      const entry = pointEntry(point, projection.points.length - index, names);
      return <Card key={id} style={{ gap: 5 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Eyebrow>Point {entry.number} · {point.context.phase === 'match-tie-break' ? 'Match tie-break' : `Set ${point.context.stage + 1}` }</Eyebrow>
          <T small muted>Before · {entry.scoreBefore}</T>
        </Row>
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: c.reportPlayers[point.winner].header }}>
            <T small bold style={{ color: c.reportPlayers[point.winner].ink }}>{point.winner ? 'L' : 'W'}</T>
          </View>
          <T bold style={{ flex: 1 }}>{names[point.winner]} won</T>
        </Row>
        <T small>{entry.ending}</T>
        <T small muted>{entry.serve}</T>
        {entry.pressure.length > 0 && <T small bold style={{ color: c.accent }}>{entry.pressure.join(' · ')}</T>}
        {entry.labels.map(({ text }, i) => <T key={i} small muted>{text}</T>)}
        {entry.notes ? <T small>{entry.notes}</T> : null}
        <PointActions state={state} id={id} observations={point.observations} />
      </Card>;
    })}
    {!projection.points.length && <Card><T muted>Recorded points will appear here.</T></Card>}
    {actions.length > 0 && <Card style={{ gap: 7 }}>
      <T bold>Score and match actions</T>
      {actions.map(event => <T small muted key={event.id}>{event.type === 'correction' ? `Score adjustment · ${event.reason}`
        : event.type === 'server-change' ? `Server change · ${names[event.from]} → ${names[other(event.from)]} · ${serverReasons[event.reason]}`
        : event.type === 'lifecycle'
        ? { suspend: 'Match paused', resume: 'Match resumed', retire: 'Match ended by retirement', abandon: 'Match abandoned' }[event.action.type]
        : event.type === 'edit-point' ? 'Point details edited' : event.type === 'delete-point' ? 'Point deleted' : 'Action undone'}</T>)}
    </Card>}
  </Stack>;
}
