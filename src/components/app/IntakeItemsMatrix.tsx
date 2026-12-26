import type { ReactNode } from 'react';
import {
  getIntakeItemsMatrixMinWidthRem,
  GROUP_ACTION_COLUMN_REM,
  GROUP_COLUMN_REM,
  toRem,
} from '@/components/app/intakeItemsMatrixWidth';

type IntakeItemsMatrixAlign = 'left' | 'center' | 'right';

export interface IntakeItemsMatrixCellContext<TItem> {
  group: IntakeItemsMatrixGroup<TItem>;
  groupItemIndex: number;
  isGroupStart: boolean;
  isGroupEnd: boolean;
  isGrouped: boolean;
}

export interface IntakeItemsMatrixColumn<TItem> {
  key: string;
  label: ReactNode;
  width?: string;
  align?: IntakeItemsMatrixAlign;
  headerClassName?: string;
  cellClassName?: string;
  renderCell: (item: TItem, context: IntakeItemsMatrixCellContext<TItem>) => ReactNode;
}

export interface IntakeItemsMatrixGroup<TItem> {
  id: string;
  label: string;
  description: string;
  items: TItem[];
}

interface IntakeItemsMatrixProps<TItem> {
  items?: TItem[];
  groups?: IntakeItemsMatrixGroup<TItem>[];
  columns: IntakeItemsMatrixColumn<TItem>[];
  getItemKey: (item: TItem) => string;
  groupColumnLabel?: ReactNode;
  renderGroupCell?: (group: IntakeItemsMatrixGroup<TItem>) => ReactNode;
  groupActionColumnLabel?: ReactNode;
  renderGroupActionCell?: (group: IntakeItemsMatrixGroup<TItem>) => ReactNode;
  /** Content for one summary row that stands in for the whole group; return null to show its items. */
  renderCollapsedGroup?: (group: IntakeItemsMatrixGroup<TItem>) => ReactNode | null;
  /** Content for a collapsed row's last column, so its action lines up with the item actions. */
  renderCollapsedGroupAction?: (group: IntakeItemsMatrixGroup<TItem>) => ReactNode;
}

