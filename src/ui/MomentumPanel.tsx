import { useMemo } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { analyseMomentum, games, momentumGroup, positions, thresholds, type MomentumKey } from '../reports/momentum.ts';
import { percent, rateLabel } from '../reports/trends.ts';
import type { Sample } from '../reports/trendMetrics.ts';
import { Button, Card, Choices, Divider, Eyebrow, Row, Stack, T, useContentWidth, useTheme } from './kit.tsx';
import type { SituationPanelProps } from './SituationPanel.tsx';

type Analysis = ReturnType<typeof analyseMomentum>;
const groups = [
  { value: 'streaks', label: 'Streaks' }, { value: 'games', label: 'Games' }, { value: 'position', label: 'Set score' },
] as const;
const metrics = [
  ['serving', 'Points won on serve'], ['returning', 'Points won on return'], ['firstIn', 'First serves in'],
  ['doubleFaults', 'Double faults'], ['winners', 'Winners'], ['errors', 'Unforced errors'],
] as const;
const rate = (sample: Sample) => rateLabel(percent(sample));
const fraction = (sample: Sample) => `${sample.count}/${sample.total}`;

function Rate({ sample }: { sample: Sample }) {
  return <View style={{ flex: 1, alignItems: 'flex-end' }}>
    <T bold>{rate(sample)}</T>
    {!!sample.total && <T muted small>{fraction(sample)}</T>}
  </View>;
}

function ScoreComparison({ analysis, title }: { analysis: Analysis; title: string }) {
  const { rates, regular } = analysis;
  return <Card style={{ padding: 12, gap: 7 }}>
    <T bold>{title}</T>
    <Row style={{ flexWrap: 'nowrap' }}>
      <T small bold style={{ flex: 1.5 }}>By set score</T>
      <T small bold style={{ flex: 1, textAlign: 'right' }}>Selected</T>
      <T small bold style={{ flex: 1, textAlign: 'right' }}>All games</T>
    </Row>
    {metrics.map(([key, label]) => <View key={key} style={{ gap: 5 }}>
      <Divider />
      <Row style={{ flexWrap: 'nowrap' }}>
        <T small style={{ flex: 1.5 }}>{label}</T>
        <Rate sample={rates[key]} />
        <Rate sample={regular[key]} />
      </Row>
    </View>)}
    <T small muted>First serves use observed attempts. Double faults use known serve outcomes. Winners include aces and unforced errors include double faults. Both use points with a known ending. A dash means no data.</T>
  </Card>;
}

function Longest({ analysis, losses, select }: { analysis: Analysis; losses: boolean; select: (key: MomentumKey) => void }) {
  const c = useTheme();
  return <Row style={{ flexWrap: 'nowrap' }}>
    {(['win', 'loss'] as const).map((side, i) => {
      const selected = losses === (side === 'loss');
      const color = c.reportPlayers[i]!;
      const title = side === 'win' ? 'Winning runs' : 'Losing runs';
      return <Button key={side} toggle selected={selected} label={title} onPress={() => select(`${side}3`)}
        style={{ flex: 1, backgroundColor: selected ? color.header : color.tint, padding: 10, borderColor: selected ? color.ink : c.line }}>
        <T small bold style={{ color: color.ink }}>{title}</T>
        <T small style={{ color: color.ink }}>Longest · <T bold style={{ color: color.ink }}>{analysis.longest[side]}</T></T>
      </Button>;
    })}
  </Row>;
}

