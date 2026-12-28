import { QuickObservations } from './PlayerObservations.tsx';
import { Pressable, View, Text, useWindowDimensions } from 'react-native';
import { hasPointNotes } from '../domain/pointNotes.ts';
import type { RecordingMode } from '../storage/model.ts';
import type { ServeEntryStep } from '../domain/serveEntry.ts';
import { serverReasons } from '../domain/serviceOrder.ts';
import { other } from '../domain/scoring.ts';
import type { Side } from '../domain/scoring.ts';
import { serveEntryStep } from '../domain/serveEntry.ts';
import { pointEndingLabel } from '../reports/report.ts';
import { Button, Card, Eyebrow, Heading, playerBadgeColors, Row, Stack, T, useLayout, useTheme } from './kit.tsx';
import { modeOptions } from './forms.tsx';
import { ReturnRecordingCard } from './ReturnRecordingCard.tsx';
import { Icon } from './Icon.tsx';
import { OutcomeHelpButton } from './OutcomeGuide.tsx';
import { LastShotCard } from './LastShotCard.tsx';
import { ServeRecordingCard } from './ServeRecordingCard.tsx';
import { ServeReturnSummary } from './ServeReturnSummary.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

const stages = [
  { name: 'Serve', target: 'first-serve' },
  { name: 'Return', target: 'return-result' },
  { name: 'Last shot', target: null },
] as const;

function PointProgress({ number, mode, step, busy, onHelp, onRevisit, condensed }: {
  condensed: boolean;
  number: number; mode: RecordingMode; step: ServeEntryStep; busy: boolean; onHelp: () => void;
  onRevisit: NotebookController['revisitService'];
}) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const current = step === 'point-ending' ? 2 : step === 'return-result' ? 1 : 0;
  const compact = width / fontScale < 315;
  const pointNumber = <Text accessibilityLiveRegion="polite" testID="point-number"
    style={{ color: c.accent, fontSize: 12, lineHeight: 18, letterSpacing: 0.7, fontWeight: '700' }}>
    {`POINT ${number}`}
  </Text>;
  const lastShot = mode === 'endings' || (mode === 'detailed' && step === 'point-ending');
  const wrap = compact || fontScale > 1.3;
  const singleRow = condensed && lastShot && mode === 'detailed' && !wrap;
  return <View style={!condensed && mode === 'detailed' && { marginTop: -10, marginBottom: lastShot ? 0 : -10 }}>
    {mode !== 'endings' && <Row style={{ paddingLeft: 3, gap: singleRow ? 4 : 10, flexWrap: 'nowrap' }}>
      {pointNumber}
      {mode === 'detailed' && <View testID="point-progress" style={{ flex: 1, flexDirection: 'row', gap: 4 }}>
        {stages.map(({ name, target }, i) => {
          const active = i === current;
          const editable = i < current && target !== null;
          const content = <>
            <Row style={{ gap: 4, justifyContent: 'center', flexWrap: 'nowrap' }}>
              {editable && !compact && (!singleRow || width >= 375) && <Icon name="edit" size={13} color={c.accent} />}
              <Text style={{ fontSize: 12, textAlign: 'center', flexShrink: 1, color: i <= current ? c.accent : c.sub,
                fontWeight: active ? '700' : '400' }}>{name}</Text>
            </Row>
            <View style={{ height: 3, borderRadius: 2, backgroundColor: active ? c.accent : editable ? '#88b3a0' : c.line }} />
          </>;
          const style = { flex: 1, minHeight: 44, justifyContent: 'center' as const, gap: 4 };
          if (editable) return <Pressable key={name} accessibilityRole="button" accessibilityLabel={`Edit ${name.toLowerCase()}`}
            disabled={busy} onPress={() => void onRevisit(target)}
            style={({ pressed }) => [style, pressed && { backgroundColor: c.soft, borderRadius: 6 }]}>
            {content}
          </Pressable>;
          return <View key={name} style={style} accessible testID={active ? 'current-stage' : undefined}
            accessibilityLabel={`${name}, step ${i + 1} of ${stages.length}${active ? ', current' : ''}`}>{content}</View>;
        })}
      </View>}
      {singleRow && <OutcomeHelpButton disabled={busy} onPress={onHelp} />}
    </Row>}
    {lastShot && !singleRow && <Row style={{ paddingLeft: 3, gap: 5, flexWrap: wrap ? 'wrap' : 'nowrap',
      marginTop: condensed ? 0 : mode === 'endings' ? -8 : -10, marginBottom: condensed ? 0 : mode === 'endings' ? -6 : -9 }}>
      {mode === 'endings' && pointNumber}
      <T bold style={{ flexGrow: 1, flexBasis: wrap ? '65%' : 0, fontSize: 16, lineHeight: 20 }}>Last shot of the rally</T>
      <OutcomeHelpButton disabled={busy} onPress={onHelp} />
    </Row>}
  </View>;
}

