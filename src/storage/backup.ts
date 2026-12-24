import type { Backup, MatchRecord, PlayerProfile } from './model.ts';

// Leave headroom for older, indented exports and individual very large matches.
export const maxImportBytes = 40_000_000;
export const maxRecordsPerPart = 10_000;
const targetPartBytes = 16_000_000;

export function checkBackupSize(bytes: number) {
  if (bytes > maxImportBytes) {
    throw new Error('This file exceeds 40 MB. Keep it and export numbered backups from the original device if possible.');
  }
}

export function utf8Size(text: string): number {
  // Count bytes without allocating a second copy of the whole file on a phone.
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const cp = text.codePointAt(i)!;
    if (cp < 0x80) bytes++;
    else if (cp < 0x800) bytes += 2;
    else if (cp < 0x10000) bytes += 3;
    else { bytes += 4; i++; } // A supplementary character spans two UTF-16 units.
  }
  return bytes;
}

export interface BackupPartInfo {
  number: number;
  total: number;
  excluded: number;
}

export function encodeBackup(part: Backup): string {
  const text = JSON.stringify(part);
  checkBackupSize(utf8Size(text));
  return text;
}

// Each file stands alone. Include the owner even if a previous file already
// contains that player, and keep profiles without matches in the export too.
export function planBackup(players: PlayerProfile[], matches: MatchRecord[], excluded: number): Backup[] {
  const exportedAt = new Date().toISOString();
  const profiles = new Map(players.map(p => [p.id, p]));
  const unused = new Set(profiles.keys());
  const parts: Backup[] = [];
  const included = new Set<string>();
  let bytes = 0;
  function beginPart() {
    // Keep the original identifier so existing JSON backups remain portable.
    const next: Backup = { schemaVersion: 1, application: 'tennis-tracker', exportedAt, players: [], matches: [] };
    parts.push(next);
    included.clear();
    // Reserve room for metadata and count a comma for each array element.
    bytes = utf8Size(JSON.stringify(next)) + 128;
    return next;
  }
  let part = beginPart();
  function add(player: PlayerProfile, match?: MatchRecord) {
    const matchSize = match ? utf8Size(JSON.stringify(match)) + 1 : 0;
    const profileSize = utf8Size(JSON.stringify(player)) + 1;
    let added = matchSize + (included.has(player.id) ? 0 : profileSize);
    if ((part.matches.length || part.players.length) && (
      bytes + added > targetPartBytes ||
      (match && part.matches.length >= maxRecordsPerPart) ||
      (!included.has(player.id) && part.players.length >= maxRecordsPerPart)
    )) {
      part = beginPart();
      added = matchSize + profileSize;
    }
    if (bytes + added > maxImportBytes) {
      throw new Error('A single match exceeds the backup limit. Keep this installation and its records. No complete backup was created.');
    }
    if (!included.has(player.id)) {
      part.players.push(player);
      included.add(player.id);
      unused.delete(player.id);
    }
    if (match) part.matches.push(match);
    bytes += added;
  }
  for (const match of matches) {
    const owner = profiles.get(match.players[0].id!);
    if (!owner) throw new Error('A match is missing its player profile.');
    add(owner, match);
  }
  for (const id of unused) add(profiles.get(id)!);
  if (parts.length > 1 || excluded) {
    parts.forEach((item, i) => { item.part = { number: i + 1, total: parts.length, excluded }; });
  }
  return parts;
}
