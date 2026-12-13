/** Transient message shown at the top of a page; not persisted. */
export interface Notice {
  readonly id: number;
  readonly kind: 'info' | 'error';
  readonly text: string;
  readonly detail?: string;
}
