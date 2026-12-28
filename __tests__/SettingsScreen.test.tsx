import { act, render, screen, userEvent, within } from '@testing-library/react-native';

import App from '../App';
import { DEFAULT_PREFERENCES } from '../src/domain/preferences';
import { enqueuePreferenceSave, loadUserPreferences } from '../src/storage/preferences';

jest.mock('../src/storage/database', () => ({
  initializeDatabase: jest.fn(() => Promise.resolve()),
}));

jest.mock('../src/storage/preferences', () => ({
  loadUserPreferences: jest.fn(),
  enqueuePreferenceSave: jest.fn(() => Promise.resolve()),
  flushPreferenceWrites: jest.fn(() => Promise.resolve()),
  getUserSafePreferencesErrorMessage: jest.fn((error: unknown) =>
    error instanceof Error ? error.message : 'Preferences could not be loaded.',
  ),
}));

jest.mock('@react-native-community/slider', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: function MockSlider(props: { accessibilityLabel?: string; value?: number }) {
      return React.createElement(View, {
        accessibilityRole: 'adjustable',
        accessibilityLabel: props.accessibilityLabel,
        accessibilityValue: { now: props.value },
      });
    },
  };
});

const mockedLoad = jest.mocked(loadUserPreferences);
const mockedSave = jest.mocked(enqueuePreferenceSave);

jest.useFakeTimers();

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
  return user;
}

describe('Settings preferences', () => {
  beforeEach(() => {
    mockedLoad.mockReset();
    mockedSave.mockReset();
    mockedLoad.mockResolvedValue(DEFAULT_PREFERENCES);
    mockedSave.mockResolvedValue();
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
    await openSettings();

    expect(screen.getByText('Preferences could not be loaded.')).toBeVisible();
    expect(screen.queryByText('A1')).toBeNull();
    expect(mockedSave).not.toHaveBeenCalled();
  });
});
