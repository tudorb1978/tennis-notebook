import { memo, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { buildMomentumChart, chartStops, nearestStop, pointAtOffset, windowSize, type MomentumPoint } from '../reports/momentumChart.ts';
import type { PointByPointStage, PointFilter } from '../reports/pointByPoint.ts';
import { Button, Card, Divider, Row, T, useLayout, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import { ReportAdjustment, ReportPoint } from './MatchReportPoints.tsx';

type Names = readonly [string, string];
type Props = { stages: readonly PointByPointStage[]; names: Names };
const colors = ['#167454', '#386ca6'] as const;
const shortTitle = (title: string) => title === 'Match tie-break' ? 'Tie-break' : title;
const filters = [
  { value: 'all', label: 'All points' }, { value: 'pressure', label: 'Pressure' }, { value: 'notable', label: 'Notes' },
] as const;

export function MomentumLegend({ names }: { names: Names }) {
  return <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
    {names.map((name, i) => <T key={i} small bold style={{ flexShrink: 1, color: colors[i] }}>
      {i ? '▼' : '▲'} {name}
    </T>)}
  </Row>;
}

// Keep the bars mounted when the cursor moves. A single tap target covers
// the plot, even when the individual bars are only a couple of pixels wide.
export const MomentumBars = memo(function MomentumBars({ data, stops, height }: {
  data: MomentumPoint[]; stops: MomentumPoint[]; height: number;
}) {
  const c = useTheme();
  const active = new Set(stops);
  return <View style={{ height, flexDirection: 'row', overflow: 'hidden', borderRadius: 9 }}>
    <View style={{ position: 'absolute', top: 0, height: '50%', width: '100%', backgroundColor: c.reportPlayers[0].tint }} />
    <View style={{ position: 'absolute', bottom: 0, height: '50%', width: '100%', backgroundColor: c.reportPlayers[1].tint }} />
    {data.map((entry, i) => {
      const { balance, start, point } = entry;
      const size = Math.abs(balance) * (height / 2 - 5) / windowSize;
      const changed = start === point.number - 1 && entry.changes.some(change => 'scoreAfter' in change);
      const boundary = i > 0 && data[i - 1]!.stage !== entry.stage;
      return <View key={point.number} style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ position: 'absolute', width: '100%', maxWidth: 32, top: height / 2 - (balance > 0 ? size : 0),
          height: size, backgroundColor: colors[balance > 0 ? 0 : 1], opacity: active.has(entry) ? 1 : 0.18 }} />
        {(changed || boundary) && <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2,
          backgroundColor: changed ? '#b06a15' : '#9bafa6' }} />}
        {stops !== data && active.has(entry) && <View style={{ position: 'absolute', top: height / 2 - 3,
          width: 6, height: 6, borderRadius: 3, backgroundColor: c.ink }} />}
      </View>;
    })}
    <View style={{ position: 'absolute', top: height / 2, width: '100%', height: 1, backgroundColor: '#527267' }} />
  </View>;
});

