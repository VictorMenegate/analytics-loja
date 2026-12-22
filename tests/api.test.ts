import { beforeEach, describe, expect, test } from 'vitest'
import { DIA, HORA, MINUTO } from '../src/core/tempo.ts'
import { createApp } from '../src/server/app.ts'
import { abrirNode } from '../src/server/db-node.ts'
import type { Db } from '../src/server/db.ts'
import { criarTabelas, semear } from '../src/server/schema.ts'
import { as } from './apoio.ts'

const AGORA = as('2026-03-20', 12)
let db: Db, agora: number, app: ReturnType<typeof createApp>
beforeEach(() => { db = abrirNode(); criarTabelas(db); agora = AGORA; app = createApp(db, () => agora) })

async function pedir(metodo: string, url: string, corpo?: unknown, headers: Record<string, string> = {}) {
  const r = await app.request(url, { method: metodo, headers: { 'content-type': 'application/json', ...headers }, ...(corpo === undefined ? {} : { body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) }) })
  return { status: r.status, headers: r.headers, corpo: r.status === 204 ? null : await r.json() }
}
const pagina = (id: string, x: object = {}) => ({ id, tipo: 'pagina', visitante: 'visitante-1', em: agora, caminho: '/', ...x })
const compra = (id: string, x: object = {}) => ({ id, tipo: 'compra', em: agora, pedido: 'A-1', valor: 5000, ...x })
const total = () => db.get<{ n: number }>('SELECT COUNT(*) AS n FROM evento')!.n

describe('coleta', () => {
  test('evento ruim não derruba os bons, e o conteúdo recusado não é gravado', async () => {
    const r = await pedir('POST', '/api/eventos', { eventos: [pagina('evento-01'), pagina('evento-02', { campanha: 'ana@example.com' }), pagina('evento-03')] })
    expect(r.status).toBe(202)
    expect(r.corpo).toMatchObject({ aceitos: 2, repetidos: 0, recusados: [{ indice: 1, motivo: 'pessoal' }] })
    expect(JSON.stringify(r.corpo)).not.toContain('ana@')
    expect(db.all('SELECT * FROM descarte')).toEqual([{ dia: '2026-03-20', motivo: 'pessoal', total: 1 }])
  })
  test('deduplica por id, no mesmo lote e entre lotes, e por número de pedido', async () => {
    const r1 = await pedir('POST', '/api/eventos', { eventos: [pagina('evento-01'), pagina('evento-01')] })
    expect(r1.corpo).toMatchObject({ aceitos: 1, repetidos: 1 })
    const r2 = await pedir('POST', '/api/eventos', { eventos: [pagina('evento-01'), compra('compra-01'), compra('compra-02')] })
    expect(r2.corpo).toMatchObject({ aceitos: 1, repetidos: 2 })
    expect(total()).toBe(2)
  })
  test.each([['sec-gpc'], ['dnt']])('cabeçalho %s descarta tudo', async (h) => {
    const r = await pedir('POST', '/api/eventos', { eventos: [pagina('evento-01')] }, { [h]: '1' })
    expect(r.corpo).toMatchObject({ aceitos: 0, ignorado: true })
    expect(total()).toBe(0)
  })
  test('ensaio julga sem gravar nada', async () => {
    const r = await pedir('POST', '/api/eventos?ensaio=1', { eventos: [compra('compra-01'), compra('compra-02', { valor: -1 })] })
    expect(r.corpo).toMatchObject({ aceitos: 1, recusados: [{ indice: 1 }] })
    expect(total()).toBe(0)
    expect(db.all('SELECT * FROM descarte')).toEqual([])
  })
  test('corpo inválido, lote vazio, lote grande', async () => {
    expect((await pedir('POST', '/api/eventos', '{')).status).toBe(400)
    expect((await pedir('POST', '/api/eventos', { eventos: [] })).status).toBe(400)
    expect((await pedir('POST', '/api/eventos', { eventos: Array(51).fill(pagina('evento-01')) })).status).toBe(400)
    expect((await pedir('POST', '/api/eventos', { eventos: ['x'.repeat(120_000)] })).status).toBe(413)
  })
  test('outros domínios só alcançam a coleta', async () => {
    const pre = await app.request('/api/eventos', { method: 'OPTIONS', headers: { origin: 'https://loja.example.com', 'access-control-request-method': 'POST' } })
    expect(pre.headers.get('access-control-allow-origin')).toBe('*')
    expect((await pedir('GET', '/api/coleta', undefined, { origin: 'https://loja.example.com' })).headers.get('access-control-allow-origin')).toBeNull()
  })
  test('esquecer apaga a navegação e desliga o pedido, sem mexer na receita', async () => {
    await pedir('POST', '/api/eventos', { eventos: [pagina('evento-01'), compra('compra-01', { visitante: 'visitante-1', cliente: 'cliente-1' })] })
    expect((await pedir('DELETE', '/api/visitantes/visitante-1')).corpo).toEqual({ apagados: 1, pedidos: 1 })
    expect(db.all('SELECT visitante, cliente, valor FROM evento')).toEqual([{ visitante: null, cliente: null, valor: 5000 }])
    expect((await pedir('DELETE', '/api/visitantes/visitante-1')).status).toBe(404)
  })
  test('conta o que chegou depois do dia fechar', async () => {
    agora = as('2026-03-20', 1, 59)
    await pedir('POST', '/api/eventos', { eventos: [pagina('evento-01', { em: as('2026-03-19', 23) })] })
    agora = as('2026-03-20', 2)
    await pedir('POST', '/api/eventos', { eventos: [pagina('evento-02', { em: as('2026-03-19', 23) })] })
    expect((await pedir('GET', '/api/coleta')).corpo.linhas[0]).toMatchObject({ dia: '2026-03-20', aceitos: 2, atrasados: 1 })
  })
  test('serve o coletor como script', async () => {
    const r = await app.request('/api/coletor.js')
    expect(r.headers.get('content-type')).toContain('javascript')
  })
})

