import { ActiveObservations, QuickObservations } from './PlayerObservations.tsx';
import { Pressable, View, Text, useWindowDimensions } from 'react-native';
import { hasPointNotes } from '../domain/pointNotes.ts';
import type { RecordingMode } from '../storage/model.ts';
import type { ServeEntryStep } from '../domain/serveEntry.ts';
import { serverReasons } from '../domain/serviceOrder.ts';
import { other } from '../domain/scoring.ts';
import type { Side } from '../domain/scoring.ts';
import { serveEntryStep } from '../domain/serveEntry.ts';
import { pointEndingLabel } from '../reports/report.ts';
import { Button, Card, Eyebrow, Heading, PlayerBadge, playerBadgeColors, Row, Stack, T, useLayout, useTheme } from './kit.tsx';
import { modeOptions } from './forms.tsx';
import { ReturnRecordingCard } from './ReturnRecordingCard.tsx';
import { Icon } from './Icon.tsx';
import { OutcomeHelpButton } from './OutcomeGuide.tsx';
import { LastShotCard } from './LastShotCard.tsx';
import { ServeRecordingCard } from './ServeRecordingCard.tsx';
import { ServeReturnSummary } from './ServeReturnSummary.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

const finishStages = [
  { name: 'Winner', target: 'winner' },
  { name: 'Last shot', target: null },
] as const;
const detailedStages = [
  { name: 'Serve', target: 'first-serve' },
  { name: 'Return', target: 'return-result' },
  ...finishStages,
] as const;

function PointProgress({ number, mode, step, lastShot, busy, onRevisit, onChangeWinner, condensed }: {
  condensed: boolean; lastShot: boolean;
  number: number; mode: RecordingMode; step: ServeEntryStep; busy: boolean;
  onRevisit: NotebookController['revisitService']; onChangeWinner: () => void;
}) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const stages = mode === 'detailed' ? detailedStages : finishStages;
  const current = lastShot ? stages.length - 1 : mode === 'endings' ? 0
    : step === 'point-ending' ? 2 : step === 'return-result' ? 1 : 0;
  const compact = width / fontScale < 400;
  const wrap = mode === 'detailed' && (width / fontScale < 320 || fontScale > 1.3);
  return <View style={{ paddingLeft: 3, flexDirection: wrap ? 'column' : 'row', alignItems: wrap ? 'stretch' : 'center',
    gap: wrap ? 0 : compact ? 5 : 10, ...(!condensed && mode !== 'score' && { marginTop: -10, marginBottom: -10 }) }}>
    <Text accessibilityLiveRegion="polite" testID="point-number"
      style={{ color: c.accent, fontSize: 12, lineHeight: 18, letterSpacing: 0.7, fontWeight: '700' }}>
      {`POINT ${number}`}
    </Text>
    {mode !== 'score' && <View testID="point-progress" style={{ flex: wrap ? undefined : 1, flexDirection: 'row', gap: 4 }}>
      {stages.map(({ name, target }, i) => {
        const active = i === current;
        const editable = i < current && target !== null;
        const content = <>
          <Row style={{ gap: 4, justifyContent: 'center', flexWrap: 'nowrap' }}>
            {editable && (!compact || mode === 'endings') && <Icon name="edit" size={13} color={c.accent} />}
            <Text style={{ fontSize: 12, textAlign: 'center', flexShrink: 1, color: i <= current ? c.accent : c.sub,
              fontWeight: active ? '700' : '400' }}>{name}</Text>
          </Row>
          <View style={{ height: 3, borderRadius: 2, backgroundColor: active ? c.accent : editable ? '#88b3a0' : c.line }} />
        </>;
        const style = { flex: 1, minHeight: 44, justifyContent: 'center' as const, gap: 4 };
        if (editable) return <Pressable key={name} accessibilityRole="button" accessibilityLabel={`Edit ${name.toLowerCase()}`}
          disabled={busy} onPress={target === 'winner' ? onChangeWinner : () => void onRevisit(target)}
          style={({ pressed }) => [style, pressed && { backgroundColor: c.soft, borderRadius: 6 }]}>
          {content}
        </Pressable>;
        return <View key={name} style={style} accessible testID={active ? 'current-stage' : undefined}
          accessibilityLabel={`${name}, step ${i + 1} of ${stages.length}${active ? ', current' : ''}`}>{content}</View>;
      })}
    </View>}
  </View>;
}