function Plot({ data, names, stages, stops = data, selected, onPick }: Props & {
  data: MomentumPoint[]; stops?: MomentumPoint[]; selected?: MomentumPoint; onPick: (point: MomentumPoint) => void;
}) {
  const c = useTheme();
  const [width, setWidth] = useState(0);
  const height = selected ? 124 : 78;
  const sections = useMemo(() => stages.map((stage, i) => ({
    length: data.filter(d => d.stage === i).length,
    title: shortTitle(stage.title),
  })).filter(s => s.length), [data, stages]);
  const cursor = selected ? (data.indexOf(selected) + 0.5) / data.length : 0;
  return <View style={{ gap: 5 }}>
    <MomentumLegend names={names} />
    <Pressable testID={selected ? 'momentum-plot' : 'momentum-preview'} accessibilityRole="button"
      accessibilityLabel={selected ? 'Select a point on the chart' : 'Explore match momentum'}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      onPress={e => {
        // React Native Web sends a click event. The plot children ignore
        // pointer events so offsetX is relative to the whole chart.
        const event = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number };
        const x = event.offsetX ?? event.locationX;
        const hit = Number.isFinite(x) && width > 0 ? pointAtOffset(data, x, width) : data[data.length - 1]!;
        onPick(nearestStop(stops, hit.point.number));
      }}>
      <View pointerEvents="none">
        <MomentumBars data={data} stops={stops} height={height} />
        {selected && <View style={{ position: 'absolute', left: `${cursor * 100}%`, marginLeft: -1, top: 0,
          height, width: 2, backgroundColor: c.ink, alignItems: 'center' }}>
          <View style={{ top: height / 2 - selected.balance * (height / 2 - 5) / windowSize - 5,
            backgroundColor: c.ink, width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: c.card }} />
        </View>}
      </View>
    </Pressable>
    <View style={{ flexDirection: 'row' }}>
      {sections.length > 1 ? sections.map(({ length, title }, i) =>
        <Text key={i} numberOfLines={1} style={{ flex: length, color: c.sub, fontSize: 12, textAlign: 'center' }}>{title}</Text>)
        : <Row style={{ flex: 1, justifyContent: 'space-between' }}>
          <T small muted>#{data[0]!.point.number}</T>
          <T small muted>{sections[0]!.title}</T>
          {data.length > 1 && <T small muted>#{data[data.length - 1]!.point.number}</T>}
        </Row>}
    </View>
  </View>;
}

