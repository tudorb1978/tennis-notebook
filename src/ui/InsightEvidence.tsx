import { Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Insight } from '../reports/playerInsights.ts';
import { limits, reportSample, type Measured } from '../reports/insightEvidence.ts';
import type { SituationSelection } from '../reports/situations.ts';
import { rateLabel } from '../reports/trends.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Choices, Divider, Row, T, useLayout, useTheme } from './kit.tsx';

interface Detail { page?: number; previous?: boolean }
interface Props {
  card: Insight;
  selection: Detail;
  onChange: (selection: Detail) => void;
  onClose: () => void;
  busy: boolean;
  onOpen?: (id: string) => void;
  onSet?: (index: number) => void;
  onSituation?: (selection: SituationSelection) => void;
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

export function InsightEvidence({ card, selection, onChange, onClose, onOpen, onSet, onSituation, busy }: Props) {
  const c = useTheme();
  const { recent, comparison, trend } = card;
  const shown = trend && selection.previous && comparison ? comparison : recent;
  const paired = !trend && comparison;
  const rows = shown.matches.map((match, i) => ({ match, other: paired ? paired.matches[i] : undefined }))
    .filter(({ match, other }) => match.total || other?.total).reverse();
  const size = 6;
  const page = selection.page ?? 0;
  const coverage = (sample: Measured) => `${sample.observed.count}/${sample.observed.total} (${rateLabel(sample.coverage)})`;
  return <EvidenceSheet title="Insight evidence" onClose={onClose}>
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
      {recent.report && <T small muted>Based on this {recent.report} only. Each figure needs at least {reportSample} observations and {limits.coverage}% recording coverage.</T>}
      {card.situation && onSituation && <Button icon="record" testID="insight-show-situation"
        disabled={busy} onPress={() => onSituation(card.situation!)}>View in Situations</Button>}
    </Card>
    {onSet && recent.sets && <Card style={{ gap: 8, padding: 12 }}>
      <T bold>By set</T>
      <T small muted>Tap a set to open its stats. A dash means no sample.</T>
      {recent.sets.map((set, index) => {
        const other = comparison?.sets?.[index];
        return <Button key={index} testID={`insight-set-${index}`} compact disabled={busy}
          style={{ backgroundColor: c.bg, padding: 10 }} onPress={() => onSet(index)}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <T bold>{set.title}</T>
              <T small>{recent.label === 'This match' ? card.title : recent.label} · {set.total ? `${set.count}/${set.total}` : '—'}</T>
              {other && <T small>{comparison?.label} · {other.total ? `${other.count}/${other.total}` : '—'}</T>}
            </View>
            <Icon name="chevron-right" size={16} color={c.accent} />
          </Row>
        </Button>;
      })}
    </Card>}
    {onOpen && <Card style={{ gap: 8, padding: 12 }}>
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
    </Card>}
  </EvidenceSheet>;
}

export function EvidenceSheet({ title, onClose, children }: {
  title: string; onClose: () => void; children: React.ReactNode;
}) {
  const c = useTheme();
  const layout = useLayout();
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <SafeAreaView style={layout.modal}>
      <View style={layout.sheet}>
        <Row style={{ paddingHorizontal: 14, paddingVertical: 5, backgroundColor: c.card, flexWrap: 'nowrap' }}>
          <T bold style={{ flex: 1 }}>{title}</T>
          <Button quiet compact icon="close" onPress={onClose}>Close</Button>
        </Row>
        <ScrollView contentContainerStyle={layout.dialogContent}>
          {children}
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}
