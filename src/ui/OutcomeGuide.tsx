import { View } from 'react-native';
import { endingNames } from '../reports/report.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Heading, InfoButton, Row, Stack, T } from './kit.tsx';
import { outcomeOrder, shotOutcome } from './shotOutcome.ts';

const definitions = {
  winner: 'A shot that wins the point without the opponent touching the ball.',
  'unforced-error': 'A miss on a shot the player could reasonably be expected to keep in play.',
  'forced-error': 'The player reaches the ball, but it is too difficult to get back into play.',
};

export function OutcomeHelpButton(props: { onPress: () => void; disabled?: boolean }) {
  return <InfoButton label="Definitions" {...props} />;
}

export function OutcomeGuide({ onClose }: { onClose: () => void }) {
  return <Stack>
    <Heading>Outcome definitions</Heading>
    <Card>
      {outcomeOrder.map(ending => {
        const { icon, ink, backgroundColor } = shotOutcome(ending);
        return <View key={ending} style={{ gap: 4 }}>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icon} color={ink} size={19} />
            </View>
            <T bold style={{ color: ink, flexShrink: 1 }}>{endingNames[ending]}</T>
          </Row>
          <T>{definitions[ending]}</T>
        </View>;
      })}
    </Card>
    <T small muted>These definitions are guidelines. Choose the outcome that best fits what you saw and keep recording.</T>
    <Button primary onPress={onClose}>Done</Button>
  </Stack>;
}
