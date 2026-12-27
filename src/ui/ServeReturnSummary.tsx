import { View } from 'react-native';
import { errorDirections } from '../domain/pointDetails.ts';
import type { PointObservations } from '../domain/points.ts';
import { other } from '../domain/scoring.ts';
import type { Side } from '../domain/scoring.ts';
import { strokeNames } from '../reports/report.ts';
import { Button, Divider, T, useTheme, playerBadgeColors } from './kit.tsx';
import { Icon } from './Icon.tsx';

export function ServeReturnSummary({ observations: obs, names, server, showReturn, busy, onChange }: {
  observations: PointObservations;
  names: readonly [string, string];
  server: Side;
  showReturn: boolean;
  busy: boolean;
  onChange: (step: 'first-serve' | 'return-result') => void;
}) {
  const c = useTheme();
  const fault = obs.firstFaultDirection ? 'First fault · ' + errorDirections[obs.firstFaultDirection] : 'Fault';
  const serve = obs.firstServe === 'in' ? 'First serve in'
    : obs.firstServe === 'fault' ? fault + (obs.secondServe === 'unknown' ? ' · Second serve unknown' : ' · Second serve in')
    : 'Serve unknown';
  const result = obs.returnResult === 'unknown' ? 'Return unknown' : obs.returnResult === 'in' ? 'Return in'
    : obs.returnResult === 'winner' ? 'Return winner' : 'Return missed';
  const stroke = obs.returnStroke === 'unknown' ? '' : ' · ' + strokeNames[obs.returnStroke];
  function row(side: Side, title: 'Serve' | 'Return', detail: string) {
    const { ink, backgroundColor } = playerBadgeColors(c, side);
    return <Button compact quiet testID={`reference-${title.toLowerCase()}`} disabled={busy}
      label={`Change ${title.toLowerCase()}, ${names[side]}, ${detail}`}
      onPress={() => onChange(title === 'Serve' ? 'first-serve' : 'return-result')}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <View style={{ maxWidth: '38%', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, backgroundColor }}>
          <T small bold style={{ color: ink }}>{names[side]}</T>
        </View>
        <T small muted style={{ flex: 1 }}>{detail}</T>
        <Icon name="edit" size={16} color={c.sub} />
      </View>
    </Button>;
  }
  return <View style={{ paddingHorizontal: 6, backgroundColor: '#e9efeb', borderRadius: 14 }}>
    {row(server, 'Serve', serve)}
    {showReturn && <><Divider />{row(other(server), 'Return', result + stroke)}</>}
  </View>;
}
