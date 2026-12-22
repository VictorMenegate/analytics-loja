import type { Pedido } from './sessao.ts'
import { DIA, diaDe } from './tempo.ts'

export const JANELA_RECOMPRA = 30 * DIA

export interface Celula {
  /** Clientes que já viveram a janela inteira. Só eles entram na conta. */
  elegiveis: number
  /** Compraram de novo nesta janela. */
  voltaram: number
  /** Compraram de novo até o fim desta janela. */
  acumulado: number
  /** Receita dos elegíveis desde a primeira compra, inclusive ela. */
  receita: number
}
export interface Coorte { mes: string; clientes: number; celulas: Celula[] }
export interface QuadroRecompra { coortes: Coorte[]; media: Celula[]; clientes: number; semCliente: number }

/**
 * Coorte pelo mês da primeira compra. As janelas correm da compra de cada cliente, não do
 * calendário: quem comprou dia 30 tem os mesmos 30 dias de quem comprou dia 1.
 * `ate` é o instante em que o último dia fechado termina.
 */
export function recompra(pedidos: Pick<Pedido, 'cliente' | 'em' | 'valor'>[], ate: number): QuadroRecompra {
  const porCliente = new Map<string, { em: number; valor: number }[]>()
  let semCliente = 0
  for (const p of pedidos) {
    if (p.em >= ate) continue
    if (!p.cliente) { semCliente++; continue }
    const l = porCliente.get(p.cliente)
    if (l) l.push(p)
    else porCliente.set(p.cliente, [p])
  }
  const coortes = new Map<string, Coorte>()
  for (const compras of porCliente.values()) {
    compras.sort((a, b) => a.em - b.em)
    const inicio = compras[0]!.em
    const mes = diaDe(inicio).slice(0, 7)
    let c = coortes.get(mes)
    if (!c) coortes.set(mes, c = { mes, clientes: 0, celulas: [] })
    c.clientes++
    for (let k = 0; inicio + (k + 1) * JANELA_RECOMPRA <= ate; k++) {
      const cel = (c.celulas[k] ??= { elegiveis: 0, voltaram: 0, acumulado: 0, receita: 0 })
      const de = inicio + k * JANELA_RECOMPRA, fim = de + JANELA_RECOMPRA
      const depois = compras.slice(1)
      cel.elegiveis++
      if (depois.some((x) => x.em >= de && x.em < fim)) cel.voltaram++
      if (depois.some((x) => x.em < fim)) cel.acumulado++
      for (const x of compras) if (x.em < fim) cel.receita += x.valor
    }
  }
  const lista = [...coortes.values()].sort((a, b) => a.mes.localeCompare(b.mes))
  const media: Celula[] = []
  for (const c of lista) c.celulas.forEach((x, k) => {
    const m = (media[k] ??= { elegiveis: 0, voltaram: 0, acumulado: 0, receita: 0 })
    m.elegiveis += x.elegiveis; m.voltaram += x.voltaram; m.acumulado += x.acumulado; m.receita += x.receita
  })
  return { coortes: lista, media, clientes: porCliente.size, semCliente }
}
