import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client';
import { BrowseLibraryView } from '@/components/media/browse-library-view';

const MOVIE_ITEM_TYPES: BaseItemKind[] = [BaseItemKind.Movie];

export const metadata = {
  title: 'Movies'
};

export default function MoviesPage() {
  return <BrowseLibraryView title="Movies" includeItemTypes={MOVIE_ITEM_TYPES} />;
}
