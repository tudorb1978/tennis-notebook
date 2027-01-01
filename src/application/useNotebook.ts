import { defaultFavourites, toggleIncident, type Incident, type Ongoing, type PeriodEdit } from '../domain/observations.ts';
import { activeExtras, questionsForPoint, updateExtras } from '../domain/pointDetails.ts';
import type { ServeFaultType, RecordingExtras } from '../domain/pointDetails.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { previewEdit } from '../domain/history.ts';
import type { EditImpact, MatchEvent } from '../domain/history.ts';
import { canChooseServe, decidePoint, finalHitter } from '../domain/pointDecision.ts';
import { clearReturn, emptyObservations, pointWinner } from '../domain/points.ts';
import type { PointInput, PointObservations, Stroke } from '../domain/points.ts';
import { activeProjection, matchSummary } from '../storage/validateHistory.ts';
import { returnEndingInput, serveEntryStep } from '../domain/serveEntry.ts';
import type { ReturnEnding, ReturnStroke, ServiceEnding } from '../domain/serveEntry.ts';
import { other } from '../domain/scoring.ts';
import type { LifecycleAction, ScoreCorrection, Side } from '../domain/scoring.ts';
import { matchDestination } from './navigation.ts';
import type { Panel, PointPanel, PreMatchSetting, Screen, Tab, OpenChoice } from './navigation.ts';
import { reportActions } from './reportActions.ts';
import { backupActions } from './backupActions.ts';
import type { ReadIssue } from '../storage/library.ts';
import { saveChange } from './matchSave.ts';
import type { SaveResult } from './matchSave.ts';
import { MatchConflictError } from '../storage/repository.ts';
import { groupMatches, matchEventKey } from '../storage/matchGroups.ts';
import type { MatchGroup } from '../storage/matchGroups.ts';
import { emptyDraft } from '../storage/model.ts';
import type { MatchDraft, MatchRecord, PlayerProfile, RecordingMode, UnstartedMatchRecord } from '../storage/model.ts';
import type { PerformanceFilters } from '../reports/playerPerformance.ts';
import { pointSavedSummary } from '../reports/pointSaved.ts';
import type { PointSavedSummary } from '../reports/pointSaved.ts';
import type { NotebookDependencies, NotebookRepository } from './ports.ts';
import { appendMatchEvent, backDraftService, canRecordMatch, finishPointEntry, hasPointProgress, revisitPreviousPoint, changeDraftObservations, pendingServerCheck, changePreMatchSettings, createMatch, currentServer, preparePointInput, selectPointDetail as changePointDetail, selectStrokeInput, serviceEndingInput, revisitDraftService, skipDraftService, skipDraftToLastShot, selectServer, undoMatch } from './matchCommands.ts';
import type { MatchDetailsValues, PreMatchChange, SetupValues } from './matchCommands.ts';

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
  const [favourites, setFavourites] = useState(defaultFavourites);
  const [players, setPlayers] = useState<PlayerProfile[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [issues, setIssues] = useState<ReadIssue[]>([]);
  const [record, setRecord] = useState<MatchRecord | null>(null);
  const [selectedTab, setTab] = useState<Tab>('record');
  const [dialog, setPanel] = useState<Panel>(null);
  const panel: Panel = dialog ?? (screen === 'match' && selectedTab === 'record' && record?.draft.finishing ? { kind: 'point-details' } : null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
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
      const [library, resumeId, keys] = await Promise.all([repo.library(), repo.resumeId(), repo.observationFavourites()]);
      setFavourites(keys);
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

  // Take the lock before the first await. A second tap can arrive before
  // React paints the disabled controls, including while a retry is running.
  const run = async (label: string, operation: () => Promise<void>, reloading = false) => {
    if (saving.current) return;
    saving.current = true;
    setSavedPoint(null);
    setBusyLabel(label);
    setError('');
    try { await operation(); }
    catch (e) {
      setFailure({ message: e instanceof Error ? e.message : 'The operation could not be completed.',
        reload: reloading || e instanceof MatchConflictError });
    } finally {
      saving.current = false;
      setBusyLabel('');
    }
  };
  const runSave = async (operation: () => Promise<SaveResult>) => {
    let saved = false;
    await run('Saving…', async () => {
      setNotice('');
      const result = await operation();
      if (result.kind === 'saved') {
        saved = true;
        if (result.warning) setFailure({ message: result.warning, reload: true });
      } else if (result.kind === 'write-failed') {
        setFailure({ message: result.message, reload: true, retry: result.retry });
      } else setFailure({ message: result.message, reload: result.kind === 'conflict' });
    });
    return saved;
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
    const finishing = { input: preparePointInput(record, decision.input, recordingScore), recordedAt: dependencies.now() };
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
    const id = dependencies.createId();
    return mutate(m => finishPointEntry(m, id, finishing), saved => {
      setPanel(null);
      lastTap.current = target ? { target, saved, time: performance.now() } : null;
      if (saved.firstServer !== null) {
        const next = activeProjection(saved);
        setSavedPoint({ id, matchId: saved.id,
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
  const home = () => run('Loading…', async () => {
    if (!backToEvent) await repository.current!.setResumeId(null);
    setPanel(null); setCurrent(null); setNotice('');
    setScreen(backToEvent ? 'player-report' : 'home');
    if (!backToEvent) setEventReturn(null);
  });
  const openMatch = async (id: string, choice?: OpenChoice, returnFilters?: PerformanceFilters) => {
    let resume = false;
    await run('Opening match…', async () => {
      const next = await matchDestination(repository.current!, id, choice, !!returnFilters);
      if (next.kind !== 'match') { setPanel(next); return; }
      setEventReturn(returnFilters ?? null);
      setCreatedMatchId(null);
      setCurrent(next.match); setPanel(null); setScreen('match'); setNotice('');
      setTab(next.tab);
      resume = next.resume;
    });
    if (resume) await addLifecycle({ type: 'resume' });
  };
  const finishMatchEditor = (match: MatchRecord) => {
    if (screen === 'home') setCurrent(null);
    // Keep the tentative server selection, but start from the latest saved revision.
    const previous = panel && 'returnTo' in panel ? panel.returnTo : null;
    setPanel(previous && match.firstServer === null ? { ...previous, match } : null);
  };
  const closePanel = () => {
    if (panel && 'returnTo' in panel && record) {
      finishMatchEditor(record);
      setError('');
      return;
    }
    if (panel?.kind === 'point-details') {
      void mutate(m => {
        const { finishing, ...draft } = m.draft;
        return { ...m, draft };
      });
      return;
    }
    if (strokeMenuOpen && selectedWinner !== undefined) {
      void selectPointDetail({ winner: selectedWinner });
      return;
    }
    if (screen === 'home') setCurrent(null);
    setPanel(panel?.kind === 'favourites' || panel?.kind === 'rename-player' || panel?.kind === 'delete-player' || panel?.kind === 'backup-parts' ? { kind: 'settings' } : null);
    setError('');
  };
  const openPanel = (kind: 'observations' | 'finish' | 'recording-mode' | 'correct' | 'settings' | 'match-details'
    | 'pick-event-for-match' | 'pick-event-for-report') => {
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
    if (revisiting) { void cancelPreviousPoint(); return true; }
    if (screen === 'match' || screen === 'setup' || screen === 'player-report') { void home(); return true; }
    return false;
  };
  // A busy-state render can still be showing the previous score while the
  // repository is writing the new one. Keep that render out of the save path.
  const projection = useMemo(() => record && record.firstServer !== null ? activeProjection(record) : null,
    [record?.format, record?.firstServer, record?.events, record?.timingStartedAt]);
  const canRecord = canRecordMatch(projection?.score.status);
  const tab = selectedTab === 'record' && !canRecord ? 'report' : selectedTab;
  const revisiting = !!record?.draft.revisingPointId && screen === 'match' && tab === 'record';
  const recordingScore = (revisiting && projection?.scoreBeforeLastPoint) || projection?.score;
  // Undo acts on saved history and would also clear the current draft.
  // Keep it hidden while the recorder can still correct a step.
  const enteringPoint = Boolean(record?.draft.pending || (record?.mode === 'detailed'
    && serveEntryStep(record.draft) !== 'first-serve'));
  const serverCheck = record && projection ? pendingServerCheck(record, projection) : null;
  const canStepBack = !serverCheck && enteringPoint && screen === 'match' && tab === 'record' && recordingScore?.status === 'in-progress';
  const showUndo = canRecord && !enteringPoint && !revisiting;
  const stepBack = () => {
    if (!canStepBack) return;
    if (record?.draft.pending) void selectPointDetail(null);
    else void backServiceDetail();
  };
  const scheduledServer = recordingScore?.current?.server;
  const pointServer = !serverCheck && record && scheduledServer !== undefined
    ? currentServer(record, scheduledServer) : undefined;
  const pending = record?.draft.pending;
  const endingDraft = pending && 'actor' in pending ? pending : null;
  // More shot types temporarily replaces the winner draft with a specific outcome.
  // Derive the same winner on reload and when the menu is dismissed.
  const selectedWinner = endingDraft
    ? pointWinner({ type: 'ending', ...endingDraft, stroke: 'unknown' })
    : pending && 'winner' in pending ? pending.winner : undefined;
  const strokeMenuOpen = screen === 'match' && tab === 'record' && recordingScore?.status === 'in-progress'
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

  const saveSetup = (values: SetupValues) => run('Saving…', async () => {
    const { match: next, newPlayer } = createMatch(values, players, setupEvent, { id: dependencies.createId, now: dependencies.now });
    const saved = await repository.current!.createMatch(next, newPlayer);
    if (newPlayer) setPlayers(previous => [...previous, newPlayer].sort((a, b) => a.name.localeCompare(b.name)));
    if (filter !== 'all') setFilter(saved.players[0].id ?? 'all');
    setSearch(null);
    updateList(saved); setCreatedMatchId(saved.id); setScreen('home');
  });
  const startMatch = (match: UnstartedMatchRecord, firstServer: Side) => run('Starting match…', async () => {
    const saved = await repository.current!.startMatch(match, firstServer);
    setCreatedMatchId(null);
    updateList(saved); setCurrent(saved); setPanel(null); setTab('record'); setScreen('match');
    setNotice('');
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
  const recheckLibrary = () => run('Checking records…', async () => {
    setNotice('');
    await refreshPlayerRecords();
    setNotice('Finished checking saved records.');
  });
  const renamePlayer = (player: PlayerProfile, name: string) => run('Renaming player…', async () => {
    await repository.current!.renamePlayer(player.id, name);
    await refreshPlayerRecords();
    setPanel({ kind: 'settings' }); setNotice(`Player renamed to ${name.trim()}.`);
  });
  const deletePlayer = (player: PlayerProfile) => run('Deleting player…', async () => {
    await repository.current!.deletePlayer(player.id);
    await refreshPlayerRecords();
    setPanel({ kind: 'settings' }); setScreen('home');
    setNotice(`${player.name} and their match data were deleted.`);
  });

  const saveFavourites = (keys: readonly Incident[]) => run('Saving…', async () => {
    await repository.current!.setObservationFavourites(keys);
    setFavourites(keys);
    setPanel({ kind: 'settings' });
  });
  const markIncident = (side: Side, key: Incident) => {
    const last = projection?.pointEntries.at(-1);
    if (!canRecord || !last) return;
    const observations = toggleIncident(last.input.observations ?? emptyObservations(), side, key);
    // A note edit keeps the same point ID and never touches the next point's draft.
    return addEvent({ id: dependencies.createId(), type: 'edit-point', targetId: last.id,
      input: { ...last.input, observations } });
  };
  const changeObservation = (side: Side, key: Ongoing, active: boolean) => {
    if (!canRecord) return;
    return addEvent({ id: dependencies.createId(), type: 'observation', side, key, active, recordedAt: dependencies.now() });
  };
  const editPeriod = (range: PeriodEdit['range']) => {
    if (!canRecord || panel?.kind !== 'period') return;
    return addEvent({ id: dependencies.createId(), type: 'edit-observation', targetId: panel.periodId,
      range, recordedAt: dependencies.now() }, () => setPanel(null));
  };
  const openPointPanel = (kind: PointPanel, id: string) => {
    if (!canRecord && kind === 'edit-point') return;
    setSavedPoint(null);
    setError(''); setPanel({ kind, id });
  };
  const openMatchEditor = (match: MatchRecord, kind: 'match-notes' | PreMatchSetting) => {
    setCurrent(match);
    setSavedPoint(null);
    setError('');
    const returnTo = panel?.kind === 'open-unstarted-match' || panel?.kind === 'start-match' ? panel : null;
    setPanel({ kind, returnTo });
  };
  const openMatchNotes = (match: MatchRecord) => openMatchEditor(match, 'match-notes');
  const editPreMatch = (match: UnstartedMatchRecord, kind: PreMatchSetting) => openMatchEditor(match, kind);
  const savePreMatch = (change: PreMatchChange) => mutate(m => changePreMatchSettings(m, change), finishMatchEditor);
  const saveSelectedPoint = (input: PointInput, confirmed = false): EditImpact | null => {
    if (!record || record.firstServer === null || !projection || !selectedEntry || (!canRecord && panel?.kind !== 'point-notes' && panel?.kind !== 'point-extras')) return null;
    // Opening a note and saving it unchanged should leave Undo on the last real action.
    if (panel?.kind === 'point-notes' && (selectedEntry.input.observations?.notes ?? '') === input.observations?.notes) {
      setPanel(null);
      return null;
    }
    const event: MatchEvent = { id: dependencies.createId(), type: 'edit-point', targetId: selectedEntry.id, input };
    if (!confirmed && pointWinner(input) !== selectedEntry.point.winner) {
      const impact = previewEdit(projection, record.firstServer, record.events, event);
      if (impact) return impact;
    }
    void addEvent(event, () => {
      setPanel(null);
      setNotice(panel?.kind === 'point-notes' ? 'Point notes saved.'
        : panel?.kind === 'point-extras' ? 'Point details saved.' : 'Point updated.');
    });
    return null;
  };
  const selectPointDetail = (pending: MatchDraft['pending']) => mutate(m => changePointDetail(m, pending), notifyEntrySaved);
  const stroke = (value: Stroke) => {
    if (!record) return;
    const input = selectStrokeInput(record, value, allowServeStroke);
    if (input) return savePoint(input);
  };
  const saveServiceEnding = (type: ServiceEnding, direction?: ServeFaultType) => {
    if (pointServer === undefined || !record) return;
    return savePoint(serviceEndingInput(record, type, pointServer, direction), `${type}:${direction ?? ''}`);
  };

  const reloadSavedRecords = () => run('Loading matches…', async () => {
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
  const deleteMatch = () => run('Deleting match…', async () => {
    if (!record) return;
    await repository.current!.deleteMatch(record.id, record.revision);
    setMatches(rows => rows.filter(match => match.id !== record.id));
    setPanel(null); setCurrent(null); setEventReturn(null); setScreen('home'); setNotice('Match deleted.');
  });
  const saveMatchNotes = (matchNotes: string) => mutate(m => ({ ...m, matchNotes }), saved => {
    finishMatchEditor(saved); setNotice('Match notes saved.');
  });
  const changeRecordingMode = (mode: RecordingMode, extras: RecordingExtras) =>
    mutate(m => ({
      ...m, mode, ...updateExtras(extras, m.skippedExtras),
      draft: mode === 'score' ? { ...m.draft, pending: null } : m.draft,
    }), () => setPanel(null));
  const correctScore = (correction: ScoreCorrection, reason: string) => {
    if (!record) return;
    return addEvent({ id: dependencies.createId(), type: 'correction', correction, reason },
      () => { setPanel(null); notifyEntrySaved(); }, true);
  };
  const finishMatch = (action: Extract<LifecycleAction, { type: 'retire' | 'abandon' }>) => addLifecycle(
    action,
    () => { setPanel(null); setTab('report'); }, true,
  );
  const backToPreviousPoint = () => {
    if (!record || !canRecord || revisiting || !projection?.points.length) return;
    if (panel?.kind !== 'discard-current-point' && hasPointProgress(record.draft)) {
      setPanel({ kind: 'discard-current-point' });
      return;
    }
    return mutate(revisitPreviousPoint, () => { setPanel(null); notifyEntrySaved(); });
  };
  const cancelPreviousPoint = () => {
    if (revisiting) return mutate(m => ({ ...m, draft: emptyDraft() }), notifyEntrySaved);
  };
  const recordShot = (actor: Side, ending: 'winner' | 'unforced-error' | 'forced-error', stroke: Stroke) => {
    if (!record || selectedWinner === undefined || actor !== finalHitter(selectedWinner, ending)) return;
    return savePoint({ type: 'ending', actor, ending, stroke, observations: record.draft.observations }, `${actor}:${ending}:${stroke}`);
  };
  const saveWinnerOnly = (winner: Side) => {
    if (record) return savePoint({ type: 'winner-only', winner, observations: record.draft.observations }, `winner:${winner}`);
  };
  const choosePointWinner = (winner: Side) => {
    if (record?.mode !== 'score') return selectPointDetail({ winner });
    // If recording depth changed, reaffirming the winner must keep any saved stroke.
    if (revisiting && projection?.points.at(-1)?.winner === winner) return cancelPreviousPoint();
    return saveWinnerOnly(winner);
  };
  const skipLastShot = () => {
    if (selectedWinner !== undefined) return saveWinnerOnly(selectedWinner);
  };
  const recordReturnEnding = (ending: ReturnEnding, stroke: ReturnStroke) => {
    if (record && pointServer !== undefined) return savePoint(returnEndingInput(record.draft.observations, pointServer, ending, stroke));
  };

  return {
    screen, players, matches, issues, record, panel, guideOpen, busy: !!busyLabel, busyLabel, error: failure?.message ?? '', notice, savedPoint, entrySavedVersion,
    filter, search, setSearch, createdMatchId, backToEvent, eventReturn, setupEvent, reportPlayerId, reportEventKey, projection, canRecord, tab,
    pointServer, serverCheck, confirmServer, endingDraft, strokeMenuOpen, allowServeStroke, selectedEntry, groups, events, reportEvent,
    available: repository.current !== null, canRetrySave: !!failure?.retry, canReload: !!failure?.reload,
    setFilter, setReportPlayerId, setReportEventKey, selectTab, openPanel, setPanel, setGuideOpen, setError, setNotice,
    dismissSavedPoint, home, openMatch, closePanel, handleBack, togglePointServer,
    showSetup, showPlayerReport, saveSetup, editPreMatch, savePreMatch, startMatch, recheckLibrary, renamePlayer, deletePlayer,
    favourites, saveFavourites, markIncident, changeObservation, editPeriod,
    openPointPanel, openMatchNotes, saveSelectedPoint, saveWithoutReturn, selectPointDetail, stroke, saveServiceEnding,
    saveDraft, recordReturnEnding, skipServiceDetail, skipToLastShot, revisitService, stepBack, showUndo, undo,
    pauseMatch: () => addLifecycle({ type: 'suspend' }), resumeMatch: () => addLifecycle({ type: 'resume' }),
    reloadSavedRecords, retrySave, showMatchDetails, saveMatchDetails, deleteMatch, saveMatchNotes,
    changeRecordingMode, finishDetails, correctScore, finishMatch, revisiting, recordingScore, backToPreviousPoint, cancelPreviousPoint,
    choosePointWinner, selectedWinner, skipLastShot, recordShot,
    ...reportActions(dependencies.files, record, run, setPanel),
    ...backupActions({ dependencies, repo: () => repository.current!, panel, issues, run, setPanel, setIssues, setNotice,
      refreshPlayerRecords, returnHome: () => setScreen('home') }),
  };
}

export type NotebookController = ReturnType<typeof useNotebook>;
