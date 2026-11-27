const WORKFLOW_STATUS_CHIP_BASE_CLASS_NAME = 'inline-flex max-w-full items-center rounded-full border px-2.5 py-1 text-[0.68rem] font-semibold leading-none text-center whitespace-nowrap';

export function getWorkflowStatusChipClassName(status: string): string {
  const normalizedStatus = status.trim().toLowerCase();

  if (normalizedStatus === 'shipped') {
    return 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]';
  }

  if (normalizedStatus === 'sold - ready to ship' || normalizedStatus === 'approved for publish') {
    return 'border-[var(--chip-info-border)] bg-[var(--chip-info-bg)] text-[var(--chip-info-ink)]';
  }

  if (normalizedStatus.includes('listed')) {
    return 'border-[var(--chip-info-border)] bg-[var(--chip-info-bg)] text-[var(--chip-info-ink)]';
  }

  if (normalizedStatus.includes('stale')) {
    return 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]';
  }

  if (
    normalizedStatus === 'testing in progress'
    || normalizedStatus === 'photography in progress'
    || normalizedStatus === 'awaiting pre-listing review'
  ) {
    return 'border-[var(--chip-info-border)] bg-[var(--chip-info-bg)] text-[var(--chip-info-ink)]';
  }

  if (normalizedStatus === 'pending review') {
    return 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]';
  }

  if (normalizedStatus.startsWith('accepted - ')) {
    return 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]';
  }

  if (normalizedStatus === 'unqualified') {
    return 'border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] text-[var(--chip-danger-ink)]';
  }

  return 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]';
}

export function getWorkflowStatusChipClasses(status: string): string {
  return `${WORKFLOW_STATUS_CHIP_BASE_CLASS_NAME} ${getWorkflowStatusChipClassName(status)}`;
}