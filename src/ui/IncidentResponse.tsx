import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { incidents, type Incident } from '../domain/observations.ts';
import { incidentResponse, type IncidentRow } from '../reports/incidentResponse.ts';
import { pointScoreBefore } from '../reports/report.ts';
import type { Occurrence } from '../reports/situations.ts';
import { BehaviourScope } from './BehaviourTimeline.tsx';
import { Icon } from './Icon.tsx';
import { Button, Card, Divider, PlayerBadge, Row, T, useTheme } from './kit.tsx';
import { incidentIcons, observationColours } from './PlayerObservations.tsx';
import { AnalysisPoint, type AnalysisProps as Props, AnalysisRow, AnalysisSheet, Columns, describe, Rate } from './BehaviourAnalysis.tsx';

const columns = ['Next point', 'Next 3'] as const;

function IncidentList({ rows, open }: { rows: IncidentRow[]; open: (key: Incident) => void }) {
  return <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
    <Columns title="Incident" labels={columns} link />
    {rows.map(({ key, recorded: { next, three } }) => {
      const { title, tone } = incidents[key];
      return <AnalysisRow key={key} testID={'response-' + key} onPress={() => open(key)}
        title={title} tone={tone} icon={incidentIcons[key]} first={next} second={three}
        label={`${title}. Next point, ${describe(next)}. Next three, ${describe(three)}. Compare and review points`} />;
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
      return <View key={offset}>
        {offset === 1 && <T small bold muted style={{ paddingHorizontal: 12, paddingBottom: 6 }}>Following points</T>}
        {offset > 0 && point.context.stage !== projection.points[index + offset - 1]!.context.stage &&
          <T small bold style={{ paddingHorizontal: 12 }}>{stages[point.context.stage]!.title}</T>}
        <AnalysisPoint index={index + offset} projection={projection} names={names} />
      </View>;
    })}
    {open && following < 3 && <T small muted style={{ paddingHorizontal: 12, paddingBottom: 10 }}>
      {projection.adjustments.some(a => a.type === 'correction' && a.afterPointCount === index + following + 1)
        ? 'A score adjustment interrupted this sequence.' : 'This selection ends here.'} Excluded from Next 3.
    </T>}
    <Divider />
  </View>;
}

export function IncidentBreakdown({ row }: { row: Record<'recorded' | 'other', Pick<IncidentRow['recorded'], 'next' | 'three'>> }) {
  const c = useTheme();
  return <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
    <Columns title="Points won" labels={columns} />
    {(['recorded', 'other'] as const).map(key => <View key={key} testID={'comparison-' + key}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, padding: 10, backgroundColor: key === 'recorded' ? c.reportPlayers[0].tint : c.card }}>
      <T small bold style={{ flex: 2 }}>{key === 'recorded' ? 'With this tag' : 'Without this tag'}</T>
      <Rate sample={row[key].next} />
      <Rate sample={row[key].three} />
    </View>)}
  </Card>;
}

function Comparison({ row, ...context }: Context & { row: IncidentRow }) {
  const [group, choose] = useState<'recorded' | 'other'>('recorded');
  const { title, tone } = incidents[row.key];
  return <>
    <Row style={{ flexWrap: 'nowrap' }}>
      <Icon name={incidentIcons[row.key]} size={21} color={observationColours[tone].ink} />
      <T bold style={{ flex: 1, fontSize: 19 }}>{title}</T>
    </Row>
    <IncidentBreakdown row={row} />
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

export function IncidentResponse({ initialStage, initial, onClose, ...context }: Props & {
  initial: { kind: 'losses' | 'wins'; key: Incident } | null;
}) {
  const { width, fontScale } = useWindowDimensions();
  const [stage, select] = useState(initialStage);
  const [choice, choose] = useState<'losses' | 'wins'>(initial?.kind ?? 'losses');
  const [key, open] = useState<Incident | null>(initial?.key ?? null);
  const { projection, stages, names } = context;
  const data = useMemo(() => incidentResponse(projection, stage), [projection, stage]);
  const fallback = choice === 'wins' ? 'losses' : 'wins';
  const result = data[choice].length ? choice : fallback;
  const rows = data[result];
  const detail = rows.find(row => row.key === key);
  return <AnalysisSheet id="incident-response" title="After an incident" onClose={onClose}
    back={detail ? () => open(null) : null} backLabel="All incidents" closeLabel="Close incident analysis">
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
  </AnalysisSheet>;
}
