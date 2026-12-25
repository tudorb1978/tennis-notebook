import { View, useWindowDimensions } from 'react-native';
import type { PointObservations } from '../domain/points.ts';
import { other } from '../domain/scoring.ts';
import type { Side } from '../domain/scoring.ts';
import type { ServeEntryStep } from '../domain/serveEntry.ts';
import { Button, Card, PlayerBadge, Row, T, playerBadgeColors, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';

const titles = { 'first-serve': 'First serve', 'second-serve': 'Second serve', 'return-result': 'Return result', 'return-stroke': 'Return stroke' };

export function ServeRecordingCard({ step, names, server, observations, lets, busy, onStepBack, onSkip, onSkipToWinner, onObservations, onLet, onEnding }: {
  step: Exclude<ServeEntryStep, 'point-ending'>;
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
  const serving = first || step === 'second-serve';
  const actor = serving ? server : other(server);
  const { backgroundColor, borderColor, ink } = playerBadgeColors(c, actor);
  const context = {
    'first-serve': '',
    'second-serve': 'First serve fault',
    'return-result': '',
    'return-stroke': observations.returnResult === 'error' ? 'Return missed' : 'Return in',
  }[step];
  const stacked = fontScale > 1.25;
  const choice = (id: string, label: string, icon: IconName, onPress: () => void) =>
    <Button key={id} label={label} compact testID={id} disabled={busy} onPress={onPress}
      style={{ flex: stacked ? undefined : 1, minWidth: 0, paddingHorizontal: 3, minHeight: stacked ? 56 : 78,
        backgroundColor, borderColor, alignItems: 'center', flexDirection: stacked ? 'row' : 'column', gap: 5 }}>
      <View style={id === 'return-stroke-backhand' ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Icon name={icon} color={ink} size={23} />
      </View>
      <T bold style={{ color: ink, fontSize: 15, textAlign: 'center', lineHeight: 19, flexShrink: 1 }}>{label}</T>
    </Button>;
  return <View testID={`service-step-${step}`}>
    <Card style={{ padding: 13, paddingTop: 8, gap: 10 }}>
      <Row style={{ flexWrap: 'nowrap', minHeight: 48 }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ columnGap: 7, rowGap: 3 }}>
            <T bold style={{ fontSize: 20, lineHeight: 25, letterSpacing: -0.4 }}>{titles[step]}</T>
            <PlayerBadge side={actor}>{names[actor]}</PlayerBadge>
          </Row>
          {context ? <T small muted>{context}</T> : null}
        </View>
        {!first && <Button quiet compact icon="chevron-left" testID="service-back" disabled={busy} onPress={onStepBack}>Back</Button>}
        {serving && <Button compact testID="service-let" style={{ paddingHorizontal: 10 }} disabled={busy} onPress={onLet}>
          {lets ? `Let · ${lets}` : 'Let'}
        </Button>}
      </Row>
      <View testID="service-choices" style={{ flexDirection: stacked ? 'column' : 'row', gap: 7 }}>
        {serving ? <>
          {choice(first ? 'first-in' : 'second-in', 'In', 'check', () =>
            onObservations({ ...observations, firstServe: first ? 'in' : 'fault', secondServe: first ? 'unknown' : 'in' }))}
          {choice(first ? 'first-fault' : 'second-double-fault', first ? 'Fault' : 'Double fault', 'close', () =>
            first ? onObservations({ ...observations, firstServe: 'fault' }) : onEnding('double-fault'))}
          {choice('serve-ace', 'Ace', 'bolt', () => onEnding('ace'))}
        </> : step === 'return-result' ? <>
          {choice('return-result-in', 'In', 'check', () => onObservations({ ...observations, returnResult: 'in' }))}
          {choice('return-result-error', 'Missed', 'close', () => onObservations({ ...observations, returnResult: 'error' }))}
        </> : <>
          {choice('return-stroke-forehand', 'Forehand', 'racket', () => onObservations({ ...observations, returnStroke: 'forehand' }))}
          {choice('return-stroke-backhand', 'Backhand', 'racket', () => onObservations({ ...observations, returnStroke: 'backhand' }))}
        </>}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button compact testID="skip-service-detail" style={{ flex: 1, backgroundColor: c.bg }} disabled={busy} onPress={onSkip}>
          {serving ? 'Not sure' : step === 'return-result' ? 'Not sure about the return' : 'Not sure which stroke'}
        </Button>
        {serving && <Button compact icon="arrow" testID="skip-to-winner" style={{ flex: 1 }} disabled={busy} onPress={onSkipToWinner}>
          Skip to winner
        </Button>}
      </View>
    </Card>
  </View>;
}
