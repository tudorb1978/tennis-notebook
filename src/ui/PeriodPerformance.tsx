import { useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { ongoing, type Ongoing } from '../domain/observations.ts';
import { buildMomentumChart, pointAtOffset, type MomentumPoint } from '../reports/momentumChart.ts';
import { periodPerformance, type PerformanceRange, type PeriodRow } from '../reports/periodPerformance.ts';
import { AnalysisPoint, type AnalysisProps, AnalysisRow, AnalysisSheet, Columns, describe, Rate } from './BehaviourAnalysis.tsx';
import { BehaviourScope } from './BehaviourTimeline.tsx';
import { Icon } from './Icon.tsx';
import { Button, Card, Divider, PlayerBadge, Row, T, useTheme } from './kit.tsx';
import { ReportAdjustment } from './MatchReportPoints.tsx';
import { observationColours } from './PlayerObservations.tsx';

const columns = ['During', 'Outside'] as const;
const metrics = [
  ['won', 'Points won'], ['serving', 'Service points won'], ['returning', 'Return points won'],
  ['firstIn', 'First serves in'], ['doubleFaults', 'Double faults'],
  ['winners', 'Winners'], ['errors', 'Unforced errors'],
] as const;
type Context = Pick<AnalysisProps, 'projection' | 'names' | 'stages'>;

function PeriodList({ rows, open }: { rows: PeriodRow[]; open: (key: Ongoing) => void }) {
  return <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
    <Columns title="Behaviour" labels={columns} link />
    {rows.map(({ key, during, outside }) => {
      const { title, tone } = ongoing[key];
      const count = during.ranges.length;
      const subtitle = count + (count === 1 ? ' period' : ' periods');
      return <AnalysisRow key={key} testID={'period-' + key} title={title} subtitle={subtitle} tone={tone} icon="clock"
        first={during.rates.won} second={outside.rates.won} onPress={() => open(key)}
        label={`${title}, ${subtitle}. During, ${describe(during.rates.won)}. Outside, ${describe(outside.rates.won)}. Compare and review points`} />;
    })}
  </Card>;
}

export function PeriodBreakdown({ row: { during, outside } }: {
  row: Record<'during' | 'outside', Pick<PeriodRow['during'], 'rates'>>;
}) {
  const c = useTheme();
  return <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
    <Columns title="Performance" labels={columns} />
    {metrics.map(([key, label]) => {
      const first = during.rates[key];
      const second = outside.rates[key];
      if (!first.total && !second.total) return null;
      return <View key={key} testID={'period-metric-' + key} style={{
        flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingHorizontal: 10, gap: 4,
        borderTopColor: c.line, borderTopWidth: 1, backgroundColor: key === 'won' ? c.reportPlayers[0].tint : c.card,
      }}>
        <T small bold style={{ flex: 2 }}>{label}</T>
        <Rate sample={first} />
        <Rate sample={second} />
      </View>;
    })}
  </Card>;
}

// Each tile is one point. The strip lets a parent jump across a long range,
// while the arrows still allow precise selection on a small screen.
function ResultStrip({ data, index, select }: {
  data: MomentumPoint[]; index: number; select: (index: number) => void;
}) {
  const c = useTheme();
  const [width, measure] = useState(0);
  const { fontScale } = useWindowDimensions();
  const letters = width / data.length >= 16 * fontScale;
  return <Pressable accessibilityRole="button" accessibilityLabel="Select a point in this range" testID="period-strip"
    style={{ marginHorizontal: 12, justifyContent: 'center', minHeight: 44 }}
    onLayout={e => measure(e.nativeEvent.layout.width)}
    onPress={e => {
      const event = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number };
      const x = event.offsetX ?? event.locationX;
      if (width && Number.isFinite(x)) select(pointAtOffset(data, x, width).point.number - 1);
    }}>
    <View pointerEvents="none" style={{ flexDirection: 'row', gap: letters ? 2 : 0 }}>
      {data.map(({ point }) => {
        const colour = c.reportPlayers[point.winnerSide];
        const current = point.number === index + 1;
        return <View key={point.number} style={{ flex: 1, minHeight: 29, justifyContent: 'center',
          backgroundColor: current ? colour.ink : colour.header, borderRadius: letters ? 5 : 0 }}>
          {letters && <T small bold style={{ textAlign: 'center', color: current ? c.on : colour.ink }}>
            {point.winnerSide ? 'L' : 'W'}
          </T>}
        </View>;
      })}
    </View>
  </Pressable>;
}