function WinnerButtons({ names, busy, onWinner }: {
  names: readonly [string, string]; busy: boolean; onWinner: (winner: Side) => void;
}) {
  const c = useTheme();
  const layout = useLayout();
  return <Card style={{ padding: 14 }}>
    <T bold style={{ fontSize: 19 }}>Who won the point?</T>
    <View style={layout.two}>
      {([0, 1] as const).map(side => {
        const { backgroundColor, borderColor, ink } = playerBadgeColors(c, side);
        return <Button key={side} testID={`point-winner-${side}`} label={names[side]}
          style={[layout.cell, { backgroundColor, borderColor, minHeight: 108, paddingHorizontal: 6 }]}
          disabled={busy} onPress={() => onWinner(side)}>
          <T bold style={{ color: ink, fontSize: 18, lineHeight: 23, textAlign: 'center' }}>{names[side]}</T>
        </Button>;
      })}
    </View>
  </Card>;
}

function ConfirmServer({ check, setNumber, names, busy, onSelect }: {
  check: NonNullable<NotebookController['serverCheck']>; setNumber: number; names: readonly [string, string]; busy: boolean; onSelect: (side: Side) => void;
}) {
  const c = useTheme();
  const { expectedServer } = check;
  const reason = check.reason === 'new-set' ? `Start of set ${setNumber}`
    : check.reason === 'set-tie-break' ? `Set ${setNumber} tie-break` : serverReasons[check.reason];
  return <View testID="confirm-server" accessibilityLiveRegion="polite">
    <Card style={{ gap: 15 }}>
      <View style={{ gap: 7 }}>
        <Row style={{ gap: 6 }}>
          <Icon name="ball" color={c.accent} size={18} />
          <Eyebrow style={{ color: c.accent }}>{reason}</Eyebrow>
        </Row>
        <Heading>{names[expectedServer]} should serve next</Heading>
        <T muted>Please double-check who’s serving on court in case the players have switched serves.</T>
      </View>
      <View style={{ gap: 8 }}>
        {[expectedServer, other(expectedServer)].map(side => {
          const { backgroundColor, borderColor, ink } = playerBadgeColors(c, side);
          const expected = side === expectedServer;
          const serving = `${names[side]} is serving`;
          const label = expected ? `Yes, ${serving}` : `They’ve switched serves. ${serving}`;
          return <Button key={side} testID={`confirm-server-${side}`} label={label}
            disabled={busy} onPress={() => onSelect(side)}
            style={{ minHeight: 60, backgroundColor, borderColor }}>
            <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
              <Icon name={expected ? 'check' : 'swap'} color={ink} size={20} />
              <View style={{ flex: 1 }}>
                {!expected && <T small style={{ color: ink }}>They’ve switched serves</T>}
                <T bold style={{ color: ink }}>{expected ? label : serving}</T>
              </View>
            </Row>
          </Button>;
        })}
      </View>
      <Row style={{ flexWrap: 'nowrap', gap: 8, paddingTop: 12, borderTopColor: c.line, borderTopWidth: 1 }}>
        <Icon name="swap" color={c.sub} size={18} />
        <T small muted style={{ flex: 1 }}>You can use <Text style={{ fontWeight: '700' }}>Switch server</Text> on the scoreboard at any time.</T>
      </Row>
    </Card>
  </View>;
}

