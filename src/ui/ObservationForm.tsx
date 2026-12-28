import { directionKeys, endsOnServeOrReturn, errorDirections, ownUnforcedError } from '../domain/pointDetails.ts';
import { PointDetailChoices } from './PointDetails.tsx';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { emptyObservations } from '../domain/points.ts';
import type { PointInput, PointObservations } from '../domain/points.ts';
import type { Side } from '../domain/scoring.ts';
import { playerNoteGroups, playerNoteLabels, questionableCallSources } from '../domain/pointNotes.ts';
import type { PlayerNote } from '../domain/pointNotes.ts';
import { Button, Card, Choices, Content, Divider, Heading, playerBadgeColors, Row, Stack, T, Toggle, useLayout, useTheme } from './kit.tsx';
import { revealFocusedInput, useKeyboardReveal } from './keyboard.ts';
import { Icon } from './Icon.tsx';

function NoteSectionTitle({ icon, title, detail }: { icon: 'court' | 'flag' | 'players'; title: string; detail?: string }) {
  const c = useTheme();
  return <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 9 }}>
    <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: c.soft, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} color={c.accent} size={17} />
    </View>
    <View style={{ flex: 1 }}>
      <T bold>{title}</T>
      {detail && <T small muted>{detail}</T>}
    </View>
  </View>;
}

function PlayerObservationToggle({ side, label, checked, onChange, disabled, style, symbolOnly = false }: {
  side: Side | null;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  style: StyleProp<ViewStyle>;
  symbolOnly?: boolean;
}) {
  const c = useTheme();
  const colors = side === null ? { backgroundColor: c.bg, borderColor: c.line, ink: c.ink } : playerBadgeColors(c, side);
  const colored = !symbolOnly || checked;
  return <Button toggle selected={checked} label={label} disabled={disabled} onPress={() => onChange(!checked)}
    style={[style, { borderWidth: 2, borderColor: checked ? colors.ink : colored ? colors.borderColor : c.line,
      backgroundColor: colored ? colors.backgroundColor : c.card }]}>
    <T small bold style={{ color: colored ? colors.ink : c.sub, textAlign: 'center', fontSize: symbolOnly ? 17 : 14 }}>
      {symbolOnly ? checked ? '✓' : '+' : `${checked ? '✓ ' : ''}${label}`}
    </T>
  </Button>;
}

function PointNotesField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const c = useTheme();
  const [expanded, setExpanded] = useState(false);
  const textStyle = { fontSize: 16, lineHeight: 22, padding: 12, borderWidth: 1, includeFontPadding: false };
  return <View style={{ gap: 6 }}>
    <T small bold>Notes</T>
    <View>
      {/* Match the input's wrapping to size it without remounting or moving its caret. */}
      <Text aria-hidden importantForAccessibility="no-hide-descendants"
        style={{ ...textStyle, opacity: 0, minHeight: expanded ? 86 : 48, maxHeight: 180 }}>{value + '\u200b'}</Text>
      <TextInput accessibilityLabel="Notes" value={value} onChangeText={onChange} multiline maxLength={2000}
        placeholder="What stood out?" placeholderTextColor={c.sub}
        onFocus={() => setExpanded(true)}
        style={[StyleSheet.absoluteFill, textStyle, {
          width: '100%', height: '100%', textAlignVertical: 'top',
          backgroundColor: c.card, borderColor: c.line, color: c.ink, borderRadius: 10,
        }]} />
    </View>
  </View>;
}

const faultOptions = directionKeys.map(value => ({ value, label: errorDirections[value] }));

