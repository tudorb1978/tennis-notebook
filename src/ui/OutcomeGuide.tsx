import { View } from 'react-native';
import { endingNames } from '../reports/report.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Heading, Row, Stack, T, useTheme } from './kit.tsx';
import { shotOutcome } from './shotOutcome.ts';

const definitions = [
  { ending: 'winner', text: 'A shot that wins the point without the opponent touching the ball.' },
  { ending: 'unforced-error', text: 'A miss on a shot the player could reasonably be expected to keep in play.' },
  { ending: 'forced-error', text: 'The player reaches the ball, but it is too difficult to get back into play.' },
] as const;

export function OutcomeHelpButton({ onPress, disabled = false }: { onPress: () => void; disabled?: boolean }) {
  const c = useTheme();
  return <Button quiet compact label="Definitions" style={{ width: 48, alignItems: 'center' }} disabled={disabled} onPress={onPress}>
    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: c.sub, alignItems: 'center', justifyContent: 'center' }}>
      <T small bold muted style={{ lineHeight: 16 }}>i</T>
    </View>
  </Button>;
}

export function OutcomeGuide({ onClose }: { onClose: () => void }) {
  return <Stack>
    <Heading>Outcome definitions</Heading>
    <Card>
      {definitions.map(({ ending, text }) => {
        const { icon, ink, backgroundColor } = shotOutcome(0, ending);
        return <View key={ending} style={{ gap: 4 }}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} color={ink} size={19} />
            </View>
            <T bold style={{ color: ink, flexShrink: 1 }}>{endingNames[ending]}</T>
          </Row>
          <T>{text}</T>
        </View>;
      })}
    </Card>
    <T small muted>These definitions are guidelines. Choose the outcome that best fits what you saw and keep recording.</T>
    <Button primary onPress={onClose}>Done</Button>
  </Stack>;
}
