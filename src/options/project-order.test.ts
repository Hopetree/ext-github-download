import { describe, expect, it } from 'vitest';
import { dropDestinationIndex } from './project-order';

const projects = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

describe('dropDestinationIndex', () => {
  it('returns the new index when dragging a project down or up', () => {
    expect(dropDestinationIndex(projects, 'a', 'b', 'after')).toBe(1);
    expect(dropDestinationIndex(projects, 'a', 'c', 'after')).toBe(2);
    expect(dropDestinationIndex(projects, 'c', 'b', 'before')).toBe(1);
    expect(dropDestinationIndex(projects, 'c', 'a', 'before')).toBe(0);
  });

  it('returns null when the drop keeps the current order', () => {
    expect(dropDestinationIndex(projects, 'a', 'b', 'before')).toBeNull();
    expect(dropDestinationIndex(projects, 'b', 'a', 'after')).toBeNull();
    expect(dropDestinationIndex(projects, 'c', 'b', 'after')).toBeNull();
    expect(dropDestinationIndex(projects, 'a', 'a', 'after')).toBeNull();
  });

  it('returns null for projects that are no longer in the list', () => {
    expect(dropDestinationIndex(projects, 'missing', 'b', 'before')).toBeNull();
    expect(dropDestinationIndex(projects, 'a', 'missing', 'before')).toBeNull();
  });
});
