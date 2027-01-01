import { useMemo, useState } from 'react';
import { Modal, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { findMetric, metricGroups } from '../reports/trendMetrics.ts';
import { combineSamples, rateLabel, trendPeriods, trendSeries, windows } from '../reports/trends.ts';
import type { TrendPeriod, TrendSelection, TrendSeries } from '../reports/trends.ts';
import type { MatchRecord, PlayerProfile } from '../storage/model.ts';
import { Button, Card, Choices, Divider, Eyebrow, Notice, Row, Stack, T, useContentWidth, useLayout, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import { TrendChart } from './TrendChart.tsx';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dates({ from, to }: Pick<TrendSeries, 'from' | 'to'>) {
  if (!from || !to) return 'No matches';
  const day = (date: string) => `${Number(date.slice(8))} ${months[Number(date.slice(5, 7)) - 1]}`;
  const acrossYears = from.slice(0, 4) !== to.slice(0, 4);
  return (from === to ? '' : day(from) + (acrossYears ? ' ' + from.slice(0, 4) : '') + ' – ') + day(to) + ' ' + to.slice(0, 4);
}

function Comparison({ recent, previous, period, onChange }: {
  recent: TrendSeries; previous: TrendSeries; period: TrendSelection['period']; onChange: (period: TrendSelection['period']) => void;
}) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const delta = recent.rate === null || previous.rate === null ? null : Math.round((recent.rate - previous.rate) * 10) / 10;
  return <Card style={{ backgroundColor: c.court, borderColor: c.court, padding: 12, gap: 10 }}>
    <View style={{ flexDirection: fontScale > 1.25 ? 'column' : 'row', gap: 6 }}>
      {(['recent', 'previous'] as const).map(key => {
        const series = key === 'recent' ? recent : previous;
        const label = key === 'recent' ? 'Recent' : 'Previous';
        const active = key === period;
        const value = rateLabel(series.rate);
        return <Button key={key} compact selected={active} disabled={!series.matches.length}
          label={`${label} period, ${dates(series)}, ${value}, ${series.count} of ${series.total}`}
          testID={'trend-' + key} onPress={() => onChange(key)}
          style={{ flexGrow: 1, flexBasis: fontScale > 1.25 ? 'auto' : 0, justifyContent: 'flex-start',
            backgroundColor: active ? c.accent : c.court, borderColor: active ? c.highlight : c.courtLine, padding: 9 }}>
          <Eyebrow style={{ color: active ? c.highlight : c.courtSub }}>{label}</Eyebrow>
          <Text style={{ color: c.courtInk, fontWeight: '700', fontSize: 27, lineHeight: 36, fontVariant: ['tabular-nums'] }}>{value}</Text>
          <T small bold style={{ color: c.courtInk }}>{series.total ? `${series.count} of ${series.total}` : 'No sample'}</T>
          <T small style={{ color: c.courtSub, marginTop: 4 }}>{dates(series)}</T>
          {!!series.matches.length && <T small style={{ color: c.courtSub }}>{series.matches.length} {series.matches.length === 1 ? 'match' : 'matches'}</T>}
        </Button>;
      })}
    </View>
    <T small bold style={{ color: c.highlight, textAlign: 'center' }}>
      {delta === null ? 'Both periods need data to compare' : delta === 0 ? 'No change to one decimal place' :
        `${delta > 0 ? '+' : '−'}${Math.abs(delta)} percentage point${Math.abs(delta) === 1 ? '' : 's'} vs previous`}
    </T>
  </Card>;
}

function CategoryTable({ group, periods, metricId }: {
  group: typeof metricGroups[number]; periods: Record<TrendSelection['period'], TrendPeriod>; metricId: string;
}) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = fontScale > 1.2;
  const rows = useMemo(() => group.metrics.map(metric => ({
    metric, values: [periods.recent, periods.previous].map(period =>
      combineSamples(period.entries.map(({ summary }) => metric.read(summary)))),
  })), [group, periods]);
  return <Card style={{ padding: 12, gap: 6 }}>
    <T bold>{group.title} comparison</T>
    <Row style={{ paddingHorizontal: 6, flexWrap: 'nowrap' }}>
      {!stacked && <View style={{ flex: 1.65 }} />}
      {['Recent', 'Previous'].map(title => <T key={title} bold small muted style={{ flex: 1, textAlign: 'right' }}>{title}</T>)}
    </Row>
    {rows.map(({ metric, values }) => <View key={metric.id} style={{ flexDirection: stacked ? 'column' : 'row',
      padding: 6, gap: 8, alignItems: stacked ? 'stretch' : 'center', borderRadius: 9,
      backgroundColor: metric.id === metricId ? c.soft : c.bg }}>
      <T small bold={metric.id === metricId} style={stacked ? {} : { flex: 1.65 }}>{metric.label}</T>
      <View style={[!stacked && { flex: 2 }, { flexDirection: 'row', gap: 8 }]}>
        {values.map(({ count, total, rate }, i) => <View key={i} style={{ flex: 1, alignItems: 'flex-end' }}>
          <T bold small>{rateLabel(rate)}</T>
          {!!total && <T small muted style={{ fontSize: 11 }}>{count}/{total}</T>}
        </View>)}
      </View>
    </View>)}
  </Card>;
}

