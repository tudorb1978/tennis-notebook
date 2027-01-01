import { adjustmentReasons } from '../domain/history.ts';
import { activeExtras, noExtras } from '../domain/pointDetails.ts';
import type { RecordingExtras } from '../domain/pointDetails.ts';
import { useRef, useState } from 'react';
import { type TextInput, View } from 'react-native';
import { isMatchDate, localDate } from '../domain/matchDates.ts';
import { describeFormat } from '../domain/formatDescription.ts';
import { matchDetailsFrom, scoreAdjustment, setupFormat } from '../application/matchCommands.ts';
import type { MatchDetails, MatchDetailsValues, SetupValues } from '../application/matchCommands.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import { presets, type PresetId, type TieBreakOptions } from '../domain/presets.ts';
import { pointLabels, standaloneTieBreak } from '../domain/scoring.ts';
import type { LifecycleAction, MatchFormat, MatchScore, Pair, ScoreCorrection, Side } from '../domain/scoring.ts';
import { matchNotesMaxLength } from '../storage/model.ts';
import type { PreMatchSetting } from '../application/navigation.ts';
import type { MatchRecord, PlayerProfile, RecordingMode, UnstartedMatchRecord } from '../storage/model.ts';
import { Button, Card, Checkbox, Choices, Divider, Field, Heading, Notice, playerBadgeColors, Row, Stack, T, useTheme } from './kit.tsx';
import { ScreenTitle, SectionTitle } from './ScreenTitle.tsx';
import { Icon } from './Icon.tsx';

export const modeOptions: { value: RecordingMode; label: string; detail: string }[] = [
  {
    value: 'score', label: 'Point winner',
    detail: 'Track the score, points won by each player and match momentum.',
  },
  {
    value: 'endings', label: 'Point winner & last shot',
    detail: 'Adds a breakdown of winners, unforced errors and forced errors by stroke.',
  },
  {
    value: 'detailed', label: 'Serve information, point winner & last shot',
    detail: 'Adds serve percentages, points won on first and second serves, and return stats by stroke.',
  },
];
const surfaces = ['Clay', 'Artificial clay', 'Grass', 'Artificial grass (astro turf)', 'Acrylic', 'Tarmac', 'Carpet', 'Other'];