function WinnerButtons({ names, busy, scoreOnly, onWinner }: {
  names: readonly [string, string]; busy: boolean; scoreOnly: boolean; onWinner: (winner: Side) => void;
}) {
  const c = useTheme();
  const layout = useLayout();
  const { width, fontScale } = useWindowDimensions();
  const inline = width / fontScale >= 340;
  const buttons = <View style={[layout.two, !scoreOnly && inline && { flex: 1, gap: 6 }]}>
    {([0, 1] as const).map(side => {
      const title = scoreOnly ? names[side] : names[side] + ' won';
      const { backgroundColor, borderColor, ink } = playerBadgeColors(c, side);
      return <Button key={side} testID={`point-winner-${side}`} label={scoreOnly ? title : title + ', outcome only'}
        compact={!scoreOnly} style={[layout.cell, { backgroundColor, borderColor, minHeight: scoreOnly ? 108 : 48, paddingHorizontal: 6 }]}
        disabled={busy} onPress={() => onWinner(side)}>
        {scoreOnly ? <T bold style={{ color: ink, fontSize: 18, lineHeight: 23, textAlign: 'center' }}>{title}</T>
          : <View style={{ alignItems: 'center' }}>
            <Text numberOfLines={1} style={{ color: ink, fontSize: 14, lineHeight: 17, fontWeight: '700', maxWidth: '100%' }}>{names[side]}</Text>
            <T small style={{ color: ink, lineHeight: 17 }}>won</T>
          </View>}
      </Button>;
    })}
  </View>;
  if (scoreOnly) return <Card style={{ padding: 14 }}>
    <T bold style={{ fontSize: 19 }}>Who won the point?</T>
    {buttons}
  </Card>;
  return <View style={{ flexDirection: inline ? 'row' : 'column', alignItems: inline ? 'center' : 'stretch',
    gap: 6, borderTopColor: '#abb9b4', borderTopWidth: 1, paddingTop: 5 }}>
    <T small bold muted style={{ width: inline ? 96 : undefined, lineHeight: 17 }}>Not sure how it ended?</T>
    {buttons}
  </View>;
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

function PreviousPoint({ state }: { state: Pick<NotebookController, 'record' | 'projection' | 'busy' | 'openPointPanel' | 'markIncident' | 'favourites' | 'openPanel'> }) {
  const c = useTheme();
  const { projection, record, busy, openPointPanel } = state;
  const { width, fontScale } = useWindowDimensions();
  const compactNotes = width / fontScale < 400 && state.favourites.length > 0;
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
      <Button compact icon="note" label={noted ? 'Edit notes' : 'Add notes'}
        style={{ minWidth: compactNotes ? 48 : 76, paddingHorizontal: compactNotes ? 3 : 9 }} disabled={busy}
        onPress={() => openPointPanel('point-notes', last.id)}>{compactNotes ? '' : noted ? 'Edit notes' : 'Notes'}</Button>
    </View>
    <QuickObservations state={state} />
    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderColor: c.line }}>
      {state.favourites.length > 0 && <Button quiet compact icon="more" testID="more-observations"
        style={{ flex: 1 }} label="All player observations" onPress={() => state.openPanel('observations')} disabled={busy}>More</Button>}
      <Button quiet compact icon="edit" label="Edit point" style={{ flex: 1 }} disabled={busy}
        onPress={() => openPointPanel('edit-point', last.id)}>Edit point</Button>
      <View style={{ height: 17, width: 1, backgroundColor: c.line }} />
      <Button quiet compact icon="trash" label="Delete last point" style={{ flex: 1 }} disabled={busy || !projection?.canDeleteLastPoint}
        onPress={() => openPointPanel('delete-point', last.id)}>Delete</Button>
    </View>
    {!projection?.canDeleteLastPoint && <T small muted>Undo the later score adjustment to delete this point.</T>}
  </Card>;
}

