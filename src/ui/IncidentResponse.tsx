import { useMemo, useState } from 'react';
import { Modal, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MatchProjection } from '../domain/history.ts';
import { incidents, type Incident } from '../domain/observations.ts';
import { incidentResponse, type IncidentRow } from '../reports/incidentResponse.ts';
import { pointEntry, type PointByPointStage } from '../reports/pointByPoint.ts';
import { pointScoreBefore } from '../reports/report.ts';
import type { Occurrence } from '../reports/situations.ts';
import type { Sample } from '../reports/trendMetrics.ts';
import { BehaviourScope } from './BehaviourTimeline.tsx';
import { Icon } from './Icon.tsx';
import { Button, Card, Divider, PlayerBadge, Row, T, useLayout, useTheme } from './kit.tsx';
import { ReportPoint } from './MatchReportPoints.tsx';
import { incidentIcons, observationColours } from './PlayerObservations.tsx';

interface Props {
  projection: MatchProjection;
  stages: readonly PointByPointStage[];
  names: readonly [string, string];
  initialStage: number | null;
  onClose: () => void;
}

function Rate({ sample: { count, total } }: { sample: Sample }) {
  const c = useTheme();
  return <View style={{ flex: 1, alignItems: 'center' }}>
    <T bold style={{ color: total ? c.accent : c.sub }}>{total ? Math.round(100 * count / total) + '%' : '—'}</T>
    {!!total && <T small muted>{count}/{total}</T>}
  </View>;
}

function Columns({ title, link = false }: { title: string; link?: boolean }) {
  const c = useTheme();
  return <Row style={{ flexWrap: 'nowrap', backgroundColor: c.soft, paddingHorizontal: 10, paddingVertical: 8, gap: 4 }}>
    <T small bold style={{ flex: 2 }}>{title}</T>
    <T small bold style={{ flex: 1, textAlign: 'center' }}>Next point</T>
    <T small bold style={{ flex: 1, textAlign: 'center' }}>Next 3</T>
    {link && <View style={{ width: 15 }} />}
  </Row>;
}

function describe({ count, total }: Sample) {
  return total ? `${count} of ${total} won` : 'no data';
}

function IncidentList({ rows, open }: { rows: IncidentRow[]; open: (key: Incident) => void }) {
  const c = useTheme();
  return <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
    <Columns title="Incident" link />
    {rows.map(({ key, recorded: { next, three } }) => {
      const { title, tone } = incidents[key];
      const { ink, tint } = observationColours[tone];
      return <Button key={key} compact testID={'response-' + key} onPress={() => open(key)}
        label={`${title}. Next point, ${describe(next)}. Next three, ${describe(three)}. Compare and review points`}
        style={{ borderRadius: 0, borderWidth: 0, borderTopWidth: 1, paddingHorizontal: 10, paddingVertical: 9 }}>
        <Row style={{ gap: 4, flexWrap: 'nowrap' }}>
          <Row style={{ flex: 2, flexWrap: 'nowrap', gap: 6 }}>
            <View style={{ padding: 4, borderRadius: 7, backgroundColor: tint }}>
              <Icon name={incidentIcons[key]} size={16} color={ink} />
            </View>
            <T small bold style={{ flex: 1 }}>{title}</T>
          </Row>
          <Rate sample={next} />
          <Rate sample={three} />
          <Icon name="chevron-right" size={15} color={c.sub} />
        </Row>
      </Button>;
    })}
  </Card>;
}

type Context = Pick<Props, 'projection' | 'names' | 'stages'>;

function Sequence({ occurrence: { index, following }, projection, names, stages }: Context & { occurrence: Occurrence }) {
  const [open, expand] = useState(false);
  const c = useTheme();
  const start = projection.points[index]!;
  const after = projection.points.slice(index + 1, index + 1 + following);
  const stage = stages[start.context.stage]!.title;
  const score = pointScoreBefore(start, true);
  const results = after.map(p => p.winner === 0 ? 'won' : 'lost').join(', ');
  return <View>
    <Button compact quiet testID={'response-point-' + (index + 1)} onPress={() => expand(!open)}
      label={`Point ${index + 1}, ${stage}, ${score}. Following points, ${results || 'none'}. ${open ? 'Hide' : 'Show'} details`}
      style={{ paddingHorizontal: 10, borderRadius: 0, backgroundColor: open ? c.soft : c.card }}>
      <Row style={{ flexWrap: 'nowrap', gap: 5 }}>
        <View style={{ flex: 1 }}>
          <T small bold>#{index + 1} · {stage}</T>
          <T small muted>{score}</T>
        </View>
        {[0, 1, 2].map(i => {
          const side = after[i]?.winner;
          const colour = side === undefined ? undefined : c.reportPlayers[side];
          return <View key={i} style={{ minWidth: 26, padding: 3, borderRadius: 6, backgroundColor: colour?.header ?? c.bg }}>
            <T small bold style={{ textAlign: 'center', color: colour?.ink ?? c.sub }}>{side === undefined ? '–' : side === 0 ? 'W' : 'L'}</T>
          </View>;
        })}
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon name="chevron-right" color={c.sub} size={16} />
        </View>
      </Row>
    </Button>
    {open && [start, ...after].map((point, offset) => {
      const obs = point.observations;
      const own = obs?.incidents ? { ...point, observations: { ...obs, incidents: [obs.incidents[0], []] as const } } : point;
      const entry = pointEntry(own, index + offset + 1, names);
      return <View key={offset}>
        {offset === 1 && <T small bold muted style={{ paddingHorizontal: 12, paddingBottom: 6 }}>Following points</T>}
        {offset > 0 && point.context.stage !== projection.points[index + offset - 1]!.context.stage &&
          <T small bold style={{ paddingHorizontal: 12 }}>{stages[point.context.stage]!.title}</T>}
        <ReportPoint point={entry} trackedPlayer={names[0]} split={false} actions={null} />
      </View>;
    })}
    {open && following < 3 && <T small muted style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
      {projection.adjustments.some(a => a.type === 'correction' && a.afterPointCount === index + following + 1)
        ? 'A score adjustment interrupted this sequence.' : 'This selection ends here.'} Excluded from Next 3.
    </T>}
    <Divider />
  </View>;
}

