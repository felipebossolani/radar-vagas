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
  /** Job pages fetched per queue message. Lower it for heavy HTML pages, which cost CPU. */
  jobsPerMessage?: number;
  /** All open jobs on a board. May leave out `description` when the list endpoint is light. */
  list(board: string, fetcher: typeof fetch): Promise<Listing[]>;
  /** Full posting, for sources whose list leaves out the description. Its `version` is ignored: the list one is stored. */
  detail?(board: string, externalId: string, fetcher: typeof fetch): Promise<Listing | null>;
}
