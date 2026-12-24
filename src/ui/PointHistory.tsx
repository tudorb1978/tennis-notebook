import { hasPointNotes } from '../domain/pointNotes.ts';
import type { PointObservations } from '../domain/points.ts';
import { pointEndingLabel } from '../reports/report.ts';
import { pointNoteLabels } from '../reports/pointNotes.ts';
import { Button, Card, Eyebrow, Heading, Notice, Row, Stack, T, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

type PointControls = Pick<NotebookController, 'canRecord' | 'busy' | 'openPointPanel'>;

export function PointActions({ state, id, observations }: {
  state: PointControls;
  id: string;
  observations?: PointObservations | undefined;
}) {
  const { canRecord, busy, openPointPanel } = state;
  return <Row style={{ gap: 6 }}>
    {canRecord && <Button quiet disabled={busy} onPress={() => openPointPanel('edit-point', id)}>Edit point</Button>}
    <Button quiet disabled={busy} onPress={() => openPointPanel('point-notes', id)}>{hasPointNotes(observations) ? 'Edit notes' : 'Add notes'}</Button>
  </Row>;
}

export function PointHistory({ state }: { state: PointControls & Pick<NotebookController, 'projection' | 'record'> }) {
  const c = useTheme();
  const { projection, record } = state;
  if (!projection || !record) return null;
  const names = [record.players[0].name, record.players[1].name] as const;
  const actions = record.events.filter(event => event.type !== 'point');
  return <Stack>
    <Card style={{ gap: 5 }}>
      <Row><Icon name="history" color={c.accent} /><Eyebrow>Point log</Eyebrow></Row>
      <Heading>Point history</Heading>
      <T small muted>{projection.points.length} points recorded · Newest first</T>
    </Card>
    {projection.hasScoreCorrections && <Notice>The score includes manual corrections. These do not create shot statistics.</Notice>}
    {[...projection.pointEntries].reverse().map(({ id, point }, index) => <Card key={id} style={{ gap: 5 }}>
      <Eyebrow>Point {projection.points.length - index} · Stage {point.context.stage + 1}</Eyebrow>
      <T bold>{names[point.winner]} won</T>
      <T small>{pointEndingLabel(point, names)}</T>
      <T small muted>{names[point.server]} served{point.servedOutOfTurn ? ' · out of turn' : ''}</T>
      <T small muted>Games before {point.context.games.join('–')}</T>
      {pointNoteLabels(point.observations, names).map((label, i) => <T key={i} small muted>{label}</T>)}
      {point.observations?.notes ? <T small>{point.observations.notes}</T> : null}
      <PointActions state={state} id={id} observations={point.observations} />
    </Card>)}
    {!projection.points.length && <Card><T muted>Recorded points will appear here.</T></Card>}
    {actions.length > 0 && <Card style={{ gap: 7 }}>
      <T bold>Score and match actions</T>
      {actions.map(event => <T small muted key={event.id}>{event.type === 'correction' ? `Score correction · ${event.reason}` : event.type === 'lifecycle'
        ? { suspend: 'Match paused', resume: 'Match resumed', retire: 'Match ended by retirement', abandon: 'Match abandoned' }[event.action.type]
        : event.type === 'edit-point' ? 'Point details edited' : event.type === 'delete-point' ? 'Point deleted' : 'Action undone'}</T>)}
    </Card>}
  </Stack>;
}
