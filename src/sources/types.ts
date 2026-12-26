export type SourceName = 'greenhouse' | 'ashby' | 'lever' | 'workable' | 'recruitee' | 'inhire' | 'eightfold' | 'successfactors' | 'sitemap';
export type Workplace = 'remote' | 'hybrid' | 'onsite';

/** A job as every source must describe it. */
export interface Listing {
  externalId: string;
  title: string;
  url: string;
  department?: string;
  location?: string;
  workplace?: Workplace;
  publishedAt?: string;
  description?: string;
  /** Opaque value that changes whenever the posting changes. */
  version: string;
}

export interface Source {
  name: SourceName;
  /**
   * Keep only tech jobs in Brazil, judged by the list. For sources where every job costs a page request and
   * most jobs are of no use here.
   */
  techInBrazilOnly?: boolean;
  /** All open jobs on a board. May leave out `description` when the list endpoint is light. */
  list(board: string, fetcher: typeof fetch): Promise<Listing[]>;
  /** Full posting, for sources whose list endpoint leaves out the description. */
  detail?(board: string, externalId: string, fetcher: typeof fetch): Promise<Listing | null>;
}
