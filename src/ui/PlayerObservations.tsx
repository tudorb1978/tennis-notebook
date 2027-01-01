import { useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import type { NotebookController } from '../application/useNotebook.ts';
import type { Side } from '../domain/scoring.ts';
import { defaultFavourites, incidentGroups, incidents, ongoing } from '../domain/observations.ts';
import type { Incident, ObservationPeriod } from '../domain/observations.ts';
import { Button, Card, Checkbox, Eyebrow, Field, Heading, PlayerBadge, Row, Stack, T, playerBadgeColors, useTheme } from './kit.tsx';
import type { IconName } from './Icon.tsx';
import { Icon } from './Icon.tsx';

export const incidentIcons: Record<Incident, IconName> = {
  'great-effort': 'shield', 'low-effort': 'low-energy', celebration: 'award',
  frustration: 'frustration', 'negative-talk': 'talk-minus', outburst: 'bolt',
  abuse: 'racket', distress: 'drop', 'positive-talk': 'talk-plus',
  calming: 'breath', reset: 'reset', rushing: 'rush',
};

export const observationColours = {
  positive: { ink: '#195d46', tint: '#f2faf4' },
  negative: { ink: '#87520f', tint: '#fff8eb' },
  severe: { ink: '#99392f', tint: '#fef1ed' },
  neutral: { ink: '#245884', tint: '#eff6fe' },
};

export function IncidentButtons({ keys, selected, busy, onToggle, prefix, full = false }: {
  keys: readonly Incident[]; selected: readonly Incident[]; busy: boolean; onToggle: (key: Incident) => void;
  prefix: string; full?: boolean;
}) {
  const { width, fontScale } = useWindowDimensions();
  const threeAcross = !full && width / fontScale >= 350 && keys.length > 2 && keys.length !== 4;
  const stacked = threeAcross && width / fontScale < 450;
  const basis = threeAcross ? '30%' : '47%';
  return <Row style={{ alignItems: 'stretch', gap: 6 }}>
    {keys.map(key => {
      const { title, short, tone } = incidents[key];
      const { ink, tint } = observationColours[tone];
      const checked = selected.includes(key);
      return <Button key={key} compact toggle selected={checked} label={prefix + ' · ' + title}
        testID={(full ? 'incident-' : 'quick-') + key} disabled={busy} onPress={() => onToggle(key)}
        style={{ flexBasis: basis, flexGrow: 1, borderRadius: 10, paddingHorizontal: stacked ? 3 : 12, paddingVertical: 5,
          backgroundColor: checked ? ink : tint, borderColor: checked ? ink : ink + '38' }}>
        <View style={{ flexDirection: stacked ? 'column' : 'row', gap: stacked ? 2 : 5, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={incidentIcons[key]} color={checked ? '#fff' : ink} size={17} />
          <T small bold style={{ flexShrink: 1, textAlign: 'center', color: checked ? '#fff' : ink, lineHeight: 17 }}>
            {full ? title : short}
          </T>
        </View>
        {checked && <View style={{ position: 'absolute', top: 2, right: 2, backgroundColor: '#fff', borderRadius: 8, padding: 1 }}>
          <Icon name="check" color={ink} size={12} />
        </View>}
      </Button>;
    })}
  </Row>;
}

export function IncidentChoices({ name, selected, busy, onToggle, help }: {
  name: string; selected: readonly Incident[]; busy: boolean; onToggle: (key: Incident) => void; help: boolean;
}) {
  return <View style={{ gap: 10 }}>
    {incidentGroups.map(({ title, keys }) => <View key={title} style={{ gap: 6 }}>
      <T small bold>{title}</T>
      <IncidentButtons full keys={keys} selected={selected} busy={busy} prefix={name} onToggle={onToggle} />
      {help && keys.map(key => <T small muted key={key}><T small bold>{incidents[key].title}. </T>{incidents[key].definition}</T>)}
    </View>)}
  </View>;
}

export function ObservationPlayers({ names, side, setSide, counts }: {
  names: readonly [string, string]; side: Side; setSide: (side: Side) => void; counts: number[];
}) {
  const c = useTheme();
  return <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
    {([0, 1] as const).map(i => {
      const { ink, backgroundColor } = playerBadgeColors(c, i);
      return <Button key={i} compact toggle selected={i === side} label={'Observe ' + names[i]} testID={'observe-side-' + i}
        onPress={() => setSide(i)} style={{ flex: 1, backgroundColor, borderWidth: 2, borderColor: i === side ? ink : backgroundColor }}>
        <T bold small style={{ color: ink, textAlign: 'center' }}>{i === side && '✓ '}{names[i]}{counts[i] ? ' · ' + counts[i] : ''}</T>
      </Button>;
    })}
  </Row>;
}

export function PeriodHistory({ periods, count, names, onEdit }: {
  onEdit?: ((id: string) => void) | undefined;
  periods: readonly ObservationPeriod[]; count: number; names: readonly [string, string];
}) {
  if (!periods.length) return null;
  return <Card>
    <T bold>Ongoing observations</T>
    {[...periods].reverse().map(p => {
      const end = p.end ?? count;
      const range = p.start === end ? 'From next point' : p.start + 1 === end ? 'Point ' + end : `Points ${p.start + 1}–${end}`;
      return <Row key={p.id} style={{ gap: 6, flexWrap: 'nowrap' }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ gap: 6 }}>
            <PlayerBadge side={p.side}>{names[p.side]}</PlayerBadge>
            <T small>{ongoing[p.key].title}</T>
          </Row>
          <T small muted>{range}{p.end === null && ' · Active'}</T>
        </View>
        {onEdit && <Button quiet compact label={'Edit ' + ongoing[p.key].title + ' · ' + names[p.side]}
          onPress={() => onEdit(p.id)} icon="edit">Edit</Button>}
      </Row>;
    })}
  </Card>;
}

export function PeriodEditor({ period, name, count, busy, onSave }: {
  period: ObservationPeriod; name: string; count: number; busy: boolean; onSave: NotebookController['editPeriod'];
}) {
  const [first, setFirst] = useState(String(period.start + 1));
  const [last, setLast] = useState(String(period.end ?? count));
  const [active, setActive] = useState(period.end === null);
  const [remove, setRemove] = useState(false);
  const start = Number(first) - 1;
  const end = Number(last);
  const valid = /^\d+$/.test(first) && start >= 0 && start <= count &&
    (active || (/^\d+$/.test(last) && end > start && end <= count));
  return <Stack>
    <Heading>{ongoing[period.key].title}</Heading>
    <T muted>{name} · {count} points recorded</T>
    {remove ? <>
      <T>Remove this observation? The points and score will stay the same.</T>
      <Button destructive disabled={busy} onPress={() => void onSave(null)}>Confirm removal</Button>
    </> : <>
      <Card>
        <Field numeric label="First point included" value={first} onChange={setFirst} />
        {period.end === null && <Checkbox checked={active} disabled={busy} label="Still ongoing"
          testID="period-active" onPress={() => setActive(!active)}><T>Still ongoing</T></Checkbox>}
        {!active && <Field numeric label="Last point included" value={last} onChange={setLast} />}
        <T small muted>{valid ? 'Use the point numbers shown in History.' : 'Check the point numbers. The last point must be at or after the first.'}</T>
      </Card>
      <Button primary disabled={busy || !valid} onPress={() => void onSave({ start, end: active ? null : end })}>Save observation</Button>
      <Button quiet icon="trash" disabled={busy} onPress={() => setRemove(true)}>Remove observation</Button>
    </>}
  </Stack>;
}

export function ObservationSettings({ state }: { state: Pick<NotebookController, 'favourites' | 'saveFavourites' | 'busy'> }) {
  const [keys, setKeys] = useState(state.favourites);
  return <Stack>
    <Heading>Quick observations</Heading>
    <T muted>Choose up to six shortcuts for your player in the Behaviour card. Clear all to hide the shortcuts.</T>
    <Row style={{ justifyContent: 'space-between' }}>
      <Eyebrow>{keys.length} of 6</Eyebrow>
      <Button compact quiet disabled={state.busy} onPress={() => setKeys([])}>Clear all</Button>
      <Button compact quiet disabled={state.busy} onPress={() => setKeys(defaultFavourites)}>Defaults</Button>
    </Row>
    {incidentGroups.map(group => <Card key={group.title} style={{ gap: 2 }}>
      <T bold>{group.title}</T>
      {group.keys.map(key => {
        const selected = keys.includes(key);
        return <Checkbox key={key} compact label={incidents[key].title} checked={selected} testID={'favourite-' + key}
          disabled={state.busy || (!selected && keys.length >= 6)}
          onPress={() => setKeys(selected ? keys.filter(k => k !== key) : [...keys, key])}>
          <T small>{incidents[key].title}</T>
        </Checkbox>;
      })}
    </Card>)}
    <Button primary disabled={state.busy} onPress={() => void state.saveFavourites(keys)}>Save shortcuts</Button>
  </Stack>;
}
