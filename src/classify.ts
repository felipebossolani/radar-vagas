// Keyword rules for two filters the search page needs on day one.
// They are deliberately simple: they pick which postings go to the LLM (src/extract.ts), which then has the last word.

const BRAZIL = new RegExp(
  [
    'brazil', 'brasil', 's[ãa]o paulo', 'rio de janeiro', 'belo horizonte', 'curitiba', 'florian[óo]polis',
    'porto alegre', 'recife', 'campinas', 'salvador', 'fortaleza', 'bras[íi]lia', 'goi[âa]nia', 'manaus',
    'alphaville', 'barueri', 'osasco', 'joinville', 'uberl[âa]ndia', 'ribeir[ãa]o preto', 'santos',
    'remoto', '[,\\-/] ?(sp|rj|mg)\\b', '\\bbr\\b',
    // Remote across Latin America is open to people in Brazil.
    'latam', 'latin america', 'am[ée]rica latina',
  ].join('|'),
  'i',
);

const TECH = new RegExp(
  [
    'engineer', 'engenheir', 'developer', 'desenvolvedor', 'programador', 'software', 'devops', 'devsecops',
    '\\bsre\\b', 'site reliability', 'cloud', 'infra', 'platform', 'plataforma', 'backend', 'back-end',
    'frontend', 'front-end', 'full ?stack', 'mobile', 'android', '\\bios\\b', '\\bqa\\b', 'quality assurance',
    'test automation', 'security', 'seguran[çc]a da informa', 'cyber', '\\bdata\\b', '\\bdados\\b',
    'analytics', 'machine learning', '\\bml\\b', '\\bai\\b', '\\bia\\b', 'intelig[êe]ncia artificial',
    'cientista', 'scientist', 'architect', 'arquitet', 'tech lead', 'technology', 'tecnologia', '\\bti\\b',
    '\\bit\\b', 'dataops', 'mlops', 'llmops', 'agentic', 'salesforce', '\\bsap\\b', 'product manager', 'product owner', 'gerente de produto', 'designer', '\\bux\\b', '\\bui\\b',
  ].join('|'),
  'i',
);

export const isBrazil = (location: string | undefined) => Boolean(location && BRAZIL.test(location));

/** Title or department mentions a technology role. Errs on the side of inclusion. */
export const isTech = (title: string, department: string | undefined) =>
  TECH.test(title) || Boolean(department && TECH.test(department));

const MANAGER = /\b(gerente|coordenadora?)\b(?!(\s+\S+)?\s+de\s+(produto|projeto))|\b(engineering|senior) manager\b|\bhead\b/i;
const LEAD = /\b(tech lead|lead|leader)\b|l[íi]der\b/i;
const INTERN = /est[áa]gio|estagi[áa]ri|\b(intern|internship)\b/i;
const LEVELS: [string, RegExp][] = [
  ['junior', /j[úu]nior|\bjr\b/i],
  ['mid', /\bpleno\b|\bpl\b(?!\s*\/\s*sql)|\bmid(-level)?\b/i],
  ['senior', /s[êe]nior|\bsr\b/i],
  ['staff', /\b(staff|principal)\b/i],
];
const SPECIALIST = /\b(especialista|specialist|spec)\b/i;
// Case-sensitive, and only before a break: "Engineer II - Java", but not "Dados I São Paulo".
const ROMAN = /\s(I{1,3})(?=\s*($|[(|,/[–-]))/;

/**
 * Level stated in the title, or null when there is none or more than one ("Pleno/Sênior").
 * Project and product managers are roles, not levels, so they do not count as manager.
 */
export function titleSeniority(title: string): string | null {
  if (INTERN.test(title)) return 'intern';
  if (MANAGER.test(title)) return 'manager';
  if (LEAD.test(title)) return 'lead';
  const found = LEVELS.filter(([, re]) => re.test(title)).map(([level]) => level);
  if (found.length) return found.length === 1 ? found[0] : null;
  if (SPECIALIST.test(title)) return 'staff';
  const roman = ROMAN.exec(title)?.[1];
  return roman ? ['junior', 'mid', 'senior'][roman.length - 1] : null;
}
