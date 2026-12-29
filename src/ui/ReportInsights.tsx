import { useState } from 'react';
import { View } from 'react-native';
import type { Insight } from '../reports/playerInsights.ts';
import type { EventFinding } from '../reports/playerPerformance.ts';
import type { SituationSelection } from '../reports/situations.ts';
import { Icon } from './Icon.tsx';
import type { MatchComparison } from '../reports/matchComparison.ts';
import { SideBySideTable } from './MatchReportStats.tsx';
import { EvidenceSheet, InsightEvidence } from './InsightEvidence.tsx';
import { Button, Card, Divider, Row, T, useTheme } from './kit.tsx';

type Props = { cards: Insight[]; busy: boolean } & (
  | { scope: 'match'; comparison: MatchComparison | null; onSet: (index: number) => void; onSituation: (value: SituationSelection) => void }
  | { scope: 'event'; initial: EventFinding | undefined; onMatch: (id: string, finding: EventFinding) => void }
);

export function ReportInsights(props: Props) {
  const { scope, cards, busy } = props;
  const c = useTheme();
  const initial = scope === 'event' ? props.initial : undefined;
  const [expanded, setExpanded] = useState(initial?.expanded ?? false);
  const [open, setOpen] = useState(initial?.id);
  const [page, setPage] = useState(initial?.page ?? 0);
  const selected = cards.find(card => card.id === open);
  const comparison = scope === 'match' ? props.comparison : null;
  const count = cards.length + Number(!!comparison);
  if (!count) return null;

  return <Card style={{ padding: 12, gap: 3 }}>
    <Row style={{ flexWrap: 'nowrap', paddingLeft: 3 }}>
      <View style={{ borderRadius: 10, backgroundColor: c.soft, padding: 7 }}>
        <Icon name="bolt" color={c.accent} size={16} />
      </View>
      <T bold style={{ flex: 1 }}>{scope === 'match' ? 'Match insights' : 'Event insights'}</T>
      {count > 1 && <Button quiet compact testID={`${scope}-insights-toggle`}
        onPress={() => setExpanded(!expanded)} style={{ minHeight: 44 }}>
        <Row style={{ gap: 3 }}>
          <T small bold style={{ color: c.accent }}>{expanded ? 'Show less' : `Show all ${count}`}</T>
          <View style={{ transform: [{ rotate: expanded ? '-90deg' : '90deg' }] }}>
            <Icon name="chevron-right" size={15} color={c.accent} />
          </View>
        </Row>
      </Button>}
    </Row>
    {comparison && <Button quiet compact testID="match-comparison" disabled={busy}
      onPress={() => setOpen('comparison')} style={{ paddingHorizontal: 2 }}>
      <View style={{ gap: 8, flex: 1 }}>
        <T>{comparison.summary}</T>
        {comparison.overview.length > 0 && <>
          <SideBySideTable names={comparison.names} label="At a glance" rows={comparison.overview} />
          {comparison.balanceNote && <T small muted>{comparison.balanceNote}</T>}
        </>}
        <Row style={{ gap: 3, alignSelf: 'flex-end' }}>
          <T small bold style={{ color: c.accent }}>Compare players</T>
          <Icon name="chevron-right" color={c.accent} size={15} />
        </Row>
      </View>
    </Button>}
    {comparison && open === 'comparison' && <EvidenceSheet title="Compare players" onClose={() => setOpen(undefined)}>
      <T>{comparison.summary}</T>
      {comparison.battles.map(battle => <Card key={battle.title} style={{ padding: 12, gap: 8 }}>
        <T bold style={{ fontSize: 18, color: c.court }}>{battle.title}</T>
        <T small>{battle.verdict}</T>
        <SideBySideTable names={comparison.names} label="Metric" rows={battle.rows} />
        <T small muted>{battle.note}</T>
      </Card>)}
      {comparison.returnInsights.length > 0 && <Card style={{ padding: 12, gap: 8 }}>
        <T bold>Return insights</T>
        {comparison.returnInsights.map((text, i) => <T small key={i}>{text}</T>)}
      </Card>}
      {comparison.rows.length > 1 && <Card style={{ padding: 12, gap: 10 }}>
        <T bold>Other differences</T>
        <SideBySideTable names={comparison.names} label="Comparison" rows={comparison.rows} />
        <T small muted>{comparison.explanation}</T>
      </Card>}
    </EvidenceSheet>}
    {(expanded ? cards : cards.slice(0, comparison ? 0 : 1)).map((card, index) =>
      <View key={card.id}>
        {(comparison || index > 0) && <Divider />}
        <Button quiet compact testID={`${scope}-insight-${card.id}`} disabled={busy}
          onPress={() => { setPage(0); setOpen(card.id); }} style={{ paddingHorizontal: 2 }}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <T small bold style={{ color: c.accent }}>{card.title}</T>
              <T>{card.observation}</T>
            </View>
            <Icon name="chevron-right" color={c.accent} size={17} />
          </Row>
        </Button>
      </View>)}
    {selected && <InsightEvidence card={selected} busy={busy} selection={{ page }}
      onChange={value => setPage(value.page ?? 0)} onClose={() => setOpen(undefined)}
      {...(props.scope === 'match' ? { onSet: props.onSet, onSituation: props.onSituation } : {
        onOpen: (id: string) => props.onMatch(id, { id: selected.id, page, expanded }),
      })} />}
  </Card>;
}
