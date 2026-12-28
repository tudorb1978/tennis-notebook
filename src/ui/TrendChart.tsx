import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { rateLabel } from '../reports/trends.ts';
import type { TrendSelection, TrendSeries } from '../reports/trends.ts';
import { Button, Card, Row, T, useContentWidth, useTheme } from './kit.tsx';

type Match = TrendSeries['matches'][number];

function sampleLabel({ total, count, rate }: Match) {
  return total ? `${rateLabel(rate)} · ${count} of ${total}` : 'No sample';
}

export function TrendChart({ period, series, selected, onSelect, onOpen, busy }: {
  period: TrendSelection['period']; series: TrendSeries; selected: Match; onSelect: (id: string) => void; onOpen: () => void; busy: boolean;
}) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const fallback = useContentWidth();
  const [width, setWidth] = useState<number>();
  const data = series.matches;
  const capacity = Math.max(1, Math.min(12, Math.floor(((width ?? fallback - 28) - 36 * fontScale) / (48 * Math.max(1, fontScale)))));
  // Page backwards from the most recent match. Rotation keeps the selection visible.
  const index = data.indexOf(selected);
  const end = data.length - Math.floor((data.length - 1 - index) / capacity) * capacity;
  const start = Math.max(0, end - capacity);
  const page = data.slice(start, end);
  const axis = 120;
  return <Card style={{ gap: 10, padding: 12 }}>
    <Row style={{ justifyContent: 'space-between' }}>
      <T bold>{period === 'recent' ? 'Recent' : 'Previous'} matches</T>
      {data.length > capacity && <Row>
        <Button quiet compact icon="chevron-left" disabled={!start} label="Earlier matches" onPress={() => onSelect(data[start - 1]!.id)}> </Button>
        <T small muted>{start + 1}–{end} of {data.length}</T>
        <Button quiet compact icon="chevron-right" disabled={end === data.length} label="Later matches" onPress={() => onSelect(data[end]!.id)}> </Button>
      </Row>}
    </Row>
    <View onLayout={e => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ position: 'absolute', top: 24 * fontScale, height: axis, left: 36 * fontScale, right: 0 }}>
        {[100, 50, 0].map(level => <View key={level} style={{ position: 'absolute', top: axis * (1 - level / 100),
          left: 0, right: 0, height: 1, backgroundColor: c.line }}>
          <Text style={{ fontSize: 10, color: c.sub, position: 'absolute', right: '100%', paddingRight: 6,
            top: -7 * fontScale }}>{level}%</Text>
        </View>)}
      </View>
      <View style={{ flexDirection: 'row', marginLeft: 36 * fontScale, justifyContent: 'center' }}>
        {page.map((match, i) => {
          const active = selected.id === match.id;
          const height = match.rate === null ? 0 : Math.max(3, axis * match.rate / 100);
          return <Pressable key={match.id} accessibilityRole="button" accessibilityState={{ selected: active }}
            accessibilityLabel={`Match ${start + i + 1}, ${match.date}, vs ${match.opponent}, ${sampleLabel(match)}`}
            testID={`trend-match-${match.id}`} onPress={() => onSelect(match.id)}
            style={({ pressed }) => ({ flex: 1, maxWidth: 100, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
            <View style={{ justifyContent: 'flex-end', alignItems: 'center', height: axis + 24 * fontScale, width: '100%' }}>
              <Text style={{ color: active ? c.accent : c.sub, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>
                {match.rate === null ? '—' : match.rate > 0 && match.rate < 1 ? '<1%' : `${Math.round(match.rate)}%`}
              </Text>
              <View style={{ width: '60%', maxWidth: 42, height, borderTopLeftRadius: 6, borderTopRightRadius: 6,
                backgroundColor: active ? c.accent : '#89bbaa' }} />
            </View>
            <View style={{ marginTop: 6, paddingHorizontal: 7, borderRadius: 9, backgroundColor: active ? c.lime : 'transparent' }}>
              <T small bold={active} muted={!active}>{start + i + 1}</T>
            </View>
          </Pressable>;
        })}
      </View>
    </View>
    <T small muted>Tap a bar for match details. A dash means no sample.</T>
    <Button label={`Open match report vs ${selected.opponent}`} disabled={busy} onPress={onOpen} testID="trend-open-report"
      style={{ padding: 12, backgroundColor: c.bg }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T small muted>{selected.date} · {selected.won ? 'Won' : 'Lost'} {selected.score}</T>
          <T bold>vs {selected.opponent}</T>
          {!!selected.event && <T small muted>{[selected.event, selected.round].filter(Boolean).join(' · ')}</T>}
          <T bold style={{ color: c.accent }}>{sampleLabel(selected)}</T>
        </View>
        <View style={{ alignItems: 'center', gap: 4 }}>
          <T small bold style={{ color: c.accent }}>Report ›</T>
        </View>
      </Row>
    </Button>
  </Card>;
}
