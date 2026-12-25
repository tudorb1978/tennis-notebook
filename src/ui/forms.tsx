import { noExtras } from '../domain/pointDetails.ts';
import type { RecordingExtras } from '../domain/pointDetails.ts';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { isMatchDate, localDate } from '../domain/matchDates.ts';
import { describeFormat } from '../domain/formatDescription.ts';
import { matchDetailsFrom, scoreAdjustment, setupFormat } from '../application/matchCommands.ts';
import type { MatchDetails, MatchDetailsValues, SetupValues } from '../application/matchCommands.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import type { PresetId } from '../domain/presets.ts';
import { pointLabels } from '../domain/scoring.ts';
import type { MatchScore, Pair, ScoreCorrection, Side } from '../domain/scoring.ts';
import { matchNotesMaxLength } from '../storage/model.ts';
import type { MatchRecord, PlayerProfile, RecordingMode } from '../storage/model.ts';
import { Button, Card, Choices, Divider, Field, Heading, Notice, playerBadgeColors, Row, Stack, T, useTheme } from './kit.tsx';
import { ScreenTitle, SectionTitle } from './ScreenTitle.tsx';
import { Icon } from './Icon.tsx';

export const modeOptions: { value: RecordingMode; label: string }[] = [{ value: 'score', label: 'Score' }, { value: 'endings', label: 'Score & last shot' }, { value: 'detailed', label: 'Score, serve & last shot' }];
const surfaces = ['Clay', 'Artificial clay', 'Grass', 'Artificial grass (astro turf)', 'Acrylic', 'Tarmac', 'Carpet', 'Other'];

function MatchContextFields({ values, update }: { values: MatchDetails; update: (details: Partial<MatchDetails>) => void }) {
  return <>
    <Field label="Date (YYYY-MM-DD)" value={values.date} onChange={date => update({ date })} maxLength={10} />
    {!isMatchDate(values.date.trim()) && <Notice error>Enter a valid date in YYYY-MM-DD format.</Notice>}
    <Field label="Round" value={values.round} onChange={round => update({ round })} />
    <Field label="Venue" value={values.venue} onChange={venue => update({ venue })} />
    <Choices label="Surface" value={values.surface} options={surfaces.map(v => ({ value: v, label: v }))} onChange={v => update({ surface: values.surface === v ? '' : v })} />
    <View style={{ gap: 7 }}>
      <T small bold>Court setting</T>
      <Row>{(['Indoor', 'Outdoor'] as const).map(setting => <Button
        key={setting} toggle selected={values.courtSetting === setting}
        onPress={() => update({ courtSetting: values.courtSetting === setting ? '' : setting })}
      >{setting}</Button>)}</Row>
    </View>
    <Field label="Conditions" value={values.conditions} onChange={conditions => update({ conditions })} placeholder="Wind, sun, temperature…" />
  </>;
}

export function MatchDetailsForm({ record, busy, onSave, onDelete }: { record: MatchRecord; busy: boolean; onSave: (details: MatchDetailsValues) => void; onDelete: () => void }) {
  const c = useTheme();
  const [values, setValues] = useState(() => matchDetailsFrom(record));
  const [opponent, setOpponent] = useState(record.players[1].name);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const update = (details: Partial<MatchDetails>) => setValues(previous => ({ ...previous, ...details }));
  const save = () => {
    const name = opponent.trim();
    if (!name || name.length > 80) { setError('Enter an opponent’s name of up to 80 characters.'); return; }
    if (!isMatchDate(values.date.trim())) return;
    setError('');
    onSave({ ...matchDetailsFrom(values), opponent: name });
  };
  if (confirmDelete) return <Stack>
    <Heading>Delete this match?</Heading>
    <T bold>{record.players[0].name} vs {record.players[1].name}</T>
    <T small muted>{[record.date, record.group].filter(Boolean).join(' · ')}</T>
    <Notice error>This permanently deletes this match and all its recorded points, notes, and statistics from this device. This cannot be undone.</Notice>
    <Button disabled={busy} onPress={() => setConfirmDelete(false)}>Keep match</Button>
    <Button destructive disabled={busy} onPress={onDelete}>Delete permanently</Button>
  </Stack>;
  return <Stack>
    <Heading>Match details</Heading>
    <View style={{ gap: 3 }}>
      <T small muted>Your player</T>
      <T bold>{record.players[0].name}</T>
    </View>
    <Field label="Opponent’s name" testID="edit-opponent-name" value={opponent} onChange={value => { setOpponent(value); setError(''); }} maxLength={80} />
    {error ? <Notice error>{error}</Notice> : null}
    <Field label="Tournament or group" value={values.group} onChange={group => update({ group })} placeholder="Optional" />
    <MatchContextFields values={values} update={update} />
    <Button primary disabled={busy} onPress={save}>Save match details</Button>
    <Divider />
    <Button quiet label="Delete match" disabled={busy} onPress={() => setConfirmDelete(true)}>
      <T small bold style={{ color: c.error, textAlign: 'center' }}>Delete match</T>
    </Button>
  </Stack>;
}

