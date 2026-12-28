import { activeExtras, questionsForPoint, updateExtras } from '../domain/pointDetails.ts';
import type { ErrorDirection, RecordingExtras } from '../domain/pointDetails.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { previewEdit } from '../domain/history.ts';
import type { EditImpact, MatchEvent } from '../domain/history.ts';
import { canChooseServe, decidePoint } from '../domain/pointDecision.ts';
import { clearReturn, pointWinner } from '../domain/points.ts';
import type { PointInput, PointObservations, Stroke } from '../domain/points.ts';
import { activeProjection, matchSummary } from '../storage/validateHistory.ts';
import { returnEndingInput, serveEntryStep } from '../domain/serveEntry.ts';
import type { ReturnEnding, ReturnStroke, ServiceEnding } from '../domain/serveEntry.ts';
import { other } from '../domain/scoring.ts';
import type { LifecycleAction, ScoreCorrection, Side } from '../domain/scoring.ts';
import { encodeBackup } from '../storage/backup.ts';
import { recoveryFile } from '../storage/library.ts';
import type { ReadIssue } from '../storage/library.ts';
import { saveChange } from './matchSave.ts';
import type { SaveResult } from './matchSave.ts';
import { MatchConflictError } from '../storage/repository.ts';
import type { ImportPreview } from '../storage/repository.ts';
import { groupMatches, matchEventKey } from '../storage/matchGroups.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import type { Backup, MatchDraft, MatchRecord, PlayerProfile, RecordingMode, UnstartedMatchRecord } from '../storage/model.ts';
import { reportCSV } from '../reports/report.ts';
import type { PerformanceFilters, PlayerPerformanceReport } from '../reports/playerPerformance.ts';
import type { MatchPDFVariant } from '../reports/pdf.ts';
import { pointSavedSummary } from '../reports/pointSaved.ts';
import type { PointSavedSummary } from '../reports/pointSaved.ts';
import type { NotebookDependencies, NotebookRepository, PreparedPDF } from './ports.ts';
import { appendMatchEvent, backDraftService, canRecordMatch, changeDraftObservations, pendingServerCheck, createMatch, currentServer, preparePointInput, selectPointDetail as changePointDetail, selectStrokeInput, serviceEndingInput, revisitDraftService, skipDraftService, skipDraftToLastShot, selectServer, undoMatch } from './matchCommands.ts';
import type { MatchDetailsValues, SetupValues } from './matchCommands.ts';

type Screen = 'loading' | 'home' | 'setup' | 'match' | 'player-report';
type Tab = 'record' | 'history' | 'report';
type PointPanel = 'edit-point' | 'point-notes' | 'delete-point';
type Panel =
  | { kind: 'return-conflict'; input: PointInput; issue: string }
  | { kind: 'backup-parts'; parts: Backup[] }
  | { kind: 'point-details' }
  | { kind: 'correct' }
  | { kind: 'finish' }
  | { kind: 'recording-mode' }
  | { kind: 'match-details' }
  | { kind: 'match-notes' }
  | { kind: 'export-match-pdf' }
  | { kind: 'export-performance-pdf'; report: PlayerPerformanceReport }
  | { kind: 'pdf-ready'; pdf: PreparedPDF; title: string; description: string }
  | { kind: 'pick-event-for-match' }
  | { kind: 'pick-event-for-report' }
  | { kind: 'open-paused-match'; match: MatchRecord }
  | { kind: 'open-unstarted-match' | 'start-match'; match: UnstartedMatchRecord }
  | { kind: 'settings' }
  | { kind: 'rename-player' | 'delete-player'; player: PlayerProfile }
  | { kind: PointPanel; id: string }
  | { kind: 'import'; text: string; preview: ImportPreview }
  | null;

