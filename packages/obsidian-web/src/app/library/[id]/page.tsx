'use client';

import { use } from 'react';
import { LibraryPageView } from '@/components/media/library-page-view';

export default function LibraryPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return <LibraryPageView id={id} />;
}
