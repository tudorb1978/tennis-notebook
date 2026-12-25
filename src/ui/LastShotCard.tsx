import { View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ShotEnding } from '../domain/pointDecision.ts';
import type { Side } from '../domain/scoring.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';
import { Button, Card, Heading, PlayerBadge, Row, Stack, T, playerBadgeColors, useTheme } from './kit.tsx';

type QuickShotStroke = 'forehand' | 'backhand';
type MoreShotStroke = 'volley' | 'overhead' | 'other' | 'unknown' | 'serve';

const endings: readonly ShotEnding[] = ['winner', 'unforced-error', 'forced-error'];
const quickStrokes: readonly QuickShotStroke[] = ['forehand', 'backhand'];

// The icon describes the shot. The colour reflects the result for the tracked player.
const outcomeIcons = { winner: 'bolt', 'unforced-error': 'miss', 'forced-error': 'shield' } satisfies Record<ShotEnding, IconName>;
const shotColours = [
  {
    winner: { backgroundColor: '#bcecc9', ink: '#104c30' },
    'unforced-error': { backgroundColor: '#ffd9d5', ink: '#862d2b' },
    'forced-error': { backgroundColor: '#ffe8ba', ink: '#714308' },
  },
  {
    winner: { backgroundColor: '#fbe0d9', ink: '#863a2b' },
    'unforced-error': { backgroundColor: '#ddf2d3', ink: '#31591f' },
    'forced-error': { backgroundColor: '#bfebe0', ink: '#105449' },
  },
] as const;

export function LastShotCard({ name, side, busy, onShot, onMore }: {
  name: string;
  side: Side;
  busy: boolean;
  onShot: (actor: Side, ending: ShotEnding, stroke: QuickShotStroke) => void;
  onMore: (actor: Side, ending: ShotEnding) => void;
}) {
  const c = useTheme();
  const { fontScale, width, height } = useWindowDimensions();
  const player = playerBadgeColors(c, side);
  // Move the outcome above its buttons when enlarged text needs the extra width.
  const available = width / fontScale;
  const stacked = available < 315 || fontScale > 1.3;
  const narrow = available < 375;
  const tiny = available < 340 && !stacked;
  const { top, bottom } = useSafeAreaInsets();
  const compact = height - top - bottom < 880;
  const labelWidth = (tiny ? 72 : narrow ? 87 : available < 410 ? 99 : 120) * fontScale;
  return <Card style={{ paddingHorizontal: narrow ? 7 : 9, paddingVertical: compact ? 6 : 9, gap: compact ? 4 : 6, borderRadius: 15 }}>
    <Row style={{ flexWrap: 'nowrap', gap: 5 }}>
      <PlayerBadge side={side}>{name}</PlayerBadge>
      <View style={{ height: 2, flex: 1, borderRadius: 1, backgroundColor: player.backgroundColor }} />
    </Row>
    {endings.map(ending => {
      const { backgroundColor, ink } = shotColours[side][ending];
      const buttonStyle = { flex: 1, minWidth: 0, minHeight: compact ? 48 : 52, borderRadius: 10,
        paddingHorizontal: 1, paddingVertical: 4, backgroundColor, borderColor: backgroundColor };
      return <View key={ending} testID={`ending-section-${side}-${ending}`}
        style={{ flexDirection: stacked ? 'column' : 'row', alignItems: stacked ? 'stretch' : 'center', gap: 4 }}>
        <View style={{ width: stacked ? undefined : labelWidth, flexDirection: tiny ? 'column' : 'row',
          alignItems: tiny ? 'flex-start' : 'center', gap: tiny ? 1 : 5 }}>
          <Icon name={outcomeIcons[ending]} color={ink} size={tiny ? 16 : 19} />
          <T small bold style={{ flexShrink: 1, color: ink, lineHeight: tiny ? 15 : 17 }}>{endingNames[ending]}</T>
        </View>
        <View style={{ flexDirection: 'row', flex: stacked ? undefined : 1, gap: narrow ? 4 : 6 }}>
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
        </View>
      </View>;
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
  const { backgroundColor, ink } = shotColours[side][ending];
  const options: readonly MoreShotStroke[] = allowServe ? ['volley', 'overhead', 'other', 'serve', 'unknown'] : ['volley', 'overhead', 'other', 'unknown'];
  return <Stack>
    <Heading>More shot types</Heading>
    <Row>
      <PlayerBadge side={side}>{name}</PlayerBadge>
      <Icon name={outcomeIcons[ending]} color={ink} />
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
