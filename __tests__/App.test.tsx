import { act, render, screen, userEvent, within } from '@testing-library/react-native';

import App from '../App';

jest.mock('../src/storage/database', () => ({
  initializeDatabase: jest.fn(() => Promise.resolve()),
}));

jest.mock('../src/storage/preferences', () => ({
  loadUserPreferences: jest.fn(() =>
    Promise.resolve({
      cefrLevel: 'A1',
      dailyTrainingMinutes: 10,
      focusWeights: { vocabulary: 40, grammar: 40, sentenceBuilding: 20 },
    }),
  ),
  enqueuePreferenceSave: jest.fn(() => Promise.resolve()),
  flushPreferenceWrites: jest.fn(() => Promise.resolve()),
  getUserSafePreferencesErrorMessage: jest.fn(() => 'Preferences could not be loaded.'),
}));

jest.mock('@react-native-community/slider', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    __esModule: true,
    default: function MockSlider(props: { accessibilityLabel?: string }) {
      return React.createElement(View, {
        accessibilityRole: 'adjustable',
        accessibilityLabel: props.accessibilityLabel,
      });
    },
  };
});

jest.useFakeTimers();

async function renderApp() {
  const user = userEvent.setup();
  await render(<App />);
  await act(async () => {
    await Promise.resolve();
    jest.runAllTimers();
  });
  return user;
}

describe('App navigation', () => {
  it('launches on the Home screen', async () => {
    await renderApp();

    expect(screen.getByRole('header', { name: 'GrammatikGym' })).toBeOnTheScreen();
    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Home' })).toBeSelected();
  });

  it('exposes all four navigation tabs', async () => {
    await renderApp();

    expect(screen.getByRole('button', { name: 'Home' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Learn' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Practice' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Progress' })).toBeOnTheScreen();
  });

  it('shows the matching placeholder when each tab is selected', async () => {
    const user = await renderApp();

    await user.press(screen.getByRole('button', { name: 'Learn' }));
    await act(() => {
      jest.runAllTimers();
    });
    expect(within(screen.getByTestId('learn-screen')).getByText('Learn')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Practice' }));
    await act(() => {
      jest.runAllTimers();
    });
    expect(within(screen.getByTestId('practice-screen')).getByText('Practice')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Progress' }));
    await act(() => {
      jest.runAllTimers();
    });
    expect(within(screen.getByTestId('progress-screen')).getByText('Progress')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Home' }));
    await act(() => {
      jest.runAllTimers();
    });
    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
  });

  it('does not open a duplicate screen when the active tab is selected again', async () => {
    const user = await renderApp();

    await user.press(screen.getByRole('button', { name: 'Home' }));
    await act(() => {
      jest.runAllTimers();
    });
    await user.press(screen.getByRole('button', { name: 'Home' }));
    await act(() => {
      jest.runAllTimers();
    });

    expect(screen.getAllByTestId('home-screen')).toHaveLength(1);
    expect(within(screen.getByTestId('home-screen')).getByText('Home')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Home' })).toBeSelected();
  });

  it('opens Settings from the shared header', async () => {
    const user = await renderApp();

    await user.press(screen.getByRole('button', { name: 'Settings' }));
    await act(() => {
      jest.runAllTimers();
    });

    expect(within(screen.getByTestId('settings-screen')).getByText('Settings')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Home' })).toBeNull();
  });

  it('restores the previous tab after leaving Settings', async () => {
    const user = await renderApp();

    await user.press(screen.getByRole('button', { name: 'Practice' }));
    await act(() => {
      jest.runAllTimers();
    });
    expect(within(screen.getByTestId('practice-screen')).getByText('Practice')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Settings' }));
    await act(() => {
      jest.runAllTimers();
    });
    expect(within(screen.getByTestId('settings-screen')).getByText('Settings')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Back' }));
    await act(() => {
      jest.runAllTimers();
    });

    expect(within(screen.getByTestId('practice-screen')).getByText('Practice')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Practice' })).toBeSelected();
    expect(screen.queryByTestId('settings-screen')).toBeNull();
  });
});
