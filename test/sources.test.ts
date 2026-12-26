import { describe, expect, it } from 'vitest';
import { eightfold } from '../src/sources/eightfold';
import { inhire } from '../src/sources/inhire';
import { parseJobPosting } from '../src/sources/jobposting';
import { lever } from '../src/sources/lever';
import { recruitee } from '../src/sources/recruitee';
import { sitemap } from '../src/sources/sitemap';
import { successfactors } from '../src/sources/successfactors';
import { workable } from '../src/sources/workable';
import { fakeFetch } from './fakes';

describe('Lever', () => {
  const url = 'https://api.lever.co/v0/postings/acme?mode=json';
  const job = {
    id: 'l1',
    text: ' Backend Engineer ',
    hostedUrl: 'https://jobs.lever.co/acme/l1',
    createdAt: Date.parse('2026-12-01T10:00:00Z'),
    workplaceType: 'remote',
    categories: { location: 'São Paulo', team: 'Engineering' },
    descriptionPlain: 'About us',
    lists: [{ text: 'Requirements', content: '<li>Go</li><li>SQL</li>' }],
  };

  it('Should_MapPostingWithListsInDescription', async () => {
    const [listing] = await lever.list('acme', fakeFetch({ [url]: [job] }));

    expect(listing).toMatchObject({
      externalId: 'l1',
      title: 'Backend Engineer',
      url: 'https://jobs.lever.co/acme/l1',
      department: 'Engineering',
      location: 'São Paulo',
      workplace: 'remote',
      publishedAt: '2026-12-01T10:00:00.000Z',
      description: 'About us\n\nRequirements\nGo\nSQL',
    });
  });

  it('Should_ChangeVersion_When_DescriptionChanges', async () => {
    const [a] = await lever.list('acme', fakeFetch({ [url]: [job] }));
    const [b] = await lever.list('acme', fakeFetch({ [url]: [{ ...job, descriptionPlain: 'New text' }] }));
    expect(a.version).not.toBe(b.version);
  });
});

describe('Workable', () => {
  const url = 'https://apply.workable.com/api/v1/widget/accounts/acme?details=true';

  it('Should_MapRemoteJobWithPlainDescription', async () => {
    const job = {
      shortcode: 'W1',
      title: 'Data Engineer',
      url: 'https://apply.workable.com/j/W1',
      department: 'Data',
      city: 'Recife',
      country: 'Brazil',
      telecommuting: true,
      published_on: '2026-12-02',
      description: '<p>Python &amp; dbt</p>',
    };

    const [listing] = await workable.list('acme', fakeFetch({ [url]: { jobs: [job] } }));

    expect(listing).toMatchObject({
      externalId: 'W1',
      location: 'Recife, Brazil',
      workplace: 'remote',
      publishedAt: '2026-12-02T00:00:00.000Z',
      description: 'Python & dbt',
    });
  });
});

describe('Recruitee', () => {
  it('Should_JoinDescriptionAndRequirements_When_OfferHasBoth', async () => {
    const offer = {
      id: 7,
      title: 'Frontend Engineer',
      careers_url: 'https://acme.recruitee.com/o/frontend',
      location: 'Curitiba',
      hybrid: true,
      updated_at: '2026-12-03T10:00:00Z',
      published_at: '2026-12-01T10:00:00Z',
      description: '<p>About</p>',
      requirements: '<ul><li>React</li></ul>',
    };

    const [listing] = await recruitee.list('acme', fakeFetch({ 'https://acme.recruitee.com/api/offers/': { offers: [offer] } }));

    expect(listing).toMatchObject({
      externalId: '7',
      workplace: 'hybrid',
      description: 'About\n\nReact',
      version: '2026-12-03T10:00:00Z',
    });
  });
});

/** Same as fakeFetch, for pages and sitemaps. */
const fakePages = (pages: Record<string, string>) =>
  fakeFetch(Object.fromEntries(Object.entries(pages).map(([url, body]) => [url, new Response(body)])));

describe('schema.org JobPosting', () => {
  it('Should_ReadJsonLd_Even_When_AnotherBlockIsBroken', () => {
    const job = {
      '@type': 'JobPosting',
      title: 'Pessoa Desenvolvedora &amp; Arquiteta',
      datePosted: '2026-12-01T10:00:00-03:00',
      description: '<p>Integra&ccedil;&atilde;o com Kafka</p>',
      jobLocation: [
        { address: { addressLocality: 'Recife', addressCountry: { name: 'Brazil' } } },
        { address: { addressLocality: 'Natal', addressCountry: 'Brazil' } },
      ],
    };
    const html = `<script type="application/ld+json">{broken</script><script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'Organization' }, job] })}</script>`;

    expect(parseJobPosting(html)).toEqual({
      title: 'Pessoa Desenvolvedora & Arquiteta',
      location: 'Recife, Brazil; Natal, Brazil',
      workplace: undefined,
      publishedAt: '2026-12-01T13:00:00.000Z',
      description: 'Integração com Kafka',
    });
  });

  it('Should_ReturnNull_When_PageHasNoJob', () => {
    expect(parseJobPosting('<html><body>Vaga encerrada</body></html>')).toBeNull();
  });
});

