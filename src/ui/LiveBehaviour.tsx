import { useState, type ReactNode } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import type { NotebookController } from '../application/useNotebook.ts';
import { incidents, ongoing, ongoingKeys, type ObservationPeriod } from '../domain/observations.ts';
import type { Side } from '../domain/scoring.ts';
import { pointEndingLabel } from '../reports/report.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Divider, InfoButton, PlayerBadge, Row, T, useTheme } from './kit.tsx';
import { IncidentButtons, IncidentChoices, ObservationPlayers, observationColours } from './PlayerObservations.tsx';

type Live = Pick<NotebookController, 'record' | 'projection' | 'busy' | 'markIncident' | 'changeObservation'>;
type Courtside = Live & Pick<NotebookController, 'favourites' | 'openBehaviour' | 'openPanel'>;

export function ObservationButton({ state }: {
  state: Pick<Courtside, 'projection' | 'busy' | 'openBehaviour'>;
}) {
  const c = useTheme();
  const count = state.projection?.periods.filter(p => p.end === null).length ?? 0;
  const { width, fontScale } = useWindowDimensions();
  return <Button compact quiet testID="open-observations" label={count ? 'Behaviour, ' + count + ' ongoing' : 'Behaviour'}
    disabled={state.busy} onPress={() => state.openBehaviour()} style={{ paddingHorizontal: 0, flexShrink: 1 }}>
    <Row style={{ flexWrap: 'nowrap', gap: 5, backgroundColor: c.soft, borderRadius: 10, padding: 8 }}>
      {(count > 0 || width / fontScale >= 355) && <Icon name={count ? 'clock' : 'players'} color={c.accent} size={16} />}
      <T small bold style={{ color: c.accent, flexShrink: 1 }}>Behaviour</T>
      {count > 0 && <T small bold style={{ textAlign: 'center', minWidth: 20, paddingHorizontal: 4,
        borderRadius: 10, overflow: 'hidden', backgroundColor: c.accent, color: c.on }}>{count}</T>}
    </Row>
  </Button>;
}