function Comparison({ row, ...context }: Context & { row: IncidentRow }) {
  const [group, choose] = useState<'recorded' | 'other'>('recorded');
  const c = useTheme();
  const { title, tone } = incidents[row.key];
  return <>
    <Row style={{ flexWrap: 'nowrap' }}>
      <Icon name={incidentIcons[row.key]} size={21} color={observationColours[tone].ink} />
      <T bold style={{ flex: 1, fontSize: 19 }}>{title}</T>
    </Row>
    <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <Columns title="Points won" />
      {(['recorded', 'other'] as const).map(key => <View key={key} testID={'comparison-' + key}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, padding: 10, backgroundColor: key === 'recorded' ? c.reportPlayers[0].tint : c.card }}>
        <T small bold style={{ flex: 2 }}>{key === 'recorded' ? 'With this tag' : 'Without this tag'}</T>
        <Rate sample={row[key].next} />
        <Rate sample={row[key].three} />
      </View>)}
    </Card>
    <T small muted>“Without this tag” includes points with other observations and points with none recorded.</T>
    <T bold>Review the points</T>
    <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
      {(['recorded', 'other'] as const).map(key => <Button compact toggle key={key} style={{ flex: 1 }}
        selected={group === key} testID={'review-' + key} onPress={() => choose(key)}>
        {key === 'recorded' ? 'With tag' : 'Without tag'} ({row[key].points.length})
      </Button>)}
    </Row>
    <T small muted>Score before each point and the next three results. Tap a row for the shots and notes.</T>
    {row[group].points.length ? <Card key={group} style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      {row[group].points.map(p => <Sequence key={p.index} occurrence={p} {...context} />)}
    </Card> : <T muted>No other points to compare.</T>}
  </>;
}

export function IncidentResponse({ initialStage, onClose, ...context }: Props) {
  const c = useTheme();
  const layout = useLayout();
  const { width, fontScale } = useWindowDimensions();
  const [stage, select] = useState(initialStage);
  const [choice, choose] = useState<'losses' | 'wins'>('losses');
  const [key, open] = useState<Incident | null>(null);
  const { projection, stages, names } = context;
  const data = useMemo(() => incidentResponse(projection, stage), [projection, stage]);
  const fallback = choice === 'wins' ? 'losses' : 'wins';
  const result = data[choice].length ? choice : fallback;
  const rows = data[result];
  const detail = rows.find(row => row.key === key);
  const back = () => open(null);
  return <Modal visible transparent animationType="fade" onRequestClose={detail ? back : onClose}>
    <SafeAreaView style={layout.modal}>
      <View style={[layout.sheet, { height: '100%', maxHeight: 960 }]} testID="incident-response">
        <Row style={{ backgroundColor: c.card, paddingHorizontal: 12, flexWrap: 'nowrap' }}>
          {detail ? <Button compact quiet icon="chevron-left" onPress={back}>All incidents</Button>
            : <T bold style={{ flex: 1 }}>After an incident</T>}
          {detail && <View style={{ flex: 1 }} />}
          <Button compact quiet icon="close" label="Close incident analysis" onPress={onClose}>Close</Button>
        </Row>
        <Divider />
        <ScrollView key={key ?? 'list'} contentContainerStyle={[layout.dialogContent, { gap: 10, paddingTop: 10 }]}>
          {detail ? <>
            <Row>
              <PlayerBadge side={0}>{names[0]}</PlayerBadge>
              <T small muted>{stage === null ? 'Match' : stages[stage]!.title} · {result === 'wins' ? 'After points won' : 'After points lost'}</T>
            </Row>
            <Comparison row={detail} {...context} />
          </> : <>
            <BehaviourScope stages={stages} stage={stage} prefix="response" width={width / fontScale - 30} onSelect={select} />
            <Row style={{ flexWrap: 'nowrap' }}>
              <PlayerBadge side={0}>{names[0]}</PlayerBadge>
              <T bold style={{ flex: 1 }}>What happened next?</T>
            </Row>
            {rows.length ? <>
              <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
                {(['losses', 'wins'] as const).map(k => <Button key={k} compact toggle selected={result === k}
                  disabled={!data[k].length} testID={'response-' + k} style={{ flex: 1 }} onPress={() => choose(k)}>
                  {k === 'wins' ? 'After points won' : 'After points lost'}
                </Button>)}
              </Row>
              <T small muted>Points won after each incident. Tap to compare with other {result === 'wins' ? 'wins' : 'losses'} and review the rallies.</T>
              <IncidentList rows={rows} open={open} />
            </> : <Card><T muted>No individual incidents recorded for {names[0]} in this selection.</T></Card>}
          </>}
          {!!rows.length && <View style={{ gap: 5 }}>
            <T small bold>How to read the figures</T>
            <T small muted>Next point counts the very next result. Next 3 uses all three results, so W · L · W counts as 2/3. Only complete groups count, and they can overlap.</T>
            <T small muted>Counting stops at a score adjustment or the end of this selection. A dash means no data.</T>
            <T small muted>Small samples can be misleading. These results alone can’t tell us why a point was won or lost.</T>
          </View>}
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}
