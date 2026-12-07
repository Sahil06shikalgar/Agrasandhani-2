import { describe, expect, it, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';
import * as inAppBrowser from '../src/lib/inAppBrowser';

describe('Agrasandhani UI Flow Parity', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders AuthScreen and allows Demo Researcher sign-in to LibraryScreen', async () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Agrasandhani' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Demo Account/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Sample Project: Active Reading & Synthesis')
      ).toBeInTheDocument();
    });
  });

  it('opens a project into WorkspaceShell without Notespace or PDF note popups/navbar drawers', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));

    const projectCard = await screen.findByText(
      'Sample Project: Active Reading & Synthesis'
    );
    fireEvent.click(projectCard);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Workspace Cards \(2\)/i })
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole('tab', { name: /Notespace/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Page Notes/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Cite in Note/i)).not.toBeInTheDocument();
    expect(screen.getByText('Synthesis Principle')).toBeInTheDocument();
  });

  it('switches Reading Modes as themes across Auth, Library, and Workspace screens', async () => {
    render(<App />);

    const authSwitcher = screen.getByRole('button', {
      name: /Reading mode theme:/i,
    });
    fireEvent.click(authSwitcher);
    fireEvent.click(screen.getByRole('option', { name: /Sepia Study/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('sepia');

    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await waitFor(() => {
      expect(
        screen.getByText('Sample Project: Active Reading & Synthesis')
      ).toBeInTheDocument();
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('sepia');

    const libSwitcher = screen.getByRole('button', {
      name: /Reading mode theme: Sepia Study/i,
    });
    fireEvent.click(libSwitcher);
    fireEvent.click(screen.getByRole('option', { name: /Midnight Ink/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('renders Share project button on Library project tiles and inside Workspace', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));

    const shareBtn = await screen.findByRole('button', {
      name: 'Share project',
    });
    expect(shareBtn).toBeInTheDocument();

    fireEvent.click(
      screen.getByText('Sample Project: Active Reading & Synthesis')
    );
    await waitFor(() => {
      expect(
        screen.getAllByRole('button', { name: 'Share project' }).length
      ).toBeGreaterThan(0);
    });
  });

  it('removes PDF Tools strip & cloud buttons from Home, opens Web Page via inAppBrowser, and provides project search', async () => {
    const spy = vi.spyOn(inAppBrowser, 'openInAppBrowser').mockResolvedValue();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));

    await screen.findByText('Sample Project: Active Reading & Synthesis');

    expect(screen.queryByRole('region', { name: 'PDF Tools' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dropbox' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Box' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'OneDrive' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Web Page/i }));
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();

    fireEvent.click(screen.getByText('Sample Project: Active Reading & Synthesis'));
    const findBtn = await screen.findByRole('button', { name: 'Find in project' });
    fireEvent.click(findBtn);

    const searchInput = await screen.findByPlaceholderText(
      /Find in workspace excerpts and ideas/i
    );
    fireEvent.change(searchInput, { target: { value: 'Synthesis' } });
    await waitFor(() => {
      expect(screen.getByText(/Ideas \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Excerpts \(1\)/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Notes \(/i)).not.toBeInTheDocument();
  });
});
