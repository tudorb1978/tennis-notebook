import React, { useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, BackHandler, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { hasPointNotes } from './src/domain/pointNotes.ts';
import { pointWinner } from './src/domain/points.ts';
import type { PointObservations } from './src/domain/points.ts';
import { other } from './src/domain/scoring.ts';
import { serveEntryStep } from './src/domain/serveEntry.ts';
import { endingNames, pointEndingLabel, strokeNames } from './src/reports/report.ts';
import { pointNoteLabels } from './src/reports/pointNotes.ts';
import type { MatchPDFVariant } from './src/reports/pdf.ts';
import { AppTheme, Button, Card, Content, Eyebrow, Heading, Notice, PlayerBadge, playerBadgeColors, Row, Stack, T, useLayout, useTheme } from './src/ui/kit.tsx';
import { CorrectionForm, FinishForm, MatchDetailsForm, MatchNotesEditor, modeOptions, SetupForm, StartMatchForm } from './src/ui/forms.tsx';
import { PointEditor } from './src/ui/PointEditor.tsx';
import { PointNotesEditor } from './src/ui/ObservationForm.tsx';
import { OutcomeGuide, OutcomeHelpButton } from './src/ui/OutcomeGuide.tsx';
import { Scoreboard } from './src/ui/Scoreboard.tsx';
import { LastShotCard, MoreShotOptions } from './src/ui/LastShotCard.tsx';
import { ServeRecordingCard } from './src/ui/ServeRecordingCard.tsx';
import { ServeReturnSummary } from './src/ui/ServeReturnSummary.tsx';
import { MatchReport } from './src/ui/MatchReport.tsx';
import { PlayerPerformance } from './src/ui/PlayerPerformance.tsx';
import { BackupPartNotice, BackupParts, BackupSettings, issueCount } from './src/ui/BackupSettings.tsx';
import { MatchLibrary } from './src/ui/MatchLibrary.tsx';
import { DeletePlayerConfirmation, PlayerSettings, RenamePlayerForm } from './src/ui/PlayerSettings.tsx';
import { PDFReady } from './src/ui/PDFReady.tsx';
import { Icon } from './src/ui/Icon.tsx';
import type { IconName } from './src/ui/Icon.tsx';
import { revealFocusedInput, useKeyboardReveal } from './src/ui/keyboard.ts';
import { useNotebook } from './src/application/useNotebook.ts';
import { notebookDependencies } from './src/platform/notebookDependencies.ts';

const matchTabs = [
  { value: 'record', label: 'Record', icon: 'record' },
  { value: 'history', label: 'History', icon: 'history' },
  { value: 'report', label: 'Report', icon: 'report' },
] as const;
const matchPDFOptions: readonly { variant: MatchPDFVariant; title: string; description: string; icon: IconName }[] = [
  { variant: 'summary', title: 'Stats summary', description: 'A short report with match stats and match notes.', icon: 'chart' },
  { variant: 'point-by-point', title: 'Point-by-point', description: 'The score, shots and observations for each point, with stats after each set.', icon: 'history' },
  { variant: 'combined', title: 'Combined report', description: 'The stats summary and full point-by-point report in one PDF.', icon: 'report' },
];
function AwakeWhileRecording() { useKeepAwake('tennis-recording'); return null; }
function Main() {
  const c = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const mainScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const modalScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollToTop = useCallback(() => mainScroll.current?.scrollTo({ y: 0, animated: false }), []);
  const {
    screen, players, matches, issues, record, panel, guideOpen, busy, error, notice, savedPoint, entrySavedVersion,
    filter, setupEvent, reportPlayerId, reportEventKey, projection, canRecord, tab,
    pointServer, endingDraft, strokeMenuOpen, allowServeStroke, selectedEntry, groups, events, reportEvent,
    available, canRetrySave,
    setFilter, setReportPlayerId, setReportEventKey, setTab, setPanel, setGuideOpen, setError, setNotice, setSavedPoint,
    dismissSavedPoint, home, openMatch, closePanel, handleBack, togglePointServer,
    showSetup, showPlayerReport, saveSetup, startMatch, exportBackup, exportPart, exportRecovery, recheckLibrary, restore, renamePlayer, deletePlayer,
    openPointPanel, openMatchNotes, saveSelectedPoint, saveWithoutReturn, selectPointDetail, stroke, saveServiceEnding,
    saveDraft, skipServiceDetail, backServiceDetail, undo, pauseMatch, resumeMatch,
    reloadSavedRecords, retrySave, showMatchDetails, saveMatchDetails, deleteMatch, saveMatchNotes,
    changeRecordingMode, correctScore, finishMatch, deleteSelectedPoint, importBackup,
    exportMatchPDF, exportPlayerPDF, exportMatchCSV, viewPDF, sharePDF, addLet, choosePointWinner, recordShot, recordUnknownEnding,
  } = useNotebook(notebookDependencies);
  const layout = useLayout({ wide: screen === 'home' || screen === 'player-report' || (screen === 'match' && tab === 'report') });
  useKeyboardReveal(mainScroll, !panel && !guideOpen && !strokeMenuOpen);
  useKeyboardReveal(modalScroll, (panel !== null || guideOpen || strokeMenuOpen) && panel?.kind !== 'point-notes');
  useEffect(() => {
    if (entrySavedVersion > 0) scrollToTop();
  }, [entrySavedVersion, scrollToTop]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => listener.remove();
  });
  const pointActions = (id: string, observations?: PointObservations) => <Row style={{ gap: 6 }}>
    {canRecord && <Button quiet disabled={busy} onPress={() => openPointPanel('edit-point', id)}>Edit point</Button>}
    <Button quiet disabled={busy} onPress={() => openPointPanel('point-notes', id)}>{hasPointNotes(observations) ? 'Edit notes' : 'Add notes'}</Button>
  </Row>;
  const recordingSectionDivider = { marginTop: 8, borderTopWidth: 2, borderTopColor: c.line, paddingTop: 14 };

  function previousPoint() {
    const last = projection?.pointEntries.at(-1);
    if (!record || !last) return null;
    return <View style={recordingSectionDivider}>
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

  function live() {
    if (!record || !projection || !canRecord) return null;
    const score = projection.score; const paused = score.status === 'suspended';
    const obs = record.draft.observations; const pending = record.draft.pending;
    const serviceStep = serveEntryStep(record.draft);
    if (paused) return <Stack><Card><Heading>Match paused</Heading><T muted>{record.timingStartedAt ? 'The match clock is paused. Your score and observations are saved.' : 'Your score and observations are saved.'}</T><Button primary disabled={busy} onPress={() => void resumeMatch()}>Resume recording</Button><Button quiet disabled={busy} onPress={() => setPanel({ kind: 'finish' })}>Finish early</Button></Card>{previousPoint()}</Stack>;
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
      {previousPoint()}
      <Row style={{ ...recordingSectionDivider, justifyContent: 'space-between', gap: 0 }}>
        <Button quiet disabled={busy} onPress={() => void pauseMatch()}>Pause</Button>
        <Button quiet disabled={busy} onPress={() => { setError(''); setPanel({ kind: 'finish' }); }}>Finish early</Button>
        <Button quiet testID="recording-mode" style={{ maxWidth: '100%' }} disabled={busy} onPress={() => { setError(''); setPanel({ kind: 'recording-mode' }); }}>
          {`Recording · ${modeOptions.find(option => option.value === record.mode)?.label}`}
        </Button>
      </Row>
    </Stack>;
  }
  function history() {
    if (!projection || !record) return null;
    const names = [record.players[0].name, record.players[1].name] as const;
    const actions = record.events.filter(event => event.type !== 'point');
    return <Stack>
      <Card style={{ gap: 5 }}>
        <Row><Icon name="history" color={c.accent} /><Eyebrow>Point log</Eyebrow></Row>
        <Heading>Point history</Heading>
        <T small muted>{projection.points.length} points recorded · Newest first</T>
      </Card>
      {projection.hasScoreCorrections && <Notice>The score includes manual corrections. These do not create shot statistics.</Notice>}
      {[...projection.pointEntries].reverse().map(({ id, point }, index) => <Card key={id} style={{ gap: 5 }}>
        <Eyebrow>Point {projection.points.length - index} · Stage {point.context.stage + 1}</Eyebrow>
        <T bold>{names[point.winner]} won</T>
        <T small>{pointEndingLabel(point, names)}</T>
        <T small muted>{names[point.server]} served{point.servedOutOfTurn ? ' · out of turn' : ''}</T>
        <T small muted>Games before {point.context.games.join('–')}</T>
        {pointNoteLabels(point.observations, names).map((label, i) => <T key={i} small muted>{label}</T>)}
        {point.observations?.notes ? <T small>{point.observations.notes}</T> : null}
        {pointActions(id, point.observations)}
      </Card>)}
      {!projection.points.length && <Card><T muted>Recorded points will appear here.</T></Card>}
      {actions.length > 0 && <Card style={{ gap: 7 }}>
        <T bold>Score and match actions</T>
        {actions.map(event => <T small muted key={event.id}>{event.type === 'correction' ? `Score correction · ${event.reason}` : event.type === 'lifecycle'
          ? { suspend: 'Match paused', resume: 'Match resumed', retire: 'Match ended by retirement', abandon: 'Match abandoned' }[event.action.type]
          : event.type === 'edit-point' ? 'Point details edited' : event.type === 'delete-point' ? 'Point deleted' : 'Action undone'}</T>)}
      </Card>}
    </Stack>;
  }
  function homeContent() {
    return <MatchLibrary
      groups={groups} players={players} filter={filter} busy={busy} available={available} incomplete={issues.length > 0 || !available}
      onFilter={setFilter}
      onNewMatch={() => showSetup(null)}
      onAddToEvent={() => { setError(''); setPanel({ kind: 'pick-event-for-match' }); }}
      onPerformance={showPlayerReport}
      onOpenMatch={id => void openMatch(id)}
    />;
  }
  const errorBlock = error ? <Stack><Notice error>{error}</Notice><Row>
    {canRetrySave && <Button disabled={busy} onPress={() => void retrySave()}>Retry saving</Button>}
    <Button disabled={busy} onPress={() => void reloadSavedRecords()}>{record ? 'Reload saved match' : 'Retry loading'}</Button>
  </Row></Stack> : null;

  const pinScore = screen === 'match' && tab === 'record' && projection?.score.status === 'in-progress'
    && height >= 720 && fontScale <= 1.3;
  const showRecordingNotes = tab === 'record' && canRecord;
  const scoreboard = record && projection && <Scoreboard
    record={record} score={projection.score} timing={projection.timing} showPointStakes={tab === 'record'} reportView={tab === 'report'} busy={busy}
    toggleServer={tab === 'record' ? togglePointServer : undefined}
    correctScore={tab === 'record' && !record.draft.pending ? () => { setError(''); setPanel({ kind: 'correct' }); } : undefined}
    savedPoint={savedPoint?.matchId === record.id ? savedPoint : null}
    onSavedPointDone={dismissSavedPoint}
  />;

  return <SafeAreaView style={layout.root}>
    <StatusBar style="dark" />
    {screen === 'match' && tab === 'record' && projection?.score.status === 'in-progress' && <AwakeWhileRecording />}
    <View style={layout.header}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Image source={require('./assets/tennis-notebook-mark.png')} resizeMode="contain" style={{ width: 36, height: 36 }} accessible={false} />
        {screen === 'home' || screen === 'loading'
          ? <Image source={require('./assets/tennis-notebook-wordmark.png')} accessible accessibilityLabel="tennis-notebook"
            resizeMode="contain" style={{ width: 114, height: 36, tintColor: c.ink }} />
          : <Button quiet compact={showRecordingNotes} icon="chevron-left" testID="back-to-matches" disabled={busy} onPress={() => void home()}>Matches</Button>}
      </View>
      {busy ? <View accessibilityLiveRegion="polite"><T small muted>Saving…</T></View>
        : screen === 'home' ? <Button icon="settings" compact style={{ paddingHorizontal: 10 }} disabled={!available} onPress={() => { setError(''); setNotice(''); setPanel({ kind: 'settings' }); }}>Settings</Button>
        : screen === 'match' && record && <Row style={{ flex: 1, minWidth: 0, justifyContent: 'flex-end', gap: 4 }}>
          {showRecordingNotes && <Button quiet compact onPress={openMatchNotes}>Match notes</Button>}
          <Button quiet compact={showRecordingNotes} onPress={() => { setError(''); setPanel({ kind: 'match-details' }); }}>Match details</Button>
        </Row>}
    </View>
    {pinScore && <View style={{ width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: 18, paddingBottom: 5 }}>{scoreboard}</View>}
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={mainScroll} key={`${screen}-${tab}-${screen === 'match' && tab === 'record' ? record?.mode : ''}`} keyboardShouldPersistTaps="handled" contentContainerStyle={layout.content}
        onKeyboardDidShow={() => { if (!panel && !guideOpen) revealFocusedInput(mainScroll); }}
        onLayout={() => { if (!panel && !guideOpen) revealFocusedInput(mainScroll); }}>
        <Content testID="app-content">
        {!panel && errorBlock}
        {screen === 'home' && issues.length > 0 && <Notice error>
          {issueCount(issues.length)} Open Settings for recovery options. Reports include only readable matches.
        </Notice>}
        {screen === 'loading' ? <ActivityIndicator accessibilityLabel="Opening saved matches" color={c.accent} size="large" />
          : screen === 'home' ? homeContent()
          : screen === 'setup' ? <SetupForm players={players} event={setupEvent} preferredPlayerId={filter === 'all' ? null : filter} busy={busy} onSave={saveSetup} />
          : screen === 'player-report' ? <PlayerPerformance
            players={players} matches={matches} playerId={reportPlayerId} event={reportEvent} hasEvents={events.length > 0} busy={busy}
            onPlayer={setReportPlayerId} onChooseEvent={() => { setError(''); setPanel({ kind: 'pick-event-for-report' }); }}
            onExport={report => void exportPlayerPDF(report)}
          />
          : record && projection ? tab === 'report'
            ? <MatchReport key={record.id} record={record} projection={projection} scoreboard={scoreboard} busy={busy}
              onExportPDF={() => { setError(''); setPanel({ kind: 'export-match-pdf' }); }}
              onExportCSV={() => void exportMatchCSV()}
              onEditNotes={openMatchNotes}
              renderPointActions={({ id, point }) => pointActions(id, point.observations)}
              scrollToTop={scrollToTop}
            />
            : <Stack>{!pinScore && scoreboard}{tab === 'record' ? live() : history()}</Stack>
          : null}
        {notice && !panel ? <View accessibilityLiveRegion="polite"><T small muted>{notice}</T></View> : null}
        </Content>
      </ScrollView>
    </KeyboardAvoidingView>
    {screen === 'match' && <View style={layout.footer}><View style={layout.footerContent}>
      {canRecord && <Button testID="undo" label="Undo last action" quiet compact style={{ paddingHorizontal: 6 }} disabled={busy || !projection?.lastActionId} onPress={() => void undo()}>
        <View style={{ alignItems: 'center', gap: 3 }}><Icon name="undo" color={c.sub} size={17} /><T small muted style={{ fontSize: 11, lineHeight: 15 }}>Undo</T></View>
      </Button>}
      {matchTabs.filter(({ value }) => canRecord || value !== 'record').map(({ value, label, icon }) => {
        const selected = tab === value;
        const color = selected ? c.accent : c.sub;
        return <Button key={value} testID={`tab-${value}`} label={label} toggle compact quiet selected={selected} disabled={busy}
          style={{ flex: 1, paddingHorizontal: 6, backgroundColor: selected ? c.soft : 'transparent', borderColor: 'transparent' }}
          onPress={() => { setSavedPoint(null); setTab(value); setNotice(''); }}>
          <View style={{ alignItems: 'center', gap: 3 }}>
            <Icon name={icon} color={color} size={17} />
            <T small bold style={{ color, fontSize: 11, lineHeight: 15 }}>{label}</T>
          </View>
        </Button>;
      })}
    </View></View>}

    <Modal visible={panel !== null || guideOpen || strokeMenuOpen} transparent animationType="none" onRequestClose={() => {
      if (guideOpen) setGuideOpen(false);
      else if (!busy) closePanel();
    }}><SafeAreaView style={layout.modal}><KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'}
      style={{ flex: 1, minHeight: 0, width: '100%', justifyContent: 'center' }}><View testID="app-dialog" style={layout.sheet}>
      {guideOpen && <ScrollView style={{ flexShrink: 1, minHeight: 0 }} contentContainerStyle={layout.dialogContent}><Content>
        <OutcomeGuide onClose={() => setGuideOpen(false)} />
      </Content></ScrollView>}
      {!guideOpen && <Row style={{ paddingHorizontal: 12, justifyContent: 'flex-end', borderBottomWidth: 1, borderColor: c.line, backgroundColor: c.card }}><Button quiet compact icon="close" disabled={busy} onPress={closePanel}>{strokeMenuOpen ? 'Close' : panel?.kind === 'backup-parts' ? 'Back' : panel?.kind === 'settings' || panel?.kind === 'pdf-ready' ? 'Done' : 'Cancel'}</Button></Row>}
      {panel?.kind === 'point-notes' && selectedEntry && record && !guideOpen ? <PointNotesEditor
        key={selectedEntry.id} input={selectedEntry.input} names={[record.players[0].name, record.players[1].name]}
        busy={busy} errorBlock={errorBlock} onSave={saveSelectedPoint}
      /> : <ScrollView ref={modalScroll} style={{ flexShrink: 1, minHeight: 0, ...(guideOpen ? { display: 'none' } : {}) }} key={selectedEntry ? `${panel?.kind}-${selectedEntry.id}` : panel?.kind ?? (strokeMenuOpen ? 'more-strokes' : 'closed')} keyboardShouldPersistTaps="handled" contentContainerStyle={layout.dialogContent}
        onKeyboardDidShow={() => { if (!guideOpen) revealFocusedInput(modalScroll); }}
        onLayout={() => { if (!guideOpen) revealFocusedInput(modalScroll); }}><Content>
      {panel && ['pdf-ready', 'export-match-pdf', 'settings', 'backup-parts', 'import'].includes(panel.kind)
        ? error ? <Notice error>{error}</Notice> : null : errorBlock}
      {strokeMenuOpen && endingDraft && record && <MoreShotOptions
        name={record.players[endingDraft.actor].name} side={endingDraft.actor} ending={endingDraft.ending}
        busy={busy} allowServe={allowServeStroke} onStroke={value => void stroke(value)}
      />}
      {panel?.kind === 'settings' && <Stack>
        <Heading>Settings</Heading>
        {notice ? <Notice>{notice}</Notice> : null}
        <PlayerSettings players={players} matches={matches} busy={busy}
          onRename={player => { setError(''); setNotice(''); setPanel({ kind: 'rename-player', player }); }}
          onDelete={player => { setError(''); setNotice(''); setPanel({ kind: 'delete-player', player }); }}
        />
        <BackupSettings issues={issues} busy={busy} onBackup={exportBackup} onRecovery={exportRecovery}
          onRestore={restore} onRetry={recheckLibrary} />
      </Stack>}
      {panel?.kind === 'backup-parts' && <BackupParts parts={panel.parts} busy={busy} onSave={exportPart} />}
      {panel?.kind === 'rename-player' && <RenamePlayerForm player={panel.player} busy={busy}
        onCancel={closePanel} onSave={name => void renamePlayer(panel.player, name)} />}
      {panel?.kind === 'delete-player' && <DeletePlayerConfirmation player={panel.player} matches={matches} busy={busy}
        onCancel={closePanel} onConfirm={() => void deletePlayer(panel.player)} />}
      {(panel?.kind === 'pick-event-for-match' || panel?.kind === 'pick-event-for-report') && <Stack>
        <Heading>{panel.kind === 'pick-event-for-match' ? 'Add match to event' : 'Choose report event'}</Heading>
        {panel.kind === 'pick-event-for-report' && <Button selected={reportEventKey === null} onPress={() => { setReportEventKey(null); setPanel(null); }}>All events</Button>}
        {events.map(event => <Button
          key={event.key} selected={panel.kind === 'pick-event-for-report' && reportEventKey === event.key}
          onPress={() => {
            if (panel.kind === 'pick-event-for-match') showSetup(event);
            else { setReportEventKey(event.key); setPanel(null); }
          }}
        >{`${event.name} · ${event.dateLabel}`}</Button>)}
      </Stack>}
      {panel?.kind === 'open-paused-match' && <Stack>
        <Heading>Match paused</Heading>
        <T>{panel.match.players[0].name} vs {panel.match.players[1].name}</T>
        <Button primary disabled={busy} onPress={() => void openMatch(panel.match.id, 'resume')}>Resume match</Button>
        <Button disabled={busy} onPress={() => void openMatch(panel.match.id, 'report')}>Open report</Button>
      </Stack>}
      {panel?.kind === 'open-unstarted-match' && <Stack>
        <Heading>Match not started</Heading>
        <T>{panel.match.players[0].name} vs {panel.match.players[1].name}</T>
        <Button primary icon="record" disabled={busy} onPress={() => setPanel({ kind: 'start-match', match: panel.match })}>Start match</Button>
        <Button disabled={busy} onPress={() => showMatchDetails(panel.match)}>Match details</Button>
      </Stack>}
      {panel?.kind === 'start-match' && <StartMatchForm record={panel.match} busy={busy}
        onStart={firstServer => void startMatch(panel.match, firstServer)} />}
      {panel?.kind === 'match-details' && record && <MatchDetailsForm
        record={record} busy={busy}
        onSave={details => void saveMatchDetails(details)}
        onDelete={() => void deleteMatch()}
      />}
      {panel?.kind === 'match-notes' && record && <MatchNotesEditor notes={record.matchNotes ?? ''} busy={busy}
        onSave={notes => void saveMatchNotes(notes)}
      />}
      {panel?.kind === 'export-match-pdf' && record && <Stack>
        <View style={{ gap: 4 }}>
          <Heading>Export match PDF</Heading>
          <T small muted>{Platform.OS === 'web' ? 'Choose a report to download.' : 'Choose a report, then view or share the PDF.'}</T>
        </View>
        <View style={{ gap: 8 }}>
          {matchPDFOptions.map(({ variant, title, description, icon }) => <Button
            key={variant} testID={`match-pdf-${variant}`} label={`${title}. ${description}`} disabled={busy}
            onPress={() => void exportMatchPDF(variant, title)}>
            <Row style={{ flexWrap: 'nowrap', gap: 12 }}>
              <View style={{ padding: 9, borderRadius: 9, backgroundColor: c.soft }}><Icon name={icon} color={c.accent} /></View>
              <View style={{ flex: 1, minWidth: 0 }}><T bold>{title}</T><T small muted>{description}</T></View>
              <Icon name={Platform.OS === 'web' ? 'download' : 'chevron-right'} color={c.sub} size={16} />
            </Row>
          </Button>)}
        </View>
        {busy && <Row style={{ justifyContent: 'center' }}>
          <ActivityIndicator color={c.accent} />
          <View accessibilityLiveRegion="polite"><T small muted>Preparing PDF…</T></View>
        </Row>}
      </Stack>}
      {panel?.kind === 'pdf-ready' && <PDFReady title={panel.title} description={panel.description}
        canView={panel.pdf.canView} busy={busy}
        onView={() => void viewPDF(panel.pdf)}
        onShare={() => void sharePDF(panel.pdf)}
      />}
      {panel?.kind === 'recording-mode' && record && <Stack>
        <Heading>Recording mode</Heading>
        {modeOptions.map(({ value, label }) => <Button
          key={value} selected={record.mode === value} disabled={busy}
          onPress={() => void changeRecordingMode(value)}
        >{label}</Button>)}
      </Stack>}
      {panel?.kind === 'correct' && record && projection && <CorrectionForm record={record} score={projection.score} busy={busy} onSave={(correction, reason) => void correctScore(correction, reason)} />}{panel?.kind === 'finish' && record && <FinishForm record={record} busy={busy} onSave={(kind, player) => void finishMatch(kind, player)} />}
      {panel?.kind === 'return-conflict' && record && <Stack>
        <Heading>Check the return</Heading>
        <Notice>{panel.issue}</Notice>
        <T>To record this point for {record.players[pointWinner(panel.input)].name}, clear the return result and stroke. The serve and notes will stay.</T>
        <Button primary disabled={busy} onPress={() => void saveWithoutReturn()}>Clear return and save point</Button>
        <Button disabled={busy} onPress={closePanel}>Go back and keep return</Button>
      </Stack>}
      {panel?.kind === 'edit-point' && selectedEntry && record && <PointEditor
        record={record} input={selectedEntry.input} server={selectedEntry.point.server} busy={busy} onSave={saveSelectedPoint}
        onOutcomeHelp={() => setGuideOpen(true)}
      />}
      {panel?.kind === 'delete-point' && selectedEntry && record && <Stack>
        <Heading>Delete the last point?</Heading>
        <T>{record.players[selectedEntry.point.winner].name} won this point. Deleting it removes its notes and recalculates the score and report.</T>
        {(record.draft.observations.firstServe !== 'unknown' || record.draft.lets > 0 || record.draft.actualServer != null) &&
          <T small muted>Any serve details entered for the next point will also be cleared.</T>}
        <Button destructive icon="trash" disabled={busy} onPress={() => void deleteSelectedPoint()}>Delete point</Button>
      </Stack>}
      {panel?.kind === 'import' && <Stack>
        <Heading>Restore backup</Heading>
        {panel.preview.part && <BackupPartNotice part={panel.preview.part} />}
        <T>{panel.preview.newPlayers} new players and {panel.preview.newMatches} new matches.</T>
        <Notice>{panel.preview.identical} identical matches will be skipped. {panel.preview.conflicts} conflicts will be left unchanged.</Notice>
        <T small muted>Existing records will not be overwritten.</T>
        <Button primary disabled={busy || (panel.preview.newMatches === 0 && panel.preview.newPlayers === 0)}
          onPress={importBackup}>Import new records</Button>
      </Stack>}
      </Content></ScrollView>}</View></KeyboardAvoidingView></SafeAreaView></Modal>
  </SafeAreaView>;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean; attempt: number }> {
  state = { failed: false, attempt: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <SafeAreaView style={{ flex: 1, padding: 24, justifyContent: 'center' }}><Heading>Let’s reopen your notebook</Heading><T>Your saved records have not been deleted.</T><Button onPress={() => this.setState(s => ({ failed: false, attempt: s.attempt + 1 }))}>Reopen saved records</Button></SafeAreaView> : <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>; }
}
export default function App() { return <SafeAreaProvider><AppTheme><AppErrorBoundary><Main /></AppErrorBoundary></AppTheme></SafeAreaProvider>; }
