export type DropPlacement = 'before' | 'after';

interface OrderedItem {
  readonly id: string;
}

/**
 * Destination index for dropping `draggedId` before or after `targetId`, or null when the
 * drop would not change the order. The index is the position in the full list after the move.
 */
export function dropDestinationIndex(
  projects: readonly OrderedItem[],
  draggedId: string,
  targetId: string,
  placement: DropPlacement,
): number | null {
  const fromIndex = projects.findIndex((project) => project.id === draggedId);
  if (fromIndex === -1 || draggedId === targetId) {
    return null;
  }
  const remaining = projects.filter((project) => project.id !== draggedId);
  const targetIndex = remaining.findIndex((project) => project.id === targetId);
  if (targetIndex === -1) {
    return null;
  }
  const destination = placement === 'after' ? targetIndex + 1 : targetIndex;
  return destination === fromIndex ? null : destination;
}
