// The swappable data source.
export interface DataSource {
  readonly label: string; // shown in the UI, e.g. "Dev server"
  /**
   * Basenames of the files at the top level of the source (the roster is built from these).
   */
  list(): Promise<string[]>;
  read(name: string): Promise<ArrayBuffer>; // case-insensitive basename lookup; rejects if missing
}
