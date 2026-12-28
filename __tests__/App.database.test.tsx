import { act, render, screen, userEvent } from '@testing-library/react-native';

import App from '../App';
import { initializeDatabase } from '../src/storage/database';
import { DatabaseInitializationError } from '../src/storage/errors';

jest.mock('../src/storage/database', () => ({
  initializeDatabase: jest.fn(),
}));

const mockedInitializeDatabase = jest.mocked(initializeDatabase);

describe('App database initialization', () => {
  beforeEach(() => {
    mockedInitializeDatabase.mockReset();
  });

  it('starts database initialization without waiting for navigation', async () => {
    let resolveInit: (() => void) | undefined;
    mockedInitializeDatabase.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveInit = resolve;
        }),
    );

    await render(<App />);

    expect(mockedInitializeDatabase).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('home-screen')).toBeNull();

    await act(async () => {
      resolveInit?.();
    });

    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
  });

  it('shows a safe error and Retry when initialization fails', async () => {
    mockedInitializeDatabase.mockRejectedValueOnce(new DatabaseInitializationError('unavailable'));
    mockedInitializeDatabase.mockResolvedValueOnce();

    const user = userEvent.setup();
    await render(<App />);

    expect(await screen.findByText('The app could not open its local data.')).toBeOnTheScreen();
    expect(screen.queryByText(/SQLITE|grammatikgym\.db|Error:/)).toBeNull();

    await user.press(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByTestId('home-screen')).toBeOnTheScreen();
    expect(mockedInitializeDatabase).toHaveBeenCalledTimes(2);
  });

  it('hides raw internal errors from the failure screen', async () => {
    mockedInitializeDatabase.mockRejectedValueOnce(
      new Error('SQLITE_CORRUPT C:\\secret\\grammatikgym.db'),
    );

    await render(<App />);

    expect(await screen.findByText('The app could not open its local data.')).toBeOnTheScreen();
    expect(screen.queryByText(/SQLITE_CORRUPT/)).toBeNull();
    expect(screen.queryByText(/secret/)).toBeNull();
  });

  it('shows the unsupported-schema message without exposing internals', async () => {
    mockedInitializeDatabase.mockRejectedValueOnce(new DatabaseInitializationError('unsupported'));

    await render(<App />);

    expect(
      await screen.findByText('This app version cannot open the saved data.'),
    ).toBeOnTheScreen();
  });
});
