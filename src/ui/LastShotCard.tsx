import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { finalHitter } from '../domain/pointDecision.ts';
import type { ShotEnding } from '../domain/pointDecision.ts';
import type { Side } from '../domain/scoring.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import { ShotRow } from './ShotRow.tsx';
import { Icon } from './Icon.tsx';
import { outcomeOrder, shotOutcome } from './shotOutcome.ts';
import { Button, Card, Heading, PlayerBadge, Row, Stack, T, playerBadgeColors, useTheme } from './kit.tsx';

type QuickShotStroke = 'forehand' | 'backhand';
type MoreShotStroke = 'volley' | 'overhead' | 'other' | 'unknown' | 'serve';

const quickStrokes: readonly QuickShotStroke[] = ['forehand', 'backhand'];

export function LastShotCard({ name, side, winner, busy, onShot, onMore, tight }: {
  winner: Side;
  tight: boolean;
  name: string;
  side: Side;
  busy: boolean;
  onShot: (actor: Side, ending: ShotEnding, stroke: QuickShotStroke) => void;
  onMore: (actor: Side, ending: ShotEnding) => void;
}) {
  const c = useTheme();
  const { fontScale, width, height } = useWindowDimensions();
  const player = playerBadgeColors(c, side);
  const narrow = width / fontScale < 375;
  const { top, bottom } = useSafeAreaInsets();
  const compact = height - top - bottom < 880;
  return <Card style={{ paddingHorizontal: narrow ? 7 : 9, paddingVertical: tight ? 4 : compact ? 6 : 9, gap: tight ? 3 : compact ? 4 : 6, borderRadius: 15 }}>
    <Row style={{ flexWrap: 'nowrap', gap: 5 }}>
      <PlayerBadge side={side} numberOfLines={tight ? 1 : 2}>{name}</PlayerBadge>
      <View style={{ height: 2, flex: 1, borderRadius: 1, backgroundColor: player.backgroundColor }} />
    </Row>
    {outcomeOrder.filter(ending => finalHitter(winner, ending) === side).map(ending => {
      const { backgroundColor, ink, icon } = shotOutcome(ending);
      const buttonStyle = { flex: 1, minWidth: 0, minHeight: compact ? 48 : 52, borderRadius: 10,
        paddingHorizontal: 1, paddingVertical: 4, backgroundColor, borderColor: backgroundColor };
      return <ShotRow key={ending} testID={`ending-section-${side}-${ending}`}
        title={endingNames[ending]} icon={icon} ink={ink}>
        {quickStrokes.map(stroke => <Button key={stroke} compact disabled={busy} style={buttonStyle}
          testID={`shot-${side}-${ending}-${stroke}`} label={`${name} ${endingNames[ending]} ${strokeNames[stroke]}`}
          onPress={() => onShot(side, ending, stroke)}>
          <T small bold style={{ color: ink, fontSize: narrow ? 13 : 14, textAlign: 'center' }}>{strokeNames[stroke]}</T>
        </Button>)}
        <Button compact disabled={busy} testID={`more-shots-${side}-${ending}`}
          label={`${name} ${endingNames[ending]}, more shot types`} onPress={() => onMore(side, ending)}
          style={{ width: 48, alignItems: 'center', borderRadius: 10, borderColor: backgroundColor, borderWidth: 2 }}>
          <Icon name="more" color={ink} size={22} />
        </Button>
      </ShotRow>;
    })}
  </Card>;
}

export function MoreShotOptions({ name, side, ending, busy, allowServe, onStroke }: {
  name: string;
  side: Side;
  ending: ShotEnding;
  busy: boolean;
  allowServe: boolean;
  onStroke: (stroke: MoreShotStroke) => void;
}) {
  const { backgroundColor, ink, icon } = shotOutcome(ending);
  const options: readonly MoreShotStroke[] = allowServe ? ['volley', 'overhead', 'other', 'serve', 'unknown'] : ['volley', 'overhead', 'other', 'unknown'];
  return <Stack>
    <Heading>More shot types</Heading>
    <Row>
      <PlayerBadge side={side}>{name}</PlayerBadge>
      <Icon name={icon} color={ink} />
      <T small bold style={{ color: ink }}>{endingNames[ending]}</T>
    </Row>
    <View style={{ gap: 8 }}>
      {options.map(stroke => <Button key={stroke} testID={`stroke-${stroke}`} disabled={busy}
        style={{ minHeight: 48, backgroundColor, borderColor: backgroundColor }} onPress={() => onStroke(stroke)}>
        <T bold style={{ color: ink, textAlign: 'center' }}>{stroke === 'unknown' ? "I'm not sure" : strokeNames[stroke]}</T>
      </Button>)}
    </View>
  </Stack>;
}
