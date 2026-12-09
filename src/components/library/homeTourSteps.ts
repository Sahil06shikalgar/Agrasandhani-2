import type { GuidedTourStep } from '../common/GuidedTour';

/**
 * Guided tour of the Home screen — every icon, space and control,
 * in the order a new user would scan the screen: top bar, left rail,
 * breadcrumb/sort row, then the folder & project tiles themselves.
 * Steps whose target is not present right now are skipped automatically.
 */
export const HOME_TOUR_STEPS: GuidedTourStep[] = [
  {
    title: 'Welcome to Agrasandhani Home',
    body: 'This short tour walks through every part of this screen — the top bar icons, the left rail, the breadcrumb and sort row, the folder & project tiles — so you know exactly what each icon does and where everything lives. Press Next to begin.',
  },
  {
    selector: '.topbar-left',
    title: 'Brand & sync status',
    body: 'The “a.” mark and the Agrasandhani wordmark take you to Home. The pill beside it shows where your work is saved: “Local-only · This device” means everything is stored on this device; “Cloud sync active” means changes also sync to the cloud.',
  },
  {
    selector: 'button[aria-label="New folder"]',
    title: 'New Folder',
    body: 'Creates a folder inside the folder you are currently viewing (tap a breadcrumb crumb or an “up” tile to change where it lands). Type a name and press Enter — the new folder opens immediately. Folders nest without any depth limit, and on this screen a folder looks exactly like a project tile.',
  },
  {
    selector: 'button[aria-label="New project"]',
    title: 'New Project',
    body: 'Opens the create-project dialog (title + optional description). The project is created inside the folder you are viewing, and opens straight away so you can import PDFs and start reading.',
  },
  {
    selector: 'button[aria-label="Toggle library view"]',
    title: 'Grid / list view',
    body: 'Switches this screen between the tile grid and compact list rows. Folders and projects always switch together — a folder tile becomes a folder row with the same actions, counts and drag-to-move behaviour.',
  },
  {
    selector: 'button[aria-label="Search library"]',
    title: 'Search',
    body: 'Opens the search bar under the breadcrumb. It searches project titles and descriptions, and matching content inside documents, excerpts and notes appears as result cards with the project it belongs to and its folder path.',
  },
  {
    selector: 'button[aria-label="Toggle Quick Start guide"]',
    title: 'Quick Start guide (?)',
    body: 'This “?” button shows or hides the Getting Started card on this screen — a five-step summary of the reading workflow. The × on the card dismisses it permanently.',
  },
  {
    selector: '.theme-switcher-wrap',
    title: 'Reading mode',
    body: 'Switches the app’s reading theme (White, Sepia, Dark and friends). The swatch dot previews the current mode; the choice applies everywhere — Home, the PDF reader and your notes.',
  },
  {
    selector: 'button[aria-label="Open settings"]',
    title: 'Settings (gear)',
    body: 'The full settings page: theme & display name, fonts and text size, layout defaults, which rail tools are visible and their order, storage & backup, downloaded Acts packs, the Court API connection, and diagnostics.',
  },
  {
    selector: 'button[aria-label="Sign out"]',
    title: 'Account & sign out',
    body: 'Shows the signed-in user’s name. Tapping it signs you out and returns to the login screen. Demo and local accounts keep all of their projects on this device.',
  },
  {
    selector: '.library-rail button.rail-action-btn:nth-of-type(1)',
    title: 'Rail: Device',
    body: 'Import a PDF or image from this device. You can also drag & drop files anywhere onto the home canvas. When no project is open, the import creates a new project from the file.',
  },
  {
    selector: '.library-rail button.rail-action-btn:nth-of-type(2)',
    title: 'Rail: Web Page',
    body: 'Opens the in-app browser so you can capture a web page (judgment, article, comment) into a project as an excerpt source.',
  },
  {
    selector: '.library-rail button.rail-action-btn:nth-of-type(3)',
    title: 'Rail: Package',
    body: 'Imports a shared Agrasandhani package (.agrasandhani file) — a whole project with its PDFs, notes and cards — exported by someone else from the Share action on a project tile.',
  },
  {
    selector: '.library-rail button.rail-action-btn:nth-of-type(4)',
    title: 'Rail: Archived',
    body: 'Toggles the archived-projects view. Archived projects leave the main grid (folders hide too) and collect here; the button then reads “Active” to switch back to your live projects.',
  },
  {
    selector: '.library-rail button.rail-action-btn:nth-of-type(5)',
    title: 'Rail: Court Cases',
    body: 'Slides in the court-case lookup drawer: search by CNR number or party name, see court, judge, stage and next hearing, then add the case card to a project workspace.',
  },
  {
    selector: '.library-breadcrumb',
    title: 'Breadcrumb trail',
    body: 'Home › each folder you have entered, ending at the folder you are viewing. Tap any crumb to jump straight back to that level. Deep paths scroll sideways on this one row and auto-scroll to your current folder — there is no depth counter, the trail itself is the map.',
  },
  {
    selector: '.library-sort-group',
    title: 'Sort by',
    body: 'Orders the project tiles by Last Opened, Name, or Documents. The small arrow button flips ascending/descending. Sorting applies to projects; folders stay alphabetical so the structure never jumps around.',
  },
  {
    selector: '.onboarding-card',
    title: 'Getting Started card',
    body: 'A five-step quick-start: open the sample or create a project, import a PDF from the left rail, highlight and annotate, send passages to the Workspace as excerpt cards, then cite them in Notes. Hide it with the “?” button in the top bar, or dismiss it for good with its ×.',
  },
  {
    selector: '.folder-tile:not(.folder-up-tile):not(.folder-draft-tile)',
    title: 'Folder tiles — distinct from projects',
    body: 'Folders are tiles in this same grid, right beside projects, but told apart by icon and preview — not by labels: a tinted preview with a large folder glyph, while projects show the PDF and Notes spaces with colour marks. Tap a folder tile to enter it. The meta line counts projects inside it (including nested subfolders) and direct subfolders. The three small icons underneath: ＋ new subfolder inside, ✎ rename, trash deletes the folder but lifts its contents up one level — nothing is lost. The ↑ tile goes one level up, back towards Home. Drag a project tile onto a folder tile to move the project into it.',
  },
  {
    selector: '.project-tile:not(.folder-tile)',
    title: 'Project tiles',
    body: 'Tap a tile’s preview or title to open the project — PDF reader on the left, Workspace canvas and Notes on the right. The preview picture is the two writing spaces side by side: a PDF page with a yellow highlight and blue ink, next to a ruled Notes page with red and green pen marks — a project is recognised by its spaces and their colours, while a folder tile shows just a folder glyph on a tinted preview. The meta line shows document count and when you last opened it. Tiles can be dragged onto folder tiles.',
  },
  {
    selector: '.project-tile:not(.folder-tile) .project-tile-actions',
    title: 'Project tile actions',
    body: 'Under every project, left to right: Add PDF · Rename · Duplicate · Share (.agrasandhani package) · Move to folder (any depth) · Archive · Delete — tap delete twice (“Confirm”) so one stray tap can never destroy a project.',
  },
  {
    title: 'You’re set — Home manages everything',
    body: 'That is the whole home screen: create folders and projects, import from the rail, search, sort, and move things by dragging. Inside a project you will find the PDF reader (highlight, ink, OCR), the infinite Workspace canvas with thought-trains, Notes, downloaded Bare Acts on the left, and Court Cases on the right. Press the Help button any time to replay this tour.',
  },
];
