import { View, useWindowDimensions } from 'react-native';
import type { PointObservations } from '../domain/points.ts';
import type { Side } from '../domain/scoring.ts';
import { Button, Card, PlayerBadge, Row, T, playerBadgeColors, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';

const titles = { 'first-serve': 'First serve', 'second-serve': 'Second serve' };

export function ServeRecordingCard({ step, names, server, observations, lets, busy, onStepBack, onSkip, onSkipToWinner, onObservations, onLet, onEnding }: {
  step: keyof typeof titles;
  names: readonly [string, string];
  server: Side;
  observations: PointObservations;
  lets: number;
  busy: boolean;
  onStepBack: () => void;
  onSkip: () => void;
  onSkipToWinner: () => void;
  onObservations: (observations: PointObservations) => void;
  onLet: () => void;
  onEnding: (ending: 'ace' | 'double-fault') => void;
}) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const first = step === 'first-serve';
  const { backgroundColor, borderColor, ink } = playerBadgeColors(c, server);
  const stacked = fontScale > 1.25;
  const choice = (id: string, label: string, icon: IconName, onPress: () => void) =>
    <Button key={id} label={label} compact testID={id} disabled={busy} onPress={onPress}
      style={{ flex: stacked ? undefined : 1,
        minWidth: 0, paddingHorizontal: 3, minHeight: stacked ? 56 : 78,
        backgroundColor, borderColor, alignItems: 'center', flexDirection: stacked ? 'row' : 'column', gap: 5 }}>
      <Icon name={icon} color={ink} size={23} />
      <T bold style={{ color: ink, fontSize: 15, textAlign: 'center', lineHeight: 19, flexShrink: 1 }}>{label}</T>
    </Button>;
  return <View testID={`service-step-${step}`}>
    <Card style={{ padding: 13, paddingTop: 8, gap: 10 }}>
      <Row style={{ flexWrap: 'nowrap', minHeight: 48 }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ columnGap: 7, rowGap: 3 }}>
            <T bold style={{ fontSize: 20, lineHeight: 25, letterSpacing: -0.4 }}>{titles[step]}</T>
            <PlayerBadge side={server}>{names[server]}</PlayerBadge>
          </Row>
          {step === 'second-serve' && <T small muted>First serve fault</T>}
        </View>
        {!first && <Button quiet compact icon="chevron-left" testID="service-back" disabled={busy} onPress={onStepBack}>Back</Button>}
        <Button compact testID="service-let" style={{ paddingHorizontal: 10 }} disabled={busy} onPress={onLet}>
          {lets ? `Let · ${lets}` : 'Let'}
        </Button>
      </Row>
      <View testID="service-choices" style={{ flexDirection: stacked ? 'column' : 'row', gap: 7 }}>
        {choice(first ? 'first-in' : 'second-in', 'In', 'check', () =>
          onObservations({ ...observations, firstServe: first ? 'in' : 'fault', secondServe: first ? 'unknown' : 'in' }))}
        {choice(first ? 'first-fault' : 'second-double-fault', first ? 'Fault' : 'Double fault', 'close', () =>
          first ? onObservations({ ...observations, firstServe: 'fault' }) : onEnding('double-fault'))}
        {choice('serve-ace', 'Ace', 'bolt', () => onEnding('ace'))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button compact testID="skip-service-detail" style={{ flex: 1, backgroundColor: c.bg }} disabled={busy} onPress={onSkip}>
          Not sure
        </Button>
        <Button compact icon="arrow" testID="skip-to-winner" style={{ flex: 1 }} disabled={busy} onPress={onSkipToWinner}>
          Skip to winner
        </Button>
      </View>
    </Card>
  </View>;
}