export function MatchNotesEditor({ notes, busy, onSave }: { notes: string; busy: boolean; onSave: (notes: string) => void }) {
  const [draft, setDraft] = useState(notes);
  return <Stack>
    <Heading>Match notes</Heading>
    <Field label="Notes about the match" value={draft} onChange={setDraft} multiline maxLength={matchNotesMaxLength}
      placeholder="Overall observations, patterns or things to work on…" />
    <Button primary icon="check" disabled={busy} onPress={() => onSave(draft.trim())}>Save match notes</Button>
  </Stack>;
}

const setupFormats: { id: PresetId; title: string; detail: string }[] = [
  { id: 'fast4-single', title: 'One FAST4 set', detail: 'One set to 4 games' },
  { id: 'fast4-match-tiebreak', title: 'FAST4 sets + match tie-break', detail: 'Sets to 4 games · deciding tie-break to 10' },
  { id: 'normal-match-tiebreak', title: 'Normal sets + match tie-break', detail: 'Sets to 6 games · deciding tie-break to 10' },
  { id: 'normal-best-of-three', title: 'Best of 3 normal sets', detail: 'First to two sets · full deciding set' },
];

const modeDetails: Record<RecordingMode, string> = {
  score: 'Record who won each point.',
  endings: 'Record the winning shot or error on each point.',
  detailed: 'Record serves, returns and how each point ended.',
};

function SetupOption({ testID, title, detail, selected, disabled, onPress }: {
  testID: string; title: string; detail: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const c = useTheme();
  return <Button testID={testID} label={title} selected={selected} toggle disabled={disabled} onPress={onPress}
    style={{ backgroundColor: selected ? c.soft : c.card, borderColor: selected ? c.accent : c.line, paddingVertical: 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ width: 21, height: 21, borderRadius: 11, borderWidth: 1, borderColor: selected ? c.accent : '#afc1b7',
        backgroundColor: selected ? c.accent : c.card, alignItems: 'center', justifyContent: 'center' }}>
        {selected && <Icon name="check" color={c.on} size={15} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T bold style={{ fontSize: 14, lineHeight: 19 }}>{title}</T>
        <T small muted>{detail}</T>
      </View>
    </View>
  </Button>;
}

function RecordingOptions({ mode, extras = noExtras, busy, onMode, onExtras }: {
  mode: RecordingMode; extras?: RecordingExtras | undefined; busy: boolean;
  onMode: (mode: RecordingMode) => void; onExtras: (extras: RecordingExtras) => void;
}) {
  const c = useTheme();
  const options = [
    ['rallyLength', 'Rally length', 'Estimate the number of shots.'],
    ['errorDirection', 'Unforced error type', 'Long, wide or in the net for your player.'],
  ] as const;
  return <View style={{ gap: 7 }}>
    {modeOptions.map(({ value, label }) => <SetupOption key={value} testID={`recording-depth-${value}`} title={label} detail={modeDetails[value]}
      selected={mode === value} disabled={busy} onPress={() => onMode(value)} />)}
    {mode !== 'score' && <View style={{ gap: 4, marginTop: 6 }}>
      <T small bold>Ask after the point</T>
      {options.map(([key, title, detail]) => <Pressable key={key} accessibilityRole="checkbox" accessibilityLabel={title}
        accessibilityState={{ checked: extras[key], disabled: busy }} disabled={busy} testID={`extra-${key}`}
        onPress={() => onExtras({ ...extras, [key]: !extras[key] })}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 10, gap: 12, borderRadius: 10,
          backgroundColor: pressed || extras[key] ? c.soft : c.card })}>
        <View style={{ height: 22, width: 22, borderRadius: 6, backgroundColor: extras[key] ? c.accent : c.card,
          borderColor: extras[key] ? c.accent : c.sub, borderWidth: 1, alignItems: 'center', justifyContent: 'center' }}>
          {extras[key] && <Icon name="check" size={16} color={c.on} />}
        </View>
        <View style={{ flex: 1, paddingVertical: 5 }}>
          <T small bold>{title}</T><T small muted>{detail}</T>
        </View>
      </Pressable>)}
    </View>}
  </View>;
}

