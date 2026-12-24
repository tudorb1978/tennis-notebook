import { View } from 'react-native';
import { hasPointNotes } from '../domain/pointNotes.ts';
import { other } from '../domain/scoring.ts';
import { serveEntryStep } from '../domain/serveEntry.ts';
import { endingNames, strokeNames } from '../reports/report.ts';
import { Button, Card, Heading, PlayerBadge, playerBadgeColors, Row, Stack, T, useLayout, useTheme } from './kit.tsx';
import { modeOptions } from './forms.tsx';
import { OutcomeHelpButton } from './OutcomeGuide.tsx';
import { LastShotCard } from './LastShotCard.tsx';
import { ServeRecordingCard } from './ServeRecordingCard.tsx';
import { ServeReturnSummary } from './ServeReturnSummary.tsx';
import { Icon } from './Icon.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

function sectionDivider(line: string) { return { marginTop: 8, borderTopWidth: 2, borderTopColor: line, paddingTop: 14 }; }

function PreviousPoint({ state }: { state: Pick<NotebookController, 'record' | 'projection' | 'busy' | 'openPointPanel'> }) {
  const c = useTheme();
  const { projection, record, busy, openPointPanel } = state;
  const last = projection?.pointEntries.at(-1);
  if (!record || !last) return null;
  return <View style={sectionDivider(c.line)}>
    <Card style={{ backgroundColor: c.soft, padding: 12, gap: 8 }}>
      <Row style={{ columnGap: 12, rowGap: 9 }}>
        <View style={{ flexGrow: 1, flexBasis: 144, minWidth: 0 }}>
          <T small bold>Previous point · {record.players[last.point.winner].name}</T>
          <T small muted>{endingNames[last.point.ending]}{last.point.stroke ? ` · ${strokeNames[last.point.stroke]}` : ''}</T>
        </View>
        <Row style={{ flexShrink: 0, marginLeft: 'auto', gap: 12, flexWrap: 'nowrap' }}>
          <Button compact icon="note" label={hasPointNotes(last.point.observations) ? 'Edit notes' : 'Add notes'}
            style={{ minWidth: 76, paddingHorizontal: 10 }} disabled={busy}
            onPress={() => openPointPanel('point-notes', last.id)}>Notes</Button>
          <View style={{ flexDirection: 'row', alignItems: 'center', borderLeftWidth: 1, borderColor: c.line, paddingLeft: 8 }}>
            <Button quiet compact label="Edit point" style={{ width: 48, paddingHorizontal: 0, alignItems: 'center' }} disabled={busy}
              onPress={() => openPointPanel('edit-point', last.id)}><Icon name="edit" color={c.sub} size={17} /></Button>
            <Button quiet compact label="Delete last point" style={{ width: 48, paddingHorizontal: 0, alignItems: 'center' }} disabled={busy || !projection?.canDeleteLastPoint}
              onPress={() => openPointPanel('delete-point', last.id)}>
              <Icon name="trash" color={c.sub} size={17} />
            </Button>
          </View>
        </Row>
      </Row>
      {!projection?.canDeleteLastPoint && <T small muted>Undo the later score correction to delete this point.</T>}
    </Card>
  </View>;
}

type RecordingState = Pick<NotebookController,
  'record' | 'projection' | 'busy' | 'canRecord' | 'pointServer' | 'openPointPanel' | 'resumeMatch' |
  'selectPointDetail' | 'recordShot' | 'recordUnknownEnding' | 'setGuideOpen' | 'backServiceDetail' |
  'saveDraft' | 'saveServiceEnding' | 'skipServiceDetail' | 'addLet' | 'choosePointWinner' | 'pauseMatch' |
  'openPanel'>;

