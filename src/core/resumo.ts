import type { Pedido, Sessao } from './sessao.ts'
import { dentro, limites, type Periodo } from './tempo.ts'

export interface Base {
  /** Sessões que chegaram a cada etapa, em ordem. A posição 0 é o total de sessões. */
  etapas: [number, number, number, number, number]
  /** Pedidos ligados a uma sessão, e a receita deles. */
  pedidos: number
  receita: number
  /** Pedidos sem sessão: recusa, pagamento tardio, visitante apagado. */
  pedidosFora: number
  receitaFora: number
}
export const receitaTotal = (b: Base) => b.receita + b.receitaFora
export const pedidosTotal = (b: Base) => b.pedidos + b.pedidosFora

/** Sessão conta no dia em que começou; pedido, no dia do pedido, para a receita bater com a da loja. */
export function resumir(sessoes: Sessao[], pedidos: Pedido[], periodo: Periodo): Base {
  const l = limites(periodo)
  const b: Base = { etapas: [0, 0, 0, 0, 0], pedidos: 0, receita: 0, pedidosFora: 0, receitaFora: 0 }
  for (const s of sessoes) if (dentro(s.inicio, l)) for (let i = 0; i <= s.alcance; i++) b.etapas[i]!++
  for (const p of pedidos) {
    if (!dentro(p.em, l)) continue
    // Sem nenhuma sessão no período não existe taxa de conversão que explique o pedido.
    if (p.sessao && b.etapas[0] > 0) { b.pedidos++; b.receita += p.valor } else { b.pedidosFora++; b.receitaFora += p.valor }
  }
  return b
}

/** Canal da sessão é o da chegada. */
export const canalDa = (s: Sessao) => s.toques[0]?.origem?.canal ?? 'Direto'

export function resumirPorCanal(sessoes: Sessao[], pedidos: Pedido[], periodo: Periodo): Map<string, Base> {
  const chaves = new Set(sessoes.map(canalDa))
  return new Map([...chaves].map((c) => [c, resumir(sessoes.filter((s) => canalDa(s) === c), pedidos.filter((p) => p.sessao && canalDa(p.sessao) === c), periodo)]))
}
