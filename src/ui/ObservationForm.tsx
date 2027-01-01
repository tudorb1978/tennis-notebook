import { serveFaultKeys, endsOnServeOrReturn, errorTypes, ownUnforcedError } from '../domain/pointDetails.ts';
import { PointDetailChoices } from './PointDetails.tsx';
import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { emptyObservations } from '../domain/points.ts';
import type { PointInput, PointObservations } from '../domain/points.ts';
import type { Side } from '../domain/scoring.ts';
import { questionableCallSources } from '../domain/pointNotes.ts';
import { toggleIncident } from '../domain/observations.ts';
import { IncidentChoices, ObservationPlayers } from './PlayerObservations.tsx';
import { Button, Card, Choices, Content, Divider, Heading, InfoButton, playerBadgeColors, Row, Stack, T, Toggle, useLayout, useTheme } from './kit.tsx';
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

function CallToggle({ side, label, checked, onChange, disabled, style }: {
  side: Side | null;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled: boolean;
  style: StyleProp<ViewStyle>;
}) {
  const c = useTheme();
  const colors = side === null ? { backgroundColor: c.bg, borderColor: c.line, ink: c.ink } : playerBadgeColors(c, side);

  return <Button toggle selected={checked} label={label} disabled={disabled} onPress={() => onChange(!checked)}
    style={[style, { borderWidth: 2, borderColor: checked ? colors.ink : colors.borderColor,
      backgroundColor: colors.backgroundColor }]}>
    <T small bold style={{ color: colors.ink, textAlign: 'center', fontSize: 14 }}>
      {`${checked ? '✓ ' : ''}${label}`}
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

const faultOptions = serveFaultKeys.map(value => ({ value, label: errorTypes[value] }));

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
  const [side, setSide] = useState<Side>(0);
  const [help, setHelp] = useState(false);
  const [incidentsExpanded, setIncidentsExpanded] = useState(false);
  const [observations, setObservations] = useState(() => input.observations ?? emptyObservations());
  const set = <K extends keyof PointObservations>(key: K, value: PointObservations[K]) =>
    setObservations(previous => ({ ...previous, [key]: value }));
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
  const incidentTitle = 'Player observations';
  const marked = observations.incidents?.reduce((count, notes) => count + notes.length, 0) ?? 0;
  const incidentSummary = marked ? `${marked} ${marked === 1 ? 'observation' : 'observations'} marked` : 'Optional incidents for this point';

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
    <PointDetailChoices input={input} questions={{ rallyLength: !automaticRally, errorDirection: ownUnforcedError(input) }}
      observations={observations} busy={busy} onChange={setObservations} />
    <Card style={{ padding: 12, gap: 9 }}>
      <NoteSectionTitle icon="flag" title="Questionable or disputed call" />
      <View style={{ gap: 6 }}>
        <T small bold>Call made by</T>
        <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
          {([0, 1, 'official'] as const).map(maker => <CallToggle key={maker} side={maker === 'official' ? null : maker}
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
      <Pressable accessibilityRole="button" accessibilityLabel={marked ? `${incidentTitle}, ${incidentSummary}` : incidentTitle}
        accessibilityState={{ expanded: incidentsExpanded, disabled: busy }} aria-expanded={incidentsExpanded} disabled={busy}
        onPress={() => setIncidentsExpanded(expanded => !expanded)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, opacity: pressed ? 0.7 : 1 })}>
        <NoteSectionTitle icon="players" title={incidentTitle} detail={incidentSummary} />
        <View style={{ transform: [{ rotate: incidentsExpanded ? '-90deg' : '90deg' }] }}>
          <Icon name="chevron-right" color={c.sub} size={17} />
        </View>
      </Pressable>
      {incidentsExpanded && <>
        <Divider />
        <Row style={{ flexWrap: 'nowrap' }}>
          <T small muted style={{ flex: 1 }}>Choose a player, then mark any incidents.</T>
          <InfoButton label="Observation definitions" onPress={() => setHelp(!help)} />
        </Row>
        <ObservationPlayers names={names} side={side} setSide={setSide}
          counts={names.map((_, i) => observations.incidents?.[i]?.length ?? 0)} />
        <IncidentChoices name={names[side]} selected={observations.incidents?.[side] ?? []} busy={busy} help={help}
          onToggle={key => setObservations(old => toggleIncident(old, side, key))} />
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