export function RecordingPanel({ state }: { state: RecordingState }) {
  const c = useTheme();
  const layout = useLayout();
  const {
    record, projection, busy, canRecord, pointServer, resumeMatch, selectPointDetail,
    recordShot, recordUnknownEnding, setGuideOpen, backServiceDetail, saveDraft, saveServiceEnding,
    skipServiceDetail, addLet, choosePointWinner, pauseMatch, openPanel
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
  const serviceReference = record.mode === 'detailed' && serviceStep === 'point-ending' && pointServer !== undefined
    ? <ServeReturnSummary observations={obs} names={[record.players[0].name, record.players[1].name]} server={pointServer} lets={record.draft.lets} />
    : null;
  if (pending) {
    const winner = 'winner' in pending ? pending.winner : pending.ending === 'winner' ? pending.actor : other(pending.actor);
    return <Stack>
      {serviceReference}
      <Card style={{ padding: 10 }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <PlayerBadge side={winner}>{`${record.players[winner].name} won the point`}</PlayerBadge>
          </View>
          <Button quiet compact disabled={busy} onPress={() => void selectPointDetail(null)}>Change winner</Button>
        </Row>
      </Card>
      <LastShotCard names={[record.players[0].name, record.players[1].name]} winner={winner} busy={busy}
        onShot={(actor, ending, value) => void recordShot(actor, ending, value)}
        onMore={(actor, ending) => void selectPointDetail({ actor, ending })}
        onUnknown={() => void recordUnknownEnding(winner)}
        onHelp={() => setGuideOpen(true)}
      />
    </Stack>;
  }
  const missedReturner = record.mode === 'detailed' && obs.returnResult === 'error' && pointServer !== undefined
    ? other(pointServer)
    : null;
  const serviceQuestion = record.mode === 'detailed' && serviceStep !== 'point-ending';
  const serviceBack = record.mode === 'detailed' ? <Button quiet compact icon="chevron-left" testID="service-back"
    disabled={busy} onPress={() => void backServiceDetail()}>Back</Button> : null;
  return <Stack>
    {serviceReference}
    {serviceQuestion && pointServer !== undefined && <ServeRecordingCard
      step={serviceStep} names={[record.players[0].name, record.players[1].name]} server={pointServer}
      observations={obs} lets={record.draft.lets} busy={busy}
      onObservations={saveDraft} onEnding={saveServiceEnding} onSkip={() => void skipServiceDetail()}
      onStepBack={serviceStep === 'first-serve' ? undefined : () => void backServiceDetail()}
      onLet={() => void addLet()}
    />}
    {!serviceQuestion && (missedReturner !== null ? <Card style={{ padding: 12, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <PlayerBadge side={missedReturner} style={{ alignSelf: 'center' }}>{`${record.players[missedReturner].name} missed the return`}</PlayerBadge>
        <Row style={{ gap: 3, flexWrap: 'nowrap' }}>
          <OutcomeHelpButton onPress={() => setGuideOpen(true)} disabled={busy} />
          {serviceBack}
        </Row>
      </Row>
      <View style={layout.two}>
        {(['forced-error', 'unforced-error'] as const).map(ending => <Button
          key={ending}
          compact
          style={layout.cell}
          disabled={busy}
          onPress={() => void recordShot(missedReturner, ending, obs.returnStroke)}
        >{endingNames[ending]}</Button>)}
      </View>
      <Button compact label="Not sure which error" style={{ backgroundColor: c.bg }} disabled={busy}
        onPress={() => void recordUnknownEnding(other(missedReturner))}>Not sure</Button>
    </Card> : <Card style={{ padding: 10, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ flex: 1, flexWrap: 'nowrap' }}>
          <Icon name="record" color={c.accent} size={19} />
          <T bold style={{ fontSize: 19, flex: 1, minWidth: 0 }}>Who won the point?</T>
        </Row>
        {serviceBack}
      </Row>
      <View style={layout.two}>
        {([0, 1] as const).map(side => {
          const name = record.players[side].name;
          const { backgroundColor, borderColor, ink } = playerBadgeColors(c, side);
          return <Button
            key={side} testID={`point-winner-${side}`} label={name} style={[layout.cell, { backgroundColor, borderColor }]} disabled={busy}
            onPress={() => void choosePointWinner(side)}
          ><T bold style={{ color: ink, fontSize: 15, textAlign: 'center' }}>{name}</T></Button>;
        })}
      </View>
    </Card>)}
    <PreviousPoint state={state} />
    <Row style={{ ...sectionDivider(c.line), justifyContent: 'space-between', gap: 0 }}>
      <Button quiet disabled={busy} onPress={() => void pauseMatch()}>Pause</Button>
      <Button quiet disabled={busy} onPress={() => { openPanel('finish'); }}>Finish early</Button>
      <Button quiet testID="recording-mode" style={{ maxWidth: '100%' }} disabled={busy} onPress={() => { openPanel('recording-mode'); }}>
        {`Recording · ${modeOptions.find(option => option.value === record.mode)?.label}`}
      </Button>
    </Row>
  </Stack>;
}
