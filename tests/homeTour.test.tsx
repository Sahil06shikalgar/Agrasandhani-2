import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

async function openLibrary() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
  await screen.findByText('Sample Project: Active Reading & Synthesis');
}

describe('home guided tour (Help button)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('opens from the Help button, advances, and closes', async () => {
    await openLibrary();

    fireEvent.click(
      screen.getByRole('button', { name: /Help: guided tour/i })
    );

    // Welcome step is a centered card; in jsdom (no layout) the
    // element-spotlight steps are skipped, leaving welcome + finish.
    expect(
      await screen.findByRole('dialog', { name: /guided tour/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Welcome to Agrasandhani Home/)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }));
    await waitFor(() => {
      expect(
        screen.queryByText(/Welcome to Agrasandhani Home/)
      ).not.toBeInTheDocument();
    });
    expect(screen.getByText(/You’re set/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Done$/i }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /guided tour/i })
      ).not.toBeInTheDocument();
    });
  });

  it('closes with Escape', async () => {
    await openLibrary();
    fireEvent.click(
      screen.getByRole('button', { name: /Help: guided tour/i })
    );
    await screen.findByText(/Welcome to Agrasandhani Home/);
    fireEvent.keyDown(
      screen.getByRole('dialog', { name: /guided tour/i }),
      { key: 'Escape' }
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: /guided tour/i })
      ).not.toBeInTheDocument();
    });
  });
});