const alignClassNames: Record<IntakeItemsMatrixAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export function IntakeItemsMatrix<TItem>({
  items,
  groups,
  columns,
  getItemKey,
  groupColumnLabel = 'Group',
  renderGroupCell,
  groupActionColumnLabel = 'Batch',
  renderGroupActionCell,
  renderCollapsedGroup,
  renderCollapsedGroupAction,
}: IntakeItemsMatrixProps<TItem>) {
  const resolvedGroups = groups ?? [{ id: '__default', label: '', description: 'Single record', items: items ?? [] }];
  const showGroupColumn = Boolean(renderGroupCell && groups);
  const showGroupActionColumn = Boolean(renderGroupActionCell && groups);
  const collapsedActionColumn = renderCollapsedGroupAction ? columns[columns.length - 1] : undefined;
  const collapsedContent = new Map<string, ReactNode>();
  if (groups && renderCollapsedGroup) {
    for (const group of resolvedGroups) {
      const content = renderCollapsedGroup(group);
      if (content !== null && content !== undefined) collapsedContent.set(group.id, content);
    }
  }
  const totalRowCount = resolvedGroups.reduce((count, group) => count + (collapsedContent.has(group.id) ? 1 : group.items.length), 0);
  let renderedRowCount = 0;
  const minWidthRem = getIntakeItemsMatrixMinWidthRem(
    columns.map((column) => column.width),
    (showGroupColumn ? GROUP_COLUMN_REM : 0) + (showGroupActionColumn ? GROUP_ACTION_COLUMN_REM : 0),
  );

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse table-fixed" style={{ minWidth: `${minWidthRem}rem` }}>
        <colgroup>
          {showGroupColumn ? <col style={{ width: '3.5rem' }} /> : null}
          {columns.map((column) => (
            // Only plain lengths are valid column widths; flexible columns share the space that is left.
            <col key={column.key} style={toRem(column.width) !== null ? { width: column.width } : undefined} />
          ))}
          {showGroupActionColumn ? <col style={{ width: '4.75rem' }} /> : null}
        </colgroup>
        <thead>
          <tr className="border-b border-[var(--line)]">
            {showGroupColumn ? (
              <th
                scope="col"
                className="px-2 py-2.5 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]"
              >
                {groupColumnLabel}
              </th>
            ) : null}
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`px-3 py-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)] ${alignClassNames[column.align ?? 'left']} ${column.headerClassName ?? ''}`}
              >
                {column.label}
              </th>
            ))}
            {showGroupActionColumn ? (
              <th
                scope="col"
                className="px-2 py-2.5 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--muted)]"
              >
                {groupActionColumnLabel}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {resolvedGroups.flatMap((group, groupIndex) => {
            if (collapsedContent.has(group.id)) {
              renderedRowCount += 1;
              const isLastRow = renderedRowCount === totalRowCount;
              const rowClassName = groupIndex % 2 === 1 ? 'bg-[color-mix(in_srgb,var(--ink)_3.5%,transparent)]' : 'bg-transparent';
              const borderClassName = `${isLastRow ? '' : 'border-b border-[var(--line)]/70'} ${groupIndex > 0 ? 'border-t border-[var(--line)]' : ''}`;
              return [(
                <tr key={`group:${group.id}`} className={`align-middle ${rowClassName} ${borderClassName}`}>
                  {showGroupColumn ? <td className="px-2 py-2.5 align-middle text-center">{renderGroupCell?.(group)}</td> : null}
                  <td colSpan={columns.length - (collapsedActionColumn ? 1 : 0)} className="px-3 py-2 text-[0.8125rem] text-[var(--ink)]">
                    {collapsedContent.get(group.id)}
                  </td>
                  {collapsedActionColumn ? (
                    <td className={`px-3 py-2 text-[0.8125rem] text-[var(--ink)] ${alignClassNames[collapsedActionColumn.align ?? 'left']} ${collapsedActionColumn.cellClassName ?? ''}`}>
                      {renderCollapsedGroupAction?.(group)}
                    </td>
                  ) : null}
                  {showGroupActionColumn ? <td className="px-2 py-2.5 align-middle text-center">{renderGroupActionCell?.(group)}</td> : null}
                </tr>
              )];
            }

            return group.items.map((item, groupItemIndex) => {
              renderedRowCount += 1;
              const isLastRow = renderedRowCount === totalRowCount;
              const isStripedGroup = (groups ? groupIndex : renderedRowCount - 1) % 2 === 1;
              const isNewGroupStart = groupItemIndex === 0 && groupIndex > 0;
              const rowClassName = isStripedGroup ? 'bg-[color-mix(in_srgb,var(--ink)_3.5%,transparent)]' : 'bg-transparent';
              const groupCellClassName = rowClassName;
              const groupActionCellClassName = rowClassName;
              const groupStartRowClassName = isNewGroupStart ? 'border-t border-[var(--line)]' : '';
              const cellContext: IntakeItemsMatrixCellContext<TItem> = {
                group,
                groupItemIndex,
                isGroupStart: groupItemIndex === 0,
                isGroupEnd: groupItemIndex === group.items.length - 1,
                isGrouped: group.items.length > 1,
              };

              return (
                <tr
                  key={getItemKey(item)}
                  className={isLastRow ? `align-middle ${rowClassName} ${groupStartRowClassName}` : `align-middle border-b border-[var(--line)]/70 ${rowClassName} ${groupStartRowClassName}`}
                >
                  {showGroupColumn && groupItemIndex === 0 ? (
                    <td
                      rowSpan={group.items.length}
                      className={`px-2 py-2.5 align-middle text-center ${groupCellClassName} ${isNewGroupStart ? 'border-t border-t-[var(--line)]' : ''}`}
                    >
                      {renderGroupCell?.(group)}
                    </td>
                  ) : null}
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={`px-3 py-2 text-[0.8125rem] text-[var(--ink)] ${alignClassNames[column.align ?? 'left']} ${column.cellClassName ?? ''}`}
                    >
                      {column.renderCell(item, cellContext)}
                    </td>
                  ))}
                  {showGroupActionColumn && groupItemIndex === 0 ? (
                    <td
                      rowSpan={group.items.length}
                      className={`px-2 py-2.5 align-middle text-center ${groupActionCellClassName} ${isNewGroupStart ? 'border-t border-t-[var(--line)]' : ''}`}
                    >
                      {renderGroupActionCell?.(group)}
                    </td>
                  ) : null}
                </tr>
              );
            });
          })}
        </tbody>
      </table>
    </div>
  );
}