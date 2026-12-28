import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { indexSituations } from '../domain/situations.ts';
import type { MatchProjection } from '../domain/history.ts';
import type { MatchRecord, PlayerProfile } from '../storage/model.ts';
import { initialSituation, type SituationSelection } from '../reports/situations.ts';
import { momentumGroup } from '../reports/momentum.ts';
import { MomentumChart } from './MomentumChart.tsx';
import { pointEntry, type PointByPointStage } from '../reports/pointByPoint.ts';
import { resultLabel } from '../reports/report.ts';
import { percent, rateLabel, trendPeriods, windows } from '../reports/trends.ts';
import { Button, Card, Choices, Notice, Row, Stack, T, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import { ReportPoint } from './MatchReportPoints.tsx';
import { SituationPanel } from './SituationPanel.tsx';

const periods = [...windows, { value: 'all', label: 'All matches' }] as const;

function Pages({ selection, onChange, count, size }: {
  selection: SituationSelection; onChange: (s: SituationSelection) => void; count: number; size: number;
}) {
  if (count <= size) return null;
  const { page } = selection;
  return <Row style={{ justifyContent: 'space-between' }}>
    <Button compact icon="chevron-left" disabled={!page} onPress={() => onChange({ ...selection, page: page - 1 })}>Previous</Button>
    <T small muted>{page + 1} / {Math.ceil(count / size)}</T>
    <Button compact disabled={(page + 1) * size >= count} onPress={() => onChange({ ...selection, page: page + 1 })}>Next ›</Button>
  </Row>;
}

export function PlayerSituations({ players, matches, playerId, onPlayer, selection, onChange, onOpen, busy }: {
  players: readonly PlayerProfile[]; matches: readonly MatchRecord[]; playerId: string; onPlayer: (id: string) => void;
  selection: SituationSelection; onChange: (s: SituationSelection) => void; onOpen: (id: string) => void; busy: boolean;
}) {
  const c = useTheme();
  const [filters, setFilters] = useState(false);
  const name = players.find(p => p.id === playerId)?.name;
  const { window, page } = selection;
  const recent = useMemo(() => trendPeriods(matches, playerId, window)?.recent, [matches, playerId, window]);
  const indices = useMemo(() => recent?.entries.map(e => e.summary.situations) ?? [], [recent]);
  const group = selection.view === 'momentum' ? momentumGroup(selection.momentum) : null;
  const metric = group === 'games' ? 'Games won' : group === 'streaks' || selection.view === 'recovery' ? 'Next point won' : 'Points won';
  const size = 8;
  return <Stack>
    <Button compact label="Situation filters" onPress={() => setFilters(!filters)} style={{ paddingHorizontal: 12 }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <T bold small>{name} · {periods.find(p => p.value === window)?.label}</T>
          {recent && <T small muted>{recent.from} – {recent.to}</T>}
        </View>
        <Icon name="sliders" color={c.accent} size={17} />
      </Row>
    </Button>
    {filters && <Card>
      <Choices columns={2} label="Player" value={playerId} options={players.map(p => ({ value: p.id, label: p.name }))} onChange={onPlayer} />
      <Choices columns={2} compact label="Completed matches" value={window} options={periods} onChange={window => onChange({ ...selection, window, page: 0 })} />
      <T small muted>Weekly periods end on the latest completed match.</T>
      <Button primary onPress={() => setFilters(false)}>Done</Button>
    </Card>}
    {!recent ? <Notice>Situations will appear after this player completes a match.</Notice> :
      <SituationPanel indices={indices} selection={selection} onChange={onChange} single={false}>
        {analysis => <Card style={{ padding: 12, gap: 8 }}>
          <T bold>Matches · {analysis.matches.length}</T>
          <T small muted>{metric} · Tap a match to see the points.</T>
          <Pages selection={selection} onChange={onChange} count={analysis.matches.length} size={size} />
          {analysis.matches.slice().reverse().slice(page * size, (page + 1) * size).map(({ index, score }) => {
            const { match, summary } = recent.entries[index]!;
            return <Button key={match.id} testID={`situation-match-${match.id}`} disabled={busy}
              label={`View situations vs ${match.players[1].name}, ${match.date}`} onPress={() => onOpen(match.id)}
              style={{ padding: 10, backgroundColor: c.bg }}>
              <Row style={{ flexWrap: 'nowrap' }}>
                <View style={{ flex: 1 }}>
                  <T small muted>{match.date} · {resultLabel(summary.score)}</T>
                  <T bold>vs {match.players[1].name}</T>
                  {!!match.group && <T small muted>{[match.group, match.round].filter(Boolean).join(' · ')}</T>}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T bold style={{ color: c.accent }}>{rateLabel(percent(score))}</T>
                  {!!score.total && <T small muted>{score.count}/{score.total}</T>}
                </View>
                <Icon name="chevron-right" color={c.sub} size={15} />
              </Row>
            </Button>;
          })}
        </Card>}
      </SituationPanel>}
  </Stack>;
}

function sequenceLabel(group: ReturnType<typeof momentumGroup> | null, offset: number, response: number | undefined, won: boolean) {
  if (group === 'streaks') return offset === response ? ' · Next point' : ` · Point ${offset + 1} of run`;
  if (group !== 'games') return '';
  if (!offset) return ' · Previous game';
  if (offset === response) return won ? ' · Game won' : ' · Game lost';
  return ' · Next game';
}

export function MatchSituations({ projection, names, stages, initial }: {
  stages: readonly PointByPointStage[];
  projection: MatchProjection; names: readonly [string, string]; initial: SituationSelection | undefined;
}) {
  const [selection, onChange] = useState({ ...(initial ?? initialSituation), page: 0 });
  const indices = useMemo(() => [indexSituations(projection)], [projection]);
  const after = selection.view === 'recovery';
  const group = selection.view === 'momentum' ? momentumGroup(selection.momentum) : null;
  const sequence = after || group === 'games' || group === 'streaks';
  const size = sequence ? 3 : 8;
  const start = selection.page * size;
  return <Stack>
    <Row style={{ justifyContent: 'space-between' }}>
      <T bold>{names[0]} vs {names[1]}</T>
      {group && <MomentumChart compact stages={stages} names={names} />}
    </Row>
    <SituationPanel indices={indices} selection={selection} onChange={onChange} single>
      {({ points }) => <Stack>
        <Card style={{ gap: 7 }}>
          <T bold>{sequence ? 'Point sequences' : 'Matching points'} · {points.length}</T>
          <T small muted>Scores before each point, with {names[0]} first. W and L show {names[0]}’s results.</T>
          <Pages selection={selection} onChange={onChange} count={points.length} size={size} />
        </Card>
        {points.slice(start, start + size).map(({ index, following, response }) =>
          <Card key={index} style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
            {projection.points.slice(index, index + following + 1).map((point, offset) => {
              const { stage, phase } = point.context;
              const label = phase === 'match-tie-break' ? 'Tie-break' : `Set ${stage + 1}${phase === 'set-tie-break' ? ' · Tie-break' : ''}`;
              return <View key={offset}>
                <T small bold muted style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
                  {label}{after && (offset === 0 ? ' · Starting point' : ` · Follow-up ${offset}`)}
                  {sequenceLabel(group, offset, response, point.winner === 0)}
                </T>
                <ReportPoint point={pointEntry(point, index + offset + 1, names)} trackedPlayer={names[0]} split={false} actions={null} />
              </View>;
            })}
            {((after && !following) || (group === 'streaks' && response === undefined)) && <T small muted style={{ padding: 12 }}>No following point in this selection.</T>}
          </Card>)}
      </Stack>}
    </SituationPanel>
  </Stack>;
}
