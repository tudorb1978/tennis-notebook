import React, { useCallback, useEffect, useRef } from 'react';
import { ActivityIndicator, BackHandler, Image, KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { AppTheme, Button, Content, Heading, Notice, Row, Stack, T, useLayout, useTheme } from './src/ui/kit.tsx';
import type { UndoTarget } from './src/domain/history.ts';
import { SetupForm } from './src/ui/forms.tsx';
import { Scoreboard } from './src/ui/Scoreboard.tsx';
import { MatchReport } from './src/ui/MatchReport.tsx';
import { PlayerPerformance } from './src/ui/PlayerPerformance.tsx';
import { issueCount } from './src/ui/BackupSettings.tsx';
import { MatchLibrary } from './src/ui/MatchLibrary.tsx';
import { Icon } from './src/ui/Icon.tsx';
import { revealFocusedInput, useKeyboardReveal } from './src/ui/keyboard.ts';
import { useNotebook } from './src/application/useNotebook.ts';
import { notebookDependencies } from './src/platform/notebookDependencies.ts';

import { NotebookDialogs } from './src/ui/NotebookDialogs.tsx';
import { ObservationButton } from './src/ui/LiveBehaviour.tsx';
import { pointEndingLabel } from './src/reports/report.ts';
import { RecordingPanel } from './src/ui/RecordingPanel.tsx';
import { PointActions, PointHistory } from './src/ui/PointHistory.tsx';

const undoLabels: Record<UndoTarget, string> = {
  'edit-observation': 'Undo tag', observation: 'Undo tag', point: 'Undo point', notes: 'Undo notes', details: 'Undo details', 'edit-point': 'Undo edit', 'delete-point': 'Restore point',
  'server-change': 'Undo switch', correction: 'Undo score', suspend: 'Undo pause',
  resume: 'Undo resume', retire: 'Undo retirement', abandon: 'Undo abandonment',
};

const matchTabs = [
  { value: 'record', label: 'Record', icon: 'record' },
  { value: 'history', label: 'History', icon: 'history' },
  { value: 'report', label: 'Report', icon: 'report' },
] as const;
function AwakeWhileRecording() {
  // Browsers can decline a screen wake lock. Expo still tries to release it
  // when leaving Record, even if the request never succeeded.
  useKeepAwake('tennis-recording', { suppressDeactivateWarnings: Platform.OS === 'web' });
  return null;
}
function Main() {
  const c = useTheme();
  const { height, width, fontScale } = useWindowDimensions();
  const mainScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollToTop = useCallback(() => mainScroll.current?.scrollTo({ y: 0, animated: false }), []);
  const state = useNotebook(notebookDependencies);
  const {
    screen, players, matches, issues, record, panel, guideOpen, busy, error, notice, savedPoint,
    entrySavedVersion, filter, setupEvent, reportPlayerId, projection, canRecord, tab, strokeMenuOpen,
    groups, events, reportEvent, available, canRetrySave, canReload, setFilter, setReportPlayerId,
    selectTab, openPanel, dismissSavedPoint, home, openMatch, handleBack, togglePointServer, showSetup,
    showPlayerReport, saveSetup, openMatchNotes, undo, reloadSavedRecords, retrySave,
    exportMatchCSV
  } = state;
  const reportOffset = useRef(0);
  useEffect(() => {
    if (screen !== 'player-report') return;
    if (!state.eventReturn) { reportOffset.current = 0; return; }
    const y = reportOffset.current;
    const frame = requestAnimationFrame(() => mainScroll.current?.scrollTo({ y, animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [screen, state.eventReturn]);
  const layout = useLayout({ wide: screen === 'home' || screen === 'player-report' || (screen === 'match' && tab === 'report') });
  useKeyboardReveal(mainScroll, !panel && !guideOpen && !strokeMenuOpen);
  useEffect(() => {
    if (entrySavedVersion > 0) scrollToTop();
  }, [entrySavedVersion, scrollToTop]);
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => listener.remove();
  });
  const errorBlock = error ? <Stack>
    <Notice error>{error}</Notice>
    {canRetrySave && <Button disabled={busy} onPress={() => void retrySave()}>Retry saving</Button>}
    {canReload && <Button disabled={busy} onPress={() => void reloadSavedRecords()}>
      {panel ? 'Discard changes and reload' : record ? 'Reload saved match' : 'Retry loading'}
    </Button>}
  </Stack> : null;

  const { top, bottom } = useSafeAreaInsets();
  const availableHeight = height - top - bottom;
  const live = screen === 'match' && tab === 'record' && projection?.score.status === 'in-progress';
  // Use the same layout throughout the point. A pressure alert or a change
  // from serve to return must not move the controls under the recorder's thumb.
  const compact = live && record?.mode !== 'score' && availableHeight < 900;
  const tight = compact && availableHeight < 825;
  const pinScore = live && availableHeight >= 670 && fontScale <= 1.3;
  const undoLabel = projection?.undoTarget ? undoLabels[projection.undoTarget] : 'Undo';
  const previous = state.revisiting ? projection?.points.at(-1) : undefined;
  const showRecordingNotes = tab === 'record' && canRecord && !previous;
  const backLabel = state.backToEvent ? (state.reportEventKey ? 'Event stats' : 'Performance') : 'Matches';
  const narrowHeader = showRecordingNotes && width / fontScale < 460;
  const scoreboard = record && projection && <Scoreboard compact={compact} tight={tight} hideEvent={tight && availableHeight < 780}
    record={record} score={state.recordingScore ?? projection.score} timing={projection.timing} awaitingServer={!!state.serverCheck} showPointStakes={tab === 'record' && !state.serverCheck} reportView={tab === 'report'} busy={busy}
    onPause={!previous && tab === 'record' && projection.score.status === 'in-progress' ? () => void state.pauseMatch() : undefined}
    toggleServer={tab === 'record' && !state.serverCheck ? togglePointServer : undefined}
    correctScore={tab === 'record' && !record.draft.pending ? () => openPanel('correct') : undefined}
    savedPoint={savedPoint?.matchId === record.id ? savedPoint : null}
    onSavedPointDone={dismissSavedPoint}
  />;

  return <SafeAreaView style={layout.root}>
    <StatusBar style="dark" />
    {screen === 'match' && tab === 'record' && projection?.score.status === 'in-progress' && <AwakeWhileRecording />}
    <View style={[layout.header, tight && { paddingVertical: 0 }]}>
      {screen === 'home' || screen === 'loading' ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Image source={require('./assets/tennis-notebook-mark.png')} resizeMode="contain" style={{ width: 37, height: 37 }} accessible={false} />
        <Image source={require('./assets/tennis-notebook-wordmark.png')} accessible accessibilityLabel="Tennis Notebook"
          resizeMode="contain" style={{ width: 114, height: 36, tintColor: c.ink }} />
      </View> : <Button quiet compact icon="chevron-left" testID="back-to-matches" label={backLabel} disabled={busy} onPress={() => void home()}>
        {showRecordingNotes && width / fontScale < 355 ? '' : backLabel}
      </Button>}
      {busy ? <View accessibilityLiveRegion="polite"><T small muted>{state.busyLabel}</T></View>
        : screen === 'home' ? <Button icon="settings" compact style={{ paddingHorizontal: 12, borderRadius: 16 }} disabled={!available} onPress={() => openPanel('settings')}>Settings</Button>
        : screen === 'match' && record && <Row style={{ flex: 1, minWidth: 0, justifyContent: 'flex-end', gap: narrowHeader ? 3 : 6, flexWrap: 'nowrap' }}>
          {showRecordingNotes && <ObservationButton state={state} />}
          {showRecordingNotes && <Button compact icon="note" label="Match notes" onPress={() => openMatchNotes(record)} style={{ paddingHorizontal: 7 }}>{narrowHeader ? '' : 'Match notes'}</Button>}
          <Button quiet compact icon="sliders" label="Match details" onPress={() => openPanel('match-details')}>{narrowHeader ? '' : 'Details'}</Button>
        </Row>}
    </View>
    {pinScore && <View style={{ width: '100%', maxWidth: 620, alignSelf: 'center', paddingHorizontal: layout.header.paddingHorizontal, paddingBottom: compact ? 0 : 3 }}>{scoreboard}</View>}
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {screen === 'home' ? <View style={[layout.content, { flex: 1, paddingTop: 0, paddingBottom: 0 }]}>
        <Content testID="app-content" style={{ flex: 1 }}>
          <MatchLibrary
            before={<>{!panel && errorBlock}
              {issues.length > 0 && <Notice error>
                {issueCount(issues.length)} Open Settings for recovery options. Reports include only readable matches.
              </Notice>}
            </>}
            after={notice && !panel ? <View accessibilityLiveRegion="polite"><T small muted>{notice}</T></View> : null}
            groups={groups} players={players} filter={filter} busy={busy} available={available} incomplete={issues.length > 0 || !available}
            onFilter={setFilter} search={state.search} setSearch={state.setSearch}
            onNewMatch={() => showSetup(null)}
            onAddToEvent={() => openPanel('pick-event-for-match')}
            onPerformance={showPlayerReport}
            createdMatchId={state.createdMatchId}
            onStart={match => { state.setError(''); state.setPanel({ kind: 'start-match', match }); }}
            onDetails={state.showMatchDetails}
            onNotes={openMatchNotes}
            onEditSettings={state.editPreMatch}
            onOpenMatch={id => void openMatch(id)}
          />
        </Content>
      </View> : <ScrollView ref={mainScroll}
        onScroll={screen === 'player-report' ? e => { reportOffset.current = e.nativeEvent.contentOffset.y; } : undefined}
        scrollEventThrottle={64} key={`${screen}-${tab}-${screen === 'match' && tab === 'record' ? record?.mode : ''}`} keyboardShouldPersistTaps="handled" contentContainerStyle={[layout.content, compact && { paddingTop: 0 }]}
        onKeyboardDidShow={() => { if (!panel && !guideOpen) revealFocusedInput(mainScroll); }}
        onLayout={() => { if (!panel && !guideOpen) revealFocusedInput(mainScroll); }}>
        <Content testID="app-content">
        {!panel && errorBlock}
        {screen === 'loading' ? <ActivityIndicator accessibilityLabel="Opening saved matches" color={c.accent} size="large" />
          : screen === 'setup' ? <SetupForm players={players} event={setupEvent} preferredPlayerId={filter === 'all' ? null : filter} busy={busy} onSave={saveSetup} />
          : screen === 'player-report' ? <PlayerPerformance
            players={players} matches={matches} playerId={reportPlayerId} event={reportEvent} hasEvents={events.length > 0} busy={busy}
            onPlayer={setReportPlayerId} onChooseEvent={() => openPanel('pick-event-for-report')}
            onExport={report => state.setPanel({ kind: 'export-performance-pdf', report })}
            onResult={(id, filters) => void openMatch(id, 'report', filters)} returnFilters={state.eventReturn}
          />
          : record && projection ? tab === 'report'
            ? <MatchReport initialBehaviour={state.eventReturn?.behaviour?.focus ?? null} initialSituation={state.eventReturn?.situation} key={record.id} record={record} projection={projection} scoreboard={scoreboard} busy={busy}
              onExportPDF={hasInsights => { state.setError(''); state.setPanel({ kind: 'export-match-pdf', hasInsights }); }}
              onExportCSV={() => void exportMatchCSV()}
              onEditNotes={() => openMatchNotes(record)}
              renderPointActions={({ id, point }) => <PointActions state={state} id={id} observations={point.observations} />}
              scrollToTop={scrollToTop}
            />
            : <Stack>{!pinScore && scoreboard}{tab === 'record' ? <RecordingPanel state={state} compact={compact} tight={tight} /> : <PointHistory state={state} />}</Stack>
          : null}
        {notice && !panel ? <View accessibilityLiveRegion="polite"><T small muted>{notice}</T></View> : null}
        </Content>
      </ScrollView>}
    </KeyboardAvoidingView>
    {screen === 'match' && <View testID="match-navigation" style={layout.footer}><View style={[layout.footerContent, tight && { paddingVertical: 1 }]}>
      {previous && record && projection ? <>
        <View accessibilityLiveRegion="polite" style={{ flex: 1, gap: 3, paddingHorizontal: 6 }}>
          <T small bold style={{ color: c.accent }}>Revisiting point {projection.points.length} · {record.players[previous.winner].name} won</T>
          <T small muted>{pointEndingLabel(previous, [record.players[0].name, record.players[1].name])}</T>
        </View>
        <Button compact icon="close" testID="cancel-previous-point" disabled={busy}
          onPress={() => void state.cancelPreviousPoint()}>Cancel changes</Button>
      </> : <>
        {state.showUndo && <Button testID="undo" label={undoLabel} quiet compact style={{ flex: 1.2, paddingHorizontal: 1 }} disabled={busy || !projection?.lastActionId} onPress={() => void undo()}>
          <View style={{ alignItems: 'center', gap: 3 }}><Icon name="undo" color={c.sub} size={20} /><T small muted style={{ fontSize: 12, lineHeight: 16 }}>{undoLabel}</T></View>
        </Button>}
        {matchTabs.filter(({ value }) => canRecord || value !== 'record').map(({ value, label, icon }) => {
          const selected = tab === value;
          const color = selected ? c.on : c.sub;
          return <Button key={value} testID={`tab-${value}`} label={label} toggle compact quiet selected={selected} disabled={busy}
            style={{ flex: 1, paddingHorizontal: 6, backgroundColor: selected ? c.accent : 'transparent', borderColor: 'transparent' }}
            onPress={() => selectTab(value)}>
            <View style={{ alignItems: 'center', gap: 3 }}>
              <Icon name={icon} color={color} size={20} />
              <T small bold style={{ color, fontSize: 12, lineHeight: 16 }}>{label}</T>
            </View>
          </Button>;
        })}
      </>}
    </View></View>}

    <NotebookDialogs state={state} errorBlock={errorBlock} />
  </SafeAreaView>;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean; attempt: number }> {
  state = { failed: false, attempt: 0 };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
    return <SafeAreaView style={{ flex: 1, padding: 24, justifyContent: 'center' }}>
      <Heading>Let’s reopen your notebook</Heading>
      <T>Your saved records have not been deleted.</T>
      <Button onPress={() => this.setState(s => ({ failed: false, attempt: s.attempt + 1 }))}>Reopen saved records</Button>
    </SafeAreaView>;
  }
}

export default function App() {
  return <SafeAreaProvider><AppTheme><AppErrorBoundary><Main /></AppErrorBoundary></AppTheme></SafeAreaProvider>;
}