function PreviousPoint({ state }: { state: Pick<NotebookController, 'record' | 'projection' | 'busy' | 'backToPreviousPoint' | 'openPointPanel' | 'markIncident' | 'favourites' | 'openPanel'> }) {
  const c = useTheme();
  const { projection, record, busy, openPointPanel } = state;
  const { width, fontScale } = useWindowDimensions();
  const compactDetails = width / fontScale < 335;
  const last = projection?.pointEntries.at(-1);
  if (!record || !last) return null;
  const noted = hasPointNotes(last.point.observations);
  const { ink, backgroundColor } = playerBadgeColors(c, last.point.winner);
  const names = [record.players[0].name, record.players[1].name] as const;
  return <Card style={{ marginTop: 5, padding: 10, gap: 6, backgroundColor: '#e9efeb', borderRadius: 16 }}>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor, alignItems: 'center', justifyContent: 'center' }}>
        <T small bold style={{ color: ink }}>{last.point.winner === 0 ? 'W' : 'L'}</T>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T small bold>Previous point · {names[last.point.winner]} won</T>
        <T small muted>{pointEndingLabel(last.point, names)}</T>
      </View>
      <Button quiet compact icon="sliders" label="Point details" disabled={busy}
        onPress={() => openPointPanel('point-extras', last.id)}>{compactDetails ? '' : 'Details'}</Button>
    </View>
    {noted && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, paddingBottom: 3 }}>
      <Icon name="note" size={14} color={c.sub} />
      <Text testID="previous-note-preview" numberOfLines={1} ellipsizeMode="tail"
        style={{ flex: 1, color: c.sub, fontSize: 13, lineHeight: 18 }}>
        {last.point.observations?.notes.trim().replace(/\s+/g, ' ')}
      </Text>
    </View>}
    <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: 6 }}>
      <Button compact icon="undo" testID="previous-point" style={{ flex: 1, paddingHorizontal: 4 }}
        disabled={busy} onPress={() => void state.backToPreviousPoint()}>Back to previous point</Button>
      <Button primary compact icon="note" label={noted ? 'Edit notes' : 'Add notes'}
        style={{ minWidth: 86, paddingHorizontal: 9 }} disabled={busy}
        onPress={() => openPointPanel('point-notes', last.id)}>Notes</Button>
    </View>
    <QuickObservations state={state} />
  </Card>;
}

type RecordingState = Pick<NotebookController,
  'record' | 'projection' | 'busy' | 'canRecord' | 'changeObservation' | 'markIncident' | 'favourites' | 'serverCheck' | 'confirmServer' | 'pointServer' | 'openPointPanel' | 'resumeMatch' | 'backToPreviousPoint' | 'revisiting' |
  'selectPointDetail' | 'recordShot' | 'recordReturnEnding' | 'setGuideOpen' | 'stepBack' | 'skipToLastShot' | 'revisitService' |
  'saveDraft' | 'saveServiceEnding' | 'skipServiceDetail' | 'choosePointWinner' | 'selectedWinner' | 'skipLastShot' |
  'openPanel'>;

