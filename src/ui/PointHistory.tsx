import { View } from 'react-native';
import { other } from '../domain/scoring.ts';
import { serverReasons } from '../domain/serviceOrder.ts';
import { hasPointNotes } from '../domain/pointNotes.ts';
import type { PointObservations } from '../domain/points.ts';
import { pointEndingLabel, pointScoreBefore } from '../reports/report.ts';
import { pointNoteLabels } from '../reports/pointNotes.ts';
import { serveDetails } from '../reports/pointByPoint.ts';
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
  </Row>;
}

export function PointHistory({ state }: { state: PointControls & Pick<NotebookController, 'projection' | 'record'> }) {
  const c = useTheme();
  const { projection, record } = state;
  if (!projection || !record) return null;
  const names = [record.players[0].name, record.players[1].name] as const;
  const actions = record.events.filter(event => event.type !== 'point');
  return <Stack>
    <View style={{ gap: 2 }}>
      <Heading>Point history</Heading>
      <T small muted>{projection.points.length} points recorded · Newest first</T>
    </View>
    {projection.hasScoreCorrections && <Notice>The score was adjusted. Statistics use recorded points only.</Notice>}
    {[...projection.pointEntries].reverse().map(({ id, point }, index) => <Card key={id} style={{ gap: 5 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Eyebrow>Point {projection.points.length - index} · Stage {point.context.stage + 1}</Eyebrow>
        <T small muted>Before · {pointScoreBefore(point, true)}</T>
      </Row>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: c.reportPlayers[point.winner].header }}>
          <T small bold style={{ color: c.reportPlayers[point.winner].ink }}>{point.winner ? 'L' : 'W'}</T>
        </View>
        <T bold style={{ flex: 1 }}>{names[point.winner]} won</T>
      </Row>
      <T small>{pointEndingLabel(point, names)}</T>
      <T small muted>{names[point.server]} served{point.servedOutOfTurn ? ' · out of turn' : ''}</T>
      {(point.observations?.firstFaultDirection || point.ending === 'double-fault') && <T small muted>{serveDetails(point)}</T>}
      {pointNoteLabels(point.observations, names).map((label, i) => <T key={i} small muted>{label}</T>)}
      {point.observations?.notes ? <T small>{point.observations.notes}</T> : null}
      <PointActions state={state} id={id} observations={point.observations} />
    </Card>)}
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
