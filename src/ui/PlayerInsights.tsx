import { useMemo, useState } from 'react';
import { Modal, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { groups, playerInsights, topics, type Insight, type InsightSelection } from '../reports/playerInsights.ts';
import { limits, type Measured } from '../reports/insightEvidence.ts';
import { rateLabel, trendPeriods, windows } from '../reports/trends.ts';
import type { MatchRecord, PlayerProfile } from '../storage/model.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Choices, Divider, Eyebrow, Row, Stack, T, useContentWidth, useLayout, useTheme } from './kit.tsx';

interface Navigation {
  selection: InsightSelection;
  onChange: (selection: InsightSelection) => void;
  onOpen: (id: string) => void;
  busy: boolean;
}
const icons = { strength: 'award', focus: 'record', pattern: 'chart', improving: 'bolt' } as const;

function Finding({ card, onPress }: { card: Insight; onPress: () => void }) {
  const c = useTheme();
  const { recent, comparison, trend } = card;
  const count = recent.matches.filter((m, i) => m.total || (!trend && comparison?.matches[i]?.total)).length;
  return <Button onPress={onPress} testID={`insight-${card.id}`} style={{ borderRadius: 16, padding: 14 }}>
    <View style={{ gap: 9 }}>
      <Eyebrow style={{ color: c.accent }}>{card.area}</Eyebrow>
      <T bold style={{ fontSize: 18, lineHeight: 23 }}>{card.title}</T>
      <T>{card.observation}</T>
      <Row style={{ justifyContent: 'space-between' }}>
        <T small muted>{count} {trend ? 'recent ' : ''}matches</T>
        <Row style={{ gap: 4, flexWrap: 'nowrap' }}>
          <T small bold style={{ color: c.accent }}>View evidence</T>
          <Icon name="chevron-right" color={c.accent} size={15} />
        </Row>
      </Row>
    </View>
  </Button>;
}

function Measure({ sample, secondary }: { sample: Measured; secondary: boolean }) {
  const c = useTheme();
  return <View style={{ gap: 5 }}>
    <Row style={{ justifyContent: 'space-between' }}>
      <T small bold>{sample.label} · {sample.count}/{sample.total}</T>
      <T bold>{rateLabel(sample.rate)}</T>
    </Row>
    <View style={{ height: 7, backgroundColor: c.bg, borderRadius: 5 }}>
      <View style={{ height: 7, borderRadius: 5, width: `${sample.rate}%`, backgroundColor: secondary ? '#72978b' : c.accent }} />
    </View>
  </View>;
}

function Evidence({ card, selection, onChange, onOpen, busy }: Navigation & { card: Insight }) {
  const c = useTheme();
  const layout = useLayout();
  const { recent, comparison, trend } = card;
  const shown = trend && selection.previous && comparison ? comparison : recent;
  const paired = !trend && comparison;
  const rows = shown.matches.map((match, i) => ({ match, other: paired ? paired.matches[i] : undefined }))
    .filter(({ match, other }) => match.total || other?.total).reverse();
  const size = 6;
  const page = selection.page ?? 0;
  const close = () => onChange({ window: selection.window, topic: selection.topic ?? 'all' });
  const coverage = (sample: Measured) => `${sample.observed.count}/${sample.observed.total} (${rateLabel(sample.coverage)})`;
  return <Modal visible transparent animationType="fade" onRequestClose={close}>
    <SafeAreaView style={layout.modal}>
      <View style={layout.sheet}>
        <Row style={{ paddingHorizontal: 14, paddingVertical: 5, backgroundColor: c.card, flexWrap: 'nowrap' }}>
          <T bold style={{ flex: 1 }}>Insight evidence</T>
          <Button quiet compact icon="close" onPress={close}>Close</Button>
        </Row>
        <ScrollView contentContainerStyle={layout.dialogContent}>
          <Card style={{ gap: 10, padding: 14 }}>
            <T bold style={{ fontSize: 19, lineHeight: 25 }}>{card.title}</T>
            <T small>{card.observation}</T>
            <Measure sample={recent} secondary={false} />
            {comparison && <Measure sample={comparison} secondary />}
            <T small muted>{card.explanation}</T>
            <Divider />
            {card.area === 'Pressure' || card.id === 'momentum-score' ?
              <T small muted>This comparison uses the recorded score. Shot details are optional.</T> :
              <View style={{ gap: 5 }}>
                <T small bold>Recording coverage · {card.coverageLabel}</T>
                <T small muted>{trend ? 'Recent · ' : ''}{coverage(recent)}{trend && comparison ? `\nPrevious · ${coverage(comparison)}` : ''}</T>
              </View>}
          </Card>
          <Card style={{ gap: 8, padding: 12 }}>
            <T bold>Contributing matches · {rows.length}</T>
            {trend && <Choices compact columns={2} value={selection.previous ? 'previous' : 'recent'}
              options={[{ value: 'recent', label: 'Recent' }, { value: 'previous', label: 'Previous' }]}
              onChange={v => onChange({ ...selection, previous: v === 'previous', page: 0 })} />}
            <T small muted>{shown.from} – {shown.to}</T>
            {paired && <T small muted>{card.area === 'Recovery' || card.id === 'momentum-runs' ? 'Next points won' : 'Points won'} in each group. A dash means no sample.</T>}
            {rows.slice(page * size, (page + 1) * size).map(({ match, other }) =>
              <Button key={match.id} testID={`insight-match-${match.id}`} disabled={busy} onPress={() => onOpen(match.id)}
                label={`Open match vs ${match.opponent}, ${match.date}`} style={{ backgroundColor: c.bg, padding: 10 }}>
                <Row style={{ flexWrap: 'nowrap' }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <T small bold>vs {match.opponent} · {match.score}</T>
                    <T small muted>{[match.date, match.event, match.round].filter(Boolean).join(' · ')}</T>
                    {[match, ...(other ? [other] : [])].map((value, i) =>
                      <T key={i} small bold style={{ color: c.accent }}>
                        {paired ? `${i ? paired.label : recent.label} · ` : ''}
                        {value.total ? `${value.count}/${value.total} (${rateLabel(value.rate)})` : '—'}
                      </T>)}
                  </View>
                  <Icon name="chevron-right" color={c.sub} size={15} />
                </Row>
              </Button>)}
            {rows.length > size && <Row style={{ justifyContent: 'space-between' }}>
              <Button compact label="Previous matches" disabled={!page} onPress={() => onChange({ ...selection, page: page - 1 })}>Previous</Button>
              <T small muted>{page + 1} / {Math.ceil(rows.length / size)}</T>
              <Button compact disabled={(page + 1) * size >= rows.length} onPress={() => onChange({ ...selection, page: page + 1 })}>Next ›</Button>
            </Row>}
          </Card>
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}

export function PlayerInsights({ players, matches, playerId, onPlayer, ...nav }: Navigation & {
  players: readonly PlayerProfile[]; matches: readonly MatchRecord[]; playerId: string; onPlayer: (id: string) => void;
}) {
  const { selection, onChange } = nav;
  const { window, topic = 'all' } = selection;
  const c = useTheme();
  const wide = useContentWidth() / useWindowDimensions().fontScale >= 760;
  const [filters, setFilters] = useState(false);
  const [help, setHelp] = useState(false);
  const name = players.find(p => p.id === playerId)?.name;
  const periods = useMemo(() => trendPeriods(matches, playerId, window), [matches, playerId, window]);
  const cards = useMemo(() => periods ? playerInsights(periods.recent, periods.previous, window, topic) : [], [periods, window, topic]);
  const open = cards.find(card => card.id === selection.open);
  const count = periods?.recent.entries.length ?? 0;
  return <Stack>
    <Button compact label="Insight filters" onPress={() => setFilters(!filters)} style={{ paddingHorizontal: 12 }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1 }}>
          <T bold small>{name} · {windows.find(w => w.value === window)?.label}</T>
          {periods && <T small muted>{periods.recent.from} – {periods.recent.to}</T>}
        </View>
        <Icon name="sliders" color={c.accent} size={17} />
      </Row>
    </Button>
    {filters && <Card>
      <Choices columns={2} label="Player" value={playerId} options={players.map(p => ({ value: p.id, label: p.name }))} onChange={onPlayer} />
      <Choices columns={2} compact label="Topic" value={topic} options={topics} onChange={topic => onChange({ window, topic })} />
      <Choices columns={2} compact label="Completed matches" value={window} options={windows} onChange={window => onChange({ window, topic })} />
      <T small muted>Weekly periods end on the latest completed match.</T>
      <Button primary onPress={() => setFilters(false)}>Done</Button>
    </Card>}
    <Card style={{ backgroundColor: c.court, borderColor: c.court, gap: 3, paddingVertical: 10 }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Eyebrow style={{ color: c.highlight }}>{topics.find(t => t.value === topic)?.label}</Eyebrow>
          <T bold style={{ fontSize: 21, lineHeight: 27, color: c.courtInk }}>
            {cards.length} {cards.length === 1 ? 'insight' : 'insights'}
          </T>
          <T small style={{ color: c.courtSub }}>{count} completed {count === 1 ? 'match' : 'matches'}</T>
        </View>
        <Button compact quiet label="How insights work" onPress={() => setHelp(!help)}>
          <T small bold style={{ color: c.courtInk, textDecorationLine: 'underline' }}>{help ? 'Hide details' : 'How it works'}</T>
        </Button>
      </Row>
      {help && <View style={{ gap: 8, marginTop: 8 }}>
        <T small style={{ color: c.courtInk }}>Each rate needs at least {limits.sample} observations and {limits.coverage}% recording coverage. At least {limits.matches} matches and {limits.support}% of contributing matches must support the finding.</T>
        <T small style={{ color: c.courtInk }}>We check that removing any one match leaves a pattern. Period comparisons use the preceding matches or weeks with similar coverage. Opponents and playing conditions can vary.</T>
        <T small style={{ color: c.courtInk }}>Tap the player above to choose a topic or period. Each topic can show up to {limits.cards} findings.</T>
        <T small style={{ color: c.courtSub }}>These thresholds determine which patterns appear. They aren’t targets for your player.</T>
      </View>}
    </Card>
    {!cards.length && <Card>
      <T bold>{count < limits.matches ? 'More matches needed' : 'No clear pattern yet'}</T>
      <T small muted>{count < limits.matches
        ? 'Choose a longer period or complete at least three matches for this player.'
        : topic === 'rallies' ? 'Try a longer period or record rally lengths more often. We compare rallies of 3–4, 5–10 and 11+ shots.'
        : topic === 'shots' ? 'Try a longer period or record more final strokes and the direction of unforced errors.'
        : topic === 'pressure' || topic === 'recovery' || topic === 'momentum'
          ? 'The results may be close or there may be too few examples. Try a longer period or open Situations to see all the counts.'
        : 'Results may be close or observations too sparse. Try a longer period or record more serve, shot and rally details.'}</T>
    </Card>}
    {(Object.keys(groups) as (keyof typeof groups)[]).map(key => {
      const items = cards.filter(card => card.group === key);
      if (!items.length) return null;
      return <View key={key} style={{ gap: 8 }}>
        <Row>
          <View style={{ borderRadius: 9, padding: 7, backgroundColor: key === 'focus' ? '#f5ebd8' : c.soft }}>
            <Icon name={icons[key]} color={key === 'focus' ? '#81541e' : c.accent} size={17} />
          </View>
          <T bold>{groups[key]}</T>
        </Row>
        <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: 'wrap', gap: 12 }}>
          {items.map(card => <View key={card.id} style={wide ? { flexBasis: '48%', flexGrow: 1 } : { width: '100%' }}>
            <Finding card={card} onPress={() => onChange({ window, topic, open: card.id })} />
          </View>)}
        </View>
      </View>;
    })}
    {open && <Evidence card={open} {...nav} />}
  </Stack>;
}