// Periods store the number of points already saved when tracking began.
function ActiveList({ state, periods }: {
  state: Pick<Live, 'busy' | 'changeObservation' | 'record' | 'projection'>;
  periods: readonly ObservationPeriod[];
}) {
  const { record, projection, busy, changeObservation } = state;
  const c = useTheme();
  if (!record || !projection || !periods.length) return null;
  return <View testID="active-observations" style={{ gap: 6 }}>
    {periods.map(({ id, side, key, start }) => {
      const name = record.players[side].name;
      const { title, tone } = ongoing[key];
      const { ink, tint } = observationColours[tone];
      const count = projection.points.length - start;
      const duration = count === 0 ? 'Next point' : count + (count === 1 ? ' point' : ' points');
      return <Row key={id} style={{ flexWrap: 'nowrap', gap: 6, backgroundColor: tint, borderRadius: 12,
        paddingLeft: 10, paddingRight: 5, paddingVertical: 5, borderWidth: 1, borderColor: ink + '30' }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Row style={{ gap: 5 }}>
            <PlayerBadge side={side} numberOfLines={1}>{name}</PlayerBadge>
            <T small bold style={{ color: ink }}>{title}</T>
          </Row>
          <T small muted>{count ? 'Since point ' + (start + 1) + ' · ' + duration : 'Starts on point ' + (start + 1)}</T>
        </View>
        <Button compact testID={'end-' + side + '-' + key} disabled={busy} style={{ paddingHorizontal: 12, borderColor: c.line }}
          label={'End ' + title + ' · ' + name + ' · ' + duration} onPress={() => void changeObservation(side, key, false)}>End</Button>
      </Row>;
    })}
  </View>;
}

export function BehaviourCard({ state }: { state: Courtside }) {
  const { record, projection, busy, favourites, openBehaviour } = state;
  const c = useTheme();
  const last = projection?.pointEntries.at(-1);
  if (!record || !projection) return null;
  const active = projection.periods.filter(p => p.end === null);
  if (!last && !active.length) return null;
  const count = projection.points.length;
  const selected = last?.input.observations?.incidents;
  const name = record.players[0].name;
  return <Card style={{ marginTop: 5, paddingHorizontal: 11, paddingVertical: 5, gap: 6 }}>
    <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
      <View style={{ backgroundColor: c.soft, borderRadius: 9, padding: 6 }}>
        <Icon name="players" color={c.accent} />
      </View>
      <T bold style={{ flex: 1 }}>Behaviour</T>
      <Button compact quiet testID="more-observations" disabled={busy} onPress={() => openBehaviour()}>
        <Row style={{ gap: 3 }}>
          <T small bold style={{ color: c.accent }}>View all</T>
          <Icon name="chevron-right" color={c.accent} size={15} />
        </Row>
      </Button>
      <Button compact quiet icon="settings" label="Customise behaviour shortcuts" testID="behaviour-settings"
        disabled={busy} onPress={() => state.openPanel('favourites')}>{''}</Button>
    </Row>
    {last && <View style={{ gap: 6, paddingBottom: 5 }} testID="quick-observations">
      <Row style={{ flexWrap: 'nowrap', gap: 7 }}>
        <PlayerBadge side={0} numberOfLines={1} style={{ maxWidth: '40%' }}>{name}</PlayerBadge>
        <T small bold style={{ flex: 1 }}>Previous point · {count}</T>
      </Row>
      <T small muted>During the point and until point {count + 1} begins.</T>
      {favourites.length > 0 && <IncidentButtons keys={favourites} selected={selected?.[0] ?? []} busy={busy}
        prefix={'Quick · ' + name} onToggle={key => void state.markIncident(0, key)} />}
      {([0, 1] as const).map(side => {
        const extra = selected?.[side].filter(key => side === 1 || !favourites.includes(key));
        if (!extra?.length) return null;
        return <Row key={side} style={{ gap: 5 }}>
          <Icon name="check" size={15} color={c.accent} />
          <PlayerBadge side={side} numberOfLines={1} style={{ maxWidth: '40%' }}>{record.players[side].name}</PlayerBadge>
          <T small style={{ flex: 1 }}>{extra.map(key => incidents[key].title).join(' · ')}</T>
        </Row>;
      })}
    </View>}
    <Divider />
    <Button quiet compact testID="manage-ongoing" disabled={busy} onPress={() => openBehaviour('ongoing')}
      style={{ paddingHorizontal: 0 }}>
      <Row style={{ gap: 6, flexWrap: 'nowrap' }}>
        <Icon name="clock" size={17} color={c.accent} />
        <T small bold style={{ flex: 1 }}>Ongoing behaviour</T>
        <Icon name={active.length ? 'sliders' : 'plus'} size={15} color={c.accent} />
        <T small bold style={{ color: c.accent }}>{active.length ? 'Manage' : 'Start'}</T>
      </Row>
    </Button>
    <ActiveList state={state} periods={active} />
  </Card>;
}

function OngoingChoices({ state, side, help }: { state: Live; side: Side; help: boolean }) {
  const { record, projection, busy, changeObservation } = state;
  if (!record || !projection) return null;
  const active = projection.periods.filter(p => p.end === null && p.side === side);
  const available = ongoingKeys.filter(key => !active.some(p => p.key === key));
  const name = record.players[side].name;
  return <View style={{ gap: 12 }}>
    <T small muted>Track behaviour across points. New observations start on point {projection.points.length + 1} and continue until you end them.</T>
    {active.length ? <>
      <T bold small>Currently active</T>
      <ActiveList state={state} periods={active} />
    </> : <Card style={{ padding: 12 }}>
      <Row><Icon name="clock" size={17} color={observationColours.positive.ink} />
        <T small muted style={{ flex: 1 }}>No ongoing observations for {name}.</T>
      </Row>
    </Card>}
    {available.length > 0 && <>
      <T bold small>Start an observation</T>
      <Row style={{ alignItems: 'stretch', gap: 6 }}>
        {available.map(key => {
          const { title, tone } = ongoing[key];
          const { ink, tint } = observationColours[tone];
          return <Button key={key} label={'Start ' + title + ' · ' + name}
            testID={'ongoing-' + key} compact disabled={busy} onPress={() => void changeObservation(side, key, true)}
            style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: tint, borderColor: ink + '38', minHeight: 58 }}>
            <Row style={{ flexWrap: 'nowrap', gap: 5, paddingHorizontal: 4 }}>
              <Icon name="plus" size={16} color={ink} />
              <T small bold style={{ flex: 1, color: ink, lineHeight: 17 }}>{title}</T>
            </Row>
          </Button>;
        })}
      </Row>
    </>}
    {help && ongoingKeys.map(key => <T small muted key={key}><T small bold>{ongoing[key].title}. </T>{ongoing[key].definition}</T>)}
  </View>;
}