function Coverage({ series, period }: { series: TrendSeries; period: TrendSelection['period'] }) {
  const c = useTheme();
  const { points, serves, endings, strokes, rallies, directions, errors } = series.coverage;
  return <Card style={{ gap: 8 }}>
    <T bold>Recording coverage · {period}</T>
    <T small muted>{series.contributing} of {series.matches.length} matches contributed to this measure. Rates use the combined counts.</T>
    <Divider />
    {([['Serve number', serves, points], ['Point ending', endings, points], ['Stroke', strokes, endings],
      ['Rally length', rallies, points], ['Unforced error type', directions, errors]] as const).map(([label, value, total]) =>
      <View key={label} style={{ gap: 4 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T small>{label}</T><T small bold>{total ? `${value} / ${total}` : '—'}</T>
        </Row>
        <View style={{ height: 5, borderRadius: 4, backgroundColor: c.soft }}>
          {!!total && <View style={{ height: 5, borderRadius: 4, backgroundColor: c.accent, width: `${100 * value / total}%` }} />}
        </View>
      </View>)}
    <T small muted>Strokes are counted against recorded endings. Directions are counted against your player’s unforced errors.</T>
  </Card>;
}

export function PlayerTrends({ players, matches, playerId, selection, setSelection, onPlayer, onOpen, busy }: {
  players: readonly PlayerProfile[]; matches: readonly MatchRecord[]; playerId: string; busy: boolean;
  selection: TrendSelection; setSelection: (selection: TrendSelection) => void; onPlayer: (id: string) => void; onOpen: (id: string, selection: TrendSelection) => void;
}) {
  const c = useTheme();
  const layout = useLayout();
  const { fontScale } = useWindowDimensions();
  const wide = useContentWidth() >= 830 && fontScale <= 1.3;
  const { metricId, window, period, matchId } = selection;
  const { item, group } = findMetric(metricId);
  const [menu, setMenu] = useState<'filters' | 'metrics' | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const name = players.find(p => p.id === playerId)?.name;
  const periods = useMemo(() => trendPeriods(matches, playerId, window), [matches, playerId, window]);
  const data = useMemo(() => periods && ({
    recent: trendSeries(periods.recent, item), previous: trendSeries(periods.previous, item),
  }), [periods, item]);
  const series = data?.[period];
  const selected = series?.matches.find(m => m.id === matchId) ?? series?.matches.at(-1);
  const close = () => { setMenu(null); setCategory(null); };
  const change = (next: Partial<TrendSelection>) => setSelection({ window, metricId, period: 'recent', ...next });
  const options = metricGroups.find(g => g.title === category);

  return <Stack>
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 8 }}>
      <Button compact onPress={() => setMenu('filters')} label="Trend filters" style={[wide && { flex: 1 }, { paddingHorizontal: 12 }]}>
        <Row style={{ flexWrap: 'nowrap' }}>
          <Icon name="players" color={c.accent} size={17} />
          <T small bold style={{ flex: 1 }}>{name} · {windows.find(w => w.value === window)?.label}</T>
          <Icon name="sliders" color={c.sub} size={17} />
        </Row>
      </Button>
      <Button onPress={() => setMenu('metrics')} label="Choose statistic" style={wide ? { flex: 1 } : {}}>
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}>
            <Eyebrow>{group.title}</Eyebrow>
            <T bold style={{ fontSize: 19, lineHeight: 25 }}>{item.label}</T>
          </View>
          <Icon name="chevron-right" color={c.sub} size={18} />
        </Row>
      </Button>
    </View>
    {!periods || !data || !series || !selected ? <Notice>Trends will appear after this player completes a match.</Notice> :
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 12 }}>
        <View style={[wide && { flex: 1 }, { gap: 10 }]}>
          <Comparison recent={data.recent} previous={data.previous} period={period} onChange={period => change({ period })} />
          <T small muted>{item.description}</T>
          {series.total === 0 && <Notice>No sample for this statistic in this period. Try another statistic or period.</Notice>}
          <TrendChart period={period} series={series} selected={selected} busy={busy} onSelect={id => setSelection({ ...selection, matchId: id })}
            onOpen={() => onOpen(selected.id, { ...selection, matchId: selected.id })} />
        </View>
        <View style={[wide && { flex: 1 }, { gap: 12 }]}>
          <CategoryTable group={group} periods={periods} metricId={metricId} />
          <Coverage series={series} period={period} />
          <T muted small>Only completed matches are included. Weekly comparisons end on the latest completed match. Small samples and changes in recording coverage can affect the comparison.</T>
        </View>
      </View>}
    {menu && <Modal transparent visible animationType="fade" onRequestClose={close}>
      <View style={layout.modal}>
        <View style={layout.sheet}>
          <Row style={{ paddingHorizontal: 14, paddingVertical: 6, backgroundColor: c.card }}>
            {category && <Button quiet compact icon="chevron-left" label="All statistics" onPress={() => setCategory(null)}> </Button>}
            <T bold style={{ flex: 1 }}>{category ?? (menu === 'filters' ? 'Trend filters' : 'Choose statistic')}</T>
            <Button quiet compact icon="close" onPress={close}>Close</Button>
          </Row>
          <ScrollView key={category} contentContainerStyle={layout.dialogContent}>
            {menu === 'filters' ? <>
              <Choices columns={2} label="Player" value={playerId} options={players.map(p => ({ value: p.id, label: p.name }))}
                onChange={id => { onPlayer(id); change({}); }} />
              <Choices columns={2} label="Compare with the previous period" value={window} options={windows}
                onChange={window => change({ window })} />
              <T small muted>Weekly periods end on the latest completed match for this player.</T>
              <Button primary onPress={close}>Done</Button>
            </> : options ? <View style={{ gap: 6 }}>
              {options.metrics.map(m => <Button key={m.id} selected={m.id === metricId}
                onPress={() => { setSelection({ ...selection, metricId: m.id }); close(); }}>{m.label}</Button>)}
            </View> : <View style={{ gap: 6 }}>
              {metricGroups.map(g => <Button key={g.title} label={g.title} onPress={() => setCategory(g.title)}>
                <Row><T bold style={{ flex: 1 }}>{g.title}</T>
                  {group === g && <Icon name="check" color={c.accent} size={18} />}
                  <Icon name="chevron-right" color={c.sub} size={16} />
                </Row>
              </Button>)}
            </View>}
          </ScrollView>
        </View>
      </View>
    </Modal>}
  </Stack>;
}
