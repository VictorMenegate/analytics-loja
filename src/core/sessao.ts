import type { Evento } from './evento.ts'
import { origemDe, type Origem } from './origem.ts'
import { MINUTO } from './tempo.ts'

export const INATIVIDADE = 30 * MINUTO
export const ETAPAS = ['Sessões', 'Produto', 'Carrinho', 'Checkout', 'Compra'] as const
const ORDEM = [null, 'produto', 'carrinho', 'checkout', 'compra'] as const

/** Chegada com a origem declarada; nula é acesso direto. */
export interface Toque { em: number; origem: Origem | null }
export interface Sessao {
  visitante: string
  inicio: number
  fim: number
  eventos: Evento[]
  toques: Toque[]
  /** Última etapa cumprida em ordem: 0 é só a visita, 4 é a compra. */
  alcance: number
}
export interface Pedido { pedido: string; em: number; valor: number; visitante: string | null; cliente: string | null; sessao: Sessao | null }

/** Etapa só vale se a anterior já aconteceu antes, na mesma sessão. */
export function alcanceDe(eventos: Pick<Evento, 'tipo'>[]) {
  let etapa = 0
  for (const e of eventos) if (e.tipo === ORDEM[etapa + 1]) etapa++
  return etapa
}

function toquesDe(eventos: Evento[], inicio: number): Toque[] {
  const toques: Toque[] = []
  for (const e of eventos) {
    const origem = origemDe(e)
    const ultima = toques.at(-1)?.origem
    if (origem && (origem.canal !== ultima?.canal || origem.campanha !== ultima.campanha)) toques.push({ em: e.em, origem })
  }
  return toques.length ? toques : [{ em: inicio, origem: null }]
}

/**
 * Reconstrói as sessões do evento bruto. Compra nunca abre sessão: se chega depois da
 * inatividade (ou sem visitante), vira pedido sem sessão, em vez de uma visita que não houve.
 */
export function montarSessoes(eventos: Evento[]): { sessoes: Sessao[]; pedidos: Pedido[] } {
  const porVisitante = new Map<string, Evento[]>()
  const pedidos: Pedido[] = []
  const pedido = (e: Evento, sessao: Sessao | null) =>
    pedidos.push({ pedido: e.pedido!, em: e.em, valor: e.valor!, visitante: e.visitante, cliente: e.cliente, sessao })
  for (const e of eventos) {
    if (e.visitante === null) { pedido(e, null); continue }
    const lista = porVisitante.get(e.visitante)
    if (lista) lista.push(e)
    else porVisitante.set(e.visitante, [e])
  }
  const sessoes: Sessao[] = []
  for (const [visitante, lista] of porVisitante) {
    // sort é estável: no empate de horário vale a ordem de chegada.
    lista.sort((a, b) => a.em - b.em)
    let atual: Sessao | null = null
    for (const e of lista) {
      const segue: boolean = atual !== null && e.em - atual.fim <= INATIVIDADE
      if (e.tipo === 'compra') {
        pedido(e, segue ? atual : null)
        if (!segue) continue
      } else if (!segue) {
        atual = { visitante, inicio: e.em, fim: e.em, eventos: [], toques: [], alcance: 0 }
        sessoes.push(atual)
      }
      atual!.eventos.push(e)
      atual!.fim = e.em
    }
  }
  for (const s of sessoes) {
    s.alcance = alcanceDe(s.eventos)
    s.toques = toquesDe(s.eventos, s.inicio)
  }
  sessoes.sort((a, b) => a.inicio - b.inicio)
  pedidos.sort((a, b) => a.em - b.em)
  return { sessoes, pedidos }
}
