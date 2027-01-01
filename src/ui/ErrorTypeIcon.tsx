import { View } from 'react-native';
import type { ErrorType } from '../domain/pointDetails.ts';
import { Icon } from './Icon.tsx';
import { T } from './kit.tsx';

export function ErrorTypeIcon({ type, color }: { type: ErrorType; color: string }) {
  switch (type) {
    case 'long':
      return <View style={{ transform: [{ rotate: '-90deg' }] }}><Icon name="arrow" color={color} /></View>;
    case 'wide':
      return <Icon name="swap" color={color} />;
    case 'net':
      return <View style={{ height: 18, justifyContent: 'center' }}>
        <View style={{ width: 19, height: 13, borderColor: color, borderWidth: 1.5, borderTopWidth: 2.5,
          flexDirection: 'row', justifyContent: 'space-evenly' }}>
          {[1, 2, 3].map(i => <View key={i} style={{ width: 1, backgroundColor: color }} />)}
          <View style={{ position: 'absolute', top: 4, width: '100%', height: 1, backgroundColor: color }} />
        </View>
      </View>;
    case 'complete-miss':
      return <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="racket" color={color} /><Icon name="close" size={13} color={color} />
      </View>;
    case 'lack-of-effort':
      return <Icon name="low-energy" color={color} />;
    case 'unknown':
      return <T bold style={{ color, lineHeight: 18 }}>?</T>;
  }
}