export function LiveBehaviour({ state, initial, errorBlock }: {
  state: Live & Pick<NotebookController, 'closePanel'>; initial: 'previous' | 'ongoing'; errorBlock: ReactNode;
}) {
  const { record, projection, busy, markIncident } = state;
  const last = projection?.pointEntries.at(-1);
  const [section, setSection] = useState(last ? initial : 'ongoing');
  const [side, setSide] = useState<Side>(0);
  const [help, setHelp] = useState(false);
  const c = useTheme();
  const { height, fontScale } = useWindowDimensions();
  if (!record || !projection) return null;
  const count = projection.points.length;
  const names = [record.players[0].name, record.players[1].name] as const;
  const previous = section === 'previous';
  const active = projection.periods.filter(p => p.end === null);
  const marked = last?.input.observations?.incidents;
  const players = <ObservationPlayers names={names} side={side} setSide={setSide}
    counts={names.map((_, i) => previous ? marked?.[i]?.length ?? 0 : active.filter(p => p.side === i).length)} />;
  const pinPlayers = height / fontScale >= 500;
  return <>
    <View style={{ backgroundColor: c.card, paddingHorizontal: 12, gap: 7, paddingBottom: 10,
      borderBottomWidth: 1, borderColor: c.line }}>
      <Row style={{ gap: 4, flexWrap: 'nowrap' }}>
        <Icon name="players" color={c.accent} size={20} />
        <Text accessibilityRole="header" style={{ flex: 1, color: c.ink, fontWeight: '700', fontSize: 20, letterSpacing: -0.4 }}>Behaviour</Text>
        <InfoButton label="Observation definitions" onPress={() => setHelp(!help)} />
        <Button compact quiet icon="check" disabled={busy} onPress={state.closePanel}>Done</Button>
      </Row>
      <Row style={{ gap: 5, alignItems: 'stretch', flexWrap: 'nowrap' }}>
        <Button compact toggle selected={previous} style={{ flex: 1 }} disabled={!last || busy}
          testID="behaviour-previous" onPress={() => setSection('previous')}>Previous point</Button>
        <Button compact toggle selected={!previous} style={{ flex: 1 }} disabled={busy}
          testID="behaviour-ongoing" onPress={() => setSection('ongoing')}>
          {active.length ? 'Ongoing · ' + active.length : 'Ongoing'}
        </Button>
      </Row>
      {pinPlayers && players}
    </View>
    <ScrollView key={section + side} testID="behaviour-scroll" style={{ flexShrink: 1, minHeight: 0 }}
      contentContainerStyle={{ padding: 12, gap: 9, paddingBottom: 14 }}>
      {errorBlock}
      {!pinPlayers && players}
      {previous && last ? <>
        <Card style={{ padding: 9, gap: 2, borderRadius: 12 }}>
          <T bold style={{ fontSize: 15, lineHeight: 20 }}>Point {count} · {names[last.point.winner]} won</T>
          <T small muted>{pointEndingLabel(last.point, names)}</T>
        </Card>
        <T small muted>What did {names[side]} do during point {count} or before point {count + 1}?</T>
        <IncidentChoices name={names[side]} busy={busy} help={help} selected={marked?.[side] ?? []}
          onToggle={key => void markIncident(side, key)} />
      </> : <OngoingChoices state={state} side={side} help={help} />}
      <View accessibilityLiveRegion="polite">
        <T small muted style={{ textAlign: 'center' }}>{busy ? 'Saving…' : previous ? 'Taps save immediately. Tap again to remove.' : 'Changes save immediately.'}</T>
      </View>
    </ScrollView>
  </>;
}