export function RecordingForm({ record, busy, onSave }: {
  record: MatchRecord; busy: boolean; onSave: (mode: RecordingMode, extras: RecordingExtras) => void;
}) {
  const [mode, setMode] = useState(record.mode);
  const [extras, setExtras] = useState(record.extras ?? noExtras);
  return <Stack>
    <Heading>Recording mode</Heading>
    <RecordingOptions mode={mode} extras={extras} busy={busy} onMode={setMode} onExtras={setExtras} />
    <Button primary testID="save-recording" disabled={busy} onPress={() => onSave(mode, extras)}>Save settings</Button>
  </Stack>;
}

export function SetupForm({ players, event, preferredPlayerId, busy, onSave }: {
  players: PlayerProfile[];
  event: MatchGroup | null;
  preferredPlayerId: string | null;
  busy: boolean;
  onSave: (values: SetupValues) => void;
}) {
  const c = useTheme();
  const [values, setValues] = useState<SetupValues>(() => ({
    playerId: preferredPlayerId ?? event?.latest.players[0].id ?? players[0]?.id ?? '',
    playerName: '', opponent: '',
    preset: setupFormats.find(format => format.id === event?.latest.format.id)?.id ?? 'fast4-single',
    mode: event?.latest.mode ?? 'endings', extras: event?.latest.extras ?? noExtras,
    date: localDate(), group: event?.name ?? '', round: '', venue: event?.latest.venue ?? '',
    surface: event?.latest.surface ?? '', courtSetting: event?.latest.courtSetting ?? '', conditions: event?.latest.conditions ?? '',
  }));
  const [extra, setExtra] = useState(Boolean(event));
  const [attempted, setAttempted] = useState(false);
  const missingName = (!values.playerId && !values.playerName.trim()) || !values.opponent.trim();
  const save = () => {
    setAttempted(true);
    if (!isMatchDate(values.date.trim())) { setExtra(true); return; }
    if (!missingName) onSave(values);
  };
  const update = <K extends keyof SetupValues>(key: K, value: SetupValues[K]) => setValues(v => ({ ...v, [key]: value }));

  return <Stack>
    <ScreenTitle label="Match setup" title="New match" detail="Choose the first server when play starts." />
    {event && <Notice>Adding to {event.name}</Notice>}
    <Card>
      <SectionTitle icon="players" title="Players" />
      {players.length > 0 && <Choices compact label="Your player" value={values.playerId} options={[...players.map(p => ({ value: p.id, label: p.name })), { value: '', label: '+ New player' }]} onChange={v => update('playerId', v)} disabled={busy} />}
      {!values.playerId && <Field label="Your player’s name" testID="new-player-name" value={values.playerName} onChange={v => update('playerName', v)} maxLength={80} />}
      <Field label="Opponent’s name" testID="opponent-name" value={values.opponent} onChange={v => update('opponent', v)} maxLength={80} />
      {attempted && missingName && <Notice error>Enter a name for each player.</Notice>}
    </Card>
    <Card style={{ gap: 10 }}>
      <SectionTitle icon="calendar" title="Event" />
      {!event && <Field label="Tournament or group" value={values.group} onChange={v => update('group', v)} placeholder="Optional" />}
      <Button quiet label={extra ? 'Hide event and conditions' : 'Date, event and conditions'} onPress={() => setExtra(v => !v)} disabled={busy}
        style={{ paddingHorizontal: 0 }}>
        <Row style={{ flexWrap: 'nowrap' }}>
          <T small bold style={{ color: c.accent }}>{values.date}</T>
          <T small muted style={{ flex: 1 }}>{extra ? 'Hide event and conditions' : 'Date, event and conditions'}</T>
          <View style={{ transform: [{ rotate: extra ? '-90deg' : '90deg' }] }}>
            <Icon name="chevron-right" color={c.sub} size={16} />
          </View>
        </Row>
      </Button>
      {extra && <MatchContextFields values={values} update={details => setValues(previous => ({ ...previous, ...details }))} />}
    </Card>
    <Card>
      <SectionTitle icon="court" title="Match format" />
      <View style={{ gap: 7 }}>
        {setupFormats.map(({ id, title, detail }) => <SetupOption key={id} testID={id} title={title} detail={detail}
          selected={values.preset === id} disabled={busy} onPress={() => update('preset', id)} />)}
      </View>
      <View testID="match-format-summary" style={{ backgroundColor: c.bg, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 8 }}>
        <T small muted>{describeFormat(setupFormat(values.preset, event))}</T>
      </View>
    </Card>
    <Card>
      <SectionTitle icon="sliders" title="Recording depth" />
      <RecordingOptions mode={values.mode} extras={values.extras} busy={busy}
        onMode={value => update('mode', value)} onExtras={value => update('extras', value)} />
    </Card>
    <Button primary icon="check" style={{ minHeight: 56 }} testID="save-match" disabled={busy} onPress={save}>{busy ? 'Saving…' : 'Save match'}</Button>
  </Stack>;
}

