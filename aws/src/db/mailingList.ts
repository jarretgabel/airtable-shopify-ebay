/** Who is on the mailing list (#111). Someone who left stays off until they join again after that date. */

export interface MailingListMark {
  onList: boolean;
  leftAt: Date | null;
  joinedAt: Date | null;
}

/**
 * Whether a contact is on the list, as SQL; `id` is the kept contact's id. Use this, not mailing_list_opt_in: it covers
 * the contacts merged into this one, so leaving from one address counts for all of them.
 */
export const onMailingList = (id: string): string =>
  `(SELECT CASE WHEN max(m.mailing_list_left_at) IS NULL THEN bool_or(m.mailing_list_opt_in)
                ELSE coalesce(max(m.mailing_list_joined_at) > max(m.mailing_list_left_at), false) END
    FROM contacts m WHERE m.id = ${id} OR m.merged_into = ${id})`;

export function latest(dates: Array<Date | null>): Date | null {
  return dates.reduce((newest, date) => (date && (!newest || date > newest) ? date : newest), null);
}

/**
 * The mark the seller sync stores for one seller. `rows` are the contacts already stored for their addresses.
 * An unticked box never takes anyone off, and a ticked one brings back someone who left only if it is newer.
 */
export function markFromRequests(
  rows: MailingListMark[],
  /** The newest dates for this person, from any of their addresses or merged contacts. */
  person: { leftAt: Date | null; joinedAt: Date | null },
  /** `at` is the newest request with the box ticked. */
  ticked: { ever: boolean; at: Date | null },
): MailingListMark & { cameBack: boolean } {
  const isOff = person.leftAt !== null && !(person.joinedAt && person.joinedAt > person.leftAt);
  const cameBack = isOff && ticked.at && ticked.at > person.leftAt! ? ticked.at : null;
  const leftAt = latest(rows.map((row) => row.leftAt));
  const joinedAt = latest([...rows.map((row) => row.joinedAt), cameBack]);
  const onList = leftAt ? joinedAt !== null && joinedAt > leftAt : ticked.ever || rows.some((row) => row.onList);
  return { onList, leftAt, joinedAt, cameBack: cameBack !== null };
}