function RangePoints({ range, projection, stages, names }: Context & { range: PerformanceRange }) {
  const c = useTheme();
  const [index, select] = useState(range.start);
  const data = useMemo(() => buildMomentumChart(stages).slice(range.start, range.end), [stages, range]);
  const { changes, stage } = data[index - range.start]!;
  const overlapping = projection.periods.filter(p => p.side === 0 && p.start <= index && index < (p.end ?? projection.points.length));
  return <>
    {data.length > 1 && <>
      <ResultStrip data={data} index={index} select={select} />
      <Row style={{ flexWrap: 'nowrap', paddingHorizontal: 6 }}>
        <Button quiet compact label="Previous point in range" disabled={index === range.start}
          style={{ alignItems: 'center' }} onPress={() => select(index - 1)}>
          <Icon name="chevron-left" color={c.accent} />
        </Button>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T small bold>{stages[stage]!.title} · #{index + 1}</T>
          <T small muted>{index - range.start + 1} of {data.length}</T>
        </View>
        <Button quiet compact label="Next point in range" disabled={index === range.end - 1}
          style={{ alignItems: 'center' }} onPress={() => select(index + 1)}>
          <Icon name="chevron-right" color={c.accent} />
        </Button>
      </Row>
    </>}
    {changes.map(change => <ReportAdjustment key={change.id} adjustment={change} stacked />)}
    {overlapping.length > 0 && <Row style={{ paddingHorizontal: 10, paddingBottom: 8, gap: 4 }}>
      {overlapping.map(({ id, key }) => {
        const { title, tone } = ongoing[key];
        const { ink, tint } = observationColours[tone];
        return <View key={id} style={{ maxWidth: '100%', backgroundColor: tint, padding: 5, borderRadius: 6 }}>
          <T small bold style={{ color: ink }}>{title}</T>
        </View>;
      })}
    </Row>}
    <AnalysisPoint projection={projection} names={names} index={index} />
  </>;
}

function Review({ row, ...context }: Context & { row: PeriodRow }) {
  const c = useTheme();
  const [group, choose] = useState<'during' | 'outside'>('during');
  const [expanded, show] = useState<number | null>(null);
  const { projection, stages } = context;
  return <>
    <T bold>Review the points</T>
    <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
      {(['during', 'outside'] as const).map(key => <Button key={key} style={{ flex: 1 }} compact toggle
        testID={'period-review-' + key} selected={group === key} disabled={!row[key].rates.won.total}
        onPress={() => { choose(key); show(null); }}>
        {key === 'during' ? 'During' : 'Outside'} ({row[key].rates.won.total})
      </Button>)}
    </Row>
    <T small muted>Tap a range to see scores, shots and observations.</T>
    <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      {row[group].ranges.map(range => {
        const { start, end, active, won } = range;
        const first = projection.points[start]!.context.stage;
        const last = projection.points[end - 1]!.context.stage;
        const title = end === start + 1 ? 'Point ' + end : `Points ${start + 1}–${end}`;
        const scope = stages[first]!.title + (first === last ? '' : ' → ' + stages[last]!.title);
        const open = expanded === start;
        return <View key={start}>
          <Button compact quiet testID={'period-range-' + (start + 1)} onPress={() => show(open ? null : start)}
            label={`${title}, ${scope}, ${won} of ${end - start} won. ${open ? 'Hide' : 'Show'} details`}
            style={{ borderRadius: 0, paddingHorizontal: 10, backgroundColor: open ? c.soft : c.card }}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <View style={{ flex: 1 }}>
                <T small bold>{title}{active && ' · Active'}</T>
                <T small muted>{scope}</T>
              </View>
              <T small bold>{won}/{end - start} won</T>
              <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
                <Icon name="chevron-right" color={c.sub} size={16} />
              </View>
            </Row>
          </Button>
          {open && <RangePoints range={range} {...context} />}
          <Divider />
        </View>;
      })}
    </Card>
  </>;
}

export function PeriodPerformance({ initialStage, initial, onClose, ...context }: AnalysisProps & { initial: Ongoing | null }) {
  const { width, fontScale } = useWindowDimensions();
  const [stage, select] = useState(initialStage);
  const [key, open] = useState<Ongoing | null>(initial);
  const { projection, stages, names } = context;
  const rows = useMemo(() => periodPerformance(projection, stage), [projection, stage]);
  const detail = rows.find(row => row.key === key);
  return <AnalysisSheet id="period-performance" title="During a period" onClose={onClose}
    back={detail ? () => open(null) : null} backLabel="All behaviours" closeLabel="Close period analysis">
    {detail ? <>
      <Row>
        <PlayerBadge side={0}>{names[0]}</PlayerBadge>
        <T small muted>{stage === null ? 'Match' : stages[stage]!.title}</T>
      </Row>
      <T bold style={{ fontSize: 19 }}>{ongoing[detail.key].title}</T>
      <PeriodBreakdown row={detail} />
      {!detail.outside.rates.won.total && <T small muted>This observation covers every point in this selection.</T>}
      <Review row={detail} {...context} />
      <T small bold>How to read the figures</T>
      <T small muted>First serves and double faults use recorded serve results. Winners include aces. Unforced errors include double faults. Both use points with a known ending. A dash means no data.</T>
    </> : <>
      <BehaviourScope stages={stages} stage={stage} prefix="period" width={width / fontScale - 30} onSelect={select} />
      <Row style={{ flexWrap: 'nowrap' }}>
        <PlayerBadge side={0}>{names[0]}</PlayerBadge>
        <T bold style={{ flex: 1 }}>Points won</T>
      </Row>
      {rows.length ? <>
        <T small muted>Compare points played during each observation with all other points in this selection. Tap a row for details.</T>
        <PeriodList rows={rows} open={open} />
        <T small muted>Periods can overlap. Each point counts once per behaviour. Outside includes points with other observations or none recorded.</T>
      </> : <Card><T muted>No ongoing observations recorded for {names[0]} in this selection.</T></Card>}
    </>}
    {!!rows.length && <T small muted>Small samples can be misleading. The figures alone can’t tell us why a point was won or lost.</T>}
  </AnalysisSheet>;
}
