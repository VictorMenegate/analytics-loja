import type { Pedido, Sessao } from './sessao.ts'
import { diaDe, somarDias, type Periodo } from './tempo.ts'

export interface PontoDia { dia: string; sessoes: number; pedidos: number; receita: number }

/** Um ponto por dia do período, inclusive os dias sem nada. */
export function serieDiaria(sessoes: Sessao[], pedidos: Pedido[], p: Periodo): PontoDia[] {
  const mapa = new Map<string, PontoDia>()
  for (let d = p.de; d <= p.ate; d = somarDias(d, 1)) mapa.set(d, { dia: d, sessoes: 0, pedidos: 0, receita: 0 })
  for (const s of sessoes) { const x = mapa.get(diaDe(s.inicio)); if (x) x.sessoes++ }
  for (const o of pedidos) { const x = mapa.get(diaDe(o.em)); if (x) { x.pedidos++; x.receita += o.valor } }
  return [...mapa.values()]
}

export type Comparacao = { pronta: true; antes: number; depois: number } | { pronta: false; faltam: number } | null

/**
 * Receita dos 7 dias antes e dos 7 dias a partir da anotação. O próprio dia entra no depois.
 * Nulo quando a série não alcança os 7 dias anteriores.
 */
export function emVolta(serie: PontoDia[], dia: string, ultimo: string, janela = 7): Comparacao {
  const fim = somarDias(dia, janela - 1)
  if (fim > ultimo) return { pronta: false, faltam: Math.round((Date.parse(fim) - Date.parse(ultimo)) / 86_400_000) }
  const de = somarDias(dia, -janela)
  if (!serie.length || serie[0]!.dia > de) return null
  const soma = (x: string, y: string) => serie.reduce((s, p) => (p.dia >= x && p.dia <= y ? s + p.receita : s), 0)
  return { pronta: true, antes: soma(de, somarDias(dia, -1)), depois: soma(dia, fim) }
}
