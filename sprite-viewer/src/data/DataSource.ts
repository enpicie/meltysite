// The swappable data source (doc §Data source).
export interface DataSource {
  readonly label: string; // shown in the UI, e.g. "Dev server"
  /**
   * Basenames of the files at the top level of the source (phase-2-poc.md §DataSource, D3: the
   * roster is built from these). It was also listTopLevel() until dispatch 2026-11-23 merged the two.
   */
  list(): Promise<string[]>;
  read(name: string): Promise<ArrayBuffer>; // case-insensitive basename lookup; rejects if missing
}