type RecordingState = Pick<NotebookController,
  'record' | 'projection' | 'busy' | 'canRecord' | 'markIncident' | 'favourites' | 'serverCheck' | 'confirmServer' | 'pointServer' | 'openPointPanel' | 'resumeMatch' |
  'selectPointDetail' | 'recordShot' | 'recordReturnEnding' | 'setGuideOpen' | 'stepBack' | 'skipToLastShot' | 'revisitService' |
  'saveDraft' | 'saveServiceEnding' | 'skipServiceDetail' | 'choosePointWinner' |
  'openPanel'>;

export function RecordingPanel({ state, compact, tight }: { state: RecordingState; compact: boolean; tight: boolean }) {
  const c = useTheme();
  const {
    record, projection, busy, canRecord, pointServer, resumeMatch, selectPointDetail,
    recordShot, setGuideOpen, stepBack, skipToLastShot, revisitService, saveDraft, saveServiceEnding,
    skipServiceDetail, choosePointWinner, openPanel
  } = state;
  if (!record || !projection || !canRecord) return null;
  const score = projection.score; const paused = score.status === 'suspended';
  const obs = record.draft.observations;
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
  const names = [record.players[0].name, record.players[1].name] as const;
  if (state.serverCheck && score.current) return <Stack>
    <ConfirmServer check={state.serverCheck} setNumber={score.current.index + 1} names={names}
      busy={busy} onSelect={side => void state.confirmServer(side)} />
    {projection.periods.some(p => p.end === null) &&
      <Button compact icon="clock" disabled={busy} onPress={() => openPanel('observations')}>Review ongoing observations</Button>}
    <PreviousPoint state={state} />
    <Button quiet compact icon="flag" disabled={busy} onPress={() => openPanel('finish')}>Finish early</Button>
  </Stack>;
  const showServe = detailed && (serviceStep === 'return-result' || serviceStep === 'point-ending');
  const serviceReference = showServe && pointServer !== undefined
    ? <ServeReturnSummary observations={obs} names={names} server={pointServer}
        busy={busy} showReturn={serviceStep === 'point-ending'} onChange={revisitService} />
    : null;
  const serviceQuestion = detailed && serviceStep !== 'point-ending';
  const lastShot = !serviceQuestion && record.mode !== 'score';
  const gap = tight ? 4 : compact ? 6 : !lastShot ? 11 : detailed ? 5 : 7;
  return <View style={{ gap }}>
    <PointProgress condensed={compact} number={projection.points.length + 1} mode={record.mode} step={serviceStep}
      busy={busy} onHelp={() => setGuideOpen(true)} onRevisit={revisitService} />
    {lastShot && ([0, 1] as const).map(side => <LastShotCard tight={tight} key={side} name={names[side]} side={side}
      busy={busy} onShot={recordShot} onMore={(actor, ending) => void selectPointDetail({ actor, ending })} />)}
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
    {!serviceQuestion && <WinnerButtons names={names} busy={busy} scoreOnly={!lastShot} onWinner={choosePointWinner} />}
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
