import { View } from 'react-native';
import { directionKeys, errorDirections, questionsForPoint, rallyBands } from '../domain/pointDetails.ts';
import type { RecordingExtras } from '../domain/pointDetails.ts';
import { emptyObservations, pointWinner } from '../domain/points.ts';
import type { PointInput, PointObservations } from '../domain/points.ts';
import { rallyLengthLabels, rallyLengthOf } from '../domain/pointNotes.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import type { MatchRecord } from '../storage/model.ts';
import { Button, Card, Heading, PlayerBadge, Row, Stack, T, useTheme } from './kit.tsx';
import { Icon } from './Icon.tsx';

export function PointDetailChoices({ questions, observations, busy, onChange }: {
  questions: RecordingExtras; observations: PointObservations; busy: boolean; onChange: (value: PointObservations) => void;
}) {
  const c = useTheme();
  const rally = rallyLengthOf(observations);
  const older = rally === 'legacy' || rally === 'long' || rally === 'very-long';
  return <>
    {questions.rallyLength && <Card style={{ padding: 12, gap: 9 }}>
      <Row><Icon name="court" color={c.accent} size={18} /><T bold>Rally length</T></Row>
      <Row style={{ alignItems: 'stretch', gap: 6 }}>
        {rallyBands.map(({ key, title, range }) => {
          const selected = rally === key;
          return <Button key={key} testID={`rally-${key}`} toggle selected={selected} label={rallyLengthLabels[key]}
            disabled={busy} style={{ flexBasis: '30%', flexGrow: 1, minWidth: 0, paddingHorizontal: 3, paddingVertical: 8, alignItems: 'center' }}
            onPress={() => onChange({ ...observations, longRally: false, rallyLength: selected ? null : key })}>
            <T small bold style={{ color: selected ? c.on : c.ink, textAlign: 'center' }}>{title}</T>
            <T small style={{ color: selected ? c.on : c.sub }}>{range} shots</T>
          </Button>;
        })}
      </Row>
      {older && <Button compact icon="close" disabled={busy}
        onPress={() => onChange({ ...observations, longRally: false, rallyLength: null })}>{rallyLengthLabels[rally]}</Button>}
    </Card>}
    {questions.errorDirection && <Card style={{ padding: 12, gap: 9 }}>
      <Row><Icon name="flag" color={c.accent} size={18} /><T bold>Unforced error type</T></Row>
      <Row style={{ flexWrap: 'nowrap', alignItems: 'stretch', gap: 6 }}>
        {directionKeys.map(key => {
          const selected = observations.errorDirection === key;
          return <Button key={key} toggle selected={selected} disabled={busy} testID={`error-${key}`}
            style={{ flex: 1, minWidth: 0, paddingHorizontal: 3 }}
            onPress={() => onChange({ ...observations, errorDirection: selected ? null : key })}>{errorDirections[key]}</Button>;
        })}
      </Row>
    </Card>}
  </>;
}

export function FinishPoint({ record, input, busy, onFinish }: {
  record: MatchRecord; input: PointInput; busy: boolean; onFinish: (value: PointObservations, save: boolean) => void;
}) {
  const questions = questionsForPoint(input, record.extras);
  const observations = input.observations ?? emptyObservations();
  const winner = pointWinner(input);
  const description = input.type === 'winner-only' ? '' : [record.players[input.actor].name,
    input.type === 'ending' ? endingNames[input.ending] : endingNames[input.type],
    input.type === 'ending' ? strokeNames[input.stroke] : ''].filter(Boolean).join(' · ');
  const change = (value: PointObservations) => {
    const complete = (!questions.rallyLength || !!value.rallyLength) && (!questions.errorDirection || !!value.errorDirection);
    onFinish(value, complete);
  };
  return <Stack>
    <Heading>Point details</Heading>
    <View style={{ gap: 5 }}>
      <Row><PlayerBadge side={winner}>{record.players[winner].name}</PlayerBadge><T bold>won the point</T></Row>
      {!!description && <T small muted>{description}</T>}
    </View>
    <T small muted>{questions.rallyLength && questions.errorDirection
      ? 'Choose both to save the point, or skip what you missed.'
      : 'Choose an option to save the point, or skip if you’re unsure.'}</T>
    <PointDetailChoices questions={questions} observations={observations} busy={busy} onChange={change} />
    <Button primary testID="skip-point-details" disabled={busy} onPress={() => onFinish(observations, true)}>
      {observations.rallyLength || observations.errorDirection ? 'Save with selected details' : 'Save without details'}
    </Button>
  </Stack>;
}