describe('relatórios', () => {
  test('sem eventos, resposta clara', async () => {
    expect(await pedir('GET', '/api/resumo')).toMatchObject({ status: 404, corpo: { erro: 'Ainda não há eventos' } })
    expect((await pedir('GET', '/api/recompra')).corpo).toMatchObject({ clientes: 0 })
  })
  describe('com a semente', () => {
    beforeEach(() => semear(db, AGORA))
    const receitaCrua = (de: string, ate: string) =>
      db.get<{ v: number }>(`SELECT COALESCE(SUM(valor), 0) AS v FROM evento WHERE teste = 0 AND tipo = 'compra' AND em >= ? AND em < ?`, as(de, 0), as(ate, 24))!.v

    test.each([7, 14, 28])('resumo de %i dias bate com a soma crua e fecha por fator e por canal', async (dias) => {
      const { corpo: r } = await pedir('GET', `/api/resumo?dias=${dias}`)
      expect(r.periodo.ate).toBe('2026-03-19')
      expect(r.porque.depois).toBe(receitaCrua(r.periodo.de, r.periodo.ate))
      expect(r.porque.antes).toBe(receitaCrua(r.anterior.de, r.anterior.ate))
      const { sessoes, conversao, ticket, fora, delta, etapas } = r.porque
      expect(sessoes + conversao + ticket + fora).toBe(delta)
      expect(etapas.reduce((a: number, b: number) => a + b)).toBe(conversao)
      expect(r.canais.length).toBeGreaterThan(4)
      expect(r.canais.reduce((s: number, c: { delta: number }) => s + c.delta, r.semSessao.delta)).toBe(delta)
      expect(r.canais.reduce((s: number, c: { visitas: number[] }) => s + c.visitas[1]!, 0)).toBe(r.depois.etapas[0])
    })
    test('atribuição usa a mesma receita do resumo', async () => {
      const { corpo: a } = await pedir('GET', '/api/atribuicao?dias=14&por=campanha')
      const { corpo: r } = await pedir('GET', '/api/resumo?dias=14')
      expect(a.total).toBe(r.porque.depois)
    })
    test('dia aberto e falta de base são recusados', async () => {
      expect((await pedir('GET', '/api/resumo?ate=2026-03-20')).status).toBe(422)
      expect((await pedir('GET', '/api/resumo?ate=2020-01-01')).status).toBe(422)
      expect((await pedir('GET', '/api/resumo?ate=2026-02-30')).status).toBe(400)
      expect((await pedir('GET', '/api/resumo?dias=9')).status).toBe(400)
      const { corpo } = await pedir('GET', '/api/resumo')
      expect((await pedir('GET', `/api/resumo?ate=${corpo.minimo}`)).status).toBe(200)
    })
    test('evento de hoje não mexe no período fechado', async () => {
      const antes = (await pedir('GET', '/api/resumo')).corpo
      await pedir('POST', '/api/eventos', { eventos: [compra('compra-nova', { pedido: 'NOVO-1' })] })
      expect((await pedir('GET', '/api/resumo')).corpo).toEqual(antes)
    })
    test('semear de novo não duplica', () => {
      const n = total()
      semear(db, AGORA)
      expect(total()).toBe(n)
    })
    test('linha do tempo traz o dia aberto separado', async () => {
      const { corpo } = await pedir('GET', '/api/tempo?dias=30')
      expect(corpo.serie).toHaveLength(31)
      expect(corpo).toMatchObject({ ultimo: '2026-03-19', hoje: '2026-03-20' })
      expect(corpo.anotacoes.find((a: { dia: string }) => a.dia === '2026-03-13').emVolta.pronta).toBe(true)
      expect(corpo.anotacoes.find((a: { dia: string }) => a.dia === '2026-03-14').emVolta).toEqual({ pronta: false, faltam: 1 })
    })
  })
})

