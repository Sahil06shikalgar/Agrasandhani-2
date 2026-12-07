import { beforeEach, describe, expect, it } from 'vitest';
import { migrateLegacyBranding } from '../src/lib/migration';

describe('Legacy storage migration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('copies every legacy key to the Agrasandhani namespace and removes the originals', async () => {
    localStorage.setItem(
      'studyspace_users_v2',
      JSON.stringify([{ id: 'usr_demo', email: 'demo@studyspace.app' }])
    );
    localStorage.setItem(
      'studyspace_session_v2',
      JSON.stringify({ id: 'usr_demo', email: 'demo@studyspace.app' })
    );
    localStorage.setItem(
      'studyspace_projects_v2',
      JSON.stringify([{ id: 'proj_1', title: 'Existing Project' }])
    );
    localStorage.setItem(
      'studyspace_ws_v2_proj_1',
      JSON.stringify({
        notes: [
          {
            richTextContent:
              '<p>Welcome to <strong>StudySpace</strong>. This example project demonstrates how PDF reading works.</p>',
          },
        ],
      })
    );
    localStorage.setItem(
      'studyspace_layout_v2_proj_1',
      JSON.stringify({ splitLeftPercent: 60, desktopRightTab: 'notes' })
    );
    localStorage.setItem('studyspace_theme_v2', 'sepia');

    await migrateLegacyBranding();

    expect(localStorage.getItem('studyspace_users_v2')).toBeNull();
    expect(localStorage.getItem('studyspace_session_v2')).toBeNull();
    expect(localStorage.getItem('studyspace_projects_v2')).toBeNull();
    expect(localStorage.getItem('studyspace_ws_v2_proj_1')).toBeNull();
    expect(localStorage.getItem('studyspace_layout_v2_proj_1')).toBeNull();
    expect(localStorage.getItem('studyspace_theme_v2')).toBeNull();

    expect(localStorage.getItem('agrasandhani_users_v2')).toContain(
      'demo@agrasandhani.app'
    );
    expect(localStorage.getItem('agrasandhani_session_v2')).toContain(
      'demo@agrasandhani.app'
    );
    expect(localStorage.getItem('agrasandhani_projects_v2')).toContain(
      'Existing Project'
    );
    expect(localStorage.getItem('agrasandhani_ws_v2_proj_1')).toContain(
      'Welcome to <strong>Agrasandhani</strong>'
    );
    expect(localStorage.getItem('agrasandhani_layout_v2_proj_1')).toContain(
      '"splitLeftPercent":60'
    );
    expect(localStorage.getItem('agrasandhani_theme_v2')).toBe('sepia');
  });

  it('never overwrites data already written under the new keys', async () => {
    localStorage.setItem('studyspace_theme_v2', 'sepia');
    localStorage.setItem('agrasandhani_theme_v2', 'dark');

    await migrateLegacyBranding();

    expect(localStorage.getItem('agrasandhani_theme_v2')).toBe('dark');
    expect(localStorage.getItem('studyspace_theme_v2')).toBeNull();
  });

  it('is idempotent', async () => {
    localStorage.setItem('studyspace_theme_v2', 'paper');

    await migrateLegacyBranding();
    await migrateLegacyBranding();

    expect(localStorage.getItem('agrasandhani_theme_v2')).toBe('paper');
    expect(localStorage.getItem('studyspace_theme_v2')).toBeNull();
  });
});