export function StartMatchForm({ record, busy, onStart }: { record: MatchRecord; busy: boolean; onStart: (firstServer: Side) => void }) {
  const [firstServer, setFirstServer] = useState<Side | null>(null);
  const c = useTheme();
  return <Stack>
    <Heading>Who serves first?</Heading>
    <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 8 }}>
      {([0, 1] as const).map(side => {
        const selected = firstServer === side;
        const player = record.players[side];
        const { backgroundColor, borderColor, ink } = playerBadgeColors(c, side);
        return <Button key={side} toggle selected={selected} disabled={busy} testID={`first-server-${side}`} label={player.name}
          style={{ flex: 1, minWidth: 0, backgroundColor, borderWidth: 2, borderColor: selected ? ink : borderColor }}
          onPress={() => setFirstServer(side)}>
          <View style={{ alignItems: 'center', gap: 3 }}>
            <T bold style={{ color: ink, textAlign: 'center' }}>{player.name}</T>
            <T small style={{ color: ink }}>{side === 0 ? 'Your player' : 'Opponent'}</T>
          </View>
        </Button>;
      })}
    </View>
    <Button primary icon="record" testID="start-match" disabled={busy || firstServer === null}
      onPress={() => { if (firstServer !== null) onStart(firstServer); }}>Start match</Button>
  </Stack>;
}

const pointChoices = ['0', '15', '30', '40', 'Ad'];
const adjustmentReasons = ['Different score on court', 'Dispute / referee decision', 'I made a mistake', 'Other'] as const;

function scorePair(values: string[]): Pair {
  const number = (value: string) => /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  return [number(values[0]!), number(values[1]!)];
}