describe('anotações', () => {
  const boa = { dia: '2026-03-18', tipo: 'site', texto: 'Checkout novo' }
  test('cria, edita e apaga', async () => {
    const { status, corpo } = await pedir('POST', '/api/anotacoes', boa)
    expect(status).toBe(201)
    expect((await pedir('PUT', `/api/anotacoes/${corpo.id}`, { ...boa, texto: 'Outro' })).corpo.texto).toBe('Outro')
    expect((await pedir('DELETE', `/api/anotacoes/${corpo.id}`)).status).toBe(204)
    expect((await pedir('DELETE', `/api/anotacoes/${corpo.id}`)).status).toBe(404)
    expect((await pedir('PUT', `/api/anotacoes/${corpo.id}`, boa)).status).toBe(404)
  })
  test('recusa futuro, tipo e texto vazios', async () => {
    expect((await pedir('POST', '/api/anotacoes', { ...boa, dia: '2026-03-21' })).status).toBe(422)
    expect((await pedir('POST', '/api/anotacoes', { ...boa, tipo: 'x' })).status).toBe(400)
    expect((await pedir('POST', '/api/anotacoes', { ...boa, texto: '  ' })).status).toBe(400)
    expect((await pedir('PUT', '/api/anotacoes/abc', boa)).status).toBe(400)
  })
})

describe('loja-teste', () => {
  test('reconstrói a jornada, não vaza para os relatórios e se limpa sozinha', async () => {
    const v = { visitante: 'teste-abc123-x' }
    const t = agora - DIA
    await pedir('POST', '/api/eventos', { eventos: [
      pagina('evento-01', { ...v, em: t, midia: 'cpc' }), pagina('evento-02', { ...v, em: t + 31 * MINUTO, midia: 'email' }),
      compra('compra-01', { ...v, em: t + 32 * MINUTO, pedido: 'TESTE-abc123-1' }), compra('compra-02', { em: t + HORA, pedido: 'TESTE-abc123-2' }),
    ] })
    const { corpo } = await pedir('GET', '/api/laboratorio/abc123')
    expect(corpo.sessoes).toHaveLength(2)
    expect(corpo.pedidos[0].modelos.linear.creditos.map((c: { valor: number }) => c.valor)).toEqual([2500, 2500])
    expect(corpo.pedidos[1]).toMatchObject({ temSessao: false, modelos: { ultimo: { sem: { motivo: 'sem-visitante' } } } })
    expect((await pedir('GET', '/api/resumo')).status).toBe(404)
    expect((await pedir('GET', '/api/laboratorio/outra1')).corpo.sessoes).toEqual([])
    expect((await pedir('GET', '/api/laboratorio/a*')).status).toBe(400)
    expect((await pedir('DELETE', '/api/laboratorio/abc123')).corpo).toEqual({ apagados: 4 })
  })
})
