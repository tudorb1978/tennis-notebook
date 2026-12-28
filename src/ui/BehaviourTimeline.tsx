import { useMemo, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MatchProjection } from '../domain/history.ts';
import { incidents, ongoing } from '../domain/observations.ts';
import type { Side } from '../domain/scoring.ts';
import { behaviourTimeline, nearestBandPoint, observationsAt, type BehaviourTimelineData } from '../reports/behaviourTimeline.ts';
import { buildMomentumChart, nearestStop, pointAtOffset } from '../reports/momentumChart.ts';
import type { PointByPointStage } from '../reports/pointByPoint.ts';
import { pointContextDetails } from '../reports/pointNotes.ts';
import { Button, Card, Divider, Row, T, playerBadgeColors, useLayout, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import { incidentIcons, observationColours } from './PlayerObservations.tsx';
import { MomentumBars, MomentumLegend } from './MomentumChart.tsx';
import { ReportAdjustment, ReportPoint } from './MatchReportPoints.tsx';

type Names = readonly [string, string];
type Props = {
  projection: MatchProjection; stages: readonly PointByPointStage[]; names: Names;
  initialSide: Side; initialStage: number | null; onClose: () => void;
};
const shortTitle = (title: string) => title === 'Match tie-break' ? 'Tie-break' : title;
const tones = {
  positive: { color: '#15805a', y: 8, label: 'Positive' },
  neutral: { color: '#4775a7', y: 20, label: 'Other' },
  negative: { color: '#be591c', y: 32, label: 'Negative' },
};

// The whole lane is tappable. Individual points can be only two pixels wide.
function Lane({ label, title, id, chart, number, pick, children }: {
  label: string; title?: string; id: string; chart: BehaviourTimelineData; number: number; pick: (n: number) => void; children: ReactNode;
}) {
  const [width, setWidth] = useState(0);
  const c = useTheme();
  const { data, first, sections } = chart;
  return <Pressable testID={'timeline-' + id} accessibilityRole="button" accessibilityLabel={label}
    onLayout={e => setWidth(e.nativeEvent.layout.width)}
    onPress={e => {
      const event = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number };
      const x = event.offsetX ?? event.locationX;
      pick(width && Number.isFinite(x) ? pointAtOffset(data, x, width).point.number : number);
    }}>
    {title && <Text pointerEvents="none" style={{ fontSize: 12, color: c.sub, paddingVertical: 3 }}>{title}</Text>}
    <View pointerEvents="none" style={{ overflow: 'hidden' }}>
      {children}
      {sections.slice(1).map(({ stage, offset }) => <View key={stage} style={{ position: 'absolute',
        left: `${100 * offset / data.length}%`, width: 1, top: 0, bottom: 0, backgroundColor: '#92a99f' }} />)}
      <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: c.ink, marginLeft: -1,
        left: `${100 * (number - first + 0.5) / data.length}%` }} />
    </View>
  </Pressable>;
}

