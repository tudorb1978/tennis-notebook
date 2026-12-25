import { View, Text, useWindowDimensions } from 'react-native';
import { hasPointNotes } from '../domain/pointNotes.ts';
import type { RecordingMode } from '../storage/model.ts';
import type { ReturnError, ReturnStroke, ServeEntryStep } from '../domain/serveEntry.ts';
import type { Side } from '../domain/scoring.ts';
import { other } from '../domain/scoring.ts';
import { serveEntryStep } from '../domain/serveEntry.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import { Button, Card, Heading, PlayerBadge, playerBadgeColors, Row, Stack, T, useLayout, useTheme } from './kit.tsx';
import { modeOptions } from './forms.tsx';
import { OutcomeHelpButton } from './OutcomeGuide.tsx';
import { LastShotCard } from './LastShotCard.tsx';
import { ServeRecordingCard } from './ServeRecordingCard.tsx';
import { ServeReturnSummary } from './ServeReturnSummary.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

function PointProgress({ number, mode, step, pending, missed }: {
  number: number; mode: RecordingMode; step: ServeEntryStep; pending: boolean; missed: boolean;
}) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const detail = mode === 'detailed';
  const stages = mode === 'score' ? ['Score'] : !detail ? ['Winner', 'Shot']
    : missed ? ['Serve', 'Return', 'Error'] : ['Serve', 'Return', 'Winner', 'Shot'];
  const current = pending ? stages.length - 1 : !detail ? 0 : step === 'point-ending' ? 2
    : step === 'return-result' || step === 'return-stroke' ? 1 : 0;
  return <Row style={{ paddingHorizontal: 3, gap: 10 }}>
    <Text accessibilityLiveRegion="polite" testID="point-number" style={{ color: c.accent, fontSize: 12, lineHeight: 18, letterSpacing: 0.7, fontWeight: '700' }}>
      {`POINT ${number}`}
    </Text>
    {mode !== 'score' && (width / fontScale < 315 ?
      <T small bold style={{ color: c.accent }}>{stages[current]}</T> :
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {stages.map((name, i) => <View key={name} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
        <Text style={{ fontSize: 12, color: i === current ? c.accent : c.sub, fontWeight: i === current ? '700' : '400' }}>{name}</Text>
        <View style={{ height: 3, borderRadius: 2, width: '100%', backgroundColor: i === current ? c.accent : i < current ? '#88b3a0' : c.line }} />
      </View>)}
    </View>)}
  </Row>;
}

function MissedReturnCard({ receiver, name, busy, onHelp, onBack, onSave }: {
  receiver: Side; name: string; busy: boolean; onHelp: () => void; onBack: () => void;
  onSave: (ending: ReturnError, stroke: ReturnStroke) => void;
}) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const { backgroundColor, borderColor, ink } = playerBadgeColors(c, receiver);
  const narrow = width / fontScale < 315;
  return <Card style={{ paddingHorizontal: 12, paddingTop: 5, paddingBottom: 12, gap: 10 }}>
    <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
      <PlayerBadge side={receiver} style={{ alignSelf: 'center' }}>{`${name} missed the return`}</PlayerBadge>
      <Row style={{ gap: 2, flexWrap: 'nowrap' }}>
        <OutcomeHelpButton onPress={onHelp} disabled={busy} />
        <Button quiet compact icon="chevron-left" testID="service-back" disabled={busy} onPress={onBack}>Back</Button>
      </Row>
    </Row>
    {(['unforced-error', 'forced-error', 'unknown'] as const).map(ending => {
      const title = ending === 'unknown' ? 'Not sure which error' : endingNames[ending];
      return <View key={ending} style={[{ gap: 5 }, ending === 'unknown' && { borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }]}>
        <T small bold style={{ fontSize: 14, color: ending === 'unknown' ? c.sub : ink }}>{title}</T>
        <Row style={{ gap: 6, alignItems: 'stretch' }}>
          {(['forehand', 'backhand', 'unknown'] as const).map(stroke => {
            const unknown = stroke === 'unknown';
            return <Button key={stroke} compact disabled={busy}
              testID={`missed-${ending}-${stroke}`}
              label={`${name}, ${title}, ${unknown ? 'unknown stroke' : strokeNames[stroke]}`}
              onPress={() => onSave(ending, stroke)}
              style={{ flexGrow: 1, flexBasis: narrow ? '46%' : '30%', paddingHorizontal: 2,
                minHeight: 52, backgroundColor: unknown ? c.bg : backgroundColor, borderColor: unknown ? c.line : borderColor }}>
              <T small bold style={{ textAlign: 'center', color: unknown ? c.sub : ink }}>{unknown ? 'Unknown stroke' : strokeNames[stroke]}</T>
            </Button>;
          })}
        </Row>
      </View>;
    })}
  </Card>;
}

