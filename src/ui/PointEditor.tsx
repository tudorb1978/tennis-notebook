import { useState } from 'react';
import { View } from 'react-native';
import { expectedServer } from '../domain/history.ts';
import type { EditImpact } from '../domain/history.ts';
import { canChooseServe, decidePoint, finalHitter } from '../domain/pointDecision.ts';
import type { ShotEnding } from '../domain/pointDecision.ts';
import { clearReturn, doubleFaultObservations, emptyObservations, pointWinner, strokes } from '../domain/points.ts';
import type { PointInput, PointObservations, RecordedPoint, Stroke } from '../domain/points.ts';
import { other, pointLabels } from '../domain/scoring.ts';
import type { MatchScore, Side } from '../domain/scoring.ts';
import { endingNames, resultLabel, strokeNames } from '../reports/report.ts';
import type { MatchRecord } from '../storage/model.ts';
import { Button, Card, Choices, Heading, Notice, Row, Stack, T } from './kit.tsx';
import { ServeObservations } from './ObservationForm.tsx';
import { outcomeOrder } from './shotOutcome.ts';
import { OutcomeHelpButton } from './OutcomeGuide.tsx';

function scoreSummary(score: MatchScore) {
  if (!score.current || score.current.phase === 'match-tie-break') return resultLabel(score);
  const label = score.current.phase === 'game' ? 'Points' : 'Tie-break';
  return `${resultLabel(score)} · ${label} ${pointLabels(score).join('–')}`;
}

function pointPosition({ context }: RecordedPoint) {
  if (context.phase === 'match-tie-break') return 'the match tie-break';
  const game = context.phase === 'set-tie-break' ? 'the tie-break' : `game ${context.games[0] + context.games[1] + 1}`;
  return `${game} of set ${context.stage + 1}`;
}

function movement({ first, last, count, from, to }: EditImpact, record: MatchRecord) {
  const previous = pointPosition(from), next = pointPosition(to);
  const prefix = count > 1 ? `${count} points affected (${first}–${last}). ` : '';
  if (previous !== next) return `${prefix}Point ${first} moves from ${previous} to ${next}.`;
  if (expectedServer(from) !== expectedServer(to)) {
    return `${prefix}The expected server for point ${first} changes to ${record.players[expectedServer(to)].name}.`;
  }
  return `${prefix}Point ${first} starts at ${to.context.games.join('–')} games instead of ${from.context.games.join('–')}.`;
}

