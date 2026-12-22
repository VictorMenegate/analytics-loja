import { JANELA, quadroDeAtribuicao } from '../core/atribuicao.ts'
import { decompor } from '../core/decomposicao.ts'
import { recompra } from '../core/recompra.ts'
import { resumir, resumirPorCanal } from '../core/resumo.ts'
import { montarSessoes } from '../core/sessao.ts'
import { emVolta, serieDiaria } from '../core/serie.ts'
import { anteriorDe, DIA, dentro, diaDe, diasEntre, inicioDo, limites, periodoAte, somarDias, ultimoFechado, type Periodo } from '../core/tempo.ts'
import type { Db } from './db.ts'
import { ErroDeRegra } from './erros.ts'
import { lerEventos } from './eventos.ts'

export interface Anotacao { id: number; dia: string; tipo: 'campanha' | 'preco' | 'site' | 'externo'; texto: string }

const primeiroDia = (db: Db) => {
  const em = db.get<{ em: number | null }>('SELECT MIN(em) AS em FROM evento WHERE teste = 0')?.em
  if (!em) throw new ErroDeRegra('Ainda não há eventos', 404)
  return diaDe(em)
}
/** Um dia a mais no fim, para a sessão que passou da meia-noite chegar inteira. */
const carregar = (db: Db, p: Periodo, folga: number) => {
  const l = limites(p)
  return montarSessoes(lerEventos(db, l.inicio - folga, l.fim + DIA))
}

export function escolherPeriodo(db: Db, agora: number, dias: number, ate?: string) {
  const ultimo = ultimoFechado(agora)
  const fim = ate ?? ultimo
  if (fim > ultimo) throw new ErroDeRegra('Só dá para comparar dias fechados')
  const minimo = somarDias(primeiroDia(db), dias * 2 - 1)
  if (fim < minimo) throw new ErroDeRegra('Faltam dias no período anterior')
  const periodo = periodoAte(fim, dias)
  return { periodo, anterior: anteriorDe(periodo), dias, minimo, ultimo }
}

export function resumo(db: Db, agora: number, dias: number, ate?: string) {
  const escolha = escolherPeriodo(db, agora, dias, ate)
  const { periodo, anterior } = escolha
  const { sessoes, pedidos } = carregar(db, { de: anterior.de, ate: periodo.ate }, DIA)
  const antes = resumir(sessoes, pedidos, anterior)
  const depois = resumir(sessoes, pedidos, periodo)
  const a = resumirPorCanal(sessoes, pedidos, anterior)
  const b = resumirPorCanal(sessoes, pedidos, periodo)
  const canais = [...a.keys()].map((canal) => {
    const x = a.get(canal)!, y = b.get(canal)!
    return { canal, visitas: [x.etapas[0], y.etapas[0]], pedidos: [x.pedidos + x.pedidosFora, y.pedidos + y.pedidosFora], ...decompor(x, y) }
  }).filter((c) => c.visitas[0]! + c.visitas[1]! + c.antes + c.depois > 0)
  const soltos = (p: Periodo) => pedidos.filter((o) => !o.sessao && dentro(o.em, limites(p)))
  const soma = (l: { valor: number }[]) => l.reduce((s, o) => s + o.valor, 0)
  const [sa, sb] = [soltos(anterior), soltos(periodo)]
  return {
    ...escolha, antes, depois, porque: decompor(antes, depois),
    canais: canais.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta)),
    semSessao: { pedidos: [sa.length, sb.length], antes: soma(sa), depois: soma(sb), delta: soma(sb) - soma(sa) },
    anotacoes: db.all<Anotacao>('SELECT * FROM anotacao WHERE dia BETWEEN ? AND ? ORDER BY dia, id', anterior.de, periodo.ate),
  }
}

export function atribuicao(db: Db, agora: number, dias: number, por: 'canal' | 'campanha', ate?: string) {
  const escolha = escolherPeriodo(db, agora, dias, ate)
  const { sessoes, pedidos } = carregar(db, escolha.periodo, JANELA + DIA)
  const l = limites(escolha.periodo)
  return { ...escolha, ...quadroDeAtribuicao(pedidos.filter((p) => dentro(p.em, l)), sessoes, por) }
}

export function quadroRecompra(db: Db, agora: number) {
  const ate = inicioDo(somarDias(ultimoFechado(agora), 1))
  const compras = db.all<{ cliente: string | null; em: number; valor: number }>(`SELECT cliente, em, valor FROM evento WHERE teste = 0 AND tipo = 'compra' AND em < ?`, ate)
  return { ate: ultimoFechado(agora), ...recompra(compras, ate) }
}

export function linhaDoTempo(db: Db, agora: number, dias: number) {
  const hoje = diaDe(agora)
  const ultimo = ultimoFechado(agora)
  const primeiro = primeiroDia(db)
  const corte = somarDias(ultimo, 1 - dias)
  const de = corte > primeiro ? corte : primeiro
  // Sete dias antes do começo, para comparar também a anotação da ponta.
  const antes = somarDias(de, -7) > primeiro ? somarDias(de, -7) : primeiro
  const { sessoes, pedidos } = carregar(db, { de: antes, ate: hoje }, DIA)
  const serie = serieDiaria(sessoes, pedidos, { de: antes, ate: hoje })
  const anotacoes = db.all<Anotacao>('SELECT * FROM anotacao WHERE dia >= ? ORDER BY dia DESC, id DESC', de)
  return {
    ultimo, hoje, serie: serie.filter((p) => p.dia >= de),
    anotacoes: anotacoes.map((a) => ({ ...a, emVolta: emVolta(serie, a.dia, ultimo) })),
  }
}

export function coleta(db: Db, agora: number, dias = 14) {
  const hoje = diaDe(agora)
  const de = somarDias(hoje, 1 - dias)
  const inicio = inicioDo(de)
  const recebidos = db.all<{ dia: string; n: number; atrasados: number }>(
    `SELECT strftime('%Y-%m-%d', recebido_em / 1000 - 10800, 'unixepoch') AS dia, COUNT(*) AS n,
       SUM(recebido_em >= (CAST((em - 10800000) / 86400000 AS INTEGER) + 1) * 86400000 + 10800000 + 7200000) AS atrasados
     FROM evento WHERE teste = 0 AND recebido_em >= ? GROUP BY dia`, inicio)
  const descartes = db.all<{ dia: string; motivo: string; total: number }>('SELECT * FROM descarte WHERE dia >= ?', de)
  const linhas = Array.from({ length: diasEntre(de, hoje) + 1 }, (_, i) => {
    const dia = somarDias(hoje, -i)
    const r = recebidos.find((x) => x.dia === dia)
    const d = descartes.filter((x) => x.dia === dia)
    return {
      dia, aceitos: r?.n ?? 0, atrasados: r?.atrasados ?? 0,
      repetidos: d.find((x) => x.motivo === 'repetido')?.total ?? 0,
      recusados: d.reduce((s, x) => (x.motivo === 'repetido' ? s : s + x.total), 0),
    }
  })
  const motivos: Record<string, number> = {}
  for (const d of descartes) motivos[d.motivo] = (motivos[d.motivo] ?? 0) + d.total
  return { linhas, motivos }
}
export type Resumo = ReturnType<typeof resumo>
export type Atribuicao = ReturnType<typeof atribuicao>
export type Recompra = ReturnType<typeof quadroRecompra>
export type LinhaDoTempo = ReturnType<typeof linhaDoTempo>
export type Coleta = ReturnType<typeof coleta>
