import type { ListingRecord } from '@/types/records';

export type InventoryFieldType = string;

export type InventoryDraftValue = boolean | string | string[];

export interface InventoryFieldMetadata {
  id: string;
  name: string;
  type: InventoryFieldType;
  editable: boolean;
  choices: string[];
}

export interface InventoryDirectoryData {
  records: ListingRecord[];
  fields: InventoryFieldMetadata[];
}