export function PointEditor({ record, input, server, busy, onSave, onOutcomeHelp }: {
  record: MatchRecord;
  input: PointInput;
  server: Side;
  busy: boolean;
  onSave: (input: PointInput, confirmed?: boolean) => EditImpact | null;
  onOutcomeHelp: () => void;
}) {
  const [type, setType] = useState(input.type);
  const [actualServer, setServer] = useState(server);
  const [winner, setWinner] = useState(pointWinner(input));
  const [ending, setEnding] = useState<ShotEnding>(input.type === 'ending' ? input.ending
    : input.type === 'double-fault' ? 'unforced-error' : 'winner');
  const [stroke, setStroke] = useState<Stroke | ''>(input.type === 'ending' ? input.stroke : '');
  const [observations, setObservations] = useState(() => {
    const saved = input.observations ?? emptyObservations();
    return input.type === 'double-fault' ? doubleFaultObservations(saved) : saved;
  });
  const [error, setError] = useState('');
  const [review, setReview] = useState<{ impact: EditImpact; input: PointInput } | null>(null);
  const players = record.players.map((player, i) => ({ value: i as Side, label: player.name }));
  const actor = finalHitter(winner, ending);
  const allowServe = canChooseServe(actor, ending, actualServer, observations);
  const service = type === 'ace' || type === 'double-fault';

  const changeType = (next: PointInput['type']) => {
    setError('');
    if (observations.returnResult === 'winner' && next === 'winner-only') {
      setObservations({ ...observations, returnResult: 'in' });
    } else if (type === 'double-fault' && next !== type && observations.secondServe === 'fault') {
      setObservations({ ...observations, secondServe: 'unknown', errorDirection: null });
    } else if (next === 'double-fault' && type !== next) {
      setObservations({ ...observations, errorDirection: null });
    }
    if (next === 'ace' || next === 'double-fault') setWinner(next === 'ace' ? actualServer : other(actualServer));
    setType(next);
  };
  // A return winner is both the return and the last shot, even when edited later.
  const changeObservations = (value: PointObservations) => {
    setError('');
    if (value.returnResult === 'winner' && (observations.returnResult !== 'winner' || value.returnStroke !== observations.returnStroke)) {
      setType('ending');
      setEnding('winner');
      setWinner(other(actualServer));
      const returnStroke = value.returnStroke === 'other' ? 'unknown' : value.returnStroke;
      setStroke(returnStroke);
      setObservations({ ...value, returnStroke, rallyLength: null, longRally: false, errorDirection: null });
    } else setObservations(value);
  };
  const save = () => {
    let next: PointInput;
    if (type === 'ending') {
      if (!stroke || (stroke === 'serve' && !allowServe)) {
        setError('Choose the stroke, or choose Not sure.');
        return;
      }
      next = { type, actor, ending, stroke, observations };
    } else if (type === 'winner-only') next = { type, winner, observations };
    else next = { type, actor: actualServer, observations };
    const decision = decidePoint({ ...next, actualServer }, actualServer);
    if ('issue' in decision) { setError(decision.issue); return; }
    try {
      setError('');
      const impact = onSave(decision.input);
      if (impact) setReview({ impact, input: decision.input });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check the score and later points before saving.');
    }
  };

  if (review) {
    const { count, before, after } = review.impact;
    return <Stack>
      <Heading>Review score change</Heading>
      {count > 0 && <Notice>{movement(review.impact, record)}</Notice>}
      {after.status === 'completed' && <Notice error>This will finish the match and lock point editing.</Notice>}
      <Card>
        <T bold>{record.players[0].name} vs {record.players[1].name}</T>
        <View style={{ gap: 3 }}>
          <T small muted>Current score</T>
          <T>{scoreSummary(before)}</T>
        </View>
        <View style={{ gap: 3 }}>
          <T small muted>New score</T>
          <T bold>{scoreSummary(after)}</T>
        </View>
      </Card>
      {count > 0 && <T>Later points keep their recorded servers. Pressure points and statistics will be recalculated.</T>}
      <Button primary disabled={busy} onPress={() => onSave(review.input, true)}>Confirm score change</Button>
      <Button disabled={busy} onPress={() => setReview(null)}>Back to edit</Button>
    </Stack>;
  }
  return <Stack>
    <View style={{ gap: 4 }}>
      <Heading>Edit point</Heading>
      <T small muted>Changing the stroke or error type keeps the awarded point.</T>
    </View>
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold>Outcome and stroke</T>
        <OutcomeHelpButton onPress={onOutcomeHelp} disabled={busy} />
      </Row>
      <Choices label="Recorded outcome" value={type} options={[
        { value: 'ending', label: 'Winner / error' }, { value: 'ace', label: 'Ace' },
        { value: 'double-fault', label: 'Double fault' }, { value: 'winner-only', label: 'Point winner only' },
      ]} onChange={changeType} disabled={busy} />
      {service ? <T bold>Point to {record.players[winner].name} · {record.players[actualServer].name} served</T>
        : <Choices<Side> label="Awarded point to" value={winner} options={players}
          onChange={side => { setError(''); setWinner(side); }} disabled={busy} />}
      {type === 'ending' && <>
        <Choices<ShotEnding> label="Ending" value={ending}
          options={outcomeOrder.map(v => ({ value: v, label: endingNames[v] }))}
          onChange={value => { setError(''); setEnding(value); }} disabled={busy} />
        <T bold>Played by {record.players[actor].name}</T>
        <Choices<Stroke | ''> label="Stroke" value={stroke === 'serve' && !allowServe ? '' : stroke}
          options={strokes.filter(v => v !== 'serve' || allowServe).map(v => ({ value: v, label: strokeNames[v] }))}
          onChange={value => {
            setError('');
            setStroke(value);
            if (observations.returnResult === 'winner') {
              setObservations(value === 'forehand' || value === 'backhand' || value === 'unknown'
                ? { ...observations, returnStroke: value } : { ...observations, returnResult: 'in' });
            }
          }} disabled={busy} />
      </>}
    </Card>
    <Card>
      <T bold>Serve and return</T>
      <Choices<Side> label="Server for this point" value={actualServer} options={players} disabled={busy} onChange={side => {
        setError('');
        setServer(side);
        if (side !== actualServer) setObservations({ ...observations, firstFaultDirection: null,
          errorDirection: type === 'double-fault' ? null : observations.errorDirection ?? null });
        if (service) setWinner(type === 'ace' ? side : other(side));
      }} />
      <ServeObservations value={observations} ownServe={actualServer === 0}
        onChange={changeObservations} />
      {type === 'double-fault' && observations.secondServe !== 'fault' &&
        <Button disabled={busy} onPress={() => { setError(''); setObservations(doubleFaultObservations(observations)); }}>Replace serve and return with two faults</Button>}
      {(observations.returnResult !== 'unknown' || observations.returnStroke !== 'unknown') &&
        <Button compact disabled={busy} onPress={() => { setError(''); setObservations(clearReturn(observations)); }}>Clear return</Button>}
    </Card>
    {error ? <Notice error>{error}</Notice> : null}
    <Button primary testID="save-point-details" disabled={busy} onPress={save}>Save changes</Button>
  </Stack>;
}
