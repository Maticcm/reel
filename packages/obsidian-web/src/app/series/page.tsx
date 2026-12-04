import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client';
import { BrowseLibraryView } from '@/components/media/browse-library-view';

const SERIES_ITEM_TYPES: BaseItemKind[] = [BaseItemKind.Series];

export const metadata = {
  title: 'Series'
};

export default function SeriesPage() {
  return <BrowseLibraryView title="Series" includeItemTypes={SERIES_ITEM_TYPES} />;
}