function MatchContextFields({ values, update, dateRef }: { dateRef?: React.Ref<React.ComponentRef<typeof TextInput>>; values: MatchDetails; update: (details: Partial<MatchDetails>) => void }) {
  return <>
    <Field inputRef={dateRef} label="Date (YYYY-MM-DD)" value={values.date} onChange={date => update({ date })} maxLength={10} />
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

function MatchNotesField({ value, onChange, beforePlay }: { value: string; onChange: (text: string) => void; beforePlay: boolean }) {
  return <Field label="Notes about the match" value={value} onChange={onChange} multiline maxLength={matchNotesMaxLength}
    placeholder={beforePlay ? 'Warm-up, mindset, what you noticed about the opponent…' : 'Overall observations, patterns or things to work on…'} />;
}

export function MatchNotesEditor({ record, busy, onSave }: { record: MatchRecord; busy: boolean; onSave: (notes: string) => void }) {
  const [draft, setDraft] = useState(record.matchNotes ?? '');
  const beforePlay = record.firstServer === null;
  return <Stack>
    <Heading>Match notes</Heading>
    {beforePlay && <T small muted>{record.players[0].name} vs {record.players[1].name} · Not started</T>}
    <MatchNotesField value={draft} onChange={setDraft} beforePlay={beforePlay} />
    <Button primary icon="check" disabled={busy} onPress={() => onSave(draft.trim())}>Save match notes</Button>
  </Stack>;
}

const setupFormats: { id: PresetId; title: string; detail: string }[] = [
  { id: 'fast4-single', title: 'One FAST4 set', detail: 'One set to 4 games' },
  { id: 'fast4-match-tiebreak', title: 'FAST4 sets + match tie-break', detail: 'Sets to 4 games · deciding tie-break to 10' },
  { id: 'normal-single', title: 'One normal set', detail: 'One set to 6 games · advantage at deuce' },
  { id: 'normal-match-tiebreak', title: 'Normal sets + match tie-break', detail: 'Sets to 6 games · deciding tie-break to 10' },
  { id: 'normal-best-of-three', title: 'Best of 3 normal sets', detail: 'First to two sets · full deciding set' },
  { id: 'single-tiebreak', title: 'Single tie-break', detail: 'Play to 7, 10 or a custom target' },
];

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

function useFormatChoice(preset: PresetId | undefined, previous?: MatchFormat) {
  const initialTie = (previous?.id === 'single-tiebreak' && standaloneTieBreak(previous))
    || presets['single-tiebreak'].stages[0].tieBreak;
  const [target, setTarget] = useState<7 | 10 | 'other'>(() =>
    initialTie.pointsToWin === 7 || initialTie.pointsToWin === 10 ? initialTie.pointsToWin : 'other');
  const [customTarget, setCustomTarget] = useState(() => target === 'other' ? String(initialTie.pointsToWin) : '');
  const [winBy, setWinBy] = useState<1 | 2>(initialTie.winBy === 1 ? 1 : 2);
  const targetRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const standalone = preset === 'single-tiebreak';
  const customPoints = /^\d+$/.test(customTarget.trim()) ? Number(customTarget) : NaN;
  const pointsToWin = target === 'other' ? customPoints : target;
  const targetError = standalone && (!Number.isSafeInteger(pointsToWin) || pointsToWin < 1)
    ? 'Enter a whole number greater than zero for the tie-break target.' : '';
  const tieBreak: TieBreakOptions | undefined = standalone && !targetError ? { pointsToWin, winBy } : undefined;
  const format = preset ? setupFormat(preset, previous, tieBreak) : previous;
  return { preset, format, standalone, target, setTarget, customTarget, setCustomTarget, targetError, targetRef, winBy, setWinBy, tieBreak };
}

function FormatOptions({ choice, attempted, busy, onSelect }: {
  choice: ReturnType<typeof useFormatChoice>; attempted: boolean; busy: boolean; onSelect: (preset: PresetId) => void;
}) {
  const c = useTheme();
  const { standalone, target, setTarget, customTarget, setCustomTarget, targetError, targetRef, winBy, setWinBy } = choice;
  return <>
    <View style={{ gap: 7 }}>
      {setupFormats.map(({ id, title, detail }) => <SetupOption key={id} testID={id} title={title} detail={detail}
        selected={choice.preset === id} disabled={busy} onPress={() => onSelect(id)} />)}
    </View>
    {standalone && <View style={{ gap: 12 }}>
      <Choices<7 | 10 | 'other'> label="Points to win" columns={3} value={target} disabled={busy}
        options={[{ value: 7, label: '7' }, { value: 10, label: '10' }, { value: 'other', label: 'Other' }]}
        onChange={value => {
          setTarget(value);
          if (value === 'other') requestAnimationFrame(() => targetRef.current?.focus());
        }} />
      {target === 'other' && <Field inputRef={targetRef} numeric label="Custom points to win" testID="tie-break-target"
        value={customTarget} placeholder="e.g. 5" onChange={setCustomTarget} />}
      <Choices<1 | 2> label="Winning margin" columns={2} value={winBy} disabled={busy}
        options={[{ value: 2, label: 'Two points clear' }, { value: 1, label: 'Sudden death' }]} onChange={setWinBy} />
    </View>}
    {targetError ? ((attempted || customTarget.length > 0) && <Notice error>{targetError}</Notice>) : choice.format &&
      <View testID="match-format-summary" style={{ backgroundColor: c.bg, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 8 }}>
        <T small muted>{describeFormat(choice.format)}</T>
      </View>}
  </>;
}

export function MatchFormatForm({ record, busy, onSave }: {
  record: UnstartedMatchRecord; busy: boolean; onSave: (format: MatchFormat) => void;
}) {
  const [preset, setPreset] = useState(() => setupFormats.find(item => item.id === record.format.id)?.id);
  const [attempted, setAttempted] = useState(false);
  const choice = useFormatChoice(preset, record.format);
  const save = () => {
    setAttempted(true);
    if (choice.targetError) choice.targetRef.current?.focus();
    else if (choice.format) onSave(choice.format);
  };
  return <Stack>
    <Heading>Match format</Heading>
    {!preset && <T small muted>Current format · {record.format.name}</T>}
    <FormatOptions choice={choice} attempted={attempted} busy={busy} onSelect={setPreset} />
    <Button primary icon="check" disabled={busy} onPress={save}>Save format</Button>
  </Stack>;
}

function RecordingOptions({ mode, extras = noExtras, busy, onMode, onExtras }: {
  mode: RecordingMode; extras?: RecordingExtras | undefined; busy: boolean;
  onMode: (mode: RecordingMode) => void; onExtras: (extras: RecordingExtras) => void;
}) {
  const options = [
    ['errorDirection', 'Unforced error type', 'Long, wide or in the net for your player.'],
    ['rallyLength', 'Rally length', 'Estimate the number of shots.'],
  ] as const;
  return <View style={{ gap: 7 }}>
    {modeOptions.map(({ value, label, detail }) => <SetupOption key={value} testID={`recording-depth-${value}`} title={label} detail={detail}
      selected={mode === value} disabled={busy} onPress={() => onMode(value)} />)}
    {mode !== 'score' && <View style={{ gap: 4, marginTop: 6 }}>
      {mode === 'detailed' && <>
        <T small bold>During the serve</T>
        <Checkbox label="Serve fault type" testID="extra-serveFaults" checked={!!extras.serveFaults} disabled={busy}
          onPress={() => onExtras({ ...extras, serveFaults: !extras.serveFaults })}>
          <T small bold>Serve fault type</T><T small muted>Long, wide or in the net on your player’s first and second serves.</T>
        </Checkbox>
      </>}
      <T small bold>Ask after the point</T>
      {options.map(([key, title, detail]) => <Checkbox key={key} label={title} testID={`extra-${key}`}
        checked={extras[key]} disabled={busy} onPress={() => onExtras({ ...extras, [key]: !extras[key] })}>
        <T small bold>{title}</T><T small muted>{detail}</T>
      </Checkbox>)}
    </View>}
  </View>;
}

export function RecordingForm({ record, busy, onSave }: {
  record: MatchRecord; busy: boolean; onSave: (mode: RecordingMode, extras: RecordingExtras) => void;
}) {
  const [mode, setMode] = useState(record.mode);
  const [extras, setExtras] = useState(() => activeExtras(record));
  return <Stack>
    <Heading>{record.firstServer === null ? 'Recording depth' : 'Recording mode'}</Heading>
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
  const format = useFormatChoice(values.preset, event?.latest.format);
  const { targetError, tieBreak, targetRef } = format;
  const [extra, setExtra] = useState(Boolean(event));
  const [notesOpen, setNotesOpen] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const playerRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const opponentRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const dateRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const missingPlayer = !values.playerId && !values.playerName.trim();
  const missingOpponent = !values.opponent.trim();
  const invalidDate = !isMatchDate(values.date.trim());
  const message = missingPlayer ? 'Enter your player’s name.' : missingOpponent
    ? 'Enter the opponent’s name or choose Name unknown.' : invalidDate ? 'Check the date under Event.' : targetError;
  const save = () => {
    setAttempted(true);
    if (!message) { onSave(tieBreak ? { ...values, tieBreak } : values); return; }
    const field = missingPlayer ? playerRef : missingOpponent ? opponentRef : invalidDate ? dateRef : targetRef;
    if (field === dateRef) setExtra(true);
    // The date input can still be collapsed when Save is pressed.
    requestAnimationFrame(() => field.current?.focus());
  };
  const update = <K extends keyof SetupValues>(key: K, value: SetupValues[K]) => setValues(v => ({ ...v, [key]: value }));

  return <Stack>
    <ScreenTitle label="Match setup" title="New match" detail="Choose the first server when play starts." />
    {event && <Notice>Adding to {event.name}</Notice>}
    <Card>
      <SectionTitle icon="players" title="Players" />
      {players.length > 0 && <Choices compact label="Your player" value={values.playerId} options={[...players.map(p => ({ value: p.id, label: p.name })), { value: '', label: '+ New player' }]} onChange={v => update('playerId', v)} disabled={busy} />}
      {!values.playerId && <Field inputRef={playerRef} label="Your player’s name" testID="new-player-name" value={values.playerName} onChange={v => update('playerName', v)} maxLength={80} />}
      {attempted && missingPlayer && <Notice error>Enter your player’s name.</Notice>}
      <View style={{ gap: 2 }}>
        <Field inputRef={opponentRef} label="Opponent’s name" testID="opponent-name" value={values.opponent}
          onChange={v => update('opponent', v)} maxLength={80} />
        {attempted && !missingPlayer && missingOpponent && <Notice error>{message}</Notice>}
        {(missingOpponent || values.opponent === 'Opponent') && <Checkbox compact testID="unknown-opponent" label="Name unknown"
          checked={values.opponent === 'Opponent'} disabled={busy}
          onPress={() => update('opponent', missingOpponent ? 'Opponent' : '')}>
          <T small bold>Name unknown</T>
          <T small muted>Add the name later in Match details.</T>
        </Checkbox>}
      </View>
      <Button compact icon="note" disabled={busy} onPress={() => setNotesOpen(open => !open)}
        style={{ backgroundColor: c.soft, borderColor: c.soft }}>
        {notesOpen ? 'Hide match notes' : values.matchNotes?.trim() ? 'Edit match notes' : 'Add match notes'}
      </Button>
      {notesOpen && <MatchNotesField beforePlay value={values.matchNotes ?? ''} onChange={text => update('matchNotes', text)} />}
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
      {extra && <MatchContextFields dateRef={dateRef} values={values} update={details => setValues(previous => ({ ...previous, ...details }))} />}
    </Card>
    <Card>
      <SectionTitle icon="court" title="Match format" />
      <FormatOptions choice={format} attempted={attempted} busy={busy} onSelect={id => update('preset', id)} />
    </Card>
    <Card>
      <SectionTitle icon="sliders" title="Recording depth" />
      <RecordingOptions mode={values.mode} extras={values.extras} busy={busy}
        onMode={value => update('mode', value)} onExtras={value => update('extras', value)} />
    </Card>
    {attempted && message ? <T small bold style={{ color: c.error }}>{message}</T> : null}
    <Button primary icon="check" style={{ minHeight: 56 }} testID="save-match" disabled={busy} onPress={save}>{busy ? 'Saving…' : 'Save match'}</Button>
  </Stack>;
}

interface PreMatchProps {
  record: UnstartedMatchRecord;
  busy: boolean;
  onEdit: (match: UnstartedMatchRecord, setting: PreMatchSetting) => void;
}

export function PreMatchSettings({ record, busy, onEdit, dark = false }: PreMatchProps & { dark?: boolean }) {
  const c = useTheme();
  const ink = dark ? c.courtInk : c.ink;
  const muted = dark ? c.courtSub : c.sub;
  const extras = activeExtras(record);
  const prompts = record.mode === 'score' ? [] : [
    record.mode === 'detailed' && extras.serveFaults && 'Serve faults',
    extras.errorDirection && 'Unforced error type',
    extras.rallyLength && 'Rally length',
  ].filter(Boolean);
  const rows = [
    { kind: 'edit-format', icon: 'court', label: 'Match format', value: record.format.name },
    { kind: 'edit-depth', icon: 'sliders', label: 'Recording depth', value: modeOptions.find(o => o.value === record.mode)!.label },
  ] as const;
  return <View style={{ borderRadius: 14, borderWidth: 1, borderColor: dark ? c.courtLine : c.line, backgroundColor: dark ? c.court : c.card }}>
    {rows.map(({ kind, icon, label, value }, i) => {
      const detail = kind === 'edit-depth' ? prompts.join(' · ') : '';
      return <Button key={kind} quiet compact disabled={busy} testID={kind}
        label={['Edit ' + label.toLowerCase(), value, detail].filter(Boolean).join(', ')}
        onPress={() => onEdit(record, kind)}
        style={{ paddingHorizontal: 10, paddingVertical: 8, borderWidth: 0, borderTopWidth: i === 0 ? 0 : 1, borderRadius: 0, borderColor: dark ? c.courtLine : c.line }}>
        <Row style={{ flexWrap: 'nowrap', gap: 10 }}>
          <Icon name={icon} size={17} color={dark ? c.lime : c.accent} />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <T small muted style={{ color: muted, fontSize: 12, lineHeight: 16 }}>{label}</T>
            <T small bold style={{ color: ink }}>{value}</T>
            {!!detail && <T small style={{ color: muted, fontSize: 12, lineHeight: 16 }}>{detail}</T>}
          </View>
          <Icon name="edit" size={15} color={muted} />
        </Row>
      </Button>;
    })}
  </View>;
}

export function StartMatchForm({ record, busy, onStart, firstServer, onSelect, onEdit }: PreMatchProps & {
  firstServer: Side | undefined; onSelect: (server: Side) => void; onStart: (server: Side) => void;
}) {
  const c = useTheme();
  return <Stack>
    <PreMatchSettings record={record} busy={busy} onEdit={onEdit} />
    <Heading>Who serves first?</Heading>
    <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 8 }}>
      {([0, 1] as const).map(side => {
        const selected = firstServer === side;
        const player = record.players[side];
        const { backgroundColor, borderColor, ink } = playerBadgeColors(c, side);
        return <Button key={side} toggle selected={selected} disabled={busy} testID={`first-server-${side}`} label={player.name}
          style={{ flex: 1, minWidth: 0, backgroundColor, borderWidth: 2, borderColor: selected ? ink : borderColor }}
          onPress={() => onSelect(side)}>
          <View style={{ alignItems: 'center', gap: 3 }}>
            <T bold style={{ color: ink, textAlign: 'center' }}>{player.name}</T>
            <T small style={{ color: ink }}>{side === 0 ? 'Your player' : 'Opponent'}</T>
          </View>
        </Button>;
      })}
    </View>
    <Button primary icon="record" testID="start-match" disabled={busy || firstServer === undefined}
      onPress={() => { if (firstServer !== undefined) onStart(firstServer); }}>Start match</Button>
  </Stack>;
}

const pointChoices = ['0', '15', '30', '40', 'Ad'];

function scorePair(values: string[]): Pair {
  const number = (value: string) => /^\d+$/.test(value.trim()) ? Number(value) : NaN;
  return [number(values[0]!), number(values[1]!)];
}

export function CorrectionForm({ record, score, busy, onSave }: { record: MatchRecord; score: MatchScore; busy: boolean; onSave: (correction: ScoreCorrection, reason: string) => void }) {
  const current = score.current!;
  const rules = record.format.stages[current.index]!;
  const [games, setGames] = useState(current.games.map(String));
  // A games field can be briefly empty while typing. Keep the two scoring
  // systems separate so passing through 3–3 or 6–6 never loses either draft.
  const [gamePoints, setGamePoints] = useState(() => current.phase === 'game'
    ? pointLabels(score).map(v => String(pointChoices.indexOf(v))) : ['0', '0']);
  const [tiePoints, setTiePoints] = useState(() => current.phase === 'game' ? ['0', '0'] : current.points.map(String));
  const [reason, setReason] = useState<typeof adjustmentReasons[number]>(adjustmentReasons[0]);
  const [otherReason, setOtherReason] = useState('');
  const [error, setError] = useState('');
  const tie = rules.kind === 'match-tie-break' || (rules.tieBreakAt !== null && games.every(n => Number(n) === rules.tieBreakAt));
  const points = tie ? tiePoints : gamePoints;
  const advantage = rules.kind === 'set' && rules.deuce === 'advantage';
  const display = tie ? points : points.map(value => pointChoices[Number(value)]);
  const preview = rules.kind === 'match-tie-break' ? 'Match tie-break'
    : games.map(value => value.trim() || '–').join('–') + (tie ? ' · Tie-break' : ' · Points');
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
    <T small muted>Use the score on court, then confirm the next server. Stats use recorded points only.</T>
    <Card style={{ gap: 12 }}>
      {rules.kind === 'set' && <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
        {record.players.map((player, i) => <View key={i} style={{ flex: 1, minWidth: 0 }}>
          <Field label={`${player.name} games`} value={games[i]!} numeric maxLength={3}
            onChange={value => setGames(change(games, i, value))} />
        </View>)}
      </Row>}
      {tie ? <>
        <T bold>{rules.kind === 'match-tie-break' ? 'Match tie-break' : 'Set tie-break'}</T>
        <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
          {record.players.map((player, i) => <View key={i} style={{ flex: 1, minWidth: 0 }}>
            <Field label={`${player.name} points`} value={tiePoints[i]!} numeric maxLength={5}
              onChange={value => setTiePoints(change(tiePoints, i, value))} />
          </View>)}
        </Row>
      </> : record.players.map((player, i) => <View key={i} style={{ gap: 6 }}>
        <T small bold>{player.name} points</T>
        <Row style={{ gap: 6 }}>
          {pointChoices.slice(0, advantage ? 5 : 4).map((label, index) => <Button key={label}
            toggle selected={gamePoints[i] === String(index)} disabled={busy} style={{ flexGrow: 1, paddingHorizontal: 6 }}
            label={`${player.name} points · ${label}`} onPress={() => setGamePoints(change(gamePoints, i, String(index)))}>
            {label}
          </Button>)}
        </Row>
      </View>)}
    </Card>
    <Choices label="Reason" columns={2} compact disabled={busy} value={reason} onChange={setReason}
      options={adjustmentReasons.map(label => ({ value: label, label }))} />
    {reason === 'Other' && <Field label="Other reason (optional)" placeholder="What happened?"
      value={otherReason} onChange={setOtherReason} />}
    {error ? <Notice error>{error}</Notice> : null}
    <View testID="adjustment-preview" style={{ gap: 3 }}>
      <T small muted>New score · {record.players[0].name} first</T>
      <T bold>{preview} {display.map(value => value || '–').join('–')}</T>
    </View>
    <Button primary disabled={busy} testID="apply-correction" onPress={save}>Apply adjustment</Button>
  </Stack>;
}

