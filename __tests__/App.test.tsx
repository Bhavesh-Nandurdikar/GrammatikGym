import { render, screen } from '@testing-library/react-native';

import App from '../App';

describe('App', () => {
  it('renders the GrammatikGym home screen', async () => {
    await render(<App />);

    expect(screen.getByTestId('home-screen')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'GrammatikGym' })).toBeOnTheScreen();
  });
});
