import React, { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { matchesFilter, type PointFilter, type PointByPointEntry, type PointByPointStage, type ScoreAdjustmentEntry, type ServerChangeEntry } from '../reports/pointByPoint.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Row, Stack, T, useTheme, useContentWidth } from './kit.tsx';


const filters = [
  { value: 'all', label: 'All points' },
  { value: 'pressure', label: 'Pressure' },
  { value: 'notable', label: 'Notable' },
] as const;
type Props = {
  stages: readonly PointByPointStage[];
  names: readonly [string, string];
  renderStats: (stats: PointByPointStage['stats'], title: string) => React.ReactNode;
  renderActions?: (pointNumber: number) => React.ReactNode;
  view: 'sets' | 'points';
  selected: number;
  selectStage: (index: number) => void;
  filter: PointFilter;
  setFilter: (filter: PointFilter) => void;
};

const stageStatuses = { 'in-progress': 'In progress', paused: 'Paused', unfinished: 'Unfinished' };
const pointsPerPage = 60;

export function MatchReportPoints({ stages, names, renderStats, renderActions, view, selected, selectStage, filter, setFilter }: Props) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const width = useContentWidth();
  const splitRows = width >= 375 && fontScale <= 1.15;
  const [visibleCount, setVisibleCount] = useState(pointsPerPage);
  const stage = stages[selected] ?? stages[0];
  const showingStats = view === 'sets';
  if (!stage) return <Card><T small muted>No points recorded yet.</T></Card>;

  const total = stage.points.length;
  const filteredRows = filter === 'all' ? stage.rows : stage.points.filter(point => matchesFilter(point, filter));
  const description = filter === 'pressure' ? 'Break, set and match points for either player.'
    : filter === 'notable' ? 'Written notes, calls and player observations.'
    : `Scores before each point, with ${names[0]} first.`;

  return <Stack>
    <Card>
      {stages.length === 1 ? <Row style={{ justifyContent: 'space-between' }}>
        <T bold>{stage.title}</T>
        <T bold>{stage.score}<Text style={{ fontSize: 11 }}>{stage.setTieBreak}</Text></T>
      </Row> : <Row style={{ alignItems: 'stretch', gap: 6 }}>
        {stages.map((option, index) => {
          const active = option === stage;
          const ink = active ? c.on : c.ink;
          return <Button key={option.title} compact toggle selected={active} testID={`report-stage-${index}`}
            label={`${option.title}, ${option.score}${option.setTieBreak}`} style={{ flex: 1, minWidth: 74, paddingHorizontal: 5 }}
            onPress={() => { selectStage(index); setVisibleCount(pointsPerPage); }}>
            <View style={{ alignItems: 'center', gap: 2 }}>
              <T small bold style={{ color: ink, textAlign: 'center' }}>{option.title}</T>
              <T bold style={{ color: ink, textAlign: 'center', fontVariant: ['tabular-nums'] }}>
                {option.score}<Text style={{ fontSize: 11 }}>{option.setTieBreak}</Text>
              </T>
            </View>
          </Button>;
        })}
      </Row>}
      {showingStats ? <T small muted>{total} {total === 1 ? 'recorded point' : 'recorded points'}{stage.status !== 'completed' ? ` · ${stageStatuses[stage.status]}` : ''}</T> :
        <View style={{ gap: 8 }}>
          <Row style={{ gap: 6, alignItems: 'stretch' }}>
            {filters.map(({ value, label }) => {
              const active = filter === value;
              const count = value === 'all' ? total : stage.points.filter(point => matchesFilter(point, value)).length;
              return <Button key={value} compact toggle selected={active} label={`${label}, ${count}`}
                style={{ flex: 1, minWidth: 72, paddingHorizontal: 2, borderRadius: 10,
                  backgroundColor: active ? c.soft : c.card, borderColor: active ? c.accent : c.line }}
                testID={`report-points-${value}`} onPress={() => { setFilter(value); setVisibleCount(pointsPerPage); }}>
                <View style={{ alignItems: 'center' }}>
                  <T small bold style={{ color: active ? c.accent : c.sub, textAlign: 'center' }}>{label}</T>
                  <T bold style={{ color: active ? c.accent : c.ink }}>{count}</T>
                </View>
              </Button>;
            })}
          </Row>
          <T small muted>{description}</T>
        </View>}
    </Card>

    {showingStats ? (total ? renderStats(stage.stats, stage.title) : <Card><T small muted>No points recorded for this stage.</T></Card>)
      : filteredRows.length ? <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      {total > 0 && <View style={{ backgroundColor: c.bg, paddingHorizontal: 12, paddingVertical: 8 }}>
        <T small muted>W = {names[0]} won · L = {names[0]} lost</T>
      </View>}
      {filteredRows.slice(0, visibleCount).map(row => 'reason' in row
        ? <ReportAdjustment key={`adjustment-${row.id}`} adjustment={row} stacked={width / fontScale < 310} />
        : <ReportPoint key={row.number} point={row} trackedPlayer={names[0]} split={splitRows}
          actions={row.notes || row.labels.length || row.pressure.length ? renderActions?.(row.number) : undefined} />)}
      {visibleCount < filteredRows.length && <View style={{ padding: 12 }}>
        <Button icon="plus" onPress={() => setVisibleCount(visibleCount + pointsPerPage)}>Show more</Button>
      </View>}
    </Card> : <Card><T small muted>{total ? `No ${filter} points recorded for this stage.` : 'No points recorded for this stage.'}</T></Card>}
  </Stack>;
}

