import { describe, expect, it, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

describe('reading theme selection', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('applies the selected theme to the document element', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await screen.findByText('Sample Project: Active Reading & Synthesis');

    fireEvent.click(
      screen.getByRole('button', { name: /Reading mode theme:/i })
    );
    fireEvent.click(await screen.findByText('Sepia Study'));

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('sepia');
    });

    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    await screen.findByRole('button', { name: /Reading mode theme:/i });

    fireEvent.click(screen.getByRole('button', { name: /Reading mode theme:/i }));
    fireEvent.click(await screen.findByText('Midnight Ink'));

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });
  });
});