function PreviousPoint({ state }: { state: Pick<NotebookController, 'record' | 'projection' | 'busy' | 'openPointPanel'> }) {
  const c = useTheme();
  const { projection, record, busy, openPointPanel } = state;
  const last = projection?.pointEntries.at(-1);
  if (!record || !last) return null;
  const noted = hasPointNotes(last.point.observations);
  const { ink, backgroundColor } = playerBadgeColors(c, last.point.winner);
  const unclassifiedMiss = last.point.ending === 'unknown' && last.point.observations?.returnResult === 'error';
  const actor = unclassifiedMiss ? other(last.point.server) : last.point.actor;
  const stroke = unclassifiedMiss ? last.point.observations?.returnStroke : last.point.stroke;
  return <Card style={{ marginTop: 6, padding: 11, gap: 6, backgroundColor: '#e9efeb', borderRadius: 16 }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor, alignItems: 'center', justifyContent: 'center' }}>
        <T small bold style={{ color: ink }}>{last.point.winner === 0 ? 'W' : 'L'}</T>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T small bold>Previous point · {record.players[last.point.winner].name}</T>
        <T small muted>{unclassifiedMiss ? 'Missed return' : endingNames[last.point.ending]}{stroke ? ` · ${strokeNames[stroke]}` : ''}</T>
        {actor !== null && actor !== last.point.winner && <T small muted>By {record.players[actor].name}</T>}
      </View>
      <Button compact icon="note" label={noted ? 'Edit notes' : 'Add notes'}
        style={{ minWidth: 76, paddingHorizontal: 9 }} disabled={busy}
        onPress={() => openPointPanel('point-notes', last.id)}>{noted ? 'Edit notes' : 'Notes'}</Button>
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderColor: c.line }}>
      <Button quiet compact icon="edit" label="Edit point" style={{ flex: 1 }} disabled={busy}
        onPress={() => openPointPanel('edit-point', last.id)}>Edit point</Button>
      <View style={{ height: 17, width: 1, backgroundColor: c.line }} />
      <Button quiet compact icon="trash" label="Delete last point" style={{ flex: 1 }} disabled={busy || !projection?.canDeleteLastPoint}
        onPress={() => openPointPanel('delete-point', last.id)}>Delete</Button>
    </View>
    {!projection?.canDeleteLastPoint && <T small muted>Undo the later score correction to delete this point.</T>}
  </Card>;
}

type RecordingState = Pick<NotebookController,
  'record' | 'projection' | 'busy' | 'canRecord' | 'pointServer' | 'openPointPanel' | 'resumeMatch' |
  'selectPointDetail' | 'recordShot' | 'recordMissedReturn' | 'recordUnknownEnding' | 'setGuideOpen' | 'stepBack' | 'skipToWinner' | 'revisitService' |
  'saveDraft' | 'saveServiceEnding' | 'skipServiceDetail' | 'addLet' | 'choosePointWinner' |
  'openPanel'>;

