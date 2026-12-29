import { BehaviourInsights } from './BehaviourInsights.tsx';
import { playerBehaviourAnalysis } from '../reports/behaviourAnalysis.ts';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { incidents, ongoing } from '../domain/observations.ts';
import { initialBehaviour, type BehaviourFocus, type BehaviourPattern,
  type BehaviourPatterns, type BehaviourSelection } from '../reports/behaviourPatterns.ts';
import { windows } from '../reports/trends.ts';
import type { PlayerProfile } from '../storage/model.ts';
import { AnalysisRow, AnalysisSheet, Columns, describe, Rate } from './BehaviourAnalysis.tsx';
import { Icon } from './Icon.tsx';
import { IncidentBreakdown } from './IncidentResponse.tsx';
import { PeriodBreakdown } from './PeriodPerformance.tsx';
import { incidentIcons } from './PlayerObservations.tsx';
import { dates } from './PlayerTrends.tsx';
import { Button, Card, Choices, Eyebrow, Notice, PlayerBadge, Row, Stack, T, useTheme } from './kit.tsx';

const ranges = [...windows, { value: 'all', label: 'All matches' }] as const;
const pageSize = 6;
type Data = Record<'recent' | 'previous', BehaviourPatterns>;
type Props = {
  players: readonly PlayerProfile[]; data: Data | null; playerId: string; busy: boolean;
  selection: BehaviourSelection; onChange: (selection: BehaviourSelection) => void;
  onPlayer: (id: string) => void; onOpen: (id: string) => void;
};
type Controls = Pick<Props, 'selection' | 'onChange'>;

function findRow(data: BehaviourPatterns, focus: BehaviourFocus) {
  return focus.kind === 'periods' ? data.periods.get(focus.key) : data[focus.kind].get(focus.key);
}

function totals(row: BehaviourPattern) {
  return 'during' in row ? [row.during.rates.won, row.outside.rates.won] as const
    : [row.recorded.next, row.other.next] as const;
}

const matchCount = (n: number) => n + (n === 1 ? ' match' : ' matches');
const byMatches = (a: BehaviourPattern, b: BehaviourPattern) => b.matches.length - a.matches.length;

function Periods({ data, selection, onChange }: Controls & { data: Data }) {
  const c = useTheme();
  const { focus } = selection;
  return <Card style={{ padding: 10, gap: 6, backgroundColor: c.court, borderColor: c.court }}>
    <T small bold style={{ color: c.courtInk }}>{!focus ? 'Matches with observations' :
      focus.kind === 'periods' ? 'Points won during this behaviour' : 'Next point won after this incident'}</T>
    <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch', gap: 6 }}>
      {(['recent', 'previous'] as const).map(key => {
        const period = data[key];
        if (key === 'previous' && !period.completed) return null;
        const selected = key === selection.period;
        const row = focus && findRow(period, focus);
        const sample = row && totals(row)[0];
        const n = focus ? row?.matches.length ?? 0 : period.observed;
        return <Button key={key} compact toggle selected={selected} testID={(focus ? 'pattern-detail-' : 'patterns-') + key}
          onPress={() => onChange({ ...selection, period: key, page: 0 })}
          style={{ flex: 1, padding: 9, backgroundColor: selected ? c.accent : c.court,
            borderColor: selected ? c.highlight : c.courtLine, justifyContent: 'flex-start' }}>
          <Eyebrow style={{ color: selected ? c.highlight : c.courtSub }}>
            {selection.window === 'all' ? 'All matches' : key === 'recent' ? 'Recent' : 'Previous'}
          </Eyebrow>
          <T bold style={{ color: c.courtInk, fontSize: 20, lineHeight: 28 }}>
            {focus ? sample?.total ? Math.round(100 * sample.count / sample.total) + '%' : '—' : n + ' of ' + period.completed}
          </T>
          {focus && <T small style={{ color: c.courtInk }}>{sample?.total ? sample.count + '/' + sample.total + ' · ' : ''}{n} of {matchCount(period.completed)}</T>}
          <T small style={{ color: c.courtSub }}>{dates(period)}</T>
        </Button>;
      })}
    </Row>
  </Card>;
}

