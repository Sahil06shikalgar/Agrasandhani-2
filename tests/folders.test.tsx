import { describe, expect, it, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

async function openLibrary() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
  await screen.findByText('Sample Project: Active Reading & Synthesis');
}

describe('home page folder management', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('creates a folder and subfolder, shows depth in breadcrumb, moves a project, deletes folder reparenting contents', async () => {
    await openLibrary();

    // Create root folder "Research"
    fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
    const draft = await screen.findByPlaceholderText('Folder name');
    fireEvent.change(draft, { target: { value: 'Research' } });
    fireEvent.keyDown(draft, { key: 'Enter' });

    // Folder appears in rail and breadcrumb shows it (no depth chip)
    await waitFor(() => {
      expect(screen.queryByText(/Depth \d/)).not.toBeInTheDocument();
      expect(document.querySelector('.library-breadcrumb')?.textContent).toContain('Research');
    });
    // Create subfolder "Civil" inside Research (navbar New Folder creates in current)
    fireEvent.click(screen.getByRole('button', { name: 'New folder' }));
    const subDraft = await screen.findByPlaceholderText('Folder name');
    fireEvent.change(subDraft, { target: { value: 'Civil' } });
    fireEvent.keyDown(subDraft, { key: 'Enter' });

    await waitFor(() => {
      const crumb = document.querySelector('.library-breadcrumb');
      expect(crumb?.textContent).toContain('Research');
      expect(crumb?.textContent).toContain('Civil');
    });

    // Move the sample project into Civil via the picker (from Home)
    fireEvent.click(screen.getAllByRole('button', { name: /^Home$/ }).at(-1)!);
    fireEvent.click(
      await screen.findByRole('button', { name: /Move Sample Project.*to folder/i })
    );
    const pickerCivil = (await screen.findAllByRole('button', { name: /Civil/ })).at(-1)!;
    fireEvent.click(pickerCivil);

    await waitFor(() => {
      expect(screen.getByText('Sample Project: Active Reading & Synthesis')).toBeInTheDocument();
    });

    // Delete Civil: project must survive, moving up to Research
    fireEvent.click(screen.getAllByRole('button', { name: /^Research/ }).at(-1)!);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete folder Civil' }));
    fireEvent.click(await screen.findByRole('button', { name: /Move contents up/i }));

    // Project was reparented to Research and survives the delete (view is already in Research).
    await waitFor(() => {
      const crumb = document.querySelector('.library-breadcrumb');
      expect(crumb?.textContent).toContain('Research');
      expect(crumb?.textContent).not.toContain('Civil');
    });
    expect(screen.getByText('Sample Project: Active Reading & Synthesis')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Civil/ })).not.toBeInTheDocument();
  });
});
