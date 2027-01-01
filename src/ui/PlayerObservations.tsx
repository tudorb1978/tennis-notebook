import { useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import type { NotebookController } from '../application/useNotebook.ts';
import type { Side } from '../domain/scoring.ts';
import { defaultFavourites, incidentGroups, incidents, ongoing, ongoingKeys } from '../domain/observations.ts';
import type { Incident, ObservationPeriod } from '../domain/observations.ts';
import { Button, Card, Checkbox, Eyebrow, Field, Heading, InfoButton, PlayerBadge, Row, Stack, T, playerBadgeColors, useContentWidth, useTheme } from './kit.tsx';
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
type Live = Pick<NotebookController, 'record' | 'projection' | 'busy' | 'markIncident' | 'changeObservation'>;
type Quick = Pick<Live, 'record' | 'projection' | 'busy' | 'markIncident'> & Pick<NotebookController, 'favourites' | 'openPanel'>;

export function ObservationButton({ state }: { state: Pick<NotebookController, 'projection' | 'busy' | 'openPanel' | 'record'> }) {
  const c = useTheme();
  const active = state.projection?.periods.filter(p => p.end === null) ?? [];
  const first = active[0];
  const mixed = active.some(p => p.side !== first?.side);
  const { ink, backgroundColor } = first && !mixed ? playerBadgeColors(c, first.side) : { ink: c.accent, backgroundColor: c.soft };
  const points = state.projection?.points.length ?? 0;
  const description = active.map(p => `${state.record?.players[p.side].name} · ${ongoing[p.key].title} · ${points - p.start} points`).join(', ');
  return <Button compact testID="open-observations" label={description ? 'Observe players, ' + description : 'Observe players'}
    disabled={state.busy} onPress={() => state.openPanel('observations')}
    style={{ backgroundColor: c.bg, paddingHorizontal: 0, maxWidth: 158, flexShrink: 1, borderWidth: 0 }}>
    <Row style={{ gap: 5, flexWrap: 'nowrap', justifyContent: 'center', backgroundColor, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 8 }}>
      <Icon name={first ? 'clock' : 'players'} color={ink} size={16} />
      <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 13, color: ink, flexShrink: 1 }}>
        {first ? active.length === 1 ? `${ongoing[first.key].short} · ${points - first.start}` : `${active.length} active` : 'Observe'}
      </Text>
    </Row>
  </Button>;
}

