import { describe, expect, it, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/App';

describe('reading mode visibility', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('does not show the reading-mode switcher on the sign-in screen', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Agrasandhani' })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Reading mode theme:/i })
    ).not.toBeInTheDocument();

    // Still available after sign-in (Library topbar).
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    expect(
      await screen.findByRole('button', { name: /Reading mode theme:/i })
    ).toBeInTheDocument();


  });
});