function Explorer({ timeline, initial, names, stages, close }: Props & {
  timeline: MomentumPoint[]; initial: MomentumPoint; close: () => void;
}) {
  const c = useTheme();
  const layout = useLayout();
  const [stage, setStage] = useState<number | null>(null);
  const [filter, setFilter] = useState<PointFilter>('all');
  const [number, setNumber] = useState(initial.point.number);
  const data = useMemo(() => stage === null ? timeline : timeline.filter(entry => entry.stage === stage), [stage, timeline]);
  const options = useMemo(() => filters.map(option => ({
    ...option, stops: option.value === 'all' ? data : chartStops(data, option.value),
  })), [data]);
  const stops = options.find(option => option.value === filter && option.stops.length)?.stops ?? data;
  const selected = nearestStop(stops, number);
  const { point, start, balance, changes } = selected;
  const position = stops.indexOf(selected);
  const last = timeline.slice(start, point.number);
  const leader = balance > 0 ? 0 : 1;
  const wins = (last.length + Math.abs(balance)) / 2;
  const pick = (entry: MomentumPoint) => setNumber(entry.point.number);
  const changeStage = (next: number | null) => {
    setStage(next);
    setFilter('all');
    const first = timeline.find(entry => entry.stage === next);
    pick(first && next !== selected.stage ? first : selected);
  };
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <SafeAreaView style={layout.modal}>
      <View style={[layout.sheet, { height: '100%', maxHeight: 840 }]}>
        <Row style={{ backgroundColor: c.card, paddingHorizontal: 14, paddingVertical: 4, flexWrap: 'nowrap' }}>
          <T bold style={{ flex: 1 }}>Match momentum</T>
          <Button quiet compact icon="close" label="Close momentum chart" onPress={close}>Close</Button>
        </Row>
        <Divider />
        <ScrollView contentContainerStyle={[layout.dialogContent, { gap: 10, paddingTop: 10 }]}>
          {stages.length > 1 && <Row style={{ gap: 4 }}>
            {[null, ...stages.map((_, i) => i).filter(i => stages[i]!.points.length)].map(i => {
              const title = i === null ? 'Match' : stages[i]!.title;
              return <Button key={title} compact toggle selected={stage === i} label={title} testID={`chart-scope-${i ?? 'match'}`}
                style={{ flexGrow: 1, flexBasis: '21%', paddingHorizontal: 2 }} onPress={() => changeStage(i)}>
                {shortTitle(title)}
              </Button>;
            })}
          </Row>}
          <Card style={{ padding: 10, gap: 8 }}>
            <Plot data={data} names={names} stages={stages} stops={stops} selected={selected} onPick={pick} />
            <Row style={{ gap: 5 }}>
              {options.map(option => <Button compact toggle key={option.value} testID={`chart-filter-${option.value}`}
                disabled={!option.stops.length} selected={option.stops === stops}
                style={{ flexGrow: 1, flexBasis: '28%', paddingHorizontal: 3 }}
                onPress={() => { setFilter(option.value); pick(nearestStop(option.stops, point.number)); }}>
                {option.label}
              </Button>)}
            </Row>
            <Row style={{ flexWrap: 'nowrap', justifyContent: 'space-between' }}>
              <Button compact icon="chevron-left" label="Previous point on chart" disabled={!position}
                onPress={() => pick(stops[position - 1]!)}> </Button>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <T small bold style={{ textAlign: 'center' }}>{shortTitle(stages[selected.stage]!.title)} · #{point.number}</T>
                <T small muted>{position + 1} of {stops.length}</T>
              </View>
              <Button compact icon="chevron-right" label="Next point on chart" disabled={position === stops.length - 1}
                onPress={() => pick(stops[position + 1]!)}> </Button>
            </Row>
          </Card>
          <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            <View style={{ padding: 12, gap: 7 }}>
              <T small bold>{balance === 0 ? `Level · ${wins} points each`
                : last.length === 1 ? `${names[leader]} won this point` : `${names[leader]} won ${wins} of the last ${last.length} points`}</T>
              <Row style={{ gap: 5 }}>
                {last.map(({ point: p }) => {
                  const shade = c.reportPlayers[p.winnerSide];
                  return <View key={p.number} style={{ backgroundColor: shade.header, paddingVertical: 3,
                    flex: 1, maxWidth: 54, borderRadius: 6, borderWidth: 1,
                    borderColor: p.number === point.number ? shade.ink : shade.header, alignItems: 'center' }}>
                    <T small bold style={{ color: shade.ink }}>{p.winnerSide === 0 ? 'W' : 'L'}</T>
                  </View>;
                })}
              </Row>
              <T small muted>W and L show {names[0]}’s results. The score is shown before the point.</T>
            </View>
            {changes.map(change => <ReportAdjustment key={change.id} adjustment={change} stacked />)}
            <ReportPoint point={point} trackedPlayer={names[0]} split={false} actions={null} />
          </Card>
          <T small muted>Each bar shows the difference in points won over the last five points, including the selected point. Early bars use the points available. The count continues across sets and restarts after a score adjustment, marked in amber.</T>
          <T small muted>Tap the chart or use the arrows. Pressure highlights break, set and match points. Notes highlights written notes, calls and observations.</T>
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}

export function MomentumChart({ names, stages, compact = false }: Props & { compact?: boolean }) {
  const c = useTheme();
  const timeline = useMemo(() => buildMomentumChart(stages), [stages]);
  const [opened, open] = useState<MomentumPoint | null>(null);
  if (!timeline.length) return null;
  const explore = () => open(timeline[timeline.length - 1]!);
  return <>
    {compact ? <Button compact icon="chart" onPress={explore}>View momentum chart</Button> :
      <Card style={{ gap: 6, padding: 12, paddingTop: 5 }}>
        <Row style={{ flexWrap: 'nowrap', justifyContent: 'space-between' }}>
          <T bold style={{ flex: 1 }}>Match momentum</T>
          <Button compact quiet label="Open momentum chart" onPress={explore}>
            <Row style={{ gap: 3, flexWrap: 'nowrap' }}>
              <T small bold style={{ color: c.accent }}>Explore</T>
              <Icon name="chevron-right" size={15} color={c.accent} />
            </Row>
          </Button>
        </Row>
        <Plot data={timeline} stages={stages} names={names} onPick={open} />
        <T small muted>Each bar shows who won more of the last five points. Tap to explore.</T>
      </Card>}
    {opened && <Explorer timeline={timeline} initial={opened} names={names} stages={stages} close={() => open(null)} />}
  </>;
}
