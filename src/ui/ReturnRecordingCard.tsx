import { View, useWindowDimensions } from 'react-native';
import type { ReturnEnding, ReturnStroke } from '../domain/serveEntry.ts';
import type { Side } from '../domain/scoring.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import { Button, Card, PlayerBadge, Row, T, playerBadgeColors, useTheme } from './kit.tsx';
import { ShotRow } from './ShotRow.tsx';
import { outcomeOrder, shotOutcome } from './shotOutcome.ts';
import { OutcomeHelpButton } from './OutcomeGuide.tsx';

const endingOrder = [...outcomeOrder, 'unknown'] as const;
const titles = { ...endingNames, winner: 'Return winner', unknown: 'Missed, type unknown', in: 'Return in' };

export function ReturnRecordingCard({ receiver, name, busy, onHelp, onIn, onEnding, onSkip }: {
  receiver: Side; name: string; busy: boolean; onHelp: () => void;
  onIn: (stroke: ReturnStroke) => void;
  onEnding: (ending: ReturnEnding, stroke: ReturnStroke) => void;
  onSkip: () => void;
}) {
  const c = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const inPlay = { ...playerBadgeColors(c, receiver), icon: 'check' } as const;
  const unclassified = { backgroundColor: c.bg, borderColor: c.line, ink: c.sub, icon: null };
  const narrow = width / fontScale < 375;
  const compact = height < 840;
  const card = { paddingHorizontal: narrow ? 7 : 9, paddingTop: 0, paddingBottom: compact ? 7 : 10, gap: compact ? 5 : 7 };

  const strokeRow = (result: 'in' | ReturnEnding) => {
    const colours = result === 'in' ? inPlay : result === 'unknown' ? unclassified : shotOutcome(result);
    const prefix = result === 'in' || result === 'winner' ? 'return-' : 'missed-';
    return <ShotRow key={result} title={titles[result]} icon={colours.icon} ink={colours.ink}>
      {(['forehand', 'backhand', 'unknown'] as const).map(stroke => {
        const unknown = stroke === 'unknown';
        const label = unknown ? 'Unknown stroke' : strokeNames[stroke];
        const inLabel = unknown ? 'In, stroke unknown' : label + ' in';
        return <Button key={stroke} compact disabled={busy} testID={prefix + result + '-' + stroke}
          label={result === 'in' ? inLabel : [name, titles[result], label].join(', ')}
          onPress={() => result === 'in' ? onIn(stroke) : onEnding(result, stroke)}
          style={{ ...(unknown ? { width: narrow ? 48 : 56 } : { flex: 1, minWidth: 0 }),
            minHeight: compact ? 48 : 52, borderRadius: 10, paddingHorizontal: 1, paddingVertical: 4,
            backgroundColor: unknown ? c.card : colours.backgroundColor, borderColor: colours.borderColor,
            borderWidth: unknown ? 2 : 1 }}>
          <T small bold style={{ fontSize: narrow || unknown ? 13 : 14, lineHeight: 17, textAlign: 'center', color: colours.ink }}>
            {strokeNames[stroke]}
          </T>
        </Button>;
      })}
    </ShotRow>;
  };

  return <View testID="service-step-return-result">
    <View testID="service-choices" style={{ gap: compact ? 7 : 10 }}>
      <Card style={{ ...card, paddingTop: compact ? 7 : 10 }}>
        <Row style={{ gap: 6 }}>
          <PlayerBadge side={receiver}>{name}</PlayerBadge>
          <T bold>Rally continues</T>
        </Row>
        {strokeRow('in')}
      </Card>
      <Card style={card}>
        <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
          <T bold style={{ flex: 1 }}>Point ends on return</T>
          <OutcomeHelpButton onPress={onHelp} disabled={busy} />
        </Row>
        {endingOrder.map(strokeRow)}
      </Card>
      <Button compact testID="skip-service-detail" disabled={busy} onPress={onSkip}>Not sure about the return</Button>
    </View>
  </View>;
}