export function ServeObservations({ value, ownServe, onChange }: {
  value: PointObservations; ownServe: boolean; onChange: (value: PointObservations) => void;
}) {
  return <Stack>
    <Choices label="First serve" value={value.firstServe} options={[{ value: 'in', label: 'In' }, { value: 'fault', label: 'Fault' }, { value: 'unknown', label: 'Not sure' }]}
      onChange={firstServe => onChange({ ...value, firstServe, ...(firstServe !== 'fault' && {
        firstFaultDirection: null, secondServe: 'unknown', ...(value.secondServe === 'fault' && { errorDirection: null }),
      }) })} />
    {value.firstServe === 'fault' && <>
      {ownServe && <Choices compact label="First serve fault type" value={value.firstFaultDirection ?? 'unknown'} options={faultOptions}
        onChange={firstFaultDirection => onChange({ ...value, firstFaultDirection })} />}
      <Choices label="Second serve" value={value.secondServe} options={[{ value: 'in', label: 'In' }, { value: 'fault', label: 'Fault' }, { value: 'unknown', label: 'Not sure' }]}
        onChange={secondServe => onChange({ ...value, secondServe,
          ...((value.secondServe === 'fault') !== (secondServe === 'fault') && { errorDirection: null }) })} />
      {ownServe && value.secondServe === 'fault' && <Choices compact label="Second serve fault type" value={value.errorDirection ?? 'unknown'} options={faultOptions}
        onChange={errorDirection => onChange({ ...value, firstFaultDirection: value.firstFaultDirection ?? 'unknown', errorDirection })} />}
    </>}
    <Choices label="Return result" value={value.returnResult} options={[{ value: 'in', label: 'In' }, { value: 'winner', label: 'Return winner' }, { value: 'error', label: 'Missed' }, { value: 'unknown', label: 'Not sure' }]} onChange={returnResult => onChange({ ...value, returnResult })} />
    <Choices label="Return stroke" value={value.returnStroke} options={[{ value: 'forehand', label: 'Forehand' }, { value: 'backhand', label: 'Backhand' }, { value: 'unknown', label: 'Not sure' }]} onChange={returnStroke => onChange({ ...value, returnStroke })} />
  </Stack>;
}

