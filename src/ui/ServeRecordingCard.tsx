import { View, useWindowDimensions } from 'react-native';
import type { PointObservations } from '../domain/points.ts';
import type { Side } from '../domain/scoring.ts';
import { serveInObservations } from '../domain/serveEntry.ts';
import type { ServiceEnding } from '../domain/serveEntry.ts';
import { Button, Card, Divider, PlayerBadge, Row, T, playerBadgeColors, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';

export function ServeRecordingCard({ step, names, server, observations, busy, onStepBack, onSkip, onSkipToLastShot, onObservations, onEnding }: {
  step: 'first-serve' | 'second-serve';
  names: readonly [string, string];
  server: Side;
  observations: PointObservations;
  busy: boolean;
  onStepBack: () => void;
  onSkip: () => void;
  onSkipToLastShot: () => void;
  onObservations: (observations: PointObservations) => void;
  onEnding: (ending: ServiceEnding) => void;
}) {
  const c = useTheme();
  const { fontScale, height } = useWindowDimensions();
  const faultRecorded = step === 'second-serve';
  const { backgroundColor, borderColor, ink } = playerBadgeColors(c, server);
  const stacked = fontScale > 1.25;
  const compact = height < 800;
  const choice = (id: string, label: string, title: string, icon: IconName, onPress: () => void) => {
    const optional = id === 'first-fault';
    const color = optional ? c.sub : ink;
    return <Button label={label} compact testID={id} disabled={busy} onPress={onPress}
      style={{ flex: stacked ? undefined : 1, minWidth: 0, paddingHorizontal: 2, minHeight: stacked ? 52 : compact ? 58 : 66,
        backgroundColor: optional ? c.card : backgroundColor, borderColor: optional ? c.line : borderColor,
        alignItems: 'center', flexDirection: stacked ? 'row' : 'column', gap: 4 }}>
      <Icon name={icon} color={color} size={20} />
      <T bold style={{ color, fontSize: 14, textAlign: 'center', lineHeight: 18, flexShrink: 1 }}>{title}</T>
    </Button>;
  };
  const choices = (attempt: 'first' | 'second') => {
    const first = attempt === 'first';
    const label = first ? 'First serve' : 'Second serve';
    return <View style={{ flexDirection: stacked ? 'column' : 'row', gap: 7 }}>
      {choice(attempt + '-in', label + ' in', 'In', 'check', () => onObservations(serveInObservations(observations, attempt)))}
      {choice(attempt + '-ace', label + ' ace', 'Ace', 'bolt', () => onEnding(first ? 'first-ace' : 'second-ace'))}
      {first
        ? choice('first-fault', 'First serve fault', 'Fault', 'close', () =>
          onObservations({ ...observations, firstServe: 'fault', secondServe: 'unknown' }))
        : choice('second-double-fault', 'Double fault', 'Double fault', 'close', () => onEnding('double-fault'))}
    </View>;
  };
  const heading = (title: string, showPlayer: boolean) => <Row style={{ columnGap: 8, rowGap: 3 }}>
    <T bold style={{ fontSize: 18, lineHeight: 23, letterSpacing: -0.3 }}>{title}</T>
    {showPlayer && <PlayerBadge side={server}>{names[server]}</PlayerBadge>}
  </Row>;
  return <View testID={`service-step-${step}`}>
    <Card style={{ padding: 12, paddingTop: faultRecorded ? 1 : 12, gap: compact ? 8 : 11 }}>
      <View testID="service-choices" style={{ gap: compact ? 7 : 9 }}>
        {faultRecorded ? <Row style={{ justifyContent: 'space-between' }}>
          <T small muted>First serve fault</T>
          <Button quiet compact icon="chevron-left" testID="service-back" disabled={busy} onPress={onStepBack}>Back</Button>
        </Row> : <>
          {heading('First serve', true)}
          {choices('first')}
        </>}
        <Divider />
        {heading('Second serve', faultRecorded)}
        {choices('second')}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button compact testID="skip-service-detail" style={{ flex: 1, backgroundColor: c.bg }} disabled={busy} onPress={onSkip}>
          Not sure
        </Button>
        <Button compact icon="arrow" testID="skip-to-last-shot" style={{ flex: 1 }} disabled={busy} onPress={onSkipToLastShot}>
          Skip to last shot
        </Button>
      </View>
    </Card>
  </View>;
}
