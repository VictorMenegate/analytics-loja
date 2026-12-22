import { repartir } from './fechar.ts'
import type { Origem } from './origem.ts'
import type { Pedido, Sessao, Toque } from './sessao.ts'
import { DIA } from './tempo.ts'

export const MODELOS = ['ultimo', 'primeiro', 'linear', 'decaimento'] as const
export type Modelo = (typeof MODELOS)[number]
export const JANELA = 30 * DIA
export const MEIA_VIDA = 7 * DIA
export const SEM_MOTIVOS = ['sem-visitante', 'so-direto', 'fora-da-janela'] as const
export type SemMotivo = (typeof SEM_MOTIVOS)[number]

export type Credito = { origem: Origem; valor: number }
export interface Atribuido { creditos: Credito[]; sem: { motivo: SemMotivo; valor: number } | null }

/** Toques conhecidos que contam para o pedido: até a hora dele e dentro da janela. */
export function jornada(em: number, toques: Toque[]) {
  return toques.filter((t) => t.em <= em && t.em >= em - JANELA).sort((a, b) => a.em - b.em)
}

export function pesos(modelo: Modelo, em: number, toques: Toque[]): number[] {
  const n = toques.length
  switch (modelo) {
    case 'ultimo': return toques.map((_, i) => (i === n - 1 ? 1 : 0))
    case 'primeiro': return toques.map((_, i) => (i === 0 ? 1 : 0))
    case 'linear': return toques.map(() => 1)
    case 'decaimento': return toques.map((t) => 2 ** (-(em - t.em) / MEIA_VIDA))
  }
}

/**
 * Divide o valor de um pedido entre os toques. Acesso direto não é origem: é ignorado quando há
 * outra e, sozinho, deixa o pedido sem atribuição.
 */
export function atribuir(p: Pick<Pedido, 'em' | 'valor' | 'visitante'>, toques: Toque[], modelo: Modelo): Atribuido {
  const sem = (motivo: SemMotivo): Atribuido => ({ creditos: [], sem: { motivo, valor: p.valor } })
  if (p.visitante === null) return sem('sem-visitante')
  const caminho = jornada(p.em, toques)
  if (!caminho.length) return sem('fora-da-janela')
  const conhecidos = caminho.filter((t) => t.origem)
  if (!conhecidos.length) return sem('so-direto')
  const partes = repartir(p.valor, pesos(modelo, p.em, conhecidos))
  return { creditos: conhecidos.map((t, i) => ({ origem: t.origem!, valor: partes[i]! })).filter((c) => c.valor > 0), sem: null }
}

export interface LinhaAtribuicao { chave: string; canal: string; valores: Record<Modelo, number> }
export interface QuadroAtribuicao {
  total: number
  pedidos: number
  linhas: LinhaAtribuicao[]
  /** O motivo não depende do modelo, então um valor basta. */
  sem: Record<SemMotivo, number>
  /** Quantos pedidos tiveram 0, 1, 2, 3 e 4 ou mais toques conhecidos. */
  toques: [number, number, number, number, number]
}

export function quadroDeAtribuicao(pedidos: Pedido[], sessoes: Sessao[], por: 'canal' | 'campanha'): QuadroAtribuicao {
  const porVisitante = new Map<string, Toque[]>()
  for (const s of sessoes) {
    const l = porVisitante.get(s.visitante)
    if (l) l.push(...s.toques)
    else porVisitante.set(s.visitante, [...s.toques])
  }
  const linhas = new Map<string, LinhaAtribuicao>()
  const q: QuadroAtribuicao = { total: 0, pedidos: pedidos.length, linhas: [], sem: { 'sem-visitante': 0, 'so-direto': 0, 'fora-da-janela': 0 }, toques: [0, 0, 0, 0, 0] }
  for (const p of pedidos) {
    q.total += p.valor
    const toques = (p.visitante && porVisitante.get(p.visitante)) || []
    q.toques[Math.min(4, p.visitante ? jornada(p.em, toques).filter((t) => t.origem).length : 0)]!++
    for (const modelo of MODELOS) {
      const r = atribuir(p, toques, modelo)
      if (r.sem) { if (modelo === 'ultimo') q.sem[r.sem.motivo] += r.sem.valor; continue }
      for (const { origem, valor } of r.creditos) {
        const chave = por === 'canal' ? origem.canal : `${origem.canal}|${origem.campanha}`
        let linha = linhas.get(chave)
        if (!linha) linhas.set(chave, linha = { chave: por === 'canal' ? origem.canal : origem.campanha, canal: origem.canal, valores: { ultimo: 0, primeiro: 0, linear: 0, decaimento: 0 } })
        linha.valores[modelo] += valor
      }
    }
  }
  q.linhas = [...linhas.values()].sort((a, b) => b.valores.linear - a.valores.linear)
  return q
}
