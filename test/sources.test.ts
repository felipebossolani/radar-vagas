import { describe, expect, it } from 'vitest';
import { lever } from '../src/sources/lever';
import { recruitee } from '../src/sources/recruitee';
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