export function RecordingPanel({ state, compact, tight }: { state: RecordingState; compact: boolean; tight: boolean }) {
  const c = useTheme();
  const {
    record, projection, busy, canRecord, pointServer, resumeMatch, selectPointDetail,
    recordShot, setGuideOpen, stepBack, skipToLastShot, revisitService, saveDraft, saveServiceEnding,
    skipServiceDetail, choosePointWinner, openPanel
  } = state;
  if (!record || !projection || !canRecord) return null;
  const score = projection.score; const paused = !state.revisiting && score.status === 'suspended';
  const obs = record.draft.observations;
  const serviceStep = serveEntryStep(record.draft);
  if (paused) return <Stack>
    <Card>
      <Heading>Match paused</Heading>
      <T muted>{record.timingStartedAt ? 'The match clock is paused. Your score and observations are saved.' : 'Your score and observations are saved.'}</T>
      <Button primary disabled={busy} onPress={() => void resumeMatch()}>Resume recording</Button>
      <Button quiet disabled={busy} onPress={() => openPanel('finish')}>Finish early</Button>
    </Card>
    <ActiveObservations state={state} />
    <PreviousPoint state={state} />
  </Stack>;
  const detailed = record.mode === 'detailed';
  const names = [record.players[0].name, record.players[1].name] as const;
  if (state.serverCheck && score.current) return <Stack>
    <ConfirmServer check={state.serverCheck} setNumber={score.current.index + 1} names={names}
      busy={busy} onSelect={side => void state.confirmServer(side)} />
    <ActiveObservations state={state} />
    <PreviousPoint state={state} />
    <Button quiet compact icon="flag" disabled={busy} onPress={() => openPanel('finish')}>Finish early</Button>
  </Stack>;
  const showServe = detailed && (serviceStep === 'return-result' || serviceStep === 'point-ending');
  const serviceReference = showServe && pointServer !== undefined
    ? <ServeReturnSummary observations={obs} names={names} server={pointServer}
        busy={busy} showReturn={serviceStep === 'point-ending'} onChange={revisitService} />
    : null;
  const serviceQuestion = detailed && serviceStep !== 'point-ending';
  const winner = state.selectedWinner;
  const lastShot = !serviceQuestion && record.mode !== 'score' && winner !== undefined;
  const changeWinner = () => void selectPointDetail(null);
  const gap = tight ? 4 : compact ? 6 : !lastShot ? 11 : detailed ? 5 : 7;
  return <View style={{ gap }}>
    <PointProgress condensed={compact} number={projection.points.length + (state.revisiting ? 0 : 1)} mode={record.mode} step={serviceStep}
      busy={busy} lastShot={lastShot} onChangeWinner={changeWinner} onRevisit={revisitService} />
    {lastShot && <>
      <Button testID="selected-winner" label={`${names[winner]} won the point. Change winner`}
        disabled={busy} onPress={changeWinner} compact style={{ backgroundColor: c.soft, borderColor: c.soft }}>
        <Row style={{ flexWrap: 'nowrap', gap: 6 }}>
          <View style={{ flex: 1 }}>
            <Row style={{ gap: 6 }}>
              <PlayerBadge side={winner} numberOfLines={2}>{names[winner]}</PlayerBadge>
              <T small bold>won the point</T>
            </Row>
          </View>
          <Icon name="edit" size={15} color={c.accent} />
          <T small bold style={{ color: c.accent }}>Change</T>
        </Row>
      </Button>
      <Row style={{ paddingLeft: 3, flexWrap: 'nowrap', marginVertical: tight ? -4 : 0 }}>
        <T bold style={{ flex: 1 }}>Last shot of the rally</T>
        <OutcomeHelpButton disabled={busy} onPress={() => setGuideOpen(true)} />
      </Row>
      {([0, 1] as const).map(side => <LastShotCard tight={tight} key={side} name={names[side]} side={side} winner={winner}
        busy={busy} onShot={recordShot} onMore={(actor, ending) => void selectPointDetail({ actor, ending })} />)}
      <Button icon="check" testID="skip-last-shot" label={`Save without last shot, ${names[winner]} won`}
        disabled={busy} onPress={() => void state.skipLastShot()}>
        Save without last shot
      </Button>
    </>}
    {serviceQuestion && pointServer !== undefined && (serviceStep === 'return-result' ? <ReturnRecordingCard
      receiver={other(pointServer)} name={names[other(pointServer)]} busy={busy}
      onHelp={() => setGuideOpen(true)} onEnding={state.recordReturnEnding}
      onIn={returnStroke => void saveDraft({ ...obs, returnResult: 'in', returnStroke })}
      onSkip={() => void skipServiceDetail()}
    /> : <ServeRecordingCard
      step={serviceStep} names={names} server={pointServer}
      trackFaults={pointServer === 0 && !!record.extras?.serveFaults}
      observations={obs} busy={busy}
      onObservations={saveDraft} onEnding={saveServiceEnding} onSkip={() => void skipServiceDetail()}
      onStepBack={stepBack} onSkipToLastShot={skipToLastShot}
    />)}
    {!serviceQuestion && !lastShot && <WinnerButtons names={names} busy={busy} onWinner={choosePointWinner} />}
    {serviceReference}
    {!state.revisiting && <>
      <ActiveObservations state={state} />
      <PreviousPoint state={state} />
      <View style={{ marginTop: 5, borderTopWidth: 1, borderColor: c.line, paddingTop: 6 }}>
        <Button quiet compact icon="sliders" testID="recording-mode" disabled={busy} onPress={() => openPanel('recording-mode')}>
          {`Recording · ${modeOptions.find(option => option.value === record.mode)?.label}`}
        </Button>
        <Button quiet compact icon="flag" disabled={busy} onPress={() => openPanel('finish')}>Finish early</Button>
      </View>
    </>}
  </View>;
}
