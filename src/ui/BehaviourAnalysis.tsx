import type { ReactNode } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { MatchProjection } from '../domain/history.ts';
import { pointEntry, type PointByPointStage } from '../reports/pointByPoint.ts';
import type { Sample } from '../reports/trendMetrics.ts';
import { Icon, type IconName } from './Icon.tsx';
import { Button, Divider, Row, T, useLayout, useTheme } from './kit.tsx';
import { ReportPoint } from './MatchReportPoints.tsx';
import { observationColours } from './PlayerObservations.tsx';

export interface AnalysisProps {
  projection: MatchProjection;
  stages: readonly PointByPointStage[];
  names: readonly [string, string];
  initialStage: number | null;
  onClose: () => void;
}

export function AnalysisSheet({ title, id, backLabel, closeLabel, onClose, back, children }: {
  title: string; id: string; backLabel: string; closeLabel: string;
  onClose: () => void; back: (() => void) | null; children: ReactNode;
}) {
  const c = useTheme();
  const layout = useLayout();
  return <Modal visible transparent animationType="fade" onRequestClose={back ?? onClose}>
    <SafeAreaView style={layout.modal}>
      <View style={[layout.sheet, { height: '100%', maxHeight: 960 }]} testID={id}>
        <Row style={{ backgroundColor: c.card, paddingHorizontal: 12, flexWrap: 'nowrap' }}>
          {back ? <Button compact quiet icon="chevron-left" onPress={back}>{backLabel}</Button>
            : <T bold style={{ flex: 1 }}>{title}</T>}
          {back && <View style={{ flex: 1 }} />}
          <Button compact quiet icon="close" label={closeLabel} onPress={onClose}>Close</Button>
        </Row>
        <Divider />
        <ScrollView key={back ? 'detail' : 'list'} contentContainerStyle={[layout.dialogContent, { gap: 10, paddingTop: 10 }]}>
          {children}
        </ScrollView>
      </View>
    </SafeAreaView>
  </Modal>;
}

export function Rate({ sample: { count, total } }: { sample: Sample }) {
  const c = useTheme();
  return <View style={{ flex: 1, alignItems: 'center' }}>
    <T bold style={{ color: total ? c.accent : c.sub }}>{total ? Math.round(100 * count / total) + '%' : '—'}</T>
    {!!total && <T small muted>{count}/{total}</T>}
  </View>;
}

export function Columns({ title, labels, link = false }: { title: string; labels: readonly [string, string]; link?: boolean }) {
  const c = useTheme();
  return <Row style={{ flexWrap: 'nowrap', backgroundColor: c.soft, paddingHorizontal: 10, paddingVertical: 8, gap: 4 }}>
    <T small bold style={{ flex: 2 }}>{title}</T>
    {labels.map(label => <T key={label} small bold style={{ flex: 1, textAlign: 'center' }}>{label}</T>)}
    {link && <View style={{ width: 15 }} />}
  </Row>;
}

export function AnalysisRow({ title, subtitle, icon, tone, testID, label, first, second, onPress }: {
  title: string; subtitle?: string; icon: IconName; tone: keyof typeof observationColours;
  testID: string; label: string; first: Sample; second: Sample; onPress: () => void;
}) {
  const c = useTheme();
  const { ink, tint } = observationColours[tone];
  return <Button compact testID={testID} onPress={onPress} label={label}
    style={{ borderRadius: 0, borderWidth: 0, borderTopWidth: 1, paddingHorizontal: 10, paddingVertical: 9 }}>
    <Row style={{ gap: 4, flexWrap: 'nowrap' }}>
      <Row style={{ flex: 2, flexWrap: 'nowrap', gap: 6 }}>
        <View style={{ padding: 4, borderRadius: 7, backgroundColor: tint }}>
          <Icon name={icon} size={16} color={ink} />
        </View>
        <View style={{ flex: 1 }}>
          <T small bold>{title}</T>
          {!!subtitle && <T small muted>{subtitle}</T>}
        </View>
      </Row>
      <Rate sample={first} />
      <Rate sample={second} />
      <Icon name="chevron-right" size={15} color={c.sub} />
    </Row>
  </Button>;
}

export function describe({ count, total }: Sample) {
  return total ? `${count} of ${total} won` : 'no data';
}

// Keep the match context and notes, but show only the tracked player's incidents.
export function AnalysisPoint({ projection, names, index }: Pick<AnalysisProps, 'projection' | 'names'> & { index: number }) {
  const point = projection.points[index]!;
  const obs = point.observations;
  const own = obs?.incidents ? { ...point, observations: { ...obs, incidents: [obs.incidents[0], []] as const } } : point;
  return <ReportPoint point={pointEntry(own, index + 1, names)} trackedPlayer={names[0]} split={false} actions={null} />;
}
