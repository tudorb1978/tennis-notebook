import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import type { MatchProjection } from '../domain/history.ts';
import { incidents, ongoing } from '../domain/observations.ts';
import { behaviourSummary } from '../reports/behaviour.ts';
import type { PointByPointStage } from '../reports/pointByPoint.ts';
import { Button, Card, Row, Stack, T, useContentWidth, useTheme } from './kit.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { SideBySideTable } from './MatchReportStats.tsx';
import { incidentIcons, observationColours, PeriodHistory } from './PlayerObservations.tsx';
import { SectionTitle } from './ScreenTitle.tsx';

function Marker({ name, tone }: { name: IconName; tone: keyof typeof observationColours }) {
  const { ink, tint } = observationColours[tone];
  return <View style={{ backgroundColor: tint, borderRadius: 7, padding: 4 }}>
    <Icon name={name} color={ink} size={16} />
  </View>;
}

export function BehaviourReport({ projection, names, stages }: {
  projection: MatchProjection; names: readonly [string, string]; stages: readonly PointByPointStage[];
}) {
  const [stage, select] = useState<number | null>(null);
  const [expanded, expand] = useState(false);
  const summary = useMemo(() => behaviourSummary(projection, stage), [projection, stage]);
  const c = useTheme();
  const width = useContentWidth() / useWindowDimensions().fontScale;
  const split = width >= 800;
  const options = [{ index: null, title: 'Match' }, ...stages.map(({ title }, index) => ({ index, title }))];
  const incidentCount = summary.incidents.reduce((total, row) => total + row.values[0] + row.values[1], 0);
  const incidentRows = summary.incidents.map(({ key, values }) => ({
    label: incidents[key].title, values,
    icon: <Marker name={incidentIcons[key]} tone={incidents[key].tone} />,
  }));
  return <Stack>
    <Card style={{ padding: 12, gap: 9 }}>
      <SectionTitle icon="players" title="Behaviour & mindset" />
      {stages.length > 1 && <Row style={{ gap: 5, alignItems: 'stretch' }}>
        {options.map(({ index, title }) => <Button key={title} compact toggle selected={stage === index}
          label={title} testID={`behaviour-scope-${index ?? 'match'}`}
          style={{ flexGrow: 1, flexBasis: width < 310 ? '45%' : 0, paddingHorizontal: 3 }}
          onPress={() => select(index)}>{title === 'Match tie-break' ? 'Tie-break' : title}</Button>)}
      </Row>}
      <T small muted>{summary.pointCount} {summary.pointCount === 1 ? 'point' : 'points'} · {incidentCount} {incidentCount === 1 ? 'incident' : 'incidents'} · {summary.ranges.length} {summary.ranges.length === 1 ? 'period' : 'periods'}</T>
    </Card>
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
