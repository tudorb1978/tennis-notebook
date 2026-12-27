import type { ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Icon, type IconName } from './Icon.tsx';
import { T } from './kit.tsx';

// Keep the stroke targets aligned on the return and last-shot screens.
// With larger text the label moves above the buttons to preserve tap space.
export function ShotRow({ title, icon, ink, testID, children }: {
  title: string; icon: IconName | null; ink: string; testID?: string; children: ReactNode;
}) {
  const { width, fontScale } = useWindowDimensions();
  const available = width / fontScale;
  const stacked = available < 315 || fontScale > 1.3;
  const tiny = available < 340 && !stacked;
  const labelWidth = (tiny ? 72 : available < 375 ? 87 : available < 410 ? 99 : 120) * fontScale;
  return <View testID={testID} style={{ flexDirection: stacked ? 'column' : 'row',
    alignItems: stacked ? 'stretch' : 'center', gap: 4 }}>
    <View style={{ width: stacked ? undefined : labelWidth, flexDirection: tiny ? 'column' : 'row',
      alignItems: tiny ? 'flex-start' : 'center', gap: tiny ? 1 : 5 }}>
      {icon ? <Icon name={icon} color={ink} size={tiny ? 16 : 19} />
        : <T bold muted style={{ width: 19, textAlign: 'center' }}>?</T>}
      <T small bold style={{ flexShrink: 1, color: ink, lineHeight: tiny ? 15 : 17 }}>{title}</T>
    </View>
    <View style={{ flexDirection: 'row', flex: stacked ? undefined : 1, gap: available < 375 ? 4 : 6 }}>
      {children}
    </View>
  </View>;
}
