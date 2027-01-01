import { Button, Heading, Notice, Stack, T } from './kit.tsx';
import { PreMatchSettings, StartMatchForm } from './forms.tsx';
import { BackupPartNotice, BackupParts, BackupSettings } from './BackupSettings.tsx';
import { DeletePlayerConfirmation, PlayerSettings, RenamePlayerForm } from './PlayerSettings.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

type DialogState = Pick<NotebookController,
  'panel' | 'players' | 'matches' | 'busy' | 'issues' | 'notice' | 'setNotice' | 'setError' | 'setPanel' |
  'exportBackup' | 'exportRecovery' | 'restore' | 'recheckLibrary' | 'exportPart' | 'renamePlayer' |
  'deletePlayer' | 'closePanel' | 'reportEventKey' | 'setReportEventKey' | 'events' | 'showSetup' |
  'openMatch' | 'openMatchNotes' | 'showMatchDetails' | 'editPreMatch' | 'startMatch' | 'importBackup'>;

export function LibraryDialogs({ state }: { state: DialogState }) {
  const {
    panel, players, matches, busy, issues, notice, setNotice, setError, setPanel, exportBackup,
    exportRecovery, restore, recheckLibrary, exportPart, renamePlayer, deletePlayer, closePanel,
    reportEventKey, setReportEventKey, events, showSetup, openMatch, openMatchNotes, showMatchDetails, editPreMatch, startMatch,
    importBackup
  } = state;
  return <>
    {panel?.kind === 'settings' && <Stack>
      <Heading>Settings</Heading>
      {notice ? <Notice>{notice}</Notice> : null}
      <PlayerSettings players={players} matches={matches} busy={busy}
        onRename={player => { setError(''); setNotice(''); setPanel({ kind: 'rename-player', player }); }}
        onDelete={player => { setError(''); setNotice(''); setPanel({ kind: 'delete-player', player }); }}
      />
      <Button icon="sliders" disabled={busy} onPress={() => setPanel({ kind: 'favourites' })}>Quick observations</Button>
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
      <PreMatchSettings record={panel.match} busy={busy} onEdit={editPreMatch} />
      <Button primary icon="record" disabled={busy} onPress={() => setPanel({ kind: 'start-match', match: panel.match })}>Start match</Button>
      <Button icon="note" disabled={busy} onPress={() => openMatchNotes(panel.match)}>
        {panel.match.matchNotes?.trim() ? 'Edit match notes' : 'Add match notes'}
      </Button>
      <Button icon="sliders" disabled={busy} onPress={() => showMatchDetails(panel.match)}>Match details</Button>
    </Stack>}
    {panel?.kind === 'start-match' && <StartMatchForm record={panel.match} busy={busy}
      onEdit={editPreMatch} firstServer={panel.selectedServer} onSelect={selectedServer => setPanel({ ...panel, selectedServer })}
      onStart={firstServer => void startMatch(panel.match, firstServer)} />}
    {panel?.kind === 'import' && <Stack>
      <Heading>Restore backup</Heading>
      {panel.preview.part && <BackupPartNotice part={panel.preview.part} />}
      <T>{panel.preview.newPlayers} new players and {panel.preview.newMatches} new matches.</T>
      <Notice>{panel.preview.identical} identical matches will be skipped. {panel.preview.conflicts} conflicts will be left unchanged.</Notice>
      <T small muted>Existing records will not be overwritten.</T>
      <Button primary disabled={busy || (panel.preview.newMatches === 0 && panel.preview.newPlayers === 0)}
        onPress={importBackup}>Import new records</Button>
    </Stack>}
  </>;
}
