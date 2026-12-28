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
  const compact = height < 860;
  const tiny = width / fontScale < 350;
  const largeText = fontScale > 1.3;
  const receiverBadge = <PlayerBadge side={receiver} numberOfLines={1}>{name}</PlayerBadge>;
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
          style={{ ...(unknown && !largeText ? { width: tiny ? 60 : 64 } : { flex: 1, minWidth: 0 }),
            minHeight: compact ? 48 : 52, borderRadius: 10, paddingHorizontal: 1, paddingVertical: 4,
            backgroundColor: unknown ? c.card : colours.backgroundColor, borderColor: colours.borderColor,
            borderWidth: unknown ? 2 : 1 }}>
          <T small bold style={{ fontSize: unknown ? (tiny ? 11 : 12) : narrow ? 13 : 14, lineHeight: 17, textAlign: 'center', color: colours.ink }}>
            {unknown ? 'Stroke unknown' : strokeNames[stroke]}
          </T>
        </Button>;
      })}
    </ShotRow>;
  };

  return <View testID="service-step-return-result">
    <View testID="service-choices" style={{ gap: compact ? 7 : 10 }}>
      <Card style={{ ...card, paddingTop: compact ? 7 : 10 }}>
        <Row style={{ gap: 6, flexWrap: tiny ? 'wrap' : 'nowrap' }}>
          <T bold style={{ flexShrink: 1 }}>Rally continues</T>
          {receiverBadge}
        </Row>
        {strokeRow('in')}
      </Card>
      <Card style={card}>
        <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
          <View style={{ flex: 1, flexDirection: tiny ? 'column' : 'row', alignItems: tiny ? 'flex-start' : 'center', gap: 6 }}>
            <T bold style={{ flexShrink: 0 }}>Point ends on return</T>
            <View style={!tiny && { flex: 1, minWidth: 0 }}>{receiverBadge}</View>
          </View>
          <OutcomeHelpButton onPress={onHelp} disabled={busy} />
        </Row>
        {endingOrder.map(strokeRow)}
      </Card>
      <Button compact icon="arrow" testID="skip-service-detail" disabled={busy} onPress={onSkip}>Skip return</Button>
    </View>
  </View>;
}