function Overview({ data, selection, onChange }: Controls & { data: BehaviourPatterns }) {
  const fallback = selection.result === 'wins' ? 'losses' : 'wins';
  const result = data[selection.result].size ? selection.result : fallback;
  const open = (focus: BehaviourFocus) => onChange({ ...selection, focus, page: 0 });
  if (!data.observed) return <Notice>No observations for this player in these completed matches. Try a wider range or add observations while recording a match.</Notice>;
  return <>
    <T small muted>Each row uses only matches where you recorded that behaviour. Tap to see the breakdown and review the matches.</T>
    {!!data[result].size && <View style={{ gap: 8 }}>
      <T bold>After an incident</T>
      <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
        {(['losses', 'wins'] as const).map(kind => <Button compact toggle key={kind} style={{ flex: 1 }}
          selected={result === kind} disabled={!data[kind].size} testID={'patterns-' + kind}
          onPress={() => onChange({ ...selection, result: kind })}>
          {kind === 'wins' ? 'After points won' : 'After points lost'}
        </Button>)}
      </Row>
      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <Columns title="Next point won" labels={['With tag', 'Without']} link />
        {[...data[result].values()].sort(byMatches).map(row => {
          const { key } = row;
          const { title, tone } = incidents[key];
          const [first, second] = totals(row);
          return <AnalysisRow key={key} testID={'pattern-incident-' + key} title={title} subtitle={matchCount(row.matches.length)}
            tone={tone} icon={incidentIcons[key]} first={first} second={second} onPress={() => open({ kind: result, key })}
            label={`${title}. With tag, ${describe(first)}. Without tag, ${describe(second)}. Review ${matchCount(row.matches.length)}`} />;
        })}
      </Card>
    </View>}
    {!!data.periods.size && <View style={{ gap: 8 }}>
      <T bold>During a period</T>
      <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <Columns title="Points won" labels={['During', 'Outside']} link />
        {[...data.periods.values()].sort(byMatches).map(row => {
          const { key } = row;
          const { title, tone } = ongoing[key];
          const [first, second] = totals(row);
          return <AnalysisRow key={key} testID={'pattern-period-' + key} title={title} subtitle={matchCount(row.matches.length)}
            tone={tone} icon="clock" first={first} second={second} onPress={() => open({ kind: 'periods', key })}
            label={`${title}. During, ${describe(first)}. Outside, ${describe(second)}. Review ${matchCount(row.matches.length)}`} />;
        })}
      </Card>
    </View>}
    <T small muted>An unmarked point tells us only that this behaviour wasn’t recorded. Small samples and changes in how often you take notes can affect the figures.</T>
  </>;
}

function MatchList({ row, selection, onChange, busy, onOpen }: Controls & Pick<Props, 'busy' | 'onOpen'> & { row: BehaviourPattern }) {
  const c = useTheme();
  const { page } = selection;
  const periods = 'during' in row;
  const count = row.matches.length;
  const n = row.matches.reduce((sum, match) => sum + match.occurrences, 0);
  const unit = periods ? 'period' : 'incident';
  return <>
    <T bold>{n} {unit}{n === 1 ? '' : 's'} across {matchCount(count)}</T>
    <T small muted>Tap a match to review the points behind its figures.</T>
    {count > pageSize && <Row style={{ justifyContent: 'space-between' }}>
      <Button compact disabled={!page} onPress={() => onChange({ ...selection, page: page - 1 })}>Newer</Button>
      <T small muted>{page + 1} / {Math.ceil(count / pageSize)}</T>
      <Button compact disabled={(page + 1) * pageSize >= count} onPress={() => onChange({ ...selection, page: page + 1 })}>Older</Button>
    </Row>}
    <Card style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
      <Columns title={periods ? 'Points won' : 'Next point won'} labels={periods ? ['During', 'Outside'] : ['With tag', 'Without']} link />
      {row.matches.slice().reverse().slice(page * pageSize, (page + 1) * pageSize).map(({ match, selected, reference }) =>
        <Button key={match.id} compact disabled={busy} testID={'pattern-match-' + match.id}
          label={`Review ${match.players[1].name}, ${match.date}, ${describe(selected)} compared with ${describe(reference)}`}
          style={{ borderRadius: 0, borderWidth: 0, borderTopWidth: 1, padding: 10 }} onPress={() => onOpen(match.id)}>
          <Row style={{ gap: 4, flexWrap: 'nowrap' }}>
            <View style={{ flex: 2 }}>
              <T small bold>vs {match.players[1].name}</T>
              <T small muted>{match.date}</T>
              {!!match.group && <T small muted>{[match.group, match.round].filter(Boolean).join(' · ')}</T>}
            </View>
            <Rate sample={selected} /><Rate sample={reference} />
            <Icon name="chevron-right" size={15} color={c.sub} />
          </Row>
        </Button>)}
    </Card>
  </>;
}

