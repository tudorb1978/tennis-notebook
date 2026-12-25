import { Image, Text, View, useWindowDimensions } from 'react-native';
import { Eyebrow, T, useContentWidth, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import type { IconName } from './Icon.tsx';

export function ScreenTitle({ title, label, detail, welcome = false }: {
  title: string; label: string; detail?: string; welcome?: boolean;
}) {
  const c = useTheme();
  const width = useContentWidth();
  const { fontScale } = useWindowDimensions();
  const art = fontScale < 1.4 && width >= 282;
  const size = Math.min(width * 0.55, welcome ? 300 : 240);
  const artHeight = size * (welcome ? 0.66 : 320 / 260);
  return <View style={{ backgroundColor: c.court, borderRadius: 21, padding: width < 350 ? 17 : 21,
    justifyContent: 'center', minHeight: welcome ? 174 : 104, gap: 5, overflow: 'hidden' }}>
    {art && <Image accessible={false} source={welcome ? require('../../assets/welcome-court.png') : require('../../assets/court-banner.png')}
      resizeMode="contain" style={{ position: 'absolute', width: size, height: artHeight, right: welcome ? -12 : -1,
        top: '50%', marginTop: -artHeight / 2 }} />}
    <View style={{ gap: 5, paddingRight: art ? size * 0.57 : 0 }}>
      <Eyebrow style={{ color: c.highlight }}>{label}</Eyebrow>
      <Text accessibilityRole="header" style={{ color: c.courtInk, fontSize: width < 340 ? 25 : 29, lineHeight: width < 340 ? 28 : 32,
        letterSpacing: -0.9, fontWeight: '700' }}>{title}</Text>
      {detail && <T small style={{ color: c.courtSub, marginTop: 2 }}>{detail}</T>}
    </View>
  </View>;
}

export function SectionTitle({ title, icon }: { title: string; icon: IconName }) {
  const c = useTheme();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 }}>
    <View style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: c.soft }}>
      <Icon name={icon} color={c.accent} size={19} />
    </View>
    <Text accessibilityRole="header" style={{ color: c.ink, fontSize: 17, lineHeight: 22, fontWeight: '700', letterSpacing: -0.35, flexShrink: 1 }}>{title}</Text>
  </View>;
}
