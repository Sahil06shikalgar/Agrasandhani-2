import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { ActInsertUnit, ActPack } from '../../types/acts';
import { loadActPack } from '../../lib/acts';
import {
  actUnitLabel,
  getSectionsForUnit,
  splitSubsectionParagraphs,
} from '../../lib/actContent';

interface ActViewerModalProps {
  packId: string;
  unit: ActInsertUnit;
  onClose: () => void;
}

export const ActViewerModal: React.FC<ActViewerModalProps> = ({
  packId,
  unit,
  onClose,
}) => {
  const [pack, setPack] = useState<ActPack | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    loadActPack(packId)
      .then((loaded) => {
        if (cancelled) return;
        setPack(loaded);
        setStatus(loaded ? 'ready' : 'missing');
      })
      .catch(() => {
        if (!cancelled) setStatus('missing');
      });
    return () => {
      cancelled = true;
    };
  }, [packId]);

  const sections = pack ? getSectionsForUnit(pack, unit) : [];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card acts-viewer-card">
        <div className="modal-header">
          <h2>{pack ? actUnitLabel(pack, unit) : 'Bare Act'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="acts-viewer-body">
          {status === 'loading' && <p className="muted-text">Loading…</p>}
          {status === 'missing' && (
            <p className="muted-text">
              This act is not downloaded on this device yet. Open the Acts panel and
              download it first.
            </p>
          )}
          {status === 'ready' && pack && (
            <>
              <p className="muted-text text-xs">
                {pack.title} · Bare Act text as on {pack.asOn}
              </p>
              {sections.map((section) => (
                <section key={section.number} className="acts-viewer-section">
                  <h3>
                    Section {section.number}
                    {section.heading ? ` · ${section.heading}` : ''}
                  </h3>
                  <div className="acts-viewer-text">
                    {splitSubsectionParagraphs(section.text).map((block, i) => (
                      <p key={i}>{block}</p>
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
