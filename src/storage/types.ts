export type SqlValue = string | number | null;

export type DatabaseClient = {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: readonly SqlValue[]): Promise<void>;
  getFirstAsync<T>(source: string, params?: readonly SqlValue[]): Promise<T | null>;
  getAllAsync<T>(source: string, params?: readonly SqlValue[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  closeAsync(): Promise<void>;
};

export type OpenDatabase = (databaseName: string) => Promise<DatabaseClient>;

export type Migration = {
  version: number;
  name: string;
  up: (database: DatabaseClient) => Promise<void>;
};