function PlayerScoreInput({ name, games, points, tieBreak, onGames, onPoints }: {
  name: string; games: string | null; points: string; tieBreak: boolean;
  onGames: (value: string) => void; onPoints: (value: string) => void;
}) {
  return <Card>
    <T bold>{name}</T>
    {games !== null && <Field label={`${name} games`} value={games} numeric maxLength={3} onChange={onGames} />}
    {tieBreak
      ? <Field label={`${name} points`} value={points} numeric maxLength={5} onChange={onPoints} />
      : <Choices label="Points" value={points} onChange={onPoints}
        options={pointChoices.map((label, i) => ({ value: String(i), label }))} />}
  </Card>;
}

export function CorrectionForm({ record, score, busy, onSave }: { record: MatchRecord; score: MatchScore; busy: boolean; onSave: (correction: ScoreCorrection, reason: string) => void }) {
  const current = score.current!;
  const rules = record.format.stages[current.index]!;
  const [games, setGames] = useState(current.games.map(String));
  const [points, setPoints] = useState(current.phase === 'game'
    ? pointLabels(score).map(v => String(pointChoices.indexOf(v))) : current.points.map(String));
  const [reason, setReason] = useState<typeof adjustmentReasons[number]>(adjustmentReasons[0]);
  const [otherReason, setOtherReason] = useState('');
  const [error, setError] = useState('');
  const tie = rules.kind === 'match-tie-break' || (rules.tieBreakAt !== null && games.every(n => Number(n) === rules.tieBreakAt));
  const change = (values: string[], index: number, value: string) => {
    setError('');
    return values.map((v, i) => i === index ? value : v);
  };
  const save = () => {
    let correction: ScoreCorrection;
    try { correction = scoreAdjustment(score, { games: scorePair(games), points: scorePair(points) }); }
    catch (e) { setError(e instanceof Error ? e.message : 'Check both scores.'); return; }
    setError('');
    onSave(correction, reason === 'Other' ? otherReason.trim() || reason : reason);
  };
  return <Stack>
    <Heading>Adjust score</Heading>
    <T muted>Enter the score being used on court. You’ll confirm the next server after applying the adjustment. Only recorded points count towards statistics.</T>
    {record.players.map((player, i) => <PlayerScoreInput key={i} name={player.name}
      games={rules.kind === 'set' ? games[i]! : null} points={points[i]!} tieBreak={tie}
      onGames={value => { setGames(change(games, i, value)); setPoints(['0', '0']); }}
      onPoints={value => setPoints(change(points, i, value))}
    />)}
    <Choices label="Reason" columns={2} compact disabled={busy} value={reason} onChange={setReason}
      options={adjustmentReasons.map(label => ({ value: label, label }))} />
    {reason === 'Other' && <Field label="Other reason (optional)" placeholder="What happened?"
      value={otherReason} onChange={setOtherReason} />}
    {error ? <Notice error>{error}</Notice> : null}
    <Button primary disabled={busy} testID="apply-correction" onPress={save}>Apply adjustment</Button>
  </Stack>;
}

export function FinishForm({ record, busy, onSave }: { record: MatchRecord; busy: boolean; onSave: (kind: 'retire' | 'abandon', player: Side) => void }) {
  const [kind, setKind] = useState<'retire' | 'abandon'>('retire'); const [player, setPlayer] = useState<Side>(0);
  return <Stack><Heading>Finish early</Heading><Choices label="Reason" value={kind} options={[{ value: 'retire', label: 'Player retirement' }, { value: 'abandon', label: 'Abandoned' }]} onChange={setKind} />{kind === 'retire' ? <Choices<Side> label="Retiring player" value={player} options={record.players.map((p, i) => ({ value: i as Side, label: p.name }))} onChange={setPlayer} /> : <Notice>The score will be kept without assigning a winner. Use Pause for a match that may resume.</Notice>}<Button primary disabled={busy} onPress={() => onSave(kind, player)}>Finish match</Button></Stack>;
}
