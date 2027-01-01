import type { Side } from '../domain/scoring.ts';
import type { PointInput } from '../domain/points.ts';
import type { PlayerPerformanceReport } from '../reports/playerPerformance.ts';
import type { Backup, MatchRecord, PlayerProfile, StartedMatchRecord, UnstartedMatchRecord } from '../storage/model.ts';
import type { ImportPreview } from '../storage/repository.ts';
import { activeProjection } from '../storage/validateHistory.ts';
import { canRecordMatch } from './matchCommands.ts';
import type { NotebookRepository, PreparedPDF } from './ports.ts';

export type Screen = 'loading' | 'home' | 'setup' | 'match' | 'player-report';
export type Tab = 'record' | 'history' | 'report';
export type PointPanel = 'point-notes' | 'point-extras';
export type PreMatchSetting = 'edit-format' | 'edit-depth';
type PreMatchReview =
  | { kind: 'open-unstarted-match'; match: UnstartedMatchRecord }
  | { kind: 'start-match'; match: UnstartedMatchRecord; selectedServer?: Side };
export type Panel =
  | { kind: 'return-conflict'; input: PointInput; issue: string }
  | { kind: 'backup-parts'; parts: Backup[] }
  | { kind: 'point-details' }
  | { kind: 'discard-current-point' }
  | { kind: 'correct' }
  | { kind: 'finish' }
  | { kind: 'recording-mode' }
  | { kind: 'match-details' }
  | { kind: 'match-notes' | PreMatchSetting; returnTo: PreMatchReview | null }
  | { kind: 'export-match-pdf'; hasInsights: boolean }
  | { kind: 'export-performance-pdf'; report: PlayerPerformanceReport }
  | { kind: 'pdf-ready'; pdf: PreparedPDF; title: string; description: string }
  | { kind: 'pick-event-for-match' }
  | { kind: 'pick-event-for-report' }
  | { kind: 'open-paused-match'; match: MatchRecord }
  | PreMatchReview
  | { kind: 'settings' }
  | { kind: 'observations'; section: 'previous' | 'ongoing' }
  | { kind: 'period'; periodId: string }
  | { kind: 'favourites' }
  | { kind: 'rename-player' | 'delete-player'; player: PlayerProfile }
  | { kind: PointPanel; id: string }
  | { kind: 'import'; text: string; preview: ImportPreview }
  | null;

export type OpenChoice = 'resume' | 'report';
type Destination =
  | { kind: 'open-paused-match'; match: StartedMatchRecord }
  | { kind: 'open-unstarted-match'; match: UnstartedMatchRecord }
  | { kind: 'match'; match: StartedMatchRecord; tab: Tab; resume: boolean };

// Read the latest revision before deciding where a library tap should go.
// A report opened from event results must not change the cold-start match.
export async function matchDestination(
  repo: Pick<NotebookRepository, 'getMatch' | 'setResumeId'>,
  id: string, choice: OpenChoice | undefined, fromResults: boolean,
): Promise<Destination> {
  const match = await repo.getMatch(id);
  if (!match) throw new Error('This match could not be found.');
  if (match.firstServer === null) return { kind: 'open-unstarted-match', match };
  const status = activeProjection(match).score.status;
  if (status === 'suspended' && !choice && !fromResults) return { kind: 'open-paused-match', match };
  if (!fromResults) await repo.setResumeId(match.id);
  const record = !fromResults && choice !== 'report' && canRecordMatch(status);
  return { kind: 'match', match, tab: record ? 'record' : 'report', resume: record && status === 'suspended' && choice === 'resume' };
}