export function PlayerBehaviour({ players, data, playerId, selection, onChange, onPlayer, busy, onOpen }: Props) {
  const [filters, show] = useState(false);
  const { window, focus, period } = selection;
  const analysis = useMemo(() => data && playerBehaviourAnalysis(data[period]), [data, period]);
  const name = players.find(p => p.id === playerId)?.name ?? 'Player';
  const detail = data && focus && findRow(data[period], focus);
  const controls = { selection, onChange };
  return <Stack>
    <Button compact icon="sliders" label="Behaviour filters" onPress={() => show(!filters)}>
      {name} · {ranges.find(item => item.value === window)?.label}
    </Button>
    {filters && <Card>
      <Choices columns={2} label="Player" value={playerId} options={players.map(p => ({ value: p.id, label: p.name }))} onChange={onPlayer} disabled={busy} />
      <Choices columns={2} compact label="Completed matches" value={window} options={ranges}
        onChange={window => onChange({ ...initialBehaviour, window })} />
      <T small muted>Weekly ranges end on the latest completed match.</T>
      <Button primary onPress={() => show(false)}>Done</Button>
    </Card>}
    {!data || !analysis ? <Notice>Complete a match to see this player’s behaviour patterns.</Notice> : <>
      <Periods data={data} selection={{ ...selection, focus: null }} onChange={onChange} />
      <BehaviourInsights scope="player" key={playerId + window + period} insights={analysis.insights}
        onOpen={focus => onChange({ ...selection, focus, page: 0 })} />
      <Overview data={data[period]} {...controls} />
      {focus && <AnalysisSheet id="pattern-detail" title="Behaviour patterns" closeLabel="Close behaviour patterns"
        onClose={() => onChange({ ...selection, focus: null, page: 0 })} back={null} backLabel="">
        <Row>
          <PlayerBadge side={0}>{name}</PlayerBadge>
          <T small muted>{focus.kind === 'periods' ? 'During a period' : focus.kind === 'wins' ? 'After points won' : 'After points lost'}</T>
        </Row>
        <T bold style={{ fontSize: 19 }}>{focus.kind === 'periods' ? ongoing[focus.key].title : incidents[focus.key].title}</T>
        <Periods data={data} {...controls} />
        {!detail ? <Notice>This observation wasn’t recorded in this group of matches.</Notice> : <>
          {'during' in detail ? <PeriodBreakdown row={detail} /> : <IncidentBreakdown row={detail} />}
          <T small muted>{'during' in detail
            ? 'Outside covers the remaining points in these matches. Winners include aces. Unforced errors include double faults.'
            : 'Without this tag uses other points with the same result in these matches. Next 3 counts wins across complete groups of three following points.'}</T>
          <MatchList row={detail} {...controls} busy={busy} onOpen={onOpen} />
          <T small muted>Points are pooled across matches. A dash means no data. Small samples can be misleading and cannot establish cause.</T>
        </>}
      </AnalysisSheet>}
    </>}
  </Stack>;
}
