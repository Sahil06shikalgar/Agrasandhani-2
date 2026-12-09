export interface ActSection {
  number: string;
  heading: string;
  chapter: string | null;
  text: string;
}

export interface ActPack {
  id: string;
  title: string;
  shortTitle: string;
  year: number;
  aliases: string[];
  sourceUrl: string | null;
  asOn: string;
  packVersion: number;
  sectionCount: number;
  sections: ActSection[];
}

export interface ActCatalogueEntry {
  id: string;
  title: string;
  shortTitle: string;
  year: number;
  aliases: string[];
  available: boolean;
  sectionCount: number;
  sizeBytes: number;
  packVersion: number;
  asOn: string;
}

export interface ActCatalogue {
  generatedAt: string;
  asOn: string;
  acts: ActCatalogueEntry[];
}

export type ActInsertUnit =
  | { kind: 'whole' }
  | { kind: 'sections'; numbers: string[] };

export type ActInsertDestination = 'current-note' | 'new-note' | 'workspace-card';

export interface NoteInsertRequest {
  id: string;
  html: string;
  noteId?: string;
}