function ReportAdjustment({ adjustment, stacked }: { adjustment: ScoreAdjustmentEntry | ServerChangeEntry; stacked: boolean }) {
  const c = useTheme();
  const server = 'from' in adjustment;
  const score = (label: string, value: string) => <View style={{ flex: stacked ? undefined : 1 }}>
    <T small muted>{label}</T>
    <T bold style={{ fontVariant: ['tabular-nums'] }}>{value}</T>
  </View>;
  return <View testID={server ? "report-server-change" : "report-adjustment"} style={{ backgroundColor: c.soft, padding: 12, gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
    <Row style={{ gap: 6 }}>
      <Icon name={server ? "swap" : "edit"} color={c.accent} size={16} />
      <T small bold style={{ color: c.accent }}>{server ? 'Server change' : 'Score adjustment'}</T>
      {server && <T small muted>· {adjustment.score}</T>}
    </Row>
    <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : 'center', gap: 6, maxWidth: 390 }}>
      {score(server ? 'Expected' : 'Before', server ? adjustment.from : adjustment.scoreBefore)}
      {!stacked && <Icon name="arrow" color={c.sub} size={18} />}
      {score(server ? 'On court' : 'After', server ? adjustment.to : adjustment.scoreAfter)}
    </View>
    <T small><Text style={{ fontWeight: '700' }}>Reason</Text> · {adjustment.reason}</T>
  </View>;
}

function ReportPoint({ point, trackedPlayer, split, actions }: {
  point: PointByPointEntry;
  trackedPlayer: string;
  split: boolean;
  actions: React.ReactNode;
}) {
  const c = useTheme();
  const won = point.winnerSide === 0;
  const player = c.reportPlayers[point.winnerSide];
  const labelStyles = {
    positive: { background: c.soft, ink: c.accent, prefix: '+ ' },
    negative: { background: c.bg, ink: c.error, prefix: '− ' },
    rally: { background: c.lime, ink: c.limeInk, prefix: '' },
    neutral: { background: c.bg, ink: c.sub, prefix: '' },
  };
  return <View testID={`report-point-${point.number}`} style={{ flexDirection: split ? 'row' : 'column', borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.line, padding: 12, gap: split ? 14 : 6 }}>
    <View style={split ? { width: 102, gap: 4 } : { flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      <Row style={{ flexWrap: 'nowrap', gap: 7 }}>
        <Text accessibilityLabel={`Point ${point.number}`} style={{ color: c.sub, fontSize: 13, lineHeight: 19, fontVariant: ['tabular-nums'] }}>#{point.number}</Text>
        <View style={{ minWidth: 24, paddingHorizontal: 5, borderRadius: 5, backgroundColor: player.header }}>
          <Text accessibilityLabel={`${trackedPlayer} ${won ? 'won' : 'lost'} the point`}
            style={{ color: player.ink, fontSize: 12, lineHeight: 19, textAlign: 'center', fontWeight: '700' }}>{won ? 'W' : 'L'}</Text>
        </View>
      </Row>
      <T small bold style={{ flex: split ? undefined : 1, minWidth: 0, fontVariant: ['tabular-nums'] }}>{point.scoreBefore}</T>
    </View>
    <View style={{ flex: split ? 1 : undefined, minWidth: 0, gap: 6 }}>
      <View style={{ gap: 2 }}>
        <T small bold>{point.ending}</T>
        <T small muted>{point.serve}</T>
      </View>
      {point.pressure.length > 0 && <Row style={{ flexWrap: 'nowrap', gap: 5, alignItems: 'flex-start' }}>
        <Icon name="record" size={14} color={c.accent} />
        <T small bold style={{ color: c.accent, flex: 1, minWidth: 0 }}>{point.pressure.join(' · ')}</T>
      </Row>}
      {point.labels.length > 0 && <Row style={{ gap: 4 }}>
        {point.labels.map(({ text, tone }, index) => {
          const { background, ink, prefix } = labelStyles[tone];
          return <View key={`${text}-${index}`} style={{ maxWidth: '100%', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, backgroundColor: background }}>
            <T small bold style={{ color: ink, fontSize: 12, lineHeight: 16 }}>{prefix}{text}</T>
          </View>;
        })}
      </Row>}
      {point.notes ? <T small>{point.notes}</T> : null}
      {actions}
    </View>
  </View>;
}
