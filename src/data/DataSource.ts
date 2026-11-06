// The swappable data source (doc §Data source).
export interface DataSource {
  readonly label: string; // shown in the UI, e.g. "Folder: data" or "Dev server"
  list(): Promise<string[]>; // file names available (basenames)
  read(name: string): Promise<ArrayBuffer>; // case-insensitive basename lookup; rejects if missing
}
