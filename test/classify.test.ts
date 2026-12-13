import { describe, expect, it } from 'vitest';
import { isBrazil, isTech } from '../src/classify';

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
