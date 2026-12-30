import { describe, expect, it } from 'vitest';
import { isBrazil, isTech, titleSeniority } from '../src/classify';

describe('isBrazil', () => {
  it.each([
    'São Paulo, SP',
    'Sao Paulo, Sao Paulo, Brasil',
    'Brazil (São Paulo - Hybrid)',
    'Belo Horizonte, MG; São Paulo, SP',
    'Remoto',
    'Remote - LATAM',
    'Curitiba | On-site',
  ])('Should_BeTrue_When_LocationIs_%s', (location) => expect(isBrazil(location)).toBe(true));

  it.each(['London, England, United Kingdom', 'Mexico City', 'Charleston, SC', 'Remote', undefined])(
    'Should_BeFalse_When_LocationIs_%s',
    (location) => expect(isBrazil(location)).toBe(false),
  );
});

describe('isTech', () => {
  it.each([
    ['Senior Software Engineer', undefined],
    ['Pessoa Desenvolvedora Backend', undefined],
    ['Cientista de Dados Sênior', undefined],
    ['Especialista', 'Tecnologia'],
    ['Engenheiro(a) de IA', undefined],
    ['[Job-31837] Master DataOps, Brazil', 'Theta'],
  ])('Should_BeTrue_When_RoleIs_%s', (title, department) => expect(isTech(title, department)).toBe(true));

  it.each([
    ['Account Executive', 'Sales'],
    ['Analista de Recursos Humanos', 'People'],
    ['Gerência Comercial', undefined],
  ])('Should_BeFalse_When_RoleIs_%s', (title, department) => expect(isTech(title, department)).toBe(false));
});

describe('titleSeniority', () => {
  it.each([
    ['Estágio em Dados', 'intern'],
    ['Analista de Processos/ Dados Jr.', 'junior'],
    ['Software Engineer I (Authorization) - Java/Golang', 'junior'],
    ['Desenvolvedor Full Stack PL', 'mid'],
    ['IT Governance Analyst II', 'mid'],
    ['Senior Software Engineer, Backend', 'senior'],
    ['Analista de Segurança (Especialista em Incidentes) Sênior - Brasil', 'senior'],
    ['Analista de Fraude Sr. - Foco em Dados I São Paulo', 'senior'],
    ['Software Engineer III', 'senior'],
    ['Especialista SAP SD', 'staff'],
    ['Tech Lead Full-Stack (Python / React / IA)', 'lead'],
    ['Gerente Senior de Automação e Software', 'manager'],
    ['Governance Architect - Senior Manager', 'manager'],
    ['Senior Product Manager', 'senior'],
    ['Pessoa Coordenadora de Engenharia de Dados | SP', 'manager'],
  ])('Should_ReadLevel_From_%s', (title, level) => expect(titleSeniority(title)).toBe(level));

  it.each([
    'Data Engineer',
    'Desenvolvedor PL/SQL',
    'Consultor(a) SAP TRM – Júnior / Pleno',
    'DEVELOPER JAVA (Pl, Sr & Spec) | Recife',
    'Gerente de Produto',
    'Gerente de Projetos em Arquitetura AWS - São Paulo',
    'Consultor em Auditoria Interna de TI',
  ])('Should_NotGuess_When_TitleIs_%s', (title) => expect(titleSeniority(title)).toBeNull());
});
