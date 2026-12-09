import { describe, expect, it, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from '../src/App';
import * as inAppBrowser from '../src/lib/inAppBrowser';

vi.mock('../src/lib/acts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/acts')>();
  const entry = {
    id: 'test-act',
    title: 'Test Bare Act',
    shortTitle: 'Test Act',
    year: 2026,
    aliases: [],
    available: true,
    sectionCount: 1,
    sizeBytes: 120,
    packVersion: 1,
    asOn: '2026-01-01',
  };
  const pack = {
    ...entry,
    sourceUrl: null,
    sections: [
      {
        number: '1',
        heading: 'Short title',
        chapter: null,
        text: 'This Act may be called the Test Act.',
      },
    ],
  };
  return {
    ...actual,
    loadActCatalogue: async () => ({
      generatedAt: '2026-01-01',
      asOn: '2026-01-01',
      acts: [entry],
    }),
    loadActPack: async () => pack,
    listDownloadedActIds: async () => [entry.id],
  };
});

vi.mock('../src/lib/courtApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/courtApi')>();
  const fakeCase = {
    cnr: 'DLST010012345678',
    case_type: 'CS',
    display_case_no: '123/2024',
    filing_date: '2024-01-15',
    registration_date: '2024-01-20',
    next_hearing_date: '2026-12-20',
    hearing_purpose: 'Evidence',
    stage: 'Evidence',
    status: 'Pending',
    court_name: 'District Court, Test City',
    courtroom: 'Court 4',
    judge: 'A. Judge',
    parties: 'Asha Rao v. State',
    advocates: 'Adv. Mehta',
    source_url: 'https://example.com/case/DLST010012345678',
    fetched_at: '2026-12-09T10:00:00',
    last_changed_at: null,
    stale: false,
    source_code: 'DLST',
  };
  return {
    ...actual,
    searchCases: async () => [fakeCase],
    fetchCaseByCnr: async () => fakeCase,
  };
});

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

  it('opens Court Cases from the Home rail in view-only mode', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await screen.findByText('Sample Project: Active Reading & Synthesis');

    fireEvent.click(screen.getByRole('button', { name: 'Court Cases' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Court case lookup',
    });
    const input = within(dialog).getByLabelText('CNR or party name');
    fireEvent.change(input, { target: { value: 'Asha Rao' } });
    const form = input.closest('form');
    expect(form).not.toBeNull();
    fireEvent.submit(form as HTMLFormElement);

    expect(
      await within(dialog).findByText(/CS 123\/2024/)
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Open a project to save this case/i)
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Add to Workspace' })
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: 'Add to Note' })
    ).not.toBeInTheDocument();
  });

  it('opens a project into WorkspaceShell with shared Workspace/Notes navbar and no PDF note popups', async () => {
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
    expect(screen.getByRole('button', { name: /Notes \(2\)/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Page Notes/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Cite in Note/i)).not.toBeInTheDocument();
    expect(screen.getByText('Synthesis Principle')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Notes \(2\)/i }));
    await waitFor(() => {
      expect(screen.getByText(/Research Synthesis \(Sample Note\)/i)).toBeInTheDocument();
    });
  });

  it('shows Workspace pen options in the navbar when the floating pen is selected', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );

    const penBtn = await screen.findByTitle('Draw freehand notes on workspace');
    fireEvent.click(penBtn);

    const colorBtn = await screen.findByRole('button', { name: 'Ink color #2563eb' });
    expect(colorBtn.closest('[data-pane-tool-options]')).not.toBeNull();
    expect(colorBtn.closest('.workspace-unified-navbar')).not.toBeNull();
    expect(
      document
        .querySelector('.floating-right-rail')
        ?.querySelector('[aria-label="Ink color #2563eb"]')
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: /Toggle Apple Pencil palm rejection/i })
    ).toBeInTheDocument();

    fireEvent.click(penBtn);
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Ink color #2563eb' })
      ).not.toBeInTheDocument();
    });
  });

  it('shows Notes pen/eraser options in the navbar when floating tools are selected', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    fireEvent.click(await screen.findByRole('button', { name: /Notes \(2\)/i }));

    const penBtn = await screen.findByRole('button', {
      name: 'Toggle pen drawing mode',
    });
    fireEvent.click(penBtn);

    const colorBtn = await screen.findByRole('button', { name: 'Pen color #2563eb' });
    expect(colorBtn.closest('[data-pane-tool-options]')).not.toBeNull();
    expect(
      document
        .querySelector('.floating-right-rail')
        ?.querySelector('[aria-label="Pen color #2563eb"]')
    ).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: 'Notes ink eraser' })
    );
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Pen color #2563eb' })
      ).not.toBeInTheDocument();
    });
    const pencilBtn = screen.getByRole('button', {
      name: /Toggle Apple Pencil palm rejection/i,
    });
    expect(pencilBtn.closest('[data-pane-tool-options]')).not.toBeNull();
  });

  it('switches Reading Modes as themes across Library and Workspace screens (not Auth)', async () => {
    render(<App />);

    // Reading-mode switcher must not appear on the sign-in/register screen.
    expect(
      screen.queryByRole('button', { name: /Reading mode theme:/i })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await waitFor(() => {
      expect(
        screen.getByText('Sample Project: Active Reading & Synthesis')
      ).toBeInTheDocument();
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    const libSwitcher = screen.getByRole('button', {
      name: /Reading mode theme:/i,
    });
    fireEvent.click(libSwitcher);
    fireEvent.click(screen.getByRole('option', { name: /Sepia Study/i }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('sepia');
  });

  it('uses the agrasandhani. serif wordmark on Auth and Library', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Agrasandhani' }).className).toContain(
      'brand-wordmark'
    );
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await screen.findByText('Sample Project: Active Reading & Synthesis');
    expect(document.querySelector('.topbar-brand')?.className).toContain(
      'brand-wordmark'
    );
  });

  it('lets Notes pick a paper colour and document font per note', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    fireEvent.click(await screen.findByRole('button', { name: /Notes \(2\)/i }));

    fireEvent.click(
      await screen.findByRole('button', { name: /Choose your paper/i })
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Paper Midnight Black' })
    );
    await waitFor(() => {
      expect(
        document.querySelector<HTMLElement>('.notes-canvas-stage')?.style
          .backgroundColor
      ).toBe('rgb(32, 32, 32)');
    });

    const fontSelect = screen.getByLabelText(/Document font/i);
    fireEvent.change(fontSelect, {
      target: { value: '"EB Garamond", Georgia, serif' },
    });
    await waitFor(() => {
      expect(
        screen.getByLabelText(/Rich text notes editor/i).style.fontFamily
      ).toContain('EB Garamond');
    });
  });

  it('renders one unified navbar spanning PDF and Workspace panes', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );

    await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });
    const navbars = document.querySelectorAll('.workspace-unified-navbar');
    expect(navbars).toHaveLength(1);
    expect(navbars[0].querySelector('.pdf-toolbar')).not.toBeNull();
    expect(navbars[0].querySelector('.right-pane-tabs')).toBeNull();
    expect(document.querySelector('.pdf-toolbar')).toBe(
      navbars[0].querySelector('.pdf-toolbar')
    );
    // Exactly one theme switcher in the workspace screen now.
    expect(
      screen.getAllByRole('button', { name: /Reading mode theme/i })
    ).toHaveLength(1);
    // Simplified navbar: zoom steppers collapse into the zoom % select
    // in compact (split-pane) width.
    expect(screen.queryByTitle('Zoom in (up to 200%)')).toBeNull();
    expect(screen.queryByTitle('Zoom out')).toBeNull();
    expect(
      screen.getByLabelText('PDF zoom percentage')
    ).toBeInTheDocument();
  });

  it('renders branded loading, error, and success pages', async () => {
    const { LoadingPage, ErrorPage, SuccessPage } = await import(
      '../src/components/common/StatusPages'
    );
    const onRetry = vi.fn();
    const onPrimary = vi.fn();

    const first = render(<LoadingPage message="Opening your library…" />);
    expect(screen.getByText(/agrasandhani\./i)).toBeInTheDocument();
    expect(screen.getByText(/Opening your library/i)).toBeInTheDocument();
    first.unmount();

    const second = render(
      <ErrorPage
        title="Couldn't open this PDF"
        message="The file is damaged."
        onRetry={onRetry}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    second.unmount();

    render(
      <SuccessPage
        title="PDF merged"
        message="Your documents are combined."
        primaryLabel="Open merged PDF"
        onPrimary={onPrimary}
      />
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Open merged PDF' })
    );
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });

  it('zooms the PDF with trackpad ctrl-wheel and gesture pinch', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });

    const zoomValue = () =>
      parseInt(
        (
          screen.getByLabelText(
            'PDF zoom percentage'
          ) as HTMLSelectElement
        ).value || '0',
        10
      );
    const scroller = document.querySelector('.pdf-scroller');
    expect(scroller).not.toBeNull();
    const before = zoomValue();

    // Smooth zoom: ctrl-wheel previews via transform and commits on idle —
    // dispatch once, then await the committed scale.
    scroller!.dispatchEvent(
      new WheelEvent('wheel', {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
        deltaY: -200,
        clientX: 100,
        clientY: 100,
      })
    );
    await waitFor(
      () => {
        expect(zoomValue()).toBeGreaterThan(before);
      },
      { timeout: 3000 }
    );

    const afterWheel = zoomValue();
    const gesture = (type: string, scale?: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(ev, { scale, clientX: 100, clientY: 100 });
      scroller!.dispatchEvent(ev);
    };
    await waitFor(
      () => {
        gesture('gesturestart', 1);
        gesture('gesturechange', 0.6);
        gesture('gestureend', 0.6);
        expect(zoomValue()).toBeLessThan(afterWheel);
      },
      { timeout: 3000 }
    );
  });

  it('uses one unified fixed navbar in Workspace with tool controls in the floating rail', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );

    await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });
    expect(document.querySelector('.ws-toolbar')).toBeNull();

    const rail = document.querySelector<HTMLElement>('.floating-right-rail');
    expect(rail).not.toBeNull();
    const railButtons = within(rail!);
    fireEvent.click(railButtons.getByRole('button', { name: 'Add Note' }));
    expect(
      await screen.findByPlaceholderText(/Idea title/i)
    ).toBeInTheDocument();

    expect(railButtons.getByRole('button', { name: /Arrange/i })).toBeInTheDocument();
    fireEvent.click(railButtons.getByRole('button', { name: 'List view' }));
    await waitFor(() => {
      expect(document.querySelector('.ws-list-view')).not.toBeNull();
    });

    // The rail must stay mounted in list view so the user can get back.
    expect(
      screen.getByRole('button', { name: 'Canvas view' })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Canvas view' }));
    await waitFor(() => {
      expect(document.querySelector('.ws-list-view')).toBeNull();
      expect(document.querySelector('.ws-canvas-viewport')).not.toBeNull();
    });
  });

  it('moves the split separator with a finger drag', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });

    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        width: 1000,
        height: 800,
        right: 1000,
        bottom: 800,
        toJSON: () => ({}),
      } as DOMRect);
    try {
      const separator = screen.getByRole('separator', { name: 'Resize panes' });
      const dispatchTouch = (
        type: 'pointerdown' | 'pointermove' | 'pointerup',
        clientX: number
      ) => {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(ev, {
          pointerId: 9,
          pointerType: 'touch',
          clientX,
          clientY: 200,
          width: 30,
          height: 30,
          isPrimary: true,
        });
        separator.dispatchEvent(ev);
      };
      dispatchTouch('pointerdown', 520);
      dispatchTouch('pointermove', 650);
      dispatchTouch('pointerup', 650);
      await waitFor(() => {
        expect(
          document.querySelector<HTMLElement>('.split-left')?.style.width
        ).toBe('65%');
      });
    } finally {
      rectSpy.mockRestore();
    }
  });

  it('closes the Bare Acts drawer after inserting into Workspace', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });

    const handle = screen.getByRole('button', {
      name: 'Drag to open Indian bare acts',
    });
    fireEvent.click(handle);
    fireEvent.click(await screen.findByText(/Test Bare Act/i));

    // Explicit close button collapses the left drawer.
    fireEvent.click(
      await screen.findByRole('button', { name: 'Close Indian bare acts' })
    );
    await waitFor(() => {
      expect(handle.getAttribute('aria-expanded')).toBe('false');
    });
    fireEvent.click(handle);

    // Search by section number, select it, then insert that section.
    const sectionInput = await screen.findByLabelText('Section number');
    fireEvent.change(sectionInput, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find section' }));
    fireEvent.click(
      await screen.findByRole('radio', { name: 'Workspace' })
    );
    fireEvent.click(screen.getByRole('button', { name: /Insert \(/i }));

    await waitFor(
      () => {
        expect(handle.getAttribute('aria-expanded')).toBe('false');
      },
      { timeout: 3000 }
    );
    expect(
      document.querySelector('.acts-drawer-left.open')
    ).toBeNull();
    expect(
      document.querySelector('.acts-drawer-left .acts-drawer-panel')
    ).toBeNull();
  });

  it('links Workspace cards and a note paragraph with the Magic Pencil', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );
    await screen.findByRole('button', { name: /Workspace Cards \(2\)/i });

    const wsRail = document.querySelector<HTMLElement>('.ws-shell .floating-right-rail');
    expect(wsRail).not.toBeNull();
    fireEvent.click(
      within(wsRail!).getByRole('button', { name: 'Magic Pencil connections' })
    );

    const excerptStar = await screen.findByRole('button', {
      name: /Space link endpoint.*Active Reading/i,
    });
    fireEvent.click(excerptStar);
    const ideaStar = await screen.findByRole('button', {
      name: /Space link endpoint.*Synthesis Principle/i,
    });
    fireEvent.click(ideaStar);

    await waitFor(() => {
      expect(ideaStar.getAttribute('title')).toContain('1 connection');
    });

    // Notes: tap a paragraph with the Magic Pencil, then complete on a card.
    fireEvent.click(screen.getByRole('button', { name: /Notes \(2\)/i }));
    await screen.findByLabelText(/Rich text notes editor/i);
    const notesRail = document.querySelector<HTMLElement>(
      '.notes-editor-shell .floating-right-rail'
    );
    expect(notesRail).not.toBeNull();
    const notesMagic = within(notesRail!).getByRole('button', {
      name: 'Magic Pencil connections',
    });
    // Magic Pencil is global: already active from Workspace, so only
    // activate it here if it is not already on.
    if (notesMagic.getAttribute('aria-pressed') !== 'true') {
      fireEvent.click(notesMagic);
    }
    fireEvent.click(screen.getByText(/Welcome to/i));

    await waitFor(() => {
      expect(screen.getByText(/Linking from/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Workspace Cards \(2\)/i }));
    const excerptStarAgain = await screen.findByRole('button', {
      name: /Space link endpoint.*Active Reading/i,
    });
    fireEvent.click(excerptStarAgain);

    fireEvent.click(screen.getByRole('button', { name: /Notes \(2\)/i }));
    await waitFor(() => {
      const noteStar = screen.getByRole('button', {
        name: /Space link endpoint.*Welcome/i,
      });
      expect(noteStar.getAttribute('title')).toContain('1 connection');
    });
  });

  it('toggles Pen/Eraser on Pencil double-tap in Workspace', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );

    fireEvent.click(
      await screen.findByTitle('Draw freehand notes on workspace')
    );
    expect(
      await screen.findByRole('button', { name: 'Ink color #2563eb' })
    ).toBeInTheDocument();

    const viewport = document.querySelector('.ws-canvas-viewport');
    expect(viewport).not.toBeNull();
    const penEvent = (type: 'pointerdown' | 'pointerup', x: number, y: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(ev, {
        pointerId: 7,
        pointerType: 'pen',
        clientX: x,
        clientY: y,
        pressure: 0.5,
        width: 1,
        height: 1,
        isPrimary: true,
      });
      viewport!.dispatchEvent(ev);
    };
    const tapDown = (x: number, y: number) => penEvent('pointerdown', x, y);
    const tapUp = (x: number, y: number) => penEvent('pointerup', x, y);

    tapDown(200, 200);
    tapUp(200, 200);
    tapDown(205, 200);
    tapUp(205, 200);

    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Ink color #2563eb' })
      ).not.toBeInTheDocument();
    });
    expect(
      document.querySelector('[data-pane-tool-options]')?.textContent
    ).toContain('Eraser');

    // Instinctive double-tap erasing must not flip back to Pen.
    tapDown(210, 200);
    tapUp(210, 200);
    tapDown(212, 200);
    tapUp(212, 200);

    await waitFor(() => {
      expect(
        document.querySelector('[data-pane-tool-options]')?.textContent
      ).toContain('Eraser');
    });
    expect(
      screen.queryByRole('button', { name: 'Ink color #2563eb' })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Draw freehand notes on workspace'));
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Ink color #2563eb' })
      ).toBeInTheDocument();
    });
  });

  it('lets the user move PDFs up/down in the merge order', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    fireEvent.click(
      await screen.findByText('Sample Project: Active Reading & Synthesis')
    );

    fireEvent.click(
      await screen.findByTitle('PDF Tools (Pages, Merge, Compare, Export)')
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Merge' }));

    const orderList = () =>
      document.querySelector('.merge-order-list')?.textContent ?? '';
    await waitFor(() => expect(orderList()).toContain('Active Reading'));
    const before = orderList();
    expect(before.indexOf('Active Reading')).toBeLessThan(
      before.indexOf('Spaced Retrieval')
    );

    // First item cannot move up; second item can.
    expect(
      screen.getByRole('button', { name: /Move Active Reading.*up/i })
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole('button', { name: /Move Spaced Retrieval.*up/i })
    );

    await waitFor(() => {
      const now = orderList();
      expect(now.indexOf('Spaced Retrieval')).toBeLessThan(
        now.indexOf('Active Reading')
      );
    });
    expect(
      screen.getByRole('button', { name: /Move Spaced Retrieval.*up/i })
    ).toBeDisabled();

    // And back down again.
    fireEvent.click(
      screen.getByRole('button', { name: /Move Spaced Retrieval.*down/i })
    );
    await waitFor(() => {
      const now = orderList();
      expect(now.indexOf('Active Reading')).toBeLessThan(
        now.indexOf('Spaced Retrieval')
      );
    });
  });

  it('optimises internally by device/input without showing device info in navbars', async () => {
    render(<App />);
    expect(
      screen.queryByRole('button', { name: /Device and input:/i })
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Demo Account/i }));
    await screen.findByText('Sample Project: Active Reading & Synthesis');

    expect(
      screen.queryByRole('button', { name: /Device and input:/i })
    ).toBeNull();
    // Internal identification still drives the app's optimisation decisions.
    expect(document.documentElement.dataset.device).toBeTruthy();
    expect(document.documentElement.dataset.form).toBeTruthy();
    expect(document.documentElement.dataset.input).toBeTruthy();
    expect(document.documentElement.dataset.perf).toBeTruthy();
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
      /Search workspace cards and notes/i
    );
    fireEvent.change(searchInput, { target: { value: 'Synthesis' } });
    await waitFor(() => {
      expect(screen.getByText(/Ideas \(1\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Excerpts \(1\)/i)).toBeInTheDocument();
    });
    // Unified search: Notes results appear alongside Workspace cards.
    expect(
      document.querySelector('.project-search-panel')?.textContent ?? ''
    ).toMatch(/Notes \(\d+\)/i);

    // Selecting a note hit opens it in the Notes tab.
    fireEvent.click(
      screen.getByRole('button', { name: /Literature Synthesis \(Sample\)/i })
    );
    await waitFor(() => {
      expect(
        screen.getByLabelText(/Rich text notes editor/i)
      ).toBeInTheDocument();
    });
  });
});