export function useNotebook(dependencies: NotebookDependencies) {
  const repository = useRef<NotebookRepository | null>(null);
  const current = useRef<MatchRecord | null>(null);
  const saving = useRef(false);
  const [failure, setFailure] = useState<{ message: string; reload?: boolean; retry?: () => Promise<SaveResult> } | null>(null);
  const setError = (message: string) => setFailure(message ? { message } : null);
  // Views can react to a successful entry save without participating in it.
  const [entrySavedVersion, setEntrySavedVersion] = useState(0);
  const notifyEntrySaved = () => setEntrySavedVersion(version => version + 1);
  const [screen, setScreen] = useState<Screen>('loading');
  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [issues, setIssues] = useState<ReadIssue[]>([]);
  const [record, setRecord] = useState<MatchRecord | null>(null);
  const [selectedTab, setTab] = useState<Tab>('record');
  const [dialog, setPanel] = useState<Panel>(null);
  const panel: Panel = dialog ?? (screen === 'match' && selectedTab === 'record' && record?.draft.finishing ? { kind: 'point-details' } : null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [savedPoint, setSavedPoint] = useState<{ id: string; matchId: string; summary: PointSavedSummary } | null>(null);
  const dismissSavedPoint = useCallback((id: string) => {
    setSavedPoint(previous => previous?.id === id ? null : previous);
  }, []);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState<string | null>(null);
  const [createdMatchId, setCreatedMatchId] = useState<string | null>(null);
  const [setupEvent, setSetupEvent] = useState<MatchGroup | null>(null);
  const [eventReturn, setEventReturn] = useState<PerformanceFilters | null>(null);
  const [reportPlayerId, setReportPlayerId] = useState('');
  const [reportEventKey, setReportEventKey] = useState<string | null>(null);
  const setCurrent = (next: MatchRecord | null) => { current.current = next; setRecord(next); };
  const updateList = (next: MatchRecord) => setMatches(rows => {
    const index = rows.findIndex(row => row.id === next.id);
    if (index < 0) return [next, ...rows];
    const updated = rows.slice();
    updated[index] = next;
    return updated;
  });

  const load = useCallback(async () => {
    setError('');
    try {
      const repo = await dependencies.openRepository();
      const [library, resumeId] = await Promise.all([repo.library(), repo.resumeId()]);
      repository.current = repo;
      setPlayers(library.players);
      setMatches(library.matches);
      setIssues(library.issues);
      const active = library.matches.find(m => m.id === resumeId);
      if (active && active.firstServer !== null && canRecordMatch(matchSummary(active).score.status)) {
        current.current = active; setRecord(active); setTab('record'); setScreen('match');
      } else { setCurrent(null); setEventReturn(null); setScreen('home'); }
    } catch (e) { setFailure({ message: e instanceof Error ? e.message : 'Could not open saved records.', reload: true }); setScreen('home'); }
  }, [dependencies]);
  useEffect(() => { void load(); }, [load]);

  const external = async (operation: () => Promise<void>, reloading = false) => {
    if (saving.current) return;
    setSavedPoint(null);
    saving.current = true; setBusy(true); setError('');
    try { await operation(); }
    catch (e) {
      setFailure({ message: e instanceof Error ? e.message : 'The operation could not be completed.',
        reload: reloading || e instanceof MatchConflictError });
    }
    finally { saving.current = false; setBusy(false); }
  };
  const runSave = async (operation: () => Promise<SaveResult>) => {
    if (saving.current) return false;
    setSavedPoint(null);
    saving.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const result = await operation();
      if (result.kind === 'saved') {
        if (result.warning) setFailure({ message: result.warning, reload: true });
        return true;
      }
      if (result.kind === 'write-failed') setFailure({ message: result.message, reload: true, retry: result.retry });
      else setFailure({ message: result.message, reload: result.kind === 'conflict' });
      return false;
    } finally { saving.current = false; setBusy(false); }
  };
  const mutate = (transform: (previous: MatchRecord) => MatchRecord, done?: (saved: MatchRecord) => void) => {
    const previous = current.current, repo = repository.current;
    if (!previous || !repo) return Promise.resolve(false);
    return runSave(() => saveChange(repo, previous,
      match => ({ ...transform(match), updatedAt: dependencies.now() }),
      saved => { setCurrent(saved); updateList(saved); done?.(saved); },
    ));
  };
  const addEvent = (event: MatchEvent, done?: (saved: MatchRecord) => void, clearDraft = false) =>
    mutate(m => appendMatchEvent(m, event, clearDraft), done);
  const undo = () => mutate(m => undoMatch(m, dependencies.createId()));
  const addLifecycle = (action: LifecycleAction, done?: () => void, clearDraft = false) =>
    addEvent({ id: dependencies.createId(), type: 'lifecycle', action, recordedAt: dependencies.now() }, done, clearDraft);
  // The write lock ends as soon as SQLite responds. On a fast phone the
  // second tap of a double tap can already be targeting the next point.
  const lastTap = useRef<{ target: string; saved: MatchRecord; time: number } | null>(null);
  const savePoint = (input: PointInput, target?: string) => {
    const previous = lastTap.current;
    if (target && previous?.target === target && previous.saved === current.current && performance.now() - previous.time < 300) return;
    if (!record || !projection || pointServer === undefined) return;
    const decision = decidePoint(input, input.actualServer ?? pointServer);
    if ('issue' in decision) {
      if (decision.clearReturn) setPanel({ kind: 'return-conflict', input, issue: decision.issue });
      else setError(decision.issue);
      return;
    }
    const finishing = { input: preparePointInput(record, decision.input, projection.score), recordedAt: dependencies.now() };
    const questions = questionsForPoint(finishing.input, activeExtras(record));
    if (record.mode !== 'score' && (questions.rallyLength || questions.errorDirection)) {
      // Preserve the outcome across a restart, but advance the score only once the recorder finishes.
      return mutate(m => ({ ...m, draft: { ...m.draft, finishing } }), () => setPanel(null));
    }
    return commitPoint(finishing, target);
  };
  const finishDetails = (observations: PointObservations, save: boolean, skippedExtras: RecordingExtras) => {
    const pending = record?.draft.finishing;
    if (!pending) return;
    const finishing = { ...pending, skippedExtras, input: { ...pending.input, observations } };
    if (save) return commitPoint(finishing);
    return mutate(m => ({ ...m, draft: { ...m.draft, finishing } }));
  };
  const commitPoint = (finishing: NonNullable<MatchDraft['finishing']>, target?: string) => {
    const event: MatchEvent = { id: dependencies.createId(), type: 'point', input: finishing.input, recordedAt: finishing.recordedAt };
    // Apply the opt-outs with the point. Going back cancels both the answers and the opt-outs.
    return mutate(m => {
      const saved = appendMatchEvent(m, event, true);
      return finishing.skippedExtras ? { ...saved, skippedExtras: finishing.skippedExtras } : saved;
    }, saved => {
      setPanel(null);
      lastTap.current = target ? { target, saved, time: performance.now() } : null;
      if (saved.firstServer !== null) {
        const next = activeProjection(saved);
        setSavedPoint({ id: event.id, matchId: saved.id,
          summary: pointSavedSummary(next, [saved.players[0].name, saved.players[1].name]) });
      }
      setNotice('');
      notifyEntrySaved();
    });
  };
  const saveWithoutReturn = () => {
    if (panel?.kind !== 'return-conflict' || !panel.input.observations) return;
    return savePoint({ ...panel.input, observations: clearReturn(panel.input.observations) });
  };
  const saveDraft = (observations: PointObservations) => mutate(m => changeDraftObservations(m, observations), notifyEntrySaved);
  const skipServiceDetail = () => mutate(skipDraftService, notifyEntrySaved);
  const skipToLastShot = () => mutate(skipDraftToLastShot, notifyEntrySaved);
  const revisitService = (step: 'first-serve' | 'return-result') => mutate(m => revisitDraftService(m, step), notifyEntrySaved);
  const backServiceDetail = () => mutate(backDraftService, notifyEntrySaved);
  const backToEvent = screen === 'match' && eventReturn !== null;
  const home = () => external(async () => {
    await repository.current!.setResumeId(null);
    setPanel(null); setCurrent(null); setNotice('');
    setScreen(backToEvent ? 'player-report' : 'home');
    if (!backToEvent) setEventReturn(null);
  });
  const openMatch = async (id: string, choice?: 'resume' | 'report', returnFilters?: PerformanceFilters) => {
    let resume = false;
    await external(async () => {
      const latest = await repository.current!.getMatch(id);
      if (!latest) throw new Error('This match could not be found.');
      if (latest.firstServer === null) {
        setPanel({ kind: 'open-unstarted-match', match: latest });
        return;
      }
      const status = activeProjection(latest).score.status;
      if (status === 'suspended' && choice === undefined) {
        setPanel({ kind: 'open-paused-match', match: latest });
        return;
      }
      // Viewing a result must never resume a paused match or redirect the next cold launch.
      if (!returnFilters) await repository.current!.setResumeId(latest.id);
      setEventReturn(returnFilters ?? null);
      setCreatedMatchId(null);
      setCurrent(latest); setPanel(null); setScreen('match'); setNotice('');
      setTab(choice !== 'report' && canRecordMatch(status) ? 'record' : 'report');
      resume = status === 'suspended' && choice === 'resume';
    });
    if (resume) await addLifecycle({ type: 'resume' });
  };
  const closePanel = () => {
    if (panel?.kind === 'point-details') {
      void mutate(m => {
        const { finishing, ...draft } = m.draft;
        return { ...m, draft };
      });
      return;
    }
    if (strokeMenuOpen && endingDraft) {
      void selectPointDetail(null);
      return;
    }
    if (screen === 'home') setCurrent(null);
    setPanel(panel?.kind === 'rename-player' || panel?.kind === 'delete-player' || panel?.kind === 'backup-parts' ? { kind: 'settings' } : null);
    setError('');
  };
  const openPanel = (kind: 'finish' | 'recording-mode' | 'correct' | 'settings' | 'match-details'
    | 'pick-event-for-match' | 'pick-event-for-report' | 'export-match-pdf') => {
    setError('');
    if (kind === 'settings') setNotice('');
    setPanel({ kind });
  };
  const selectTab = (value: Tab) => {
    setSavedPoint(null);
    setTab(value);
    setNotice('');
  };
  const handleBack = () => {
    if (saving.current) return true;
    if (guideOpen) { setGuideOpen(false); return true; }
    if (panel || strokeMenuOpen) { closePanel(); return true; }
    if (canStepBack) { stepBack(); return true; }
    if (screen === 'match' || screen === 'setup' || screen === 'player-report') { void home(); return true; }
    return false;
  };
  // A busy-state render can still be showing the previous score while the
  // repository is writing the new one. Keep that render out of the save path.
  const projection = useMemo(() => record && record.firstServer !== null ? activeProjection(record) : null,
    [record?.format, record?.firstServer, record?.events, record?.timingStartedAt]);
  const canRecord = canRecordMatch(projection?.score.status);
  const tab = selectedTab === 'record' && !canRecord ? 'report' : selectedTab;
  // Undo acts on saved history and would also clear the current draft.
  // Keep it hidden while the recorder can still correct a step.
  const enteringPoint = Boolean(record?.draft.pending || (record?.mode === 'detailed'
    && serveEntryStep(record.draft) !== 'first-serve'));
  const serverCheck = record && projection ? pendingServerCheck(record, projection) : null;
  const canStepBack = !serverCheck && enteringPoint && screen === 'match' && tab === 'record' && projection?.score.status === 'in-progress';
  const showUndo = canRecord && !enteringPoint;
  const stepBack = () => {
    if (!canStepBack) return;
    if (record?.draft.pending) void selectPointDetail(null);
    else void backServiceDetail();
  };
  const scheduledServer = projection?.score.current?.server;
  const pointServer = !serverCheck && record && scheduledServer !== undefined
    ? currentServer(record, scheduledServer) : undefined;
  const endingDraft = record?.draft.pending && !('winner' in record.draft.pending) ? record.draft.pending : null;
  const strokeMenuOpen = screen === 'match' && tab === 'record' && projection?.score.status === 'in-progress'
    && !serverCheck && endingDraft !== null && panel === null && !guideOpen;
  const allowServeStroke = !!record && !!endingDraft && pointServer !== undefined &&
    canChooseServe(endingDraft.actor, endingDraft.ending, pointServer, record.draft.observations);
  const confirmServer = (side: Side) => mutate(match => selectServer(match, side, dependencies.createId()), notifyEntrySaved);
  const togglePointServer = () => {
    if (pointServer !== undefined) void confirmServer(other(pointServer));
  };
  const selectedEntry = panel && 'id' in panel ? projection?.pointEntries.find(p => p.id === panel.id) : undefined;
  // No library or event picker is visible while recording. Group once on return.
  const needsGroups = screen === 'home' || screen === 'player-report';
  const groups = useMemo(() => needsGroups ? groupMatches(matches) : [], [matches, needsGroups]);
  const events = groups.filter(group => group.named);
  const reportEvent = events.find(event => event.key === reportEventKey) ?? null;

  const showSetup = (event: MatchGroup | null) => {
    setCreatedMatchId(null);
    setNotice(''); setError(''); setPanel(null); setSetupEvent(event); setScreen('setup');
  };
  const showPlayerReport = (event: MatchGroup | null, visiblePlayer?: string) => {
    setNotice(''); setError('');
    // An empty selection asks which player to report on for a shared event.
    const defaultPlayer = event ? visiblePlayer : players[0]?.id;
    setReportPlayerId(filter === 'all' ? defaultPlayer ?? '' : filter);
    setEventReturn(null);
    setReportEventKey(event?.key ?? null);
    setScreen('player-report');
  };

  const saveSetup = (values: SetupValues) => external(async () => {
    const { match: next, newPlayer } = createMatch(values, players, setupEvent, { id: dependencies.createId, now: dependencies.now });
    const saved = await repository.current!.createMatch(next, newPlayer);
    if (newPlayer) setPlayers(previous => [...previous, newPlayer].sort((a, b) => a.name.localeCompare(b.name)));
    if (filter !== 'all') setFilter(saved.players[0].id ?? 'all');
    setSearch(null);
    updateList(saved); setCreatedMatchId(saved.id); setScreen('home');
  });
  const startMatch = (match: UnstartedMatchRecord, firstServer: Side) => external(async () => {
    const saved = await repository.current!.startMatch(match, firstServer);
    setCreatedMatchId(null);
    updateList(saved); setCurrent(saved); setPanel(null); setTab('record'); setScreen('match');
    setNotice('');
  });
  const sharePart = (part: Backup) => {
    const prefix = part.part?.excluded ? 'tennis-readable' : 'tennis-backup';
    const suffix = part.part && part.part.total > 1 ? `-part-${part.part.number}-of-${part.part.total}` : '';
    const stamp = part.exportedAt.replace(/[:.]/g, '-');
    return dependencies.files.shareText(`${prefix}-${stamp}${suffix}.json`, encodeBackup(part), 'application/json');
  };
  const exportBackup = () => external(async () => {
    const plan = await repository.current!.backupParts();
    setIssues(plan.issues);
    setNotice('');
    if (plan.issues.length && !issues.length) {
      setNotice('Some records could not be read. Review the warning before saving a partial backup.');
      return;
    }
    if (plan.parts.length > 1) {
      setPanel({ kind: 'backup-parts', parts: plan.parts });
      return;
    }
    await sharePart(plan.parts[0]!);
    if (!plan.issues.length) setPanel(null);
    setNotice(plan.issues.length ? 'Readable records prepared. Keep the recovery file separately.'
      : 'Backup prepared. Keep a copy outside this app.');
  });
  const exportPart = (part: Backup) => external(() => sharePart(part));
  const exportRecovery = () => external(async () => {
    const now = dependencies.now();
    await dependencies.files.shareText(`tennis-recovery-${now.replace(/[:.]/g, '-')}.json`,
      recoveryFile(issues, now), 'application/json');
    setNotice('Recovery file prepared. Keep it private and save a backup of the readable records too.');
  });
  const restore = () => external(async () => {
    const text = await dependencies.files.pickBackup();
    if (text !== null) setPanel({ kind: 'import', text, preview: await repository.current!.previewImport(text) });
  });
  const refreshPlayerRecords = async () => {
    const { players: nextPlayers, matches: nextMatches, issues: unreadable } = await repository.current!.library();
    setIssues(unreadable);
    const nextGroups = groupMatches(nextMatches);
    setPlayers(nextPlayers); setMatches(nextMatches);
    setFilter(id => id === 'all' || nextPlayers.some(player => player.id === id) ? id : 'all');
    setReportPlayerId(id => nextPlayers.some(player => player.id === id) ? id : nextPlayers[0]?.id ?? '');
    setReportEventKey(key => nextGroups.some(group => group.key === key) ? key : null);
    setSetupEvent(event => event ? nextGroups.find(group => group.key === event.key) ?? null : null);
    if (current.current) setCurrent(nextMatches.find(match => match.id === current.current?.id) ?? null);
  };
  const recheckLibrary = () => external(async () => {
    setNotice('');
    await refreshPlayerRecords();
    setNotice('Finished checking saved records.');
  });
  const renamePlayer = (player: PlayerProfile, name: string) => external(async () => {
    await repository.current!.renamePlayer(player.id, name);
    await refreshPlayerRecords();
    setPanel({ kind: 'settings' }); setNotice(`Player renamed to ${name.trim()}.`);
  });
  const deletePlayer = (player: PlayerProfile) => external(async () => {
    await repository.current!.deletePlayer(player.id);
    await refreshPlayerRecords();
    setPanel({ kind: 'settings' }); setScreen('home');
    setNotice(`${player.name} and their match data were deleted.`);
  });

  const openPointPanel = (kind: PointPanel, id: string) => {
    if (!canRecord && kind !== 'point-notes') return;
    setSavedPoint(null);
    setError(''); setPanel({ kind, id });
  };
  const openMatchNotes = () => { setSavedPoint(null); setError(''); setPanel({ kind: 'match-notes' }); };
  const saveSelectedPoint = (input: PointInput, confirmed = false): EditImpact | null => {
    if (!record || record.firstServer === null || !projection || !selectedEntry || (!canRecord && panel?.kind !== 'point-notes')) return null;
    const event: MatchEvent = { id: dependencies.createId(), type: 'edit-point', targetId: selectedEntry.id, input };
    if (!confirmed && pointWinner(input) !== selectedEntry.point.winner) {
      const impact = previewEdit(projection, record.firstServer, record.events, event);
      if (impact) return impact;
    }
    void addEvent(event, () => {
      setPanel(null);
      setNotice(panel?.kind === 'point-notes' ? 'Point notes saved.' : 'Point updated.');
    });
    return null;
  };
  const selectPointDetail = (pending: MatchDraft['pending']) => mutate(m => changePointDetail(m, pending), notifyEntrySaved);
  const stroke = (value: Stroke) => {
    if (!record) return;
    const input = selectStrokeInput(record, value, allowServeStroke);
    if (input) return savePoint(input);
  };
  const saveServiceEnding = (type: ServiceEnding, direction?: ErrorDirection) => {
    if (pointServer === undefined || !record) return;
    return savePoint(serviceEndingInput(record, type, pointServer, direction), `${type}:${direction ?? ''}`);
  };

  const reloadSavedRecords = () => external(async () => {
    if (!repository.current) { await load(); return; }
    const activeId = current.current?.id;
    await refreshPlayerRecords();
    // Dismiss stale editors only after the new data is available.
    setPanel(null);
    setGuideOpen(false);
    if (activeId && !current.current) {
      setEventReturn(null);
      setScreen('home');
      setNotice('This match is no longer available. The match list has been refreshed.');
    } else {
      if (screen === 'home') setCurrent(null);
      setNotice('Saved records reloaded.');
    }
  }, true);
  const retrySave = () => failure?.retry && runSave(failure.retry);
  const showMatchDetails = (match: MatchRecord) => { setCurrent(match); setPanel({ kind: 'match-details' }); };
  const saveMatchDetails = ({ opponent, ...details }: MatchDetailsValues) => mutate(m => {
    const eventId = matchEventKey(m) ?? (details.group ? `event:${dependencies.createId()}` : undefined);
    return { ...m, ...details, players: [m.players[0], { ...m.players[1], name: opponent }], ...(eventId ? { eventId } : {}) };
  }, () => { closePanel(); setNotice('Match details saved.'); });
  const deleteMatch = () => external(async () => {
    if (!record) return;
    await repository.current!.deleteMatch(record.id, record.revision);
    setMatches(rows => rows.filter(match => match.id !== record.id));
    setPanel(null); setCurrent(null); setEventReturn(null); setScreen('home'); setNotice('Match deleted.');
  });
  const saveMatchNotes = (matchNotes: string) => mutate(m => ({ ...m, matchNotes }), () => {
    setPanel(null); setNotice('Match notes saved.');
  });
  const changeRecordingMode = (mode: RecordingMode, extras: RecordingExtras) =>
    mutate(m => ({ ...m, mode, ...updateExtras(extras, m.skippedExtras) }), () => setPanel(null));
  const correctScore = (correction: ScoreCorrection, reason: string) => {
    if (!record) return;
    return addEvent({ id: dependencies.createId(), type: 'correction', correction, reason },
      () => { setPanel(null); notifyEntrySaved(); }, true);
  };
  const finishMatch = (action: Extract<LifecycleAction, { type: 'retire' | 'abandon' }>) => addLifecycle(
    action,
    () => { setPanel(null); setTab('report'); }, true,
  );
  const deleteSelectedPoint = () => {
    if (!selectedEntry) return;
    return addEvent({ id: dependencies.createId(), type: 'delete-point', targetId: selectedEntry.id },
      () => { setPanel(null); setNotice('Point deleted. Tap Undo to restore it.'); }, true);
  };
  const importBackup = () => {
    if (panel?.kind !== 'import') return;
    const text = panel.text;
    return external(async () => {
      const result = await repository.current!.importNew(text);
      await refreshPlayerRecords();
      setPanel(null); setScreen('home'); setNotice(`Restored ${result.newMatches} matches. Existing records were kept.`);
    });
  };
  const exportMatchPDF = (variant: MatchPDFVariant, title: string, includeObservations: boolean) => external(async () => {
    if (!record) return;
    const pdf = await dependencies.files.exportMatchPDF(record, variant, includeObservations);
    setPanel(pdf ? { kind: 'pdf-ready', pdf, title, description: `${record.players[0].name} vs ${record.players[1].name}${includeObservations ? ' · Personal observations included' : ''}` } : null);
  });
  const exportPlayerPDF = (report: PlayerPerformanceReport, include: boolean, share = false) => external(async () => {
    // Apply the same privacy choice to download, native preview and web sharing.
    const output = include ? report : { ...report, noteSummary: [] };
    if (share && dependencies.files.sharePlayerPDF) {
      await dependencies.files.sharePlayerPDF(output);
      setPanel(null);
      return;
    }
    const pdf = await dependencies.files.exportPlayerPDF(output);
    setPanel(pdf ? { kind: 'pdf-ready', pdf, title: report.eventName ? 'Event report' : 'Player performance', description: `${report.name} · ${report.scope}${include ? ' · Personal observations included' : ''}` } : null);
  });
  const sharePlayerPDF = dependencies.files.sharePlayerPDF &&
    ((report: PlayerPerformanceReport, include: boolean) => exportPlayerPDF(report, include, true));
  const exportMatchCSV = () => external(async () => {
    if (record) await dependencies.files.shareText(`tennis-match-${record.id}.csv`, reportCSV(record), 'text/csv');
  });
  const viewPDF = (pdf: PreparedPDF) => external(() => dependencies.files.viewPDF(pdf));
  const sharePDF = (pdf: PreparedPDF) => external(() => dependencies.files.sharePDF(pdf));
  const recordShot = (actor: Side, ending: 'winner' | 'unforced-error' | 'forced-error', stroke: Stroke) => {
    if (record) return savePoint({ type: 'ending', actor, ending, stroke, observations: record.draft.observations }, `${actor}:${ending}:${stroke}`);
  };
  const choosePointWinner = (winner: Side) => {
    if (record) return savePoint({ type: 'winner-only', winner, observations: record.draft.observations }, `winner:${winner}`);
  };
  const recordReturnEnding = (ending: ReturnEnding, stroke: ReturnStroke) => {
    if (record && pointServer !== undefined) return savePoint(returnEndingInput(record.draft.observations, pointServer, ending, stroke));
  };

  return {
    screen, players, matches, issues, record, panel, guideOpen, busy, error: failure?.message ?? '', notice, savedPoint, entrySavedVersion,
    filter, search, setSearch, createdMatchId, backToEvent, eventReturn, setupEvent, reportPlayerId, reportEventKey, projection, canRecord, tab,
    pointServer, serverCheck, confirmServer, endingDraft, strokeMenuOpen, allowServeStroke, selectedEntry, groups, events, reportEvent,
    available: repository.current !== null, canRetrySave: !!failure?.retry, canReload: !!failure?.reload,
    setFilter, setReportPlayerId, setReportEventKey, selectTab, openPanel, setPanel, setGuideOpen, setError, setNotice,
    dismissSavedPoint, home, openMatch, closePanel, handleBack, togglePointServer,
    showSetup, showPlayerReport, saveSetup, startMatch, exportBackup, exportPart, exportRecovery, recheckLibrary, restore, renamePlayer, deletePlayer,
    openPointPanel, openMatchNotes, saveSelectedPoint, saveWithoutReturn, selectPointDetail, stroke, saveServiceEnding,
    saveDraft, recordReturnEnding, skipServiceDetail, skipToLastShot, revisitService, stepBack, showUndo, undo,
    pauseMatch: () => addLifecycle({ type: 'suspend' }), resumeMatch: () => addLifecycle({ type: 'resume' }),
    reloadSavedRecords, retrySave, showMatchDetails, saveMatchDetails, deleteMatch, saveMatchNotes,
    changeRecordingMode, finishDetails, correctScore, finishMatch, deleteSelectedPoint, importBackup,
    exportMatchPDF, exportPlayerPDF, sharePlayerPDF, exportMatchCSV, viewPDF, sharePDF, choosePointWinner, recordShot,
  };
}

export type NotebookController = ReturnType<typeof useNotebook>;
