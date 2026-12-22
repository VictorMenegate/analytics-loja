import { atribuir, MODELOS, type Modelo } from '../core/atribuicao.ts'
import type { Evento } from '../core/evento.ts'
import { ETAPAS, montarSessoes } from '../core/sessao.ts'
import type { Db } from './db.ts'
import { COLUNAS } from './eventos.ts'

/** O que as mesmas regras dos relatórios enxergam na jornada de uma loja-teste. */
export function laboratorio(db: Db, chave: string) {
  const eventos = db.all<Evento>(
    `SELECT ${COLUNAS.join(',')} FROM evento WHERE teste = 1 AND (visitante GLOB ? OR pedido GLOB ?) ORDER BY em, seq`,
    `teste-${chave}-*`, `TESTE-${chave}-*`)
  const { sessoes, pedidos } = montarSessoes(eventos)
  return {
    sessoes: sessoes.map((s) => ({
      visitante: s.visitante, inicio: s.inicio, alcance: s.alcance, etapa: ETAPAS[s.alcance]!,
      toques: s.toques, eventos: s.eventos.map((e) => ({ id: e.id, tipo: e.tipo, em: e.em, produto: e.produto })),
    })),
    pedidos: pedidos.map((p) => {
      const toques = sessoes.filter((s) => s.visitante === p.visitante).flatMap((s) => s.toques)
      return {
        pedido: p.pedido, em: p.em, valor: p.valor, temSessao: p.sessao !== null,
        modelos: Object.fromEntries(MODELOS.map((m) => [m, atribuir(p, toques, m)])) as Record<Modelo, ReturnType<typeof atribuir>>,
      }
    }),
  }
}
export type Laboratorio = ReturnType<typeof laboratorio>

export const limparLaboratorio = (db: Db, chave: string) =>
  db.run('DELETE FROM evento WHERE teste = 1 AND (visitante GLOB ? OR pedido GLOB ?)', `teste-${chave}-*`, `TESTE-${chave}-*`).mudou