describe('SuccessFactors', () => {
  const row = (id: number) =>
    `<tr class="data-row"><td><a href="/ey/job/Dev-%28a%29/${id}/" class="jobTitle-link">Dev Java &amp; Go</a></td><td><span class="jobLocation"> São Paulo, SP, BR <small class="nobr">+4 more</small></span></td></tr>`;
  const label = (total: number) => `<span class="paginationLabel" aria-label="Results">Results <b>1 – 25</b> of <b>${total}</b></span>`;
  const search = (start: number) => `https://careers.ey.com/ey/search/?q=&locationsearch=Brazil&startrow=${start}`;
  const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => row(from + i)).join('');

  it('Should_ReadEveryPageOfTheSearch', async () => {
    const jobs = await successfactors.list('careers.ey.com/ey', fakePages({ [search(0)]: label(30) + rows(1, 25), [search(25)]: label(30) + rows(26, 5) }));

    expect(jobs).toHaveLength(30);
    expect(jobs[0]).toMatchObject({
      externalId: '/ey/job/Dev-%28a%29/1/',
      title: 'Dev Java & Go',
      location: 'São Paulo, SP, BR',
      url: 'https://careers.ey.com/ey/job/Dev-%28a%29/1/',
    });
  });

  it('Should_Fail_Instead_Of_ReturningPartOfTheJobs', async () => {
    await expect(successfactors.list('careers.ey.com/ey', fakePages({ [search(0)]: label(30) + rows(1, 25) }))).rejects.toThrow('read 25 of 30');
  });

  it('Should_ReadMicrodataFromTheJobPage', async () => {
    const html = `<meta itemprop="addressLocality" content="São Paulo"><meta itemprop="addressCountry" content="BR">
      <meta itemprop="datePosted" content="Thu Dec 10 00:00:00 UTC 2026"><span itemprop="title" class="x">Dev Java </span>
      <div><span itemprop="description" class="x"> <span class="jobdescription"><p>Java e <span>Spring</span></p></span> </span></div><p>Footer</p>`;

    expect(await successfactors.detail!('careers.ey.com/ey', '/ey/job/x/1/', fakePages({ 'https://careers.ey.com/ey/job/x/1/': html }))).toMatchObject({
      title: 'Dev Java',
      location: 'São Paulo, BR',
      publishedAt: '2026-12-10T00:00:00.000Z',
      description: 'Java e Spring',
    });
  });
});

describe('Sitemap', () => {
  const board = 'jobs.acme.com/sitemap.xml';
  const xml = `<urlset><url><loc>https://jobs.acme.com/job/engenheiro-de-dados-in-recife-brazil-1</loc><lastmod>2026-12-01</lastmod></url>
    <url><loc>https://jobs.acme.com/job/data-engineer-in-london-2</loc><lastmod>2026-12-01</lastmod></url></urlset>`;

  it('Should_ListOnlyJobsInBrazil_WithLastmodAsVersion', async () => {
    expect(await sitemap.list(board, fakePages({ [`https://${board}`]: xml }))).toEqual([
      expect.objectContaining({ title: 'engenheiro de dados in recife brazil 1', version: '2026-12-01' }),
    ]);
  });

  it('Should_NotLeaveTheSite_When_FetchingAJob', async () => {
    const fetcher = fakePages({});
    expect(await sitemap.detail!(board, 'https://elsewhere.com/job/1', fetcher)).toBeNull();
    expect(fetcher.calls).toEqual([]);
  });
});

describe('Eightfold', () => {
  const url = (start: number) => `https://acme.eightfold.ai/api/pcsx/search?query=&location=Brazil&sort_by=timestamp&start=${start}&domain=acme.com`;
  const position = (id: number) => ({ id, name: 'Data Engineer', locations: ['Sudeste,Brazil'], department: 'IT', postedTs: 1796838919, workLocationOption: 'onsite' });

  it('Should_FollowPagesUntilTheTotal', async () => {
    const page = (ids: number[]) => ({ data: { count: 3, positions: ids.map(position) } });
    const jobs = await eightfold.list('acme', fakeFetch({ [url(0)]: page([1, 2]), [url(2)]: page([3]) }));

    expect(jobs.map((j) => j.externalId)).toEqual(['1', '2', '3']);
    expect(jobs[0]).toMatchObject({ location: 'Sudeste, Brazil', department: 'IT', workplace: undefined });
  });
});

describe('InHire', () => {
  it('Should_NeverKeepTheDescription', async () => {
    const api = 'https://api.inhire.app/job-posts/public/pages/i1';
    const job = { jobId: 'i1', displayName: ' Engenheiro(a) Sênior ', location: 'Barueri, SP, BR', workplaceType: 'On-site', publishedAt: '2026-12-16T14:55:00.837Z', description: '<p>Kotlin</p>' };

    const listing = await inhire.detail!('acme', 'i1', fakeFetch({ [api]: job }));

    expect(listing).toMatchObject({ title: 'Engenheiro(a) Sênior', workplace: 'onsite', url: 'https://acme.inhire.app/vagas/i1/engenheiroa-senior', publishedAt: '2026-12-16T14:55:00.837Z' });
    expect(listing).not.toHaveProperty('description');
  });
});
