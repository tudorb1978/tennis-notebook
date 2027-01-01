import { useWindowDimensions, View } from 'react-native';
import { activeExtras, errorTypeKeys, errorTypes, isServeError, serveFaultKeys, noExtras, questionsForPoint, rallyBands } from '../domain/pointDetails.ts';
import type { RecordingExtras } from '../domain/pointDetails.ts';
import { emptyObservations, pointWinner } from '../domain/points.ts';
import type { PointInput, PointObservations } from '../domain/points.ts';
import { rallyLengthLabels, rallyLengthOf } from '../domain/pointNotes.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import type { MatchRecord } from '../storage/model.ts';
import { Button, Card, Checkbox, Heading, PlayerBadge, Row, T, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';
import { ErrorTypeIcon } from './ErrorTypeIcon.tsx';
import { shotOutcome } from './shotOutcome.ts';

function RallyLengthIcon({ level, color }: { level: number; color: string }) {
  return <View style={{ flexDirection: 'row', gap: 3 }}>
    {rallyBands.map(({ key }, i) => <View key={key} style={{
      height: 5, width: 8, borderRadius: 2, backgroundColor: color, opacity: i <= level ? 1 : 0.18,
    }} />)}
  </View>;
}

export function PointDetailChoices({ questions, input, observations, busy, onChange, skip }: {
  input: PointInput;
  skip?: { values: RecordingExtras; toggle: (key: keyof RecordingExtras) => void };
  questions: RecordingExtras; observations: PointObservations; busy: boolean; onChange: (value: PointObservations) => void;
}) {
  const c = useTheme();
  const error = shotOutcome('unforced-error');
  const { width, fontScale } = useWindowDimensions();
  const basis = width / fontScale < 305 ? '46%' : '30%';
  const keys = isServeError(input) ? serveFaultKeys : errorTypeKeys;
  const skipChoice = (key: keyof RecordingExtras, label: string) => skip && (
    <Checkbox compact label={`Skip ${label} for the rest of this match`} testID={`skip-${key}`}
      checked={!!skip.values[key]} disabled={busy} onPress={() => skip.toggle(key)}>
      <T small muted>Don’t ask again this match</T>
    </Checkbox>
  );
  const rally = rallyLengthOf(observations);
  const older = rally === 'legacy' || rally === 'long' || rally === 'very-long';
  return <>
    {questions.errorDirection && <Card style={{ padding: 10, paddingBottom: skip ? 1 : 10, gap: 6,
      borderColor: '#efc3bd', backgroundColor: '#fffafa' }}>
      <Row><Icon name={error.icon} color={error.ink} /><T bold style={{ color: error.ink }}>Unforced error type</T></Row>
      <Row style={{ alignItems: 'stretch', gap: 6 }}>
        {keys.map(key => {
          const selected = observations.errorDirection === key;
          const neutral = key === 'unknown';
          const ink = selected ? c.on : neutral ? c.sub : error.ink;
          return <Button key={key} compact toggle selected={selected} disabled={busy} testID={`error-${key}`}
            label={errorTypes[key]} style={{ flexBasis: basis, flexGrow: 1, minWidth: 0, paddingHorizontal: 2,
              alignItems: 'center', gap: 3, backgroundColor: selected ? error.ink : neutral ? c.card : '#ffebe8',
              borderColor: selected ? error.ink : neutral ? c.line : '#f5cec8' }}
            onPress={() => onChange({ ...observations, errorDirection: selected ? null : key })}>
            <ErrorTypeIcon type={key} color={ink} />
            <T small bold style={{ color: ink, textAlign: 'center', lineHeight: 16, fontSize: width / fontScale < 380 ? 12 : 13 }}>{errorTypes[key]}</T>
          </Button>;
        })}
      </Row>
      {skipChoice('errorDirection', 'unforced error type')}
    </Card>}
    {questions.rallyLength && <Card style={{ padding: 10, paddingBottom: skip ? 1 : 10, gap: 6 }}>
      <Row><Icon name="court" color={c.accent} size={18} /><T bold>Rally length</T></Row>
      <Row style={{ alignItems: 'stretch', gap: 6 }}>
        {rallyBands.map(({ key, title, range }, i) => {
          const selected = rally === key;
          return <Button key={key} testID={`rally-${key}`} toggle selected={selected} label={rallyLengthLabels[key]}
            disabled={busy} style={{ flexBasis: basis, flexGrow: 1, minWidth: 0, paddingHorizontal: 2, paddingVertical: 6, alignItems: 'center' }}
            onPress={() => onChange({ ...observations, longRally: false, rallyLength: selected ? null : key })}>
            <View style={{ marginVertical: 4 }}><RallyLengthIcon level={i} color={selected ? c.lime : c.accent} /></View>
            <T small bold style={{ color: selected ? c.on : c.ink, textAlign: 'center' }}>{title}</T>
            <T small style={{ color: selected ? c.on : c.sub, textAlign: 'center' }}>{range} shots</T>
          </Button>;
        })}
      </Row>
      {older && <Button compact icon="close" disabled={busy}
        onPress={() => onChange({ ...observations, longRally: false, rallyLength: null })}>{rallyLengthLabels[rally]}</Button>}
      {skipChoice('rallyLength', 'rally length')}
    </Card>}
  </>;
}

export function FinishPoint({ record, input, busy, onFinish }: {
  record: MatchRecord; input: PointInput; busy: boolean; onFinish: (value: PointObservations, save: boolean, skippedExtras: RecordingExtras) => void;
}) {
  const questions = questionsForPoint(input, activeExtras(record));
  const skipped = record.draft.finishing?.skippedExtras ?? record.skippedExtras ?? noExtras;
  const observations = input.observations ?? emptyObservations();
  const winner = pointWinner(input);
  const description = input.type === 'winner-only' ? '' : [record.players[input.actor].name,
    input.type === 'ending' ? endingNames[input.ending] : endingNames[input.type],
    input.type === 'ending' ? strokeNames[input.stroke] : ''].filter(Boolean).join(' · ');
  const change = (value: PointObservations) => {
    const complete = (!questions.rallyLength || !!value.rallyLength) && (!questions.errorDirection || !!value.errorDirection);
    onFinish(value, complete, skipped);
  };
  return <View style={{ gap: 10 }}>
    <Heading>Point details</Heading>
    <View style={{ gap: 5 }}>
      <Row><PlayerBadge side={winner}>{record.players[winner].name}</PlayerBadge><T bold>won the point</T></Row>
      {!!description && <T small muted>{description}</T>}
    </View>
    <T small muted>{questions.rallyLength && questions.errorDirection
      ? 'Choose both to save, or skip what you missed.'
      : 'Choose an option to save the point, or skip if you’re unsure.'}</T>
    <PointDetailChoices input={input} questions={questions} observations={observations} busy={busy} onChange={change}
      skip={{ values: skipped, toggle: key => onFinish(observations, false, { ...skipped, [key]: !skipped[key] }) }} />
    <Button primary testID="skip-point-details" disabled={busy} onPress={() => onFinish(observations, true, skipped)}>
      {observations.rallyLength || observations.errorDirection ? 'Save with selected details' : 'Save without details'}
    </Button>
  </View>;
}
