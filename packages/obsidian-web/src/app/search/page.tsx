'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/auth/auth-guard';
import { SearchExperience } from '@/components/search/search-experience';
import { SEARCH_TYPES, type SearchType } from '@/lib/jellyfin/search';
function SearchPageInner() {
  const params = useSearchParams();
  return (
    <AuthGuard>
      <SearchExperience
        initialQuery={params.get('q') ?? ''}
        initialFilters={{
          type: SEARCH_TYPES.some(([type]) => type === params.get('type'))
            ? (params.get('type') as SearchType)
            : 'all',
          genre: params.get('genre') ?? '',
          year: /^\d{4}$/.test(params.get('year') ?? '') ? params.get('year')! : '',
          favorites: params.get('favorites') === '1',
          personId: params.get('personId') ?? undefined
        }}
        personName={params.get('personName')}
      />
    </AuthGuard>
  );
}
export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="reel-search-page">
          <h1 className="obsidian-type-page">Search</h1>
        </div>
      }
    >
      <SearchPageInner />
    </Suspense>
  );
}
