import { act, render, screen, userEvent, within } from '@testing-library/react-native';

import App from '../App';
import type { CurriculumGroup } from '../src/domain/curriculum';
import { DEFAULT_PREFERENCES } from '../src/domain/preferences';
import { loadCurriculum } from '../src/storage/curriculum';
import { loadUserPreferences } from '../src/storage/preferences';

jest.mock('../src/storage/database', () => ({
  initializeDatabase: jest.fn(() => Promise.resolve()),
}));

jest.mock('../src/storage/curriculum', () => ({
  loadCurriculum: jest.fn(),
}));

jest.mock('../src/storage/preferences', () => ({
  loadUserPreferences: jest.fn(),
  enqueuePreferenceSave: jest.fn(() => Promise.resolve()),
  flushPreferenceWrites: jest.fn(() => Promise.resolve()),
  waitForPreferenceWrites: jest.fn(() => Promise.resolve()),
  getUserSafePreferencesErrorMessage: jest.fn(() => 'Preferences could not be loaded.'),
}));

jest.mock('@react-native-community/slider', () => ({
  __esModule: true,
  default: jest.requireActual('./helpers/mockSlider').MockSlider,
}));

jest.useFakeTimers();

const mockedLoadCurriculum = jest.mocked(loadCurriculum);
const mockedLoadPreferences = jest.mocked(loadUserPreferences);

const GROUPS: CurriculumGroup[] = [
  {
    id: 'grammar-group.articles',
    title: 'Nouns and articles',
    skills: [
      { id: 'grammar.noun-gender', title: 'Noun gender', objective: 'Recognise noun gender.' },
      {
        id: 'grammar.definite-articles',
        title: 'Definite articles',
        objective: 'Use der, die and das.',
      },
    ],
  },
  {
    id: 'grammar-group.questions',
    title: 'Questions',
    skills: [
      { id: 'grammar.question-words', title: 'Question words', objective: 'Ask for information.' },
    ],
  },
];

async function settle() {
  await act(async () => {
    await Promise.resolve();
    jest.runAllTimers();
  });
}

async function openLearn() {
  const user = userEvent.setup();
  await render(<App />);
  await settle();
  await user.press(screen.getByRole('button', { name: 'Learn' }));
  await settle();
  return user;
}

describe('Learn screen', () => {
  beforeEach(() => {
    mockedLoadCurriculum.mockReset().mockResolvedValue(GROUPS);
    mockedLoadPreferences.mockReset().mockResolvedValue(DEFAULT_PREFERENCES);
  });

  it('shows the current level and collapsed groups in order', async () => {
    await openLearn();
    const learn = within(screen.getByTestId('learn-screen'));

    expect(learn.getByText('Level A1')).toBeVisible();
    expect(mockedLoadCurriculum).toHaveBeenCalledWith('A1');
    const groups = learn.getAllByRole('button');
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveAccessibleName('Nouns and articles');
    expect(groups[1]).toHaveAccessibleName('Questions');
    expect(groups[0]).toBeCollapsed();
    expect(groups[1]).toBeCollapsed();
    expect(learn.queryByText('Noun gender')).toBeNull();
  });

  it('expands several groups at once and collapses them independently', async () => {
    const user = await openLearn();

    await user.press(screen.getByRole('button', { name: 'Nouns and articles' }));
    await user.press(screen.getByRole('button', { name: 'Questions' }));
    expect(screen.getByRole('button', { name: 'Nouns and articles' })).toBeExpanded();
    expect(screen.getByRole('button', { name: 'Questions' })).toBeExpanded();
    expect(screen.getByText('Noun gender')).toBeVisible();
    expect(screen.getByText('Use der, die and das.')).toBeVisible();
    expect(screen.getByText('Ask for information.')).toBeVisible();

    await user.press(screen.getByRole('button', { name: 'Nouns and articles' }));
    expect(screen.getByRole('button', { name: 'Nouns and articles' })).toBeCollapsed();
    expect(screen.queryByText('Noun gender')).toBeNull();
    expect(screen.getByText('Question words')).toBeVisible();
  });

  it('adds no lesson, lock or progress controls to an expanded group', async () => {
    const user = await openLearn();
    await user.press(screen.getByRole('button', { name: 'Nouns and articles' }));
    const learn = within(screen.getByTestId('learn-screen'));

    expect(learn.getAllByRole('button')).toHaveLength(2);
    expect(learn.queryByText(/start|locked|unlock|progress|master|complete|%/i)).toBeNull();
  });

  it('keeps groups expanded after changing tabs and visiting Settings', async () => {
    const user = await openLearn();
    await user.press(screen.getByRole('button', { name: 'Questions' }));

    await user.press(screen.getByRole('button', { name: 'Practice' }));
    await settle();
    await user.press(screen.getByRole('button', { name: 'Learn' }));
    await settle();
    expect(screen.getByRole('button', { name: 'Questions' })).toBeExpanded();

    await user.press(screen.getByRole('button', { name: 'Settings' }));
    await settle();
    await user.press(screen.getByRole('button', { name: 'Back' }));
    await settle();
    expect(screen.getByRole('button', { name: 'Questions' })).toBeExpanded();
    expect(mockedLoadCurriculum).toHaveBeenCalledTimes(1);
  });

  it('shows only the heading while the curriculum loads', async () => {
    let finishLoading: ((groups: CurriculumGroup[]) => void) | undefined;
    mockedLoadCurriculum.mockReturnValue(
      new Promise((resolve) => {
        finishLoading = resolve;
      }),
    );
    await openLearn();
    const learn = within(screen.getByTestId('learn-screen'));

    expect(learn.getByText('Learn')).toBeVisible();
    expect(learn.queryByText('Level A1')).toBeNull();
    expect(learn.queryByRole('button')).toBeNull();

    await act(async () => {
      finishLoading?.(GROUPS);
    });
    expect(learn.getByText('Level A1')).toBeVisible();
  });

  it('explains when the level has no skills', async () => {
    mockedLoadPreferences.mockResolvedValue({ ...DEFAULT_PREFERENCES, cefrLevel: 'B1' });
    mockedLoadCurriculum.mockResolvedValue([]);
    await openLearn();

    expect(screen.getByText('Level B1')).toBeVisible();
    expect(screen.getByText('No grammar skills are available for this level.')).toBeVisible();
  });

  it.each([
    ['curriculum', () => mockedLoadCurriculum.mockRejectedValueOnce(new Error('SQLITE_ERROR'))],
    ['preferences', () => mockedLoadPreferences.mockRejectedValueOnce(new Error('SQLITE_ERROR'))],
  ])('shows a safe error when %s cannot be read and recovers with Retry', async (_name, fail) => {
    fail();
    const user = await openLearn();

    expect(screen.getByText('The curriculum could not be loaded.')).toBeVisible();
    expect(screen.queryByText(/SQLITE/)).toBeNull();

    await user.press(screen.getByRole('button', { name: 'Retry' }));
    await settle();
    expect(screen.queryByText('The curriculum could not be loaded.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Questions' })).toBeCollapsed();
  });
});
