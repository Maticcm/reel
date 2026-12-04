import type { ReactNode } from 'react';

export function RouteMessage({ title, children, actions }: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <section className="mx-auto grid min-h-[72dvh] w-full max-w-xl content-center justify-items-start gap-4 px-6 py-24 sm:px-10">
      <h1 className="obsidian-type-page text-balance">{title}</h1>
      <p className="max-w-[44ch] text-text-secondary">{children}</p>
      <div className="mt-2 flex flex-wrap gap-3">{actions}</div>
    </section>
  );
}
