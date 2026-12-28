import type { MatchRepository } from '../storage/repository.ts';
import type { MatchRecord } from '../storage/model.ts';
import type { MatchPDFExtras, MatchPDFVariant } from '../reports/matchPDFOptions.ts';
import type { PlayerPerformanceReport } from '../reports/playerPerformance.ts';

export interface PreparedPDF { uri: string; filename: string; canView: boolean }

export interface NotebookFiles {
  shareText(filename: string, contents: string, mimeType: string): Promise<void>;
  pickBackup(): Promise<string | null>;
  // A null result means the platform delivered a download directly.
  exportMatchPDF(record: MatchRecord, variant: MatchPDFVariant, extras: MatchPDFExtras): Promise<PreparedPDF | null>;
  exportPlayerPDF(report: PlayerPerformanceReport): Promise<PreparedPDF | null>;
  sharePlayerPDF?: (report: PlayerPerformanceReport) => Promise<void>;
  viewPDF(pdf: PreparedPDF): Promise<void>;
  sharePDF(pdf: PreparedPDF): Promise<void>;
}

export type NotebookRepository = Pick<MatchRepository,
  'observationFavourites' | 'setObservationFavourites' | 'library' | 'resumeId' | 'setResumeId' | 'getMatch' | 'createMatch' | 'startMatch' | 'saveMatch' |
  'deleteMatch' | 'renamePlayer' | 'deletePlayer' | 'backupParts' | 'previewImport' | 'importNew'>;

export interface NotebookDependencies {
  openRepository(): Promise<NotebookRepository>;
  createId(): string;
  now(): string;
  files: NotebookFiles;
}

export type RunOperation = (label: string, operation: () => Promise<void>) => Promise<void>;
