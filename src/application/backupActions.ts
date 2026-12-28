import { encodeBackup } from '../storage/backup.ts';
import { recoveryFile, type ReadIssue } from '../storage/library.ts';
import type { Backup } from '../storage/model.ts';
import type { NotebookDependencies, NotebookRepository, RunOperation } from './ports.ts';
import type { Panel } from './navigation.ts';

interface BackupContext {
  dependencies: Pick<NotebookDependencies, 'files' | 'now'>;
  repo: () => Pick<NotebookRepository, 'backupParts' | 'previewImport' | 'importNew'>;
  panel: Panel;
  issues: ReadIssue[];
  run: RunOperation;
  setPanel: (panel: Panel) => void;
  setIssues: (issues: ReadIssue[]) => void;
  setNotice: (notice: string) => void;
  refreshPlayerRecords: () => Promise<void>;
  returnHome: () => void;
}

export function backupActions({ dependencies, repo, panel, issues, run, setPanel, setIssues, setNotice,
  refreshPlayerRecords, returnHome }: BackupContext) {
  const sharePart = (part: Backup) => {
    const prefix = part.part?.excluded ? 'tennis-readable' : 'tennis-backup';
    const suffix = part.part && part.part.total > 1 ? `-part-${part.part.number}-of-${part.part.total}` : '';
    const stamp = part.exportedAt.replace(/[:.]/g, '-');
    return dependencies.files.shareText(`${prefix}-${stamp}${suffix}.json`, encodeBackup(part), 'application/json');
  };
  const exportBackup = () => run('Preparing backup…', async () => {
    const plan = await repo().backupParts();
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
  const exportPart = (part: Backup) => run('Sharing backup…', () => sharePart(part));
  const exportRecovery = () => run('Preparing recovery…', async () => {
    const now = dependencies.now();
    await dependencies.files.shareText(`tennis-recovery-${now.replace(/[:.]/g, '-')}.json`,
      recoveryFile(issues, now), 'application/json');
    setNotice('Recovery file prepared. Keep it private and save a backup of the readable records too.');
  });
  const restore = () => run('Reading backup…', async () => {
    const text = await dependencies.files.pickBackup();
    if (text !== null) setPanel({ kind: 'import', text, preview: await repo().previewImport(text) });
  });
  const importBackup = () => {
    if (panel?.kind !== 'import') return;
    const text = panel.text;
    return run('Restoring…', async () => {
      const result = await repo().importNew(text);
      await refreshPlayerRecords();
      setPanel(null); returnHome(); setNotice(`Restored ${result.newMatches} matches. Existing records were kept.`);
    });
  };
  return { exportBackup, exportPart, exportRecovery, restore, importBackup };
}