export function FinishForm({ record, busy, onSave }: { record: MatchRecord; busy: boolean; onSave: (action: Extract<LifecycleAction, { type: 'retire' | 'abandon' }>) => void }) {
  const [choice, setChoice] = useState<Side | 'abandon' | null>(null);
  const retiring = choice === 0 || choice === 1;
  const winner = retiring ? record.players[choice === 0 ? 1 : 0].name : null;
  return <Stack>
    <Heading>Finish early</Heading>
    <T muted>Choose what happened. Once you finish, the score will be locked.</T>
    {([0, 1] as const).map(side => <Button key={side} toggle selected={choice === side}
      disabled={busy} onPress={() => setChoice(side)}>{record.players[side].name} retired</Button>)}
    <Button toggle selected={choice === 'abandon'} disabled={busy} onPress={() => setChoice('abandon')}>
      Abandoned · no winner
    </Button>
    {choice === 'abandon' && <Notice>The score will be kept without a result. Use Pause if play may resume.</Notice>}
    <Button primary testID="finish-match" disabled={busy || choice === null} onPress={() => {
      if (choice !== null) onSave(choice === 'abandon' ? { type: 'abandon' } : { type: 'retire', player: choice });
    }}>{winner ? `Finish · ${winner} wins by retirement` : choice === 'abandon' ? 'Finish without a winner' : 'Finish match'}</Button>
  </Stack>;
}
