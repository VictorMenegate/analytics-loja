import { describe, expect, test } from 'vitest'
import { atribuir, JANELA, MODELOS, quadroDeAtribuicao, type Modelo } from '../src/core/atribuicao.ts'
import { causas, contribuicoes, decompor } from '../src/core/decomposicao.ts'
import type { Canal } from '../src/core/origem.ts'
import { recompra } from '../src/core/recompra.ts'
import type { Base } from '../src/core/resumo.ts'
import { montarSessoes, type Toque } from '../src/core/sessao.ts'
import { DIA } from '../src/core/tempo.ts'
import { as, ev, sorteio } from './apoio.ts'

const base = (etapas: Base['etapas'], receita: number, pedidos = etapas[4], fora = 0): Base => ({ etapas, pedidos, receita, pedidosFora: fora ? 1 : 0, receitaFora: fora })
const VAZIA = base([0, 0, 0, 0, 0], 0)

describe('decomposição', () => {
  test('dois fatores: cada um leva metade do efeito cruzado', () => {
    // 10 x 2 = 20 para 20 x 3 = 60.
    expect(contribuicoes([[{ a: 10, b: 20 }], [{ a: 2, b: 3 }]])).toEqual([[25], [15]])
  })
  test('só o fator que mudou recebe', () => {
    const d = decompor(base([100, 50, 20, 10, 5], 50000), base([200, 100, 40, 20, 10], 100000))
    expect(d).toMatchObject({ delta: 50000, sessoes: 50000, conversao: 0, ticket: 0, fora: 0 })
  })
  test('ir e voltar dá o mesmo número com sinal trocado', () => {
    const a = [[{ a: 7, b: 11 }], [{ a: 0.4, b: 0.3 }, { a: 0.5, b: 0.9 }], [{ a: 80, b: 95 }]]
    const volta = contribuicoes(a.map((g) => g.map((f) => ({ a: f.b, b: f.a })))).flat()
    contribuicoes(a).flat().forEach((v, i) => expect(v).toBeCloseTo(-volta[i]!, 9))
  })
  test('abrir a conversão em passos não muda o total dela', () => {
    const passos = [{ a: 0.5, b: 0.6 }, { a: 0.3, b: 0.2 }, { a: 0.7, b: 0.8 }]
    const junto = { a: 0.5 * 0.3 * 0.7, b: 0.6 * 0.2 * 0.8 }
    const aberto = contribuicoes([[{ a: 900, b: 1100 }], passos, [{ a: 90, b: 80 }]])
    const fechado = contribuicoes([[{ a: 900, b: 1100 }], [junto], [{ a: 90, b: 80 }]])
    expect(aberto[1]!.reduce((x, y) => x + y)).toBeCloseTo(fechado[1]![0]!, 9)
    expect(aberto[0]![0]).toBeCloseTo(fechado[0]![0]!, 9)
  })
  test('sem pedidos de um lado, o ticket não leva culpa', () => {
    const d = decompor(base([100, 50, 20, 10, 5], 50000), base([100, 50, 20, 10, 0], 0))
    expect(d).toMatchObject({ delta: -50000, sessoes: 0, conversao: -50000, ticket: 0 })
    expect(d.etapas).toEqual([0, 0, 0, -50000, 0])
  })
  test('do zero para alguma coisa é tudo sessão', () => {
    expect(decompor(VAZIA, base([100, 50, 20, 10, 5], 50000))).toMatchObject({ delta: 50000, sessoes: 50000, conversao: 0, ticket: 0 })
    expect(decompor(VAZIA, VAZIA)).toMatchObject({ delta: 0, sessoes: 0, conversao: 0, ticket: 0, etapas: [0, 0, 0, 0, 0] })
  })
  test('pedido sem funil completo: a conversão não se abre, mas a conta fecha', () => {
    const d = decompor(base([100, 50, 0, 0, 0], 3000, 3), base([100, 50, 20, 10, 5], 50000))
    expect(d.etapas).toBeNull()
    expect(d.sessoes + d.conversao + d.ticket).toBe(47000)
  })
  test('fecha ao centavo em 400 cenários sorteados', () => {
    const r = sorteio(11)
    const sortear = () => {
      const e: Base['etapas'] = [r(900), 0, 0, 0, 0]
      for (let i = 1; i < 5; i++) e[i] = r(e[i - 1]! + 1)
      const pedidos = e[0] ? e[4] + r(3) : 0
      return base(e, pedidos ? pedidos + r(900000) : 0, pedidos, r(20000))
    }
    for (let i = 0; i < 400; i++) {
      const a = sortear(), b = sortear()
      const d = decompor(a, b)
      expect(d.sessoes + d.conversao + d.ticket + d.fora).toBe(d.delta)
      expect(d.antes + d.delta).toBe(d.depois)
      if (d.etapas) expect(d.etapas.reduce((x, y) => x + y, 0)).toBe(d.conversao)
    }
  })
  test('causa principal segue o sentido da mudança', () => {
    const d = { antes: 100, depois: 60, delta: -40, sessoes: 30, conversao: -60, ticket: -10, fora: 0, etapas: null }
    expect(causas(d)).toEqual({ principal: 'conversao', contrapeso: 'sessoes' })
    expect(causas({ ...d, delta: 0 })).toEqual({ principal: null, contrapeso: null })
  })
})