export function RecordingPanel({ state }: { state: RecordingState }) {
  const c = useTheme();
  const layout = useLayout();
  const {
    record, projection, busy, canRecord, pointServer, resumeMatch, selectPointDetail,
    recordShot, recordUnknownEnding, setGuideOpen, stepBack, skipToWinner, revisitService, saveDraft, saveServiceEnding,
    skipServiceDetail, addLet, choosePointWinner, openPanel
  } = state;
  if (!record || !projection || !canRecord) return null;
  const score = projection.score; const paused = score.status === 'suspended';
  const obs = record.draft.observations; const pending = record.draft.pending;
  const serviceStep = serveEntryStep(record.draft);
  if (paused) return <Stack>
    <Card>
      <Heading>Match paused</Heading>
      <T muted>{record.timingStartedAt ? 'The match clock is paused. Your score and observations are saved.' : 'Your score and observations are saved.'}</T>
      <Button primary disabled={busy} onPress={() => void resumeMatch()}>Resume recording</Button>
      <Button quiet disabled={busy} onPress={() => openPanel('finish')}>Finish early</Button>
    </Card>
    <PreviousPoint state={state} />
  </Stack>;
  const detailed = record.mode === 'detailed';
  const missed = detailed && serviceStep === 'point-ending' && obs.returnResult === 'error';
  const names = [record.players[0].name, record.players[1].name] as const;
  const showServe = detailed && (serviceStep === 'return-result' || serviceStep === 'return-stroke' || serviceStep === 'point-ending');
  const serviceReference = showServe && pointServer !== undefined
    ? <ServeReturnSummary observations={obs} names={names} server={pointServer} lets={record.draft.lets}
        busy={busy} showReturn={serviceStep === 'point-ending' && !missed} onChange={revisitService} />
    : null;
  const progress = <PointProgress number={projection.points.length + 1} mode={record.mode} step={serviceStep}
    pending={!!pending} missed={missed} />;
  if (pending) {
    const winner = 'winner' in pending ? pending.winner : pending.ending === 'winner' ? pending.actor : other(pending.actor);
    return <View style={{ gap: 8 }}>
      {progress}
      <Card style={{ paddingHorizontal: 11, paddingVertical: 1, borderRadius: 14 }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <PlayerBadge side={winner}>{`${record.players[winner].name} won the point`}</PlayerBadge>
          </View>
          <Button quiet compact disabled={busy} onPress={() => void selectPointDetail(null)}>Change winner</Button>
        </Row>
      </Card>
      <LastShotCard names={names} winner={winner} busy={busy}
        onShot={(actor, ending, value) => void recordShot(actor, ending, value)}
        onMore={(actor, ending) => void selectPointDetail({ actor, ending })}
        onUnknown={() => void recordUnknownEnding(winner)}
        onHelp={() => setGuideOpen(true)}
      />
      {serviceReference}
    </View>;
  }
  const missedReturner = missed && pointServer !== undefined ? other(pointServer) : null;
  const serviceQuestion = record.mode === 'detailed' && serviceStep !== 'point-ending';
  const serviceBack = record.mode === 'detailed' ? <Button quiet compact icon="chevron-left" testID="service-back"
    disabled={busy} onPress={stepBack}>Back</Button> : null;
  return <View style={{ gap: 11 }}>
    {progress}
    {serviceQuestion && pointServer !== undefined && <ServeRecordingCard
      step={serviceStep} names={names} server={pointServer}
      observations={obs} lets={record.draft.lets} busy={busy}
      onObservations={saveDraft} onEnding={saveServiceEnding} onSkip={() => void skipServiceDetail()}
      onStepBack={stepBack} onSkipToWinner={skipToWinner}
      onLet={() => void addLet()}
    />}
    {!serviceQuestion && (missedReturner !== null ? <MissedReturnCard
      receiver={missedReturner} name={names[missedReturner]} busy={busy}
      onHelp={() => setGuideOpen(true)} onBack={stepBack} onSave={state.recordMissedReturn}
    /> : <Card style={{ padding: 14, gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ flex: 1, flexWrap: 'nowrap' }}>
          <T bold style={{ fontSize: 19, flex: 1, minWidth: 0 }}>Who won the point?</T>
        </Row>
        {serviceBack}
      </Row>
      <View style={layout.two}>
        {([0, 1] as const).map(side => {
          const name = record.players[side].name;
          const { backgroundColor, borderColor, ink } = playerBadgeColors(c, side);
          return <Button
            key={side} testID={`point-winner-${side}`} label={name} style={[layout.cell, { backgroundColor, borderColor, minHeight: record.mode === 'score' ? 108 : 78, paddingHorizontal: 6 }]} disabled={busy}
            onPress={() => void choosePointWinner(side)}
          ><T bold style={{ color: ink, fontSize: 18, textAlign: 'center' }}>{name}</T></Button>;
        })}
      </View>
    </Card>)}
    {serviceReference}
    <PreviousPoint state={state} />
    <View style={{ marginTop: 5, borderTopWidth: 1, borderColor: c.line, paddingTop: 6 }}>
      <Button quiet compact icon="sliders" testID="recording-mode" disabled={busy} onPress={() => openPanel('recording-mode')}>
        {`Recording · ${modeOptions.find(option => option.value === record.mode)?.label}`}
      </Button>
      <Button quiet compact icon="flag" disabled={busy} onPress={() => openPanel('finish')}>Finish early</Button>
    </View>
  </View>;
}
