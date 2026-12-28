export type DatabaseInitFailureKind = 'unavailable' | 'unsupported';

export class DatabaseInitializationError extends Error {
  readonly kind: DatabaseInitFailureKind;

  constructor(kind: DatabaseInitFailureKind) {
    super(
      kind === 'unsupported'
        ? 'This app version cannot open the saved data.'
        : 'The app could not open its local data.',
    );
    this.name = 'DatabaseInitializationError';
    this.kind = kind;
  }
}

export function getDatabaseInitFailureKind(error: unknown): DatabaseInitFailureKind {
  if (error instanceof DatabaseInitializationError) {
    return error.kind;
  }

  return 'unavailable';
}

export function getUserSafeDatabaseErrorMessage(kind: DatabaseInitFailureKind): string {
  return new DatabaseInitializationError(kind).message;
}