describe('atribuição', () => {
  const em = as('2026-03-20', 12)
  const toque = (diasAntes: number, canal: Canal | null): Toque => ({ em: em - diasAntes * DIA, origem: canal && { canal, campanha: 'x' } })
  const p = { em, valor: 10000, visitante: 'visitante-1' }
  const partes = (m: Modelo, toques: Toque[]) => atribuir(p, toques, m).creditos.map((c) => [c.origem.canal, c.valor])
  const caminho = [toque(14, 'Anúncio'), toque(7, 'Busca'), toque(0, 'E-mail')]
  test('os quatro modelos no mesmo caminho', () => {
    expect(partes('ultimo', caminho)).toEqual([['E-mail', 10000]])
    expect(partes('primeiro', caminho)).toEqual([['Anúncio', 10000]])
    expect(partes('linear', caminho)).toEqual([['Anúncio', 3334], ['Busca', 3333], ['E-mail', 3333]])
    // Meia-vida de 7 dias: pesos 1/4, 1/2 e 1.
    expect(partes('decaimento', caminho)).toEqual([['Anúncio', 1429], ['Busca', 2857], ['E-mail', 5714]])
  })
  test('acesso direto por último não apaga a origem conhecida', () => {
    expect(partes('ultimo', [toque(3, 'Busca'), toque(0, null)])).toEqual([['Busca', 10000]])
  })
  test('só direto, sem visitante e fora da janela ficam sem atribuição, cada um com o motivo', () => {
    expect(atribuir(p, [toque(1, null)], 'linear').sem).toEqual({ motivo: 'so-direto', valor: 10000 })
    expect(atribuir({ ...p, visitante: null }, [], 'linear').sem?.motivo).toBe('sem-visitante')
    expect(atribuir(p, [{ em: em - JANELA - 1, origem: { canal: 'Busca', campanha: 'x' } }], 'linear').sem?.motivo).toBe('fora-da-janela')
    expect(atribuir(p, [{ em: em - JANELA, origem: { canal: 'Busca', campanha: 'x' } }], 'linear').sem).toBeNull()
  })
  test('toque depois da compra não conta', () => {
    expect(atribuir(p, [{ em: em + 1, origem: { canal: 'Busca', campanha: 'x' } }], 'ultimo').sem).not.toBeNull()
  })
  test('em todo modelo, canais mais o sem atribuição dão a receita, em jornadas sorteadas', () => {
    const r = sorteio(5)
    const midias = [{}, { midia: 'cpc', campanha: 'a' }, { midia: 'cpc', campanha: 'b' }, { midia: 'email' }, { referencia: 'www.busca.example' }]
    const eventos = Array.from({ length: 600 }, () => {
      const visitante = `visitante-${r(60)}`
      const quando = em - r(50 * 24 * 60) * 60000
      return r(4) === 0 ? ev('compra', quando, { visitante: r(6) ? visitante : null, valor: 1 + r(99999) }) : ev('pagina', quando, { visitante, ...midias[r(5)] })
    })
    const { sessoes, pedidos } = montarSessoes(eventos)
    const receita = pedidos.reduce((s, x) => s + x.valor, 0)
    for (const por of ['canal', 'campanha'] as const) {
      const q = quadroDeAtribuicao(pedidos, sessoes, por)
      const sem = Object.values(q.sem).reduce((x, y) => x + y, 0)
      expect(q.total).toBe(receita)
      expect(sem).toBeGreaterThan(0)
      expect(q.toques.reduce((x, y) => x + y)).toBe(pedidos.length)
      for (const m of MODELOS) expect(q.linhas.reduce((s, l) => s + l.valores[m], sem)).toBe(receita)
    }
  })
})

describe('recompra', () => {
  const compra = (cliente: string | null, dia: string, valor = 100) => ({ cliente, em: as(dia, 12), valor })
  const ate = as('2026-05-01', 0)
  test('janela corre da compra do cliente, com limite exato', () => {
    const x = as('2026-01-31', 12)
    const q = recompra([{ cliente: 'a', em: x, valor: 1 }, { cliente: 'a', em: x + 30 * DIA, valor: 1 }], ate)
    expect(q.coortes[0]).toMatchObject({ mes: '2026-01', clientes: 1 })
    expect(q.coortes[0]!.celulas.map((c) => c.voltaram)).toEqual([0, 1])
    const y = recompra([{ cliente: 'a', em: x, valor: 1 }, { cliente: 'a', em: x + 30 * DIA - 1, valor: 1 }], ate)
    expect(y.coortes[0]!.celulas.map((c) => c.voltaram)).toEqual([1, 0])
  })
  test('acumulado não conta a mesma pessoa duas vezes e nunca cai entre os mesmos clientes', () => {
    const q = recompra([compra('a', '2026-01-02'), compra('a', '2026-01-10'), compra('a', '2026-02-10'), compra('b', '2026-01-02')], ate)
    expect(q.coortes[0]!.celulas.map((c) => [c.elegiveis, c.voltaram, c.acumulado, c.receita])).toEqual([[2, 1, 1, 300], [2, 1, 1, 400], [2, 0, 1, 400]])
  })
  test('quem ainda não completou a janela não entra como quem não voltou', () => {
    const q = recompra([compra('a', '2026-03-01'), compra('a', '2026-03-05'), compra('b', '2026-03-31')], as('2026-04-10', 0))
    expect(q.coortes[0]).toMatchObject({ clientes: 2, celulas: [{ elegiveis: 1, voltaram: 1 }] })
  })
  test('compra do dia aberto e pedido sem cliente ficam fora', () => {
    const q = recompra([compra('a', '2026-05-01'), compra(null, '2026-04-01')], ate)
    expect(q).toMatchObject({ clientes: 0, semCliente: 1, coortes: [], media: [] })
  })
})
