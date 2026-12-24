import { useState } from 'react';
import type { Backup } from '../storage/model.ts';
import type { ReadIssue } from '../storage/library.ts';
import type { BackupPartInfo } from '../storage/backup.ts';
import { Icon } from './Icon.tsx';
import { Button, Card, Heading, Notice, Row, Stack, T, useTheme } from './kit.tsx';

export function issueCount(count: number) {
  return count === 1 ? '1 record could not be read.' : `${count} records could not be read.`;
}

export function BackupSettings({ issues, busy, onBackup, onRestore, onRecovery, onRetry }: {
  issues: ReadIssue[];
  busy: boolean;
  onBackup: () => void;
  onRestore: () => void;
  onRecovery: () => void;
  onRetry: () => void;
}) {
  const c = useTheme();
  const [expanded, setExpanded] = useState(false);
  const partial = issues.length > 0;
  return <Card>
    <Row><Icon name="download" color={c.accent} /><T bold>Backup and restore</T></Row>
    {partial ? <>
      <Notice error>{issueCount(issues.length)} The originals are still on this device. They are excluded from the records backup.</Notice>
      {issues.some(i => i.reason === 'newer') && <T small>Some matches need a newer version of Tennis Notebook. Update the app before trying again.</T>}
      <Button compact disabled={busy} onPress={() => setExpanded(v => !v)}>
        {expanded ? 'Hide affected records' : 'Show affected records'}
      </Button>
      {expanded && issues.map(({ kind, row, reason }) => <T key={kind + row.id} small>
        {kind === 'match' ? 'Match' : 'Player'} · {row.id} · {reason === 'newer' ? 'Newer version' : reason === 'profile' ? 'Missing or unreadable player' : 'Unreadable data'}
      </T>)}
      <Button compact disabled={busy} onPress={onRetry}>Check records again</Button>
    </> : <T small muted>Save a copy of your records before moving phones or uninstalling.</T>}
    <Button icon="download" disabled={busy} onPress={onBackup}>{partial ? 'Back up readable records' : 'Back up all records'}</Button>
    {partial && <>
      <T small muted>Save the affected records separately for manual repair. This private file may include names and notes. Restore backup cannot open it.</T>
      <Button icon="download" disabled={busy} onPress={onRecovery}>Save recovery file</Button>
    </>}
    <Button icon="upload" disabled={busy} onPress={onRestore}>Restore backup</Button>
  </Card>;
}

export function BackupParts({ parts, busy, onSave }: {
  parts: Backup[]; busy: boolean; onSave: (part: Backup) => void;
}) {
  return <Stack>
    <Heading>Save all {parts.length} backup files</Heading>
    <T small>Save each numbered file outside the app. To restore the library, import each file once, in any order.</T>
    {!!parts[0]?.part?.excluded && <Notice error>Only readable records are included. Save the recovery file separately in Settings.</Notice>}
    {parts.map((part, i) => <Button key={i} icon="download" disabled={busy} onPress={() => onSave(part)}>
      {`Save part ${i + 1} of ${parts.length} · ${part.matches.length} matches`}
    </Button>)}
  </Stack>;
}

export function BackupPartNotice({ part }: { part: BackupPartInfo }) {
  return <>
    {part.total > 1 && <Notice>Part {part.number} of {part.total}. Import each numbered file separately to restore the whole collection.</Notice>}
    {part.excluded > 0 && <Notice error>Partial backup. {issueCount(part.excluded)} Those records were excluded at export.</Notice>}
  </>;
}
