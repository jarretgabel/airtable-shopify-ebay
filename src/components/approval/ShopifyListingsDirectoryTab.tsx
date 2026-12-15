import type { ShopifyTabViewModel } from '@/app/appTabViewModels';
import { getEffectiveShopifyStatus } from '@/components/tabs/ShopifyTab';
import { ListingSnapshotNav } from '@/components/app/ListingChannelContext';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { AppPageSectionSurface } from '@/components/app/AppPageSectionSurface';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { ListingsServiceSummaryPanel } from '@/components/approval/ListingsServiceSummaryPanel';
import { ShopifyTab } from '@/components/tabs/ShopifyTab';

interface ShopifyListingsDirectoryTabProps {
  shopifyViewModel: ShopifyTabViewModel;
  onOpenSnapshotRecord: (recordId: string) => void;
}

export function ShopifyListingsDirectoryTab({
  shopifyViewModel,
  onOpenSnapshotRecord,
}: ShopifyListingsDirectoryTabProps) {
  const activeProductsCount = shopifyViewModel.products.filter((product) => getEffectiveShopifyStatus(product) === 'active').length;
  const soldProductsCount = shopifyViewModel.products.filter((product) => getEffectiveShopifyStatus(product) === 'sold').length;
  const draftProductsCount = shopifyViewModel.products.filter((product) => product.status?.toLowerCase() === 'draft').length;
  const archivedProductsCount = shopifyViewModel.products.filter((product) => product.status?.toLowerCase() === 'archived').length;

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="Selling"
        title="Shopify Product Snapshot"
      />
      <ListingSnapshotNav active="shopify" />

      <AppPageSectionSurface flat className="space-y-5">
        <ListingsServiceSummaryPanel
          eyebrow="Selling"
          title="Shopify Product Snapshot"
          description="This page is read-only. Use the combined Listings page for all approvals, edits, and publishing decisions; keep this screen for store-side product visibility only."
          showHeader={false}
          stats={[
            { label: 'Active Products', value: activeProductsCount },
            { label: 'Sold Products', value: soldProductsCount },
            { label: 'Draft Products', value: draftProductsCount },
            { label: 'Archived Products', value: archivedProductsCount },
          ]}
          metrics={[
            { label: 'Tracked products', value: shopifyViewModel.products.length },
            { label: 'Active products', value: activeProductsCount, valueClass: 'text-[var(--chip-success-ink)]' },
            { label: 'Sold products', value: soldProductsCount, valueClass: 'text-[var(--chip-danger-ink)]' },
            { label: 'Draft products', value: draftProductsCount, valueClass: 'text-[var(--chip-warning-ink)]' },
            { label: 'Archived products', value: archivedProductsCount, valueClass: 'text-[var(--muted)]' },
          ]}
        />

        <ShopifyTab viewModel={shopifyViewModel} onOpenProduct={onOpenSnapshotRecord} />
      </AppPageSectionSurface>
    </AppPageLayout>
  );
}