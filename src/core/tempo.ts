export const MINUTO = 60_000
export const HORA = 60 * MINUTO
export const DIA = 24 * HORA
/** Fuso da loja: UTC-3 fixo, sem horário de verão. */
export const FUSO = -3 * HORA
/** Folga depois da meia-noite para a sessão que virou o dia terminar e o evento atrasado chegar. */
export const FECHA_APOS = 2 * HORA

/** Dia no fuso da loja, AAAA-MM-DD. */
export const diaDe = (ms: number) => new Date(ms + FUSO).toISOString().slice(0, 10)
export const inicioDo = (dia: string) => Date.parse(`${dia}T00:00:00Z`) - FUSO
export const somarDias = (dia: string, n: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10)
export const diasEntre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / DIA)
export const ultimoFechado = (agora: number) => somarDias(diaDe(agora - FECHA_APOS), -1)
export function diaValido(dia: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false
  const ms = Date.parse(`${dia}T00:00:00Z`)
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === dia
}

export interface Periodo { de: string; ate: string }
export const periodoAte = (ate: string, dias: number): Periodo => ({ de: somarDias(ate, 1 - dias), ate })
export const anteriorDe = (p: Periodo): Periodo => periodoAte(somarDias(p.de, -1), diasEntre(p.de, p.ate) + 1)
export const limites = (p: Periodo) => ({ inicio: inicioDo(p.de), fim: inicioDo(somarDias(p.ate, 1)) })
export const dentro = (ms: number, l: { inicio: number; fim: number }) => ms >= l.inicio && ms < l.fim