// Keep this row below the point controls so active observations never move
// the scoring buttons or take space away from them on a small phone.
export function ActiveObservations({ state }: { state: Pick<Live, 'record' | 'projection' | 'changeObservation' | 'busy'> }) {
  const { record, projection, changeObservation, busy } = state;
  const { fontScale } = useWindowDimensions();
  const width = useContentWidth();
  const c = useTheme();
  if (!record || !projection) return null;
  const active = projection.periods.filter(p => p.end === null);
  if (!active.length) return null;
  const paired = active.length > 1 && width / fontScale >= 320;
  return <View testID="active-observations" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
    {active.map(({ id, side, key, start }) => {
      const { ink, backgroundColor } = playerBadgeColors(c, side);
      const name = record.players[side].name;
      const { title, short } = ongoing[key];
      const count = projection.points.length - start;
      const duration = count === 0 ? 'Next point' : count + (count === 1 ? ' point' : ' points');
      const compactDuration = count === 0 ? 'Next' : count + (count === 1 ? ' pt' : ' pts');
      return <View key={id} style={{ flexBasis: paired ? '47%' : '100%', flexGrow: 1, flexDirection: 'row',
        alignItems: 'center', backgroundColor, borderRadius: 12, paddingLeft: 10, gap: 4 }}>
        {!paired && <Icon name="clock" color={ink} size={18} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Row style={{ gap: 3, flexWrap: 'nowrap' }}>
            <Text numberOfLines={1} style={{ flexShrink: 1, color: ink, fontSize: 12, lineHeight: 16, fontWeight: '600' }}>{name}</Text>
            <T small style={{ color: ink, fontSize: 12, lineHeight: 16 }}>· {paired ? compactDuration : duration}</T>
          </Row>
          <T small bold style={{ color: ink, lineHeight: 17 }}>{paired ? short : title}</T>
        </View>
        <Button compact quiet testID={`end-${side}-${key}`} disabled={busy}
          label={`End ${title} · ${name} · ${duration}`} onPress={() => void changeObservation(side, key, false)}>
          <View style={{ backgroundColor: c.card, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 8 }}>
            <T bold small style={{ color: ink, lineHeight: 17 }}>End</T>
          </View>
        </Button>
      </View>;
    })}
  </View>;
}

function IncidentButtons({ keys, selected, busy, onToggle, prefix, full = false }: {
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
        style={{ flexBasis: basis, flexGrow: 1, borderRadius: 10, paddingHorizontal: 3, paddingVertical: 4,
          backgroundColor: checked ? ink : tint, borderColor: checked ? ink : ink + '38' }}>
        <View style={{ flexDirection: stacked ? 'column' : 'row', gap: stacked ? 2 : 5, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={checked ? 'check' : incidentIcons[key]} color={checked ? '#fff' : ink} size={17} />
          <T small bold style={{ flexShrink: 1, textAlign: 'center', color: checked ? '#fff' : ink, lineHeight: 17 }}>
            {full ? title : short}
          </T>
        </View>
      </Button>;
    })}
  </Row>;
}

export function QuickObservations({ state }: { state: Quick }) {
  const last = state.projection?.pointEntries.at(-1);
  if (!last || !state.record || !state.favourites.length) return null;
  const name = state.record.players[0].name;
  return <View style={{ gap: 4 }} testID="quick-observations">
    <Row style={{ gap: 6, flexWrap: 'nowrap' }}>
      <PlayerBadge side={0} numberOfLines={1} style={{ alignSelf: 'center', maxWidth: '45%' }}>{name}</PlayerBadge>
      <T small muted style={{ flex: 1 }}>· Point {state.projection?.points.length}</T>
      <Button quiet compact icon="more" testID="more-observations" label="All player observations"
        onPress={() => state.openPanel('observations')} disabled={state.busy}>More</Button>
    </Row>
    <IncidentButtons keys={state.favourites} selected={last.input.observations?.incidents?.[0] ?? []} busy={state.busy}
      prefix={'Quick · ' + name} onToggle={key => void state.markIncident(0, key)} />
  </View>;
}

export function IncidentChoices({ name, selected, busy, onToggle, help }: {
  name: string; selected: readonly Incident[]; busy: boolean; onToggle: (key: Incident) => void; help: boolean;
}) {
  return <View style={{ gap: 14 }}>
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

export function LiveObservations({ state }: { state: Live }) {
  const { record, projection, busy, markIncident, changeObservation } = state;
  const [side, setSide] = useState<Side>(0);
  const [help, setHelp] = useState(false);
  const c = useTheme();
  if (!record || !projection) return null;
  const count = projection.points.length;
  const last = projection.pointEntries.at(-1);
  const active = projection.periods.filter(p => p.end === null);
  const name = record.players[side].name;
  return <Stack>
    <Row style={{ flexWrap: 'nowrap' }}>
      <View style={{ flex: 1 }}><Heading>Player observations</Heading></View>
      <InfoButton label="Observation definitions" onPress={() => setHelp(!help)} />
    </Row>
    <ObservationPlayers names={[record.players[0].name, record.players[1].name]} side={side} setSide={setSide}
      counts={[0, 1].map(s => active.filter(p => p.side === s).length)} />
    <Card style={{ gap: 8 }}>
      <T bold>Ongoing</T>
      <T small muted>New observations start on point {count + 1}. Tap again to end. Changes save immediately.</T>
      <Row style={{ alignItems: 'stretch', gap: 6 }}>
        {ongoingKeys.map(key => {
          const current = active.find(p => p.key === key && p.side === side);
          const { title, tone } = ongoing[key];
          const { ink, tint } = observationColours[tone];
          const length = current && count - current.start;
          return <Button key={key} label={`${current ? 'End' : 'Start'} ${title} · ${name}`}
            testID={'ongoing-' + key} compact disabled={busy} toggle selected={!!current}
            style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: current ? ink : tint,
              borderColor: current ? ink : ink + '38', minHeight: 58 }}
            onPress={() => void changeObservation(side, key, !current)}>
            <T small bold style={{ textAlign: 'center', color: current ? c.on : ink, lineHeight: 17 }}>{title}</T>
            {current && <T small style={{ textAlign: 'center', color: c.on }}>End · {length} {length === 1 ? 'point' : 'points'}</T>}
          </Button>;
        })}
      </Row>
      {help && ongoingKeys.map(key => <T small muted key={key}><T small bold>{ongoing[key].title}. </T>{ongoing[key].definition}</T>)}
    </Card>
    {last && <Card>
      <T bold>Previous point · {count}</T>
      <T small muted>Tap to mark or remove an incident for {name}.</T>
      <IncidentChoices name={name} busy={busy} help={help} selected={last.input.observations?.incidents?.[side] ?? []}
        onToggle={key => void markIncident(side, key)} />
    </Card>}
  </Stack>;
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
    <T muted>Choose up to six shortcuts for your player on the previous point card. Clear all to hide the shortcuts.</T>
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
