import React, { useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { AuthScreen } from './components/auth/AuthScreen';
import { LibraryScreen } from './components/library/LibraryScreen';
import { WorkspaceShell } from './components/workspace/WorkspaceShell';

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

const AppRouter: React.FC = () => {
  const { user } = useAuth();
  const {
    activeWorkspace,
    projects,
    openProject,
    importPdfToProject,
    importProjectPackage,
  } = useWorkspace();

  // P3: Handle PDFs or .agrasandhani.json packages opened via iOS "Open in Agrasandhani"
  useEffect(() => {
    const onExternalFile = (event: Event) => {
      const detail = (
        event as CustomEvent<{ name?: string; base64?: string }>
      ).detail;
      if (!detail?.name || !detail.base64 || !user) return;
      const lower = detail.name.toLowerCase();
      const bytes = decodeBase64ToBytes(detail.base64);

      void (async () => {
        try {
          if (
            lower.endsWith('.agrasandhani.json') ||
            lower.endsWith('.studyspace.json') ||
            lower.endsWith('.json')
          ) {
            const jsonText = new TextDecoder().decode(bytes);
            const proj = await importProjectPackage(jsonText);
            openProject(proj.id);
            return;
          }
          const targetProjectId =
            activeWorkspace?.project.id ?? projects[0]?.id;
          if (!targetProjectId) return;
          const file = new File([bytes.slice()], detail.name!, {
            type: lower.endsWith('.pdf')
              ? 'application/pdf'
              : 'application/octet-stream',
          });
          await importPdfToProject(targetProjectId, file);
          if (!activeWorkspace) {
            openProject(targetProjectId);
          }
        } catch {
          // Ignore malformed external file payloads
        }
      })();
    };

    window.addEventListener('agrasandhani:external-file-open', onExternalFile);
    return () =>
      window.removeEventListener('agrasandhani:external-file-open', onExternalFile);
  }, [
    user,
    activeWorkspace,
    projects,
    openProject,
    importPdfToProject,
    importProjectPackage,
  ]);

  if (!user) {
    return <AuthScreen />;
  }
  if (activeWorkspace) {
    return <WorkspaceShell />;
  }
  return <LibraryScreen />;
};

export const App: React.FC = () => (
  <AuthProvider>
    <WorkspaceProvider>
      <AppRouter />
    </WorkspaceProvider>
  </AuthProvider>
);

export default App;
