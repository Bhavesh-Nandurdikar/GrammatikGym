import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  userEvent,
  within,
} from '@testing-library/react-native';

import App from '../App';
import { DEFAULT_PREFERENCES } from '../src/domain/preferences';
import {
  enqueuePreferenceSave,
  flushPreferenceWrites,
  loadUserPreferences,
  waitForPreferenceWrites,
} from '../src/storage/preferences';

jest.mock('../src/storage/database', () => ({
  initializeDatabase: jest.fn(() => Promise.resolve()),
}));

jest.mock('../src/storage/preferences', () => ({
  loadUserPreferences: jest.fn(),
  enqueuePreferenceSave: jest.fn(() => Promise.resolve()),
  flushPreferenceWrites: jest.fn(() => Promise.resolve()),
  waitForPreferenceWrites: jest.fn(() => Promise.resolve()),
  getUserSafePreferencesErrorMessage: jest.fn((error: unknown) =>
    error instanceof Error ? error.message : 'Preferences could not be loaded.',
  ),
}));

jest.mock('@react-native-community/slider', () => ({
  __esModule: true,
  default: jest.requireActual('./helpers/mockSlider').MockSlider,
}));

const mockedLoad = jest.mocked(loadUserPreferences);
const mockedSave = jest.mocked(enqueuePreferenceSave);
const mockedFlush = jest.mocked(flushPreferenceWrites);
const mockedWait = jest.mocked(waitForPreferenceWrites);

jest.useFakeTimers();

afterEach(() => {
  cleanup();
});

async function openSettings() {
  const user = userEvent.setup();
  await render(<App />);
  await act(async () => {
    await Promise.resolve();
    jest.runAllTimers();
  });
  await user.press(screen.getByRole('button', { name: 'Settings' }));
  await act(async () => {
    await Promise.resolve();
    jest.runAllTimers();
  });
  expect(await screen.findByText('A1')).toBeVisible();
  return user;
}

async function slideFocus(label: string, weight: number) {
  await act(async () => {
    fireEvent(screen.getByTestId(`focus-slider-${label}`), 'valueChange', weight + 1);
  });
}

async function completeFocus(label: string, weight: number) {
  await act(async () => {
    fireEvent(screen.getByTestId(`focus-slider-${label}`), 'slidingComplete', weight + 1);
    await Promise.resolve();
  });
}

