import type { SQLiteDatabase } from 'expo-sqlite';

import type { DatabaseClient, SqlValue } from './types';

function wrapExpoDatabase(database: SQLiteDatabase): DatabaseClient {
  return {
    execAsync(source) {
      return database.execAsync(source);
    },
    async runAsync(source, params = []) {
      await database.runAsync(source, [...params]);
    },
    getFirstAsync<T>(source: string, params: readonly SqlValue[] = []) {
      return database.getFirstAsync<T>(source, [...params]);
    },
    getAllAsync<T>(source: string, params: readonly SqlValue[] = []) {
      return database.getAllAsync<T>(source, [...params]);
    },
    withTransactionAsync(task) {
      return database.withTransactionAsync(task);
    },
    closeAsync() {
      return database.closeAsync();
    },
  };
}

export async function openExpoDatabase(databaseName: string): Promise<DatabaseClient> {
  const SQLite = await import('expo-sqlite');
  const database = await SQLite.openDatabaseAsync(databaseName);
  return wrapExpoDatabase(database);
}
