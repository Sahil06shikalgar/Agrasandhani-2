import { describe, expect, it } from 'vitest';
import { findConflicts } from '../src/lib/conflictDetect';

describe('findConflicts', () => {
  it('flags affirmation vs negation on similar passages', () => {
    const flags = findConflicts([
      { id: 'a', label: 'A', text: 'The supplier shall deliver goods within thirty days of payment' },
      { id: 'b', label: 'B', text: 'The supplier shall not deliver goods within thirty days of payment' },
    ]);
    expect(flags).toHaveLength(1);
    expect(flags[0].reasons.join(' ')).toMatch(/negates/i);
  });

  it('flags conflicting numbers on similar passages', () => {
    const flags = findConflicts([
      { id: 'a', label: 'A', text: 'The contract price, the total consideration payable, is 500000 rupees' },
      { id: 'b', label: 'B', text: 'The contract price, the total consideration payable, is 450000 rupees' },
    ]);
    expect(flags).toHaveLength(1);
    expect(flags[0].reasons.join(' ')).toMatch(/numbers/i);
  });

  it('flags conflicting dates on similar passages', () => {
    const flags = findConflicts([
      { id: 'a', label: 'A', text: 'The hearing in this matter was listed on 2024-01-12 before the court' },
      { id: 'b', label: 'B', text: 'The hearing in this matter was listed on 2024-02-20 before the court' },
    ]);
    expect(flags).toHaveLength(1);
    expect(flags[0].reasons.join(' ')).toMatch(/dates/i);
  });

  it('does not flag agreeing or unrelated passages', () => {
    const flags = findConflicts([
      { id: 'a', label: 'A', text: 'The contract price, the total consideration payable, is 500000 rupees' },
      { id: 'b', label: 'B', text: 'The contract price, the total consideration payable, is 500000 rupees' },
      { id: 'c', label: 'C', text: 'Cooking shows recipe pasta tomato basil garlic olive oil' },
    ]);
    expect(flags).toEqual([]);
  });
});