function TimelinePlot({ chart, stages, names, side, number, pick }: Pick<Props, 'stages' | 'names'> & {
  chart: BehaviourTimelineData; side: Side; number: number; pick: (n: number) => void;
}) {
  const c = useTheme();
  const { first, data, sections, markers, tracks } = chart;
  const cursor = { chart, number };
  return <View style={{ gap: 6 }}>
    <MomentumLegend names={names} />
    <View style={{ flexDirection: 'row', gap: 0 }}>
      {sections.map(({ offset, stage }, i) => <Text key={stage} numberOfLines={1} style={{
        flex: (sections[i + 1]?.offset ?? data.length) - offset, fontSize: 12, fontWeight: '600',
        color: c.sub, textAlign: 'center', backgroundColor: i % 2 ? c.soft : c.bg, paddingVertical: 3,
      }}>{shortTitle(stages[stage]!.title)}{sections.length === 1 && data.length > 1 ? ` · #${first}–${chart.last}` : ''}</Text>)}
    </View>
    <Lane {...cursor} label="Select point on momentum chart" id="momentum" pick={pick}>
      <MomentumBars data={data} stops={data} height={82} />
    </Lane>
    {markers.length > 0 && <>
      <Row style={{ gap: 9 }}>
        <T small bold>Incidents</T>
        {Object.entries(tones).map(([tone, { color, label }]) => <Row key={tone} style={{ gap: 4 }}>
          <View style={{ width: 7, height: 7, backgroundColor: color, borderRadius: 4 }} />
          <T small muted style={{ fontSize: 12 }}>{label}</T>
        </Row>)}
      </Row>
      <Lane {...cursor} label="Select nearest incident" id="incidents"
        pick={n => pick(nearestStop(markers.map(m => m.entry), n).point.number)}>
        <View style={{ height: 40, backgroundColor: c.bg, borderRadius: 6 }}>
          {markers.map(({ entry, tones: marks }) => {
            const n = entry.point.number;
            return <View key={n} style={{ position: 'absolute', width: 8, height: 40, marginLeft: -4, left: `${100 * (n - first + 0.5) / data.length}%` }}>
              {marks.map(tone => <View key={tone} style={{ position: 'absolute', top: tones[tone].y - 4,
                width: 8, height: 8, borderRadius: 4, borderColor: c.card, borderWidth: 1,
                backgroundColor: tones[tone].color }} />)}
            </View>;
          })}
        </View>
      </Lane>
    </>}
    {tracks.map(({ key, bands }) => {
      const { title, tone } = ongoing[key];
      return <Lane key={key} {...cursor} id={key} title={title} label={'Explore ' + title}
        pick={n => pick(nearestBandPoint(bands, n))}>
        <View style={{ height: 10, backgroundColor: '#edf1ef', borderRadius: 4 }}>
          {bands.map(({ from, to, period }) => <View key={period.id} style={{ position: 'absolute',
            left: `${100 * (from - first) / data.length}%`, width: `${100 * (to - from + 1) / data.length}%`,
            minWidth: 2, height: 10, borderRadius: 3, backgroundColor: tones[tone].color }} />)}
        </View>
      </Lane>;
    })}
    {!chart.stops.length && <T small muted>No observations recorded for {names[side]} in this selection.</T>}
  </View>;
}

function PointDetail({ projection, names, chart, number, side }: Pick<Props, 'projection' | 'names'> & {
  chart: BehaviourTimelineData; number: number; side: Side;
}) {
  const c = useTheme();
  const { point, changes } = chart.data[number - chart.first]!;
  const { keys, periods } = observationsAt(chart, number);
  // The normal point log includes both players and prints each period once.
  // Here show the selected player and every period covering the current point.
  const labels = pointContextDetails(projection.points[number - 1]!.observations, names);
  return <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
    <View testID="timeline-observations" style={{ padding: 12, gap: 6 }}>
      <Row style={{ justifyContent: 'space-between', gap: 4 }}>
        <T small bold style={{ color: c.reportPlayers[side].ink }}>{names[side]} · Observations</T>
        <T small muted>{names[point.winnerSide]} won the point</T>
      </Row>
      {keys.map(key => {
        const { title, tone } = incidents[key];
        return <Row key={key} style={{ flexWrap: 'nowrap' }}>
          <Icon name={incidentIcons[key]} color={observationColours[tone].ink} size={17} />
          <T small bold style={{ flex: 1 }}>{title}</T>
        </Row>;
      })}
      {periods.map(({ id, key, start, end }) => <Row key={id} style={{ flexWrap: 'nowrap' }}>
        <Icon name="clock" color={tones[ongoing[key].tone].color} size={17} />
        <T small style={{ flex: 1 }}>{ongoing[key].title} · {end === null ? `From #${start + 1}` :
          end === start + 1 ? `#${end}` : `#${start + 1}–${end}`}</T>
      </Row>)}
      {!keys.length && !periods.length && <T small muted>No observation recorded for this point.</T>}
    </View>
    {changes.map(change => <ReportAdjustment key={change.id} adjustment={change} stacked />)}
    <ReportPoint point={{ ...point, labels }} trackedPlayer={names[0]} split={false} actions={null} />
  </Card>;
}

export function BehaviourScope({ stages, stage, width, prefix, onSelect }: Pick<Props, 'stages'> & {
  stage: number | null; width: number; prefix: string; onSelect: (stage: number | null) => void;
}) {
  if (stages.length <= 1) return null;
  const options = [{ index: null, title: 'Match' }, ...stages.map(({ title }, index) => ({ index, title }))];
  return <Row style={{ gap: 5, alignItems: 'stretch' }}>
    {options.map(({ index, title }) => <Button key={title} compact toggle selected={stage === index}
      label={title} testID={`${prefix}-scope-${index ?? 'match'}`}
      style={{ flexGrow: 1, flexBasis: width < 310 ? '45%' : 0, paddingHorizontal: 3 }}
      onPress={() => onSelect(index)}>{shortTitle(title)}</Button>)}
  </Row>;
}

