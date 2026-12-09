import { describe, expect, it, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

describe('dedicated settings page', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.removeAttribute('data-ui-scale');
  });

  it('opens from Library, applies theme, text size and app name', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await screen.findByText('Sample Project: Active Reading & Synthesis');

    fireEvent.click(screen.getByRole('button', { name: /open settings/i }));
    expect(await screen.findByText('Work embedding (invisible)')).toBeInTheDocument();
    expect(screen.getByText('Case API connection')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Sepia Study/i }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('sepia');
    });

    fireEvent.click(screen.getByRole('radio', { name: 'Large' }));
    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-ui-scale')).toBe('l');
    });

    const nameInput = screen.getByPlaceholderText('Agrasandhani');
    fireEvent.change(nameInput, { target: { value: 'My Chamber' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save app name' }));
    await waitFor(() => {
      expect(document.title).toBe('My Chamber');
    });

    fireEvent.click(screen.getAllByRole('button', { name: /^back$/i }).at(-1)!);
    await waitFor(() => {
      expect(screen.queryByText('Work embedding (invisible)')).not.toBeInTheDocument();
    });
  });

  it('hiding a tool in settings removes it from the workspace rail', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await screen.findByText('Sample Project: Active Reading & Synthesis');

    fireEvent.click(screen.getByRole('button', { name: /open settings/i }));
    const arrangeToggle = await screen.findByLabelText('Arrange cards in grid');
    fireEvent.click(arrangeToggle);
    // Saving settings reloads the project list briefly (overlay remounts) — await it.
    const backButtons = await screen.findAllByRole('button', { name: /^back$/i });
    fireEvent.click(backButtons.at(-1)!);

    fireEvent.click(screen.getByText('Sample Project: Active Reading & Synthesis'));
    await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });
    expect(screen.queryByRole('button', { name: 'Arrange cards' })).not.toBeInTheDocument();
  });

  it('opens from inside a project via the workspace navbar', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    fireEvent.click(await screen.findByRole('button', { name: /open settings/i }));
    expect(await screen.findByText('Storage & backup')).toBeInTheDocument();
  });
});
