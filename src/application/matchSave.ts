import { InvalidMatchError, MatchConflictError } from '../storage/repository.ts';
import type { MatchRecord } from '../storage/model.ts';
import type { NotebookRepository } from './ports.ts';

type Writer = Pick<NotebookRepository, 'saveMatch'>;
export type SaveResult =
  | { kind: 'invalid' | 'conflict'; message: string }
  | { kind: 'write-failed'; message: string; retry: () => Promise<SaveResult> }
  | { kind: 'saved'; warning?: string };

export async function saveChange(
  repository: Writer,
  previous: MatchRecord,
  prepare: (match: MatchRecord) => MatchRecord,
  onSaved: (match: MatchRecord) => void,
): Promise<SaveResult> {
  let candidate: MatchRecord;
  try { candidate = prepare(previous); }
  catch (error) {
    return { kind: 'invalid', message: error instanceof Error ? error.message : 'Check the match details.' };
  }

  // Retry the original candidate and revision. Re-running the command could
  // generate a new point ID or apply an undo to a different action.
  async function write(): Promise<SaveResult> {
    let saved: MatchRecord;
    try { saved = await repository.saveMatch(candidate, previous.revision); }
    catch (error) {
      if (error instanceof InvalidMatchError) return { kind: 'invalid', message: error.message };
      if (error instanceof MatchConflictError) return { kind: 'conflict', message: error.message };
      return { kind: 'write-failed', message: 'Could not confirm the save. Try saving again or reload the saved match.', retry: write };
    }
    // The commit is final. A UI failure must never offer to repeat the write.
    try { onSaved(saved); }
    catch { return { kind: 'saved', warning: 'Changes saved. Reload the match to refresh the display.' }; }
    return { kind: 'saved' };
  }
  return write();
}