export function MomentumPanel({ indices, selection, onChange, single, children }: SituationPanelProps) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const wide = useContentWidth() >= 830 && fontScale < 1.3;
  const key = selection.momentum;
  const group = momentumGroup(key);
  const streaks = group === 'streaks';
  const losses = key.startsWith('loss');
  const select = (momentum: MomentumKey) => onChange({ ...selection, momentum, page: 0 });
  const analysis = useMemo(() => analyseMomentum(indices, key, single), [indices, key, single]);
  const { row, overall, matches } = analysis;
  const labels: Partial<Record<MomentumKey, string>> = group === 'games' ? games : positions;
  const title = streaks ? `After ${key.replace(/^win|^loss/, '')} points ${losses ? 'lost' : 'won'} in a row` : labels[key]!;
  const { occurrences, score } = row(key);
  const unit = streaks ? 'Next point won' : group === 'games' ? 'Games won' : 'Points won';

  function item(id: MomentumKey, label: string) {
    const { score, occurrences } = row(id);
    const selected = id === key;
    return <Button key={id} testID={`momentum-${id}`} compact toggle selected={selected} onPress={() => select(id)}
      style={{ borderColor: selected ? c.accent : c.line, backgroundColor: selected ? c.soft : c.card, paddingHorizontal: 10 }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        <T small bold style={{ flex: streaks ? 1.2 : 2 }}>{label}</T>
        {streaks && <T bold style={{ flex: 0.8, textAlign: 'center' }}>{occurrences}</T>}
        <Rate sample={score} />
      </Row>
    </Button>;
  }

  return <View style={{ flexDirection: wide ? 'row' : 'column', gap: 12 }}>
    <View style={{ flex: wide ? 1 : undefined, gap: 12 }}>
      <Card style={{ padding: 12, gap: 8 }}>
        <Choices compact columns={3} options={groups} value={group}
          onChange={v => select(v === 'games' ? 'hold' : v === 'position' ? 'ahead' : 'loss3')} />
        {streaks && <>
          <Longest analysis={analysis} losses={losses} select={select} />
          <T small muted>Overall points won · {rate(overall)} ({fraction(overall)})</T>
        </>}
        <Row style={{ paddingHorizontal: 11, flexWrap: 'nowrap' }}>
          <T small bold muted style={{ flex: streaks ? 1.2 : 2 }}>{streaks ? 'In a row' : group === 'games' ? 'Next game' : 'Before the point'}</T>
          {streaks && <T small bold muted style={{ flex: 0.8, textAlign: 'center' }}>Runs</T>}
          <T small bold muted style={{ flex: 1, textAlign: 'right' }}>{unit}</T>
        </Row>
        {streaks ? thresholds.map(n => item(`${losses ? 'loss' : 'win'}${n}`, `${n} ${losses ? 'lost' : 'won'}`))
          : (Object.keys(labels) as MomentumKey[]).map(id => item(id, labels[id]!))}
        <T small muted>{streaks
          ? 'Each run counts once when it reaches that length. The next point can be in a new game or set. A score adjustment or the end of a match stops the count.'
          : group === 'games'
            ? 'Only the next completed game counts. Holds and breaks must be in the same set. Tie-breaks don’t count as games.'
            : 'Games in the current set, excluding tie-breaks. Breaks won minus breaks conceded give the break lead. Changing the game score hides this lead until the next set. Rows can overlap.'}</T>
      </Card>
      {group === 'position' && !!matches.length && <ScoreComparison analysis={analysis} title={title} />}
    </View>
    <View style={{ flex: wide ? 1 : undefined }}>
      <Stack>
        <View style={{ gap: 3 }}>
          <Eyebrow>Selected situation</Eyebrow>
          <T bold>{title}</T>
          {!single && <T small muted>{matches.length} of {indices.length} {indices.length === 1 ? 'match' : 'matches'}</T>}
          {streaks && occurrences > score.total && <T small muted>
            {score.total ? `${score.total} of ${occurrences} runs had a recorded next point.` : 'No next point was recorded.'}
          </T>}
          {score.total > 0 && score.total < 10 && <T small muted>Small sample · fewer than 10 {group === 'games' ? 'games' : 'points'}.</T>}
        </View>
        {matches.length ? children(analysis) : <Card><T muted small>No matching {group === 'games' ? 'games' : 'points'} for this selection.</T></Card>}
      </Stack>
    </View>
  </View>;
}
