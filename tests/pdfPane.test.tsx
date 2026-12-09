import { describe, expect, it, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from '../src/App';

describe('collapsible PDF pane', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('hides and re-shows the PDF viewer from the split toggle', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );

    const hideBtn = await screen.findByRole('button', { name: 'Hide PDF viewer' });
    expect(hideBtn.getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(hideBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Show PDF viewer' })).toBeInTheDocument();
    });
    const left = document.querySelector('.split-left') as HTMLElement;
    const right = document.querySelector('.split-right') as HTMLElement;
    expect(left.style.display).toBe('none');
    expect(right.style.width).toBe('100%');

    fireEvent.click(screen.getByRole('button', { name: 'Show PDF viewer' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Hide PDF viewer' })).toBeInTheDocument();
    });
    expect(left.style.display).not.toBe('none');
  });
});
