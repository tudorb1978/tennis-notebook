import { BehaviourInsights } from './BehaviourInsights.tsx';
import { matchBehaviourAnalysis } from '../reports/behaviourAnalysis.ts';
import type { BehaviourFocus } from '../reports/behaviourPatterns.ts';
import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import type { MatchProjection } from '../domain/history.ts';
import { incidents, ongoing } from '../domain/observations.ts';
import { behaviourSummary } from '../reports/behaviour.ts';
import type { PointByPointStage } from '../reports/pointByPoint.ts';
import { Button, Card, Stack, T, useContentWidth, useTheme } from './kit.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { SideBySideTable } from './MatchReportStats.tsx';
import { incidentIcons, observationColours, PeriodHistory } from './PlayerObservations.tsx';
import { BehaviourScope, BehaviourTimeline } from './BehaviourTimeline.tsx';
import { PeriodPerformance } from './PeriodPerformance.tsx';
import { IncidentResponse } from './IncidentResponse.tsx';
import { SectionTitle } from './ScreenTitle.tsx';

function Marker({ name, tone }: { name: IconName; tone: keyof typeof observationColours }) {
  const { ink, tint } = observationColours[tone];
  return <View style={{ backgroundColor: tint, borderRadius: 7, padding: 4 }}>
    <Icon name={name} color={ink} size={16} />
  </View>;
}

export function BehaviourReport({ projection, names, stages, initial }: {
  initial: BehaviourFocus | null;
  projection: MatchProjection; names: readonly [string, string]; stages: readonly PointByPointStage[];
}) {
  const [stage, select] = useState<number | null>(null);
  const [focus, setFocus] = useState(initial);
  const [view, show] = useState<'timeline' | 'incidents' | 'periods' | null>(
    initial ? initial.kind === 'periods' ? 'periods' : 'incidents' : null);
  const analysis = { projection, stages, names, initialStage: stage, onClose: () => { setFocus(null); show(null); } };
  const [expanded, expand] = useState(false);
  const summary = useMemo(() => behaviourSummary(projection, stage), [projection, stage]);
  const findings = useMemo(() => matchBehaviourAnalysis(projection, stage).insights, [projection, stage]);
  const c = useTheme();
  const width = useContentWidth() / useWindowDimensions().fontScale;
  const split = width >= 800;
  const hasOwnIncidents = summary.incidents.some(row => row.values[0]);
  const hasOwnPeriods = summary.players[0]!.rows.length > 0;
  const incidentCount = summary.incidents.reduce((total, row) => total + row.values[0] + row.values[1], 0);
  const incidentRows = summary.incidents.map(({ key, values }) => ({
    label: incidents[key].title, values,
    icon: <Marker name={incidentIcons[key]} tone={incidents[key].tone} />,
  }));
  return <Stack>
    <Card style={{ padding: 12, gap: 9 }}>
      <SectionTitle icon="players" title="Behaviour & mindset" />
      <BehaviourScope stages={stages} stage={stage} width={width} prefix="behaviour" onSelect={select} />
      <T small muted>{summary.pointCount} {summary.pointCount === 1 ? 'point' : 'points'} · {incidentCount} {incidentCount === 1 ? 'incident' : 'incidents'} · {summary.ranges.length} {summary.ranges.length === 1 ? 'period' : 'periods'}</T>
      <Button compact icon="chart" testID="open-behaviour-timeline" style={{ backgroundColor: c.soft, borderColor: c.line }}
        onPress={() => show('timeline')}>Explore behaviour timeline</Button>
      {hasOwnIncidents && <Button compact icon="rush" testID="open-incident-response"
        onPress={() => show('incidents')}>After an incident · {names[0]}</Button>}
      {hasOwnPeriods && <Button compact icon="clock" testID="open-period-performance"
        onPress={() => show('periods')}>During a period · {names[0]}</Button>}
    </Card>
    <BehaviourInsights scope="match" key={stage ?? 'match'} insights={findings} onOpen={item => {
      setFocus(item);
      show(item.kind === 'periods' ? 'periods' : 'incidents');
    }} />
    {view === 'incidents' && <IncidentResponse {...analysis} initial={focus?.kind === 'periods' ? null : focus} />}
    {view === 'periods' && <PeriodPerformance {...analysis} initial={focus?.kind === 'periods' ? focus.key : null} />}
    {view === 'timeline' && <BehaviourTimeline {...analysis}
      initialSide={hasOwnIncidents || hasOwnPeriods || (!incidentCount && !summary.ranges.length) ? 0 : 1} />}
    {!incidentRows.length && !summary.ranges.length && <Card>
      <T muted>No player observations recorded for {stage === null ? 'this match' : 'this part of the match'}.</T>
    </Card>}
    <View style={{ flexDirection: split ? 'row' : 'column', alignItems: 'flex-start', gap: 14 }}>
      {!!incidentRows.length && <Card style={{ flex: split ? 1 : undefined, width: split ? undefined : '100%', padding: 12, gap: 9 }}>
        <SectionTitle icon="record" title="Individual incidents" />
        <SideBySideTable label="Observation" names={names} rows={incidentRows} />
        <T small muted>A point can have several incidents. Zero means none were recorded.</T>
      </Card>}
      {!!summary.ranges.length && <View style={{ flex: split ? 1 : undefined, width: split ? undefined : '100%', gap: 10 }}>
        <Card style={{ padding: 12, gap: 10 }}>
          <SectionTitle icon="clock" title="Ongoing behaviour" />
          <T small muted>{stage === null ? 'Each period counts once, even if it spans two sets.' : 'A period spanning two sets appears in both. Only points in this selection count.'}</T>
          {summary.players.map(({ side, rows }) => rows.length > 0 && <View key={side} testID={`behaviour-periods-${side}`}>
            <SideBySideTable label={names[side]} names={['Periods', 'Points']} player={side}
              rows={rows.map(({ key, occurrences, covered }) => ({
                label: ongoing[key].title, values: [occurrences, covered],
                icon: <Marker name="clock" tone={ongoing[key].tone} />,
              }))} />
          </View>)}
          <Button compact icon="history" toggle selected={expanded} style={{ borderColor: c.line }}
            onPress={() => expand(!expanded)}>{expanded ? 'Hide point ranges' : 'Show point ranges'}</Button>
        </Card>
        {expanded && <PeriodHistory periods={summary.ranges} count={projection.points.length} names={names} />}
      </View>}
    </View>
  </Stack>;
}
