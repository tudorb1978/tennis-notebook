import { View, useWindowDimensions } from 'react-native';
import type { ReturnError, ReturnStroke } from '../domain/serveEntry.ts';
import type { Side } from '../domain/scoring.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import { Button, Card, PlayerBadge, Row, T, playerBadgeColors, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import { shotOutcome } from './shotOutcome.ts';
import { OutcomeHelpButton } from './OutcomeGuide.tsx';

export function ReturnRecordingCard({ receiver, name, busy, onHelp, onIn, onMiss, onSkip }: {
  receiver: Side; name: string; busy: boolean; onHelp: () => void;
  onIn: (stroke: ReturnStroke) => void;
  onMiss: (ending: ReturnError, stroke: ReturnStroke) => void;
  onSkip: () => void;
}) {
  const c = useTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const inPlay = playerBadgeColors(c, receiver);
  const unclassified = { backgroundColor: c.bg, borderColor: c.line, ink: c.sub, icon: null };
  const narrow = width / fontScale < 315;
  // On shorter phones trim the gaps, keeping every tap target at least 48 high.
  const compact = height < 840;
  const card = { paddingHorizontal: 11, paddingTop: compact ? 0 : 2, paddingBottom: compact ? 6 : 10, gap: compact ? 3 : 6 };
  const errorTitle = (ending: ReturnError) => ending === 'unknown' ? 'Not sure which error' : endingNames[ending];

  // Match the three columns across all four rows to keep each stroke in one place.
  const strokeRow = (result: 'in' | ReturnError, colours: typeof inPlay) => <Row style={{ gap: 6, alignItems: 'stretch' }}>
    {(['forehand', 'backhand', 'unknown'] as const).map(stroke => {
      const unknown = stroke === 'unknown';
      const label = unknown ? 'Unknown stroke' : strokeNames[stroke];
      const inLabel = unknown ? 'In, stroke unknown' : label + ' in';
      return <Button key={stroke} compact disabled={busy}
        testID={result === 'in' ? 'return-in-' + stroke : 'missed-' + result + '-' + stroke}
        label={result === 'in' ? inLabel : [name, 'Missed return', errorTitle(result), label].join(', ')}
        onPress={() => result === 'in' ? onIn(stroke) : onMiss(result, stroke)}
        style={{ flexGrow: 1, flexBasis: narrow ? '46%' : '30%', paddingHorizontal: 2, paddingVertical: 4,
          backgroundColor: unknown ? c.card : colours.backgroundColor, borderColor: colours.borderColor,
          borderWidth: unknown ? 2 : 1 }}>
        <T small bold style={{ textAlign: 'center', color: colours.ink }}>{result === 'in' ? inLabel : label}</T>
      </Button>;
    })}
  </Row>;

  return <View testID="service-step-return-result">
    <View testID="service-choices" style={{ gap: compact ? 7 : 10 }}>
      <Card style={{ ...card, paddingTop: compact ? 7 : 10 }}>
        <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
          <Icon name="check" size={19} color={inPlay.ink} />
          <T bold>Return in</T>
          <View style={{ flex: 1, minWidth: 0 }}><PlayerBadge side={receiver}>{name}</PlayerBadge></View>
        </Row>
        {strokeRow('in', inPlay)}
      </Card>
      <Card style={card}>
        <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
          <Icon name="close" size={19} color={c.sub} />
          <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 }}>
            <T bold>Missed return</T>
            <T small muted>Saves the point</T>
          </View>
          <OutcomeHelpButton onPress={onHelp} disabled={busy} />
        </Row>
        {(['unforced-error', 'forced-error', 'unknown'] as const).map(ending => {
          const outcome = ending === 'unknown' ? unclassified : shotOutcome(receiver, ending);
          return <View key={ending} style={{ gap: compact ? 2 : 4 }}>
            <Row style={{ gap: 5, flexWrap: 'nowrap' }}>
              {outcome.icon ? <Icon name={outcome.icon} size={19} color={outcome.ink} />
                : <T small bold muted style={{ width: 19, textAlign: 'center', fontSize: 16 }}>?</T>}
              <T small bold style={{ fontSize: 14, color: outcome.ink, flexShrink: 1 }}>{errorTitle(ending)}</T>
            </Row>
            {strokeRow(ending, outcome)}
          </View>;
        })}
      </Card>
      <Button compact testID="skip-service-detail" disabled={busy} onPress={onSkip}>Not sure about the return</Button>
    </View>
  </View>;
}
