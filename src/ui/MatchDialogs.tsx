import { FinishPoint } from './PointDetails.tsx';
import { pointWinner } from '../domain/points.ts';
import { Button, Heading, Notice, Stack, T } from './kit.tsx';
import { CorrectionForm, FinishForm, MatchDetailsForm, MatchFormatForm, MatchNotesEditor, RecordingForm } from './forms.tsx';
import { PointEditor } from './PointEditor.tsx';
import type { NotebookController } from '../application/useNotebook.ts';

type DialogState = Pick<NotebookController,
  'record' | 'panel' | 'projection' | 'busy' | 'saveMatchDetails' | 'savePreMatch' | 'deleteMatch' | 'saveMatchNotes' |
  'finishDetails' | 'changeRecordingMode' | 'correctScore' | 'finishMatch' | 'saveWithoutReturn' | 'closePanel' |
  'selectedEntry' | 'saveSelectedPoint' | 'setGuideOpen' | 'deleteSelectedPoint'>;

export function MatchDialogs({ state }: { state: DialogState }) {
  const {
    record, panel, projection, busy, saveMatchDetails, deleteMatch, saveMatchNotes, changeRecordingMode,
    correctScore, finishMatch, saveWithoutReturn, closePanel, selectedEntry, saveSelectedPoint,
    setGuideOpen, deleteSelectedPoint
  } = state;
  return <>
    {panel?.kind === 'match-details' && record && <MatchDetailsForm
      record={record} busy={busy}
      onSave={details => void saveMatchDetails(details)}
      onDelete={() => void deleteMatch()}
    />}
    {panel?.kind === 'match-notes' && record && <MatchNotesEditor record={record} busy={busy}
      onSave={notes => void saveMatchNotes(notes)}
    />}
    {panel?.kind === 'edit-format' && record?.firstServer === null && <MatchFormatForm record={record} busy={busy}
      onSave={format => void state.savePreMatch({ format })} />}
    {panel?.kind === 'edit-depth' && record?.firstServer === null && <RecordingForm record={record} busy={busy}
      onSave={(mode, extras) => void state.savePreMatch({ mode, extras })} />}
    {panel?.kind === 'recording-mode' && record && <RecordingForm record={record} busy={busy} onSave={changeRecordingMode} />}
    {panel?.kind === 'point-details' && record?.draft.finishing && <FinishPoint
      record={record} input={record.draft.finishing.input} busy={busy} onFinish={state.finishDetails} />}
    {panel?.kind === 'correct' && record && projection && <CorrectionForm record={record} score={projection.score} busy={busy} onSave={(correction, reason) => void correctScore(correction, reason)} />}
    {panel?.kind === 'finish' && record && <FinishForm record={record} busy={busy} onSave={finishMatch} />}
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
      {(record.draft.observations.firstServe !== 'unknown' || record.draft.actualServer != null) &&
        <T small muted>Any serve details entered for the next point will also be cleared.</T>}
      <Button destructive icon="trash" disabled={busy} onPress={() => void deleteSelectedPoint()}>Delete point</Button>
    </Stack>}
  </>;
}