describe('Settings preferences', () => {
  beforeEach(() => {
    mockedLoad.mockReset();
    mockedSave.mockReset();
    mockedFlush.mockReset();
    mockedWait.mockReset();
    mockedLoad.mockResolvedValue(DEFAULT_PREFERENCES);
    mockedSave.mockResolvedValue();
    mockedFlush.mockResolvedValue();
    mockedWait.mockResolvedValue();
  });

  it('shows the current learning level, duration and rebalanced focus percentages', async () => {
    await openSettings();

    const settings = screen.getByTestId('settings-screen');
    expect(within(settings).getByText('Settings')).toBeVisible();
    expect(within(settings).getByText('A1')).toBeVisible();
    expect(within(settings).getByRole('radio', { name: '10 minutes' })).toBeSelected();
    expect(
      within(settings).getByText('Relative emphasis. Percentages rebalance automatically.'),
    ).toBeVisible();
    expect(within(settings).getByText('Vocabulary: 40% · approximately 4 minutes')).toBeVisible();
    expect(within(settings).getByText('Grammar: 40% · approximately 4 minutes')).toBeVisible();
    expect(
      within(settings).getByText('Sentence building: 20% · approximately 2 minutes'),
    ).toBeVisible();
  });

  it('updates the preview when the daily duration changes', async () => {
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: '20 minutes' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText('Vocabulary: 40% · approximately 8 minutes')).toBeVisible();
    expect(screen.getByText('Grammar: 40% · approximately 8 minutes')).toBeVisible();
    expect(screen.getByText('Sentence building: 20% · approximately 4 minutes')).toBeVisible();
    expect(mockedSave).toHaveBeenCalledWith(expect.objectContaining({ dailyTrainingMinutes: 20 }));
  });

  it('shows percentages without minutes when No target is selected', async () => {
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: 'No target' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText('Vocabulary: 40%')).toBeVisible();
    expect(screen.getByText('Grammar: 40%')).toBeVisible();
    expect(screen.getByText('Sentence building: 20%')).toBeVisible();
    expect(screen.queryByText(/approximately/)).toBeNull();
  });

  it('rebalances percentages while a slider moves and saves only when sliding completes', async () => {
    await openSettings();

    await slideFocus('Vocabulary', 60);

    expect(screen.getByText('Vocabulary: 50% · approximately 5 minutes')).toBeVisible();
    expect(mockedSave).not.toHaveBeenCalled();

    await completeFocus('Vocabulary', 60);

    expect(mockedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        focusWeights: { vocabulary: 60, grammar: 40, sentenceBuilding: 20 },
      }),
    );
  });

  it('allows a single zero weight and rebalances the remaining percentages', async () => {
    await openSettings();

    await slideFocus('Vocabulary', 0);
    await completeFocus('Vocabulary', 0);

    expect(screen.getByText('Vocabulary: 0% · approximately 0 minutes')).toBeVisible();
    expect(screen.getByText('Grammar: 67% · approximately 7 minutes')).toBeVisible();
    expect(screen.getByText('Sentence building: 33% · approximately 3 minutes')).toBeVisible();
    expect(mockedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        focusWeights: { vocabulary: 0, grammar: 40, sentenceBuilding: 20 },
      }),
    );
  });

  it('prevents an all-zero focus configuration', async () => {
    mockedLoad.mockResolvedValue({
      ...DEFAULT_PREFERENCES,
      focusWeights: { vocabulary: 10, grammar: 0, sentenceBuilding: 0 },
    });
    await openSettings();

    await slideFocus('Vocabulary', 0);
    await completeFocus('Vocabulary', 0);

    expect(screen.getByText('Vocabulary: 100% · approximately 10 minutes')).toBeVisible();
    expect(mockedSave).not.toHaveBeenCalled();
  });

  it('restores balanced weights and preview values', async () => {
    mockedLoad.mockResolvedValue({
      ...DEFAULT_PREFERENCES,
      dailyTrainingMinutes: 20,
      focusWeights: { vocabulary: 10, grammar: 10, sentenceBuilding: 80 },
    });
    const user = await openSettings();

    expect(screen.getByText('Vocabulary: 10% · approximately 2 minutes')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Reset to balanced' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText('Vocabulary: 40% · approximately 8 minutes')).toBeVisible();
    expect(mockedSave).toHaveBeenCalledWith(
      expect.objectContaining({
        focusWeights: { vocabulary: 40, grammar: 40, sentenceBuilding: 20 },
      }),
    );
  });

  it('shows a safe load error without writing defaults', async () => {
    mockedLoad.mockRejectedValue(new Error('Preferences could not be loaded.'));
    const user = userEvent.setup();
    await render(<App />);
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });
    await user.press(screen.getByRole('button', { name: 'Settings' }));
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(screen.getByText('Preferences could not be loaded.')).toBeVisible();
    expect(screen.queryByText('A1')).toBeNull();
    expect(mockedSave).not.toHaveBeenCalled();
  });

  it('keeps failed saves recoverable with Retry and Discard unsaved changes', async () => {
    mockedSave.mockRejectedValueOnce(new Error('Preferences could not be saved.'));
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: '20 minutes' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText('Preferences could not be saved.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Discard unsaved changes' })).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: '20 minutes' })).toBeSelected();

    mockedSave.mockResolvedValueOnce();
    await user.press(screen.getByRole('button', { name: 'Retry' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.queryByText('Preferences could not be saved.')).toBeNull();
    expect(mockedSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ dailyTrainingMinutes: 20 }),
    );
  });

  it('discards unsaved changes after a failed save', async () => {
    mockedSave.mockRejectedValueOnce(new Error('Preferences could not be saved.'));
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: '30 minutes' }));
    await act(async () => {
      await Promise.resolve();
    });

    await user.press(screen.getByRole('button', { name: 'Discard unsaved changes' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole('radio', { name: '10 minutes' })).toBeSelected();
    expect(screen.queryByText('Preferences could not be saved.')).toBeNull();
  });

  it('saves completed changes before leaving Settings and restores the previous tab', async () => {
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: '20 minutes' }));
    await act(async () => {
      await Promise.resolve();
    });

    await user.press(screen.getByRole('button', { name: 'Back' }));
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(mockedSave).toHaveBeenCalledWith(expect.objectContaining({ dailyTrainingMinutes: 20 }));
    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
    expect(screen.queryByTestId('settings-screen')).toBeNull();
  });

  it('does not leave Settings when a save fails during navigation', async () => {
    const user = await openSettings();

    await slideFocus('Grammar', 10);
    mockedSave.mockRejectedValueOnce(new Error('Preferences could not be saved.'));

    await user.press(screen.getByRole('button', { name: 'Back' }));
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(screen.getByTestId('settings-screen')).toBeOnTheScreen();
    expect(screen.getByText('Preferences could not be saved.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Discard unsaved changes' })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Discard unsaved changes' }));
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
  });

  it('retries a failed navigation save and then leaves Settings', async () => {
    const user = await openSettings();

    await slideFocus('Grammar', 10);
    mockedSave.mockRejectedValueOnce(new Error('Preferences could not be saved.'));

    await user.press(screen.getByRole('button', { name: 'Back' }));
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(screen.getByTestId('settings-screen')).toBeOnTheScreen();

    mockedSave.mockResolvedValueOnce();
    await user.press(screen.getByRole('button', { name: 'Retry' }));
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
    expect(mockedSave).toHaveBeenLastCalledWith(
      expect.objectContaining({
        focusWeights: { vocabulary: 40, grammar: 10, sentenceBuilding: 20 },
      }),
    );
  });

  it('keeps the latest completed changes during rapid duration and navigation actions', async () => {
    let finishSave: (() => void) | undefined;
    mockedSave.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finishSave = resolve;
        }),
    );
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: '20 minutes' }));
    await user.press(screen.getByRole('radio', { name: '30 minutes' }));
    await act(async () => {
      await Promise.resolve();
    });

    await user.press(screen.getByRole('button', { name: 'Back' }));
    await user.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('settings-screen')).toBeOnTheScreen();

    await act(async () => {
      finishSave?.();
      await Promise.resolve();
    });
    await act(async () => {
      finishSave?.();
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(mockedSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ dailyTrainingMinutes: 30 }),
    );
    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
    expect(screen.queryByTestId('settings-screen')).toBeNull();
  });

  it('discards back to the latest successful save after a later save fails', async () => {
    let finishSuccessfulSave: (() => void) | undefined;
    mockedSave
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishSuccessfulSave = resolve;
          }),
      )
      .mockRejectedValueOnce(new Error('Preferences could not be saved.'));
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: '20 minutes' }));
    await user.press(screen.getByRole('radio', { name: '30 minutes' }));
    await act(async () => {
      finishSuccessfulSave?.();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByText('Preferences could not be saved.')).toBeVisible();
    expect(screen.getByRole('radio', { name: '30 minutes' })).toBeSelected();

    await user.press(screen.getByRole('button', { name: 'Discard unsaved changes' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole('radio', { name: '20 minutes' })).toBeSelected();
    expect(screen.queryByRole('radio', { name: '10 minutes' })).not.toBeSelected();
    expect(screen.queryByText('Preferences could not be saved.')).toBeNull();
  });

  it('waits for pending writes when leaving and reopening after returning to the original value', async () => {
    const pendingSaves: (() => void)[] = [];
    mockedSave.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          pendingSaves.push(resolve);
        }),
    );
    const user = await openSettings();

    await user.press(screen.getByRole('radio', { name: '20 minutes' }));
    await user.press(screen.getByRole('radio', { name: '10 minutes' }));
    await act(async () => {
      await Promise.resolve();
    });

    await user.press(screen.getByRole('button', { name: 'Back' }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId('settings-screen')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-screen')).toBeNull();

    await act(async () => {
      while (pendingSaves.length > 0) {
        pendingSaves.shift()?.();
        await Promise.resolve();
      }
      jest.runAllTimers();
    });

    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
    expect(mockedSave).toHaveBeenLastCalledWith(
      expect.objectContaining({ dailyTrainingMinutes: 10 }),
    );

    mockedLoad.mockClear();
    mockedWait.mockClear();
    await user.press(screen.getByRole('button', { name: 'Settings' }));
    await act(async () => {
      await Promise.resolve();
      jest.runAllTimers();
    });

    expect(mockedWait).toHaveBeenCalled();
    expect(mockedLoad).toHaveBeenCalled();
    expect(await screen.findByText('A1')).toBeVisible();
    expect(screen.getByRole('radio', { name: '10 minutes' })).toBeSelected();
  });
});