export function BehaviourTimeline({ projection, stages, names, initialStage, initialSide, onClose }: Props) {
  const c = useTheme();
  const layout = useLayout();
  const { width, fontScale } = useWindowDimensions();
  const momentum = useMemo(() => buildMomentumChart(stages), [stages]);
  const [stage, select] = useState(initialStage);
  const [side, switchSide] = useState<Side>(initialSide);
  const [cursor, pick] = useState<number | null>(null);
  const chart = useMemo(() => behaviourTimeline(projection, momentum, stage, side), [projection, momentum, stage, side]);
  const number = cursor !== null && cursor >= chart.first && cursor <= chart.last
    ? cursor : chart.stops[0]?.point.number ?? chart.first;
  const selected = chart.data[number - chart.first];
  let previous: number | undefined;
  for (const stop of chart.stops) {
    if (stop.point.number >= number) break;
    previous = stop.point.number;
  }
  const next = chart.stops.find(e => e.point.number > number)?.point.number;
  const step = (direction: 'left' | 'right', target: number | undefined, jump = false) =>
    <Button compact quiet={!jump} label={(direction === 'left' ? 'Previous' : 'Next') + (jump ? ' observation' : ' timeline point')}
      disabled={target === undefined} onPress={() => target !== undefined && pick(target)}>
      <View style={{ alignItems: 'center', transform: [{ rotate: jump && direction === 'left' ? '180deg' : '0deg' }] }}>
        <Icon name={jump ? 'rush' : `chevron-${direction}`} color={c.accent} size={20} />
      </View>
    </Button>;
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <SafeAreaView style={layout.modal}>
      <View style={[layout.sheet, { height: '100%', maxHeight: 960 }]}>
        <Row style={{ backgroundColor: c.card, paddingHorizontal: 14, flexWrap: 'nowrap' }}>
          <T bold style={{ flex: 1 }}>Behaviour timeline</T>
          <Button compact quiet icon="close" label="Close behaviour timeline" onPress={onClose}>Close</Button>
        </Row>
        <Divider />
        <ScrollView contentContainerStyle={[layout.dialogContent, { gap: 9, paddingTop: 10 }]}>
          <BehaviourScope stages={stages} stage={stage} prefix="timeline" width={width / fontScale - 30}
            onSelect={index => { pick(number); select(index); }} />
          <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
            {([0, 1] as const).map(i => {
              const { ink, backgroundColor } = playerBadgeColors(c, i);
              return <Button key={i} compact toggle selected={i === side} testID={`timeline-player-${i}`}
                label={'Show observations for ' + names[i]} onPress={() => { pick(number); switchSide(i); }}
                style={{ flex: 1, backgroundColor, borderWidth: 2, borderColor: side === i ? ink : backgroundColor }}>
                <T small bold style={{ color: ink, textAlign: 'center' }}>{side === i && '✓ '}{names[i]}</T>
              </Button>;
            })}
          </Row>
          {selected ? <>
            <Card style={{ padding: 10, gap: 8 }}>
              <TimelinePlot chart={chart} stages={stages} names={names} side={side} number={number} pick={pick} />
              <Row style={{ flexWrap: 'nowrap', gap: 0 }}>
                {step('left', previous, true)}
                {step('left', number > chart.first ? number - 1 : undefined)}
                <View accessibilityLiveRegion="polite" style={{ flex: 1, alignItems: 'center' }}>
                  <T small bold style={{ textAlign: 'center' }}>{shortTitle(stages[selected.stage]!.title)} · #{number}</T>
                  <T small muted>{selected.point.scoreBefore}</T>
                </View>
                {step('right', number < chart.last ? number + 1 : undefined)}
                {step('right', next, true)}
              </Row>
            </Card>
            <PointDetail projection={projection} names={names} chart={chart} number={number} side={side} />
            <T small muted>Tap a bar, dot or band to inspect a point. Single arrows step through points. Double arrows jump to incidents and the start of each period.</T>
            <T small muted>Momentum compares the last five recorded points. Amber lines mark score adjustments. Scores are shown before the point, with {names[0]} first. W and L are {names[0]}’s results.</T>
          </> : <Card><T muted>No recorded points in this selection.</T></Card>}
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}