export function PointNotesEditor({ input, names, busy, errorBlock, onSave }: {
  input: PointInput;
  names: readonly [string, string];
  busy: boolean;
  errorBlock: React.ReactNode;
  onSave: (input: PointInput) => void;
}) {
  const c = useTheme();
  const layout = useLayout();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useKeyboardReveal(scroll);
  // TODO (Phase 5B.3) Redesign access to behaviour tags from live scoring so
  // parents can log observations between points without slowing down play.
  // Test that courtside before expanding mindset analysis. An untagged point
  // may simply mean the observer didn't have time to record what happened.
  const [mindsetExpanded, setMindsetExpanded] = useState(false);
  const [observations, setObservations] = useState(() => input.observations ?? emptyObservations());
  const set = <K extends keyof PointObservations>(key: K, value: PointObservations[K]) =>
    setObservations(previous => ({ ...previous, [key]: value }));
  const setPlayerNote = (side: Side, note: PlayerNote, checked: boolean) => setObservations(previous => {
    const notes: [readonly PlayerNote[], readonly PlayerNote[]] = [...(previous.playerNotes ?? [[], []])];
    notes[side] = checked ? [...notes[side], note] : notes[side].filter(value => value !== note);
    return { ...previous, playerNotes: notes };
  });
  const legacyCalls = observations.callIncorrect === undefined ? questionableCallSources(observations) : [];
  const source = observations.callIncorrect !== undefined || observations.disputed
    ? observations.callBy : legacyCalls.length === 1 ? legacyCalls[0] : null;
  const callBy = source === 'unknown' ? null : source ?? null;
  const updateCall = (changes: Partial<Pick<PointObservations, 'callBy' | 'disputed' | 'callIncorrect'>>) =>
    setObservations(previous => ({
      ...previous, questionableCall: false, questionableCallsBy: [],
      callBy, callIncorrect: previous.callIncorrect ?? false, ...changes,
    }));
  const automaticRally = endsOnServeOrReturn(input.type, observations.returnResult);
  const playerToggleStyle = { flex: 1, minWidth: 0, paddingHorizontal: 8 };
  const gridRow = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 5 };
  const gridCell: ViewStyle = { width: '24%', minWidth: 48, paddingHorizontal: 0, paddingVertical: 6 };
  const firstNames = names.map(name => name.trim().split(/\s+/)[0]);
  const columnNames = firstNames[0] === firstNames[1] ? names : firstNames;
  const mindsetTitle = 'Mindset, effort and resilience';
  const marked = observations.playerNotes?.reduce((count, notes) => count + notes.length, 0) ?? 0;
  const mindsetSummary = marked ? `${marked} ${marked === 1 ? 'observation' : 'observations'} marked` : 'Optional player observations';

  return <>
    <ScrollView ref={scroll} testID="point-notes-scroll" style={{ flexShrink: 1, minHeight: 0 }} keyboardShouldPersistTaps="handled" contentContainerStyle={layout.dialogContent}
      onLayout={() => revealFocusedInput(scroll)}><Content><Stack>
    {errorBlock}
    <View style={{ gap: 4 }}>
      <Heading>Point notes</Heading>
      <T small muted>Choose any that apply. Tap again to clear.</T>
    </View>
    <PointNotesField value={observations.notes} onChange={notes => set('notes', notes)} />
    {automaticRally &&
      <T small muted>Rally length counted automatically as Serve &amp; return (1–2).</T>}
    <PointDetailChoices questions={{ rallyLength: !automaticRally, errorDirection: ownUnforcedError(input) }}
      observations={observations} busy={busy} onChange={setObservations} />
    <Card style={{ padding: 12, gap: 9 }}>
      <NoteSectionTitle icon="flag" title="Questionable or disputed call" />
      <View style={{ gap: 6 }}>
        <T small bold>Call made by</T>
        <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
          {([0, 1, 'official'] as const).map(maker => <PlayerObservationToggle key={maker} side={maker === 'official' ? null : maker}
            label={maker === 'official' ? 'Official' : names[maker]} style={playerToggleStyle} disabled={busy}
            checked={callBy === maker} onChange={checked => updateCall({ callBy: checked ? maker : null })} />)}
        </Row>
      </View>
      {legacyCalls.some(maker => maker !== callBy) && <T small muted>Earlier call tags are kept until you edit this section.</T>}
      <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
        <Toggle label="Call was disputed" style={playerToggleStyle} checked={observations.disputed} disabled={busy}
          onChange={disputed => updateCall({ disputed })} />
        <Toggle label="Call was incorrect" style={playerToggleStyle} checked={observations.callIncorrect ?? false} disabled={busy}
          onChange={callIncorrect => updateCall({ callIncorrect })} />
      </Row>
    </Card>
    <Card style={{ padding: 12, gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={marked ? `${mindsetTitle}, ${mindsetSummary}` : mindsetTitle}
        accessibilityState={{ expanded: mindsetExpanded, disabled: busy }} aria-expanded={mindsetExpanded} disabled={busy}
        onPress={() => setMindsetExpanded(expanded => !expanded)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
        <NoteSectionTitle icon="players" title={mindsetTitle} detail={mindsetSummary} />
        <View style={{ transform: [{ rotate: mindsetExpanded ? '-90deg' : '90deg' }] }}>
          <Icon name="chevron-right" color={c.sub} size={17} />
        </View>
      </Pressable>
      {mindsetExpanded && <>
        <Divider />
        <T small muted>Choose the player who showed each behaviour.</T>
        {playerNoteGroups.map(({ title, notes }) => <View key={title} style={{ gap: 6, marginTop: 4 }}>
          <View style={{ ...gridRow, borderRadius: 8, paddingVertical: 6, backgroundColor: title === 'Positive' ? c.soft : '#faf0e5' }}>
            <T small bold style={{ flex: 1, paddingLeft: 8 }}>{title}</T>
            {([0, 1] as const).map(side => {
              const { backgroundColor, ink } = playerBadgeColors(c, side);
              return <View key={side} style={{ width: gridCell.width, minWidth: gridCell.minWidth,
                backgroundColor, borderRadius: 6, paddingVertical: 6, paddingHorizontal: 3 }}>
                <Text numberOfLines={1} accessibilityLabel={names[side]} style={{
                  textAlign: 'center', fontSize: 11, lineHeight: 15, fontWeight: '700', color: ink,
                }}>{columnNames[side]}</Text>
              </View>;
            })}
          </View>
          {notes.map(note => <View key={note} style={{ ...gridRow, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line, paddingBottom: 6 }}>
            <T small style={{ flex: 1, paddingRight: 3 }}>{playerNoteLabels[note]}</T>
            {([0, 1] as const).map(side => {
              const checked = observations.playerNotes?.[side].includes(note) ?? false;
              return <PlayerObservationToggle key={side} side={side} symbolOnly style={gridCell} disabled={busy}
                label={`${names[side]} · ${playerNoteLabels[note]}`}
                checked={checked} onChange={value => setPlayerNote(side, note, value)}
              />;
            })}
          </View>)}
        </View>)}
      </>}
    </Card>
    </Stack></Content></ScrollView>
    <View style={layout.footer}>
      <View style={layout.footerContent}>
        <Button primary icon="check" style={{ flex: 1 }} testID="save-point-notes" disabled={busy}
          onPress={() => onSave({ ...input, observations })}>Save notes</Button>
      </View>
    </View>
  </>;
}
