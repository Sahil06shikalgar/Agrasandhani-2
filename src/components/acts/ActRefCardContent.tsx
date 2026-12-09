import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import type { ActInsertUnit, ActPack } from '../../types/acts';
import { loadActPack } from '../../lib/acts';
import { actUnitLabel, parseActRef } from '../../lib/actContent';
import { ActViewerModal } from './ActViewerModal';

/**
 * Renders idea-card text. Large acts are stored as a compact `actref:` marker
 * instead of inline text; those render as an openable reference.
 */
export const ActRefCardContent: React.FC<{ text: string }> = ({ text }) => {
  const ref = parseActRef(text);
  const [pack, setPack] = useState<ActPack | null>(null);
  const [viewer, setViewer] = useState<ActInsertUnit | null>(null);

  useEffect(() => {
    if (!ref) return;
    let cancelled = false;
    loadActPack(ref.packId)
      .then((loaded) => {
        if (!cancelled) setPack(loaded);
      })
      .catch(() => {
        if (!cancelled) setPack(null);
      });
    return () => {
      cancelled = true;
    };
  }, [ref?.packId]);

  if (!ref) return <>{text}</>;

  const label = pack
    ? actUnitLabel(pack, ref.unit)
    : `${ref.packId.toUpperCase()} · bare act`;

  return (
    <>
      <button
        type="button"
        className="act-ref-pill"
        onClick={(e) => {
          e.stopPropagation();
          setViewer(ref.unit);
        }}
      >
        <BookOpen size={13} />
        <span>{label} · Tap to read</span>
      </button>
      {viewer && (
        <ActViewerModal
          packId={ref.packId}
          unit={viewer}
          onClose={() => setViewer(null)}
        />
      )}
    </>
  );
};
