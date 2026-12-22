import { describe, expect, test } from 'vitest'
import { temDadoPessoal, validarEvento } from '../src/core/evento.ts'
import { fecharSoma, repartir } from '../src/core/fechar.ts'
import { origemDe } from '../src/core/origem.ts'
import { resumir, resumirPorCanal } from '../src/core/resumo.ts'
import { alcanceDe, INATIVIDADE, montarSessoes } from '../src/core/sessao.ts'
import { emVolta, serieDiaria } from '../src/core/serie.ts'
import { anteriorDe, diaDe, diaValido, HORA, MINUTO, periodoAte, ultimoFechado } from '../src/core/tempo.ts'
import { as, ev, sorteio } from './apoio.ts'

const AGORA = as('2026-03-10', 12)

describe('tempo', () => {
  test('o dia vira à meia-noite da loja, não à de Greenwich', () => {
    expect(diaDe(Date.parse('2026-03-10T02:59:59Z'))).toBe('2026-03-09')
    expect(diaDe(Date.parse('2026-03-10T03:00:00Z'))).toBe('2026-03-10')
  })
  test('o dia só fecha duas horas depois da meia-noite', () => {
    expect(ultimoFechado(as('2026-03-10', 1, 59))).toBe('2026-03-08')
    expect(ultimoFechado(as('2026-03-10', 2))).toBe('2026-03-09')
  })
  test('período anterior tem o mesmo tamanho e encosta no atual', () => {
    const p = periodoAte('2026-03-07', 7)
    expect(p).toEqual({ de: '2026-03-01', ate: '2026-03-07' })
    expect(anteriorDe(p)).toEqual({ de: '2026-02-22', ate: '2026-02-28' })
  })
  test('data que não existe não passa', () => {
    expect(diaValido('2026-02-29')).toBe(false)
    expect(diaValido('2028-02-29')).toBe(true)
    expect(diaValido('2026-13-01')).toBe(false)
    expect(diaValido('10/03/2026')).toBe(false)
  })
})

describe('soma que fecha', () => {
  test('sobra de centavo vai para o maior resto', () => {
    expect(repartir(100, [1, 1, 1])).toEqual([34, 33, 33])
    expect(repartir(1, [1, 1, 1])).toEqual([1, 0, 0])
    expect(repartir(10, [0, 0])).toEqual([5, 5])
    expect(repartir(0, [3, 1])).toEqual([0, 0])
  })
  test('aceita negativos e erro de ponto flutuante', () => {
    expect(fecharSoma([-10.5, 4.5], -6).reduce((a, b) => a + b)).toBe(-6)
    expect(fecharSoma([2.9999999999, 3.0000000001], 6)).toEqual([3, 3])
    expect(fecharSoma([1.0000000001, 1], 1).reduce((a, b) => a + b)).toBe(1)
    expect(fecharSoma([], 0)).toEqual([])
  })
  test('sempre fecha, em 500 sorteios', () => {
    const r = sorteio(3)
    for (let i = 0; i < 500; i++) {
      const total = r(100000)
      const partes = repartir(total, Array.from({ length: 1 + r(9) }, () => r(1000) / 7 + 0.01))
      expect(partes.reduce((a, b) => a + b, 0)).toBe(total)
      expect(Math.min(...partes)).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('validação do evento', () => {
  const bom = { id: 'abcdefgh', tipo: 'produto', visitante: 'visitante-1', em: AGORA, caminho: '/cafes/serra', produto: 'serra-250' }
  const motivo = (x: object) => { const r = validarEvento({ ...bom, ...x }, AGORA); return r.ok ? 'ok' : r.motivo }
  test('aceita e tira a busca do caminho', () => {
    const r = validarEvento({ ...bom, caminho: '/cafes?email=ana@example.com#topo' }, AGORA)
    expect(r).toMatchObject({ ok: true, evento: { caminho: '/cafes', pedido: null, valor: null } })
  })
  test('campo fora da lista derruba o evento', () => {
    expect(motivo({ nome: 'Ana' })).toBe('campo')
    expect(motivo({ valor: 100 })).toBe('campo')
  })
  test('formato', () => {
    expect(motivo({ tipo: 'clique' })).toBe('formato')
    expect(motivo({ visitante: null })).toBe('formato')
    expect(motivo({ produto: undefined })).toBe('formato')
    expect(motivo({ id: 'curto' })).toBe('formato')
    expect(motivo({ referencia: 'https://x.example/caminho' })).toBe('formato')
    expect(validarEvento('texto', AGORA)).toMatchObject({ ok: false, motivo: 'formato' })
    expect(validarEvento(null, AGORA)).toMatchObject({ ok: false, motivo: 'formato' })
  })
  test('relógio: limites exatos', () => {
    expect(motivo({ em: AGORA + 5 * MINUTO })).toBe('ok')
    expect(motivo({ em: AGORA + 5 * MINUTO + 1 })).toBe('relogio')
    expect(motivo({ em: AGORA - 48 * HORA })).toBe('ok')
    expect(motivo({ em: AGORA - 48 * HORA - 1 })).toBe('relogio')
  })
  test('compra pode vir sem visitante, mas não sem valor', () => {
    const compra = { id: 'compra-01', tipo: 'compra', em: AGORA, pedido: 'A-1', valor: 990 }
    expect(validarEvento(compra, AGORA)).toMatchObject({ ok: true, evento: { visitante: null } })
    for (const valor of [0, -1, 9.9, undefined]) expect(validarEvento({ ...compra, valor }, AGORA).ok).toBe(false)
  })
  test('dado pessoal em qualquer campo de texto', () => {
    expect(motivo({ campanha: 'ana@example.com' })).toBe('pessoal')
    expect(motivo({ caminho: '/conta/ana%40example.com' })).toBe('pessoal')
    expect(motivo({ caminho: '/cliente/529.982.247-25' })).toBe('pessoal')
    expect(motivo({ visitante: '52998224725' })).toBe('pessoal')
    expect(motivo({ campanha: '(11) 90000-0012' })).toBe('pessoal')
  })
  test('número comum não é confundido com CPF', () => {
    expect(temDadoPessoal('52998224724')).toBe(false)
    expect(temDadoPessoal('11111111111')).toBe(false)
    expect(temDadoPessoal('pedido-529982247251')).toBe(false)
    expect(temDadoPessoal('/cafes/serra-250')).toBe(false)
  })
})

describe('origem', () => {
  const o = (x: object) => origemDe({ fonte: null, midia: null, campanha: null, referencia: null, ...x })
  test('sem pista nenhuma é nulo, não um canal', () => expect(o({})).toBeNull())
  test('a marcação da campanha vence a referência', () =>
    expect(o({ fonte: 'mural', midia: 'CPC', campanha: 'x', referencia: 'www.google.com' })).toEqual({ canal: 'Anúncio', campanha: 'x' }))
  test.each([
    [{ midia: 'email' }, 'E-mail'], [{ midia: 'paid_social' }, 'Anúncio'], [{ midia: 'social' }, 'Redes'], [{ fonte: 'cartaz' }, 'Outros'],
    [{ referencia: 'www.google.com.br' }, 'Busca'], [{ referencia: 'www.busca.example' }, 'Busca'], [{ referencia: 'instagram.com' }, 'Redes'],
    [{ referencia: 'guiadocafe.example' }, 'Indicação'], [{ referencia: 'naogoogle.example' }, 'Indicação'],
  ])('%o', (x, canal) => expect(o(x)?.canal).toBe(canal))
})

describe('sessões', () => {
  const t = as('2026-03-05', 10)
  test('30 minutos exatos ainda é a mesma sessão; um milissegundo a mais abre outra', () => {
    expect(montarSessoes([ev('pagina', t), ev('pagina', t + INATIVIDADE)]).sessoes).toHaveLength(1)
    expect(montarSessoes([ev('pagina', t), ev('pagina', t + INATIVIDADE + 1)]).sessoes).toHaveLength(2)
  })
  test('a inatividade conta do último evento, não do começo', () => {
    const eventos = [0, 25, 50, 75].map((m) => ev('pagina', t + m * MINUTO))
    expect(montarSessoes(eventos).sessoes).toHaveLength(1)
  })
  test('evento fora de ordem na chegada é ordenado pelo horário', () => {
    const { sessoes } = montarSessoes([ev('carrinho', t + 2), ev('pagina', t), ev('produto', t + 1)])
    expect(sessoes).toHaveLength(1)
    expect(sessoes[0]!.alcance).toBe(2)
  })
  test('compra não abre sessão', () => {
    const { sessoes, pedidos } = montarSessoes([ev('pagina', t), ev('compra', t + 2 * HORA), ev('compra', t, { visitante: null })])
    expect(sessoes).toHaveLength(1)
    expect(pedidos.map((p) => p.sessao)).toEqual([null, null])
  })
  test('visitantes não se misturam', () => {
    expect(montarSessoes([ev('pagina', t), ev('pagina', t, { visitante: 'visitante-2' })]).sessoes).toHaveLength(2)
  })
  test('nova campanha no meio da sessão é outro toque, não outra sessão', () => {
    const { sessoes } = montarSessoes([ev('pagina', t), ev('pagina', t + 1, { midia: 'email', campanha: 'a' }), ev('pagina', t + 2, { midia: 'email', campanha: 'a' }), ev('pagina', t + 3, { midia: 'cpc', campanha: 'b' })])
    expect(sessoes[0]!.toques.map((x) => x.origem?.campanha)).toEqual(['a', 'b'])
  })
  test('funil exige a ordem', () => {
    const so = (...tipos: Parameters<typeof ev>[0][]) => alcanceDe(tipos.map((tipo) => ({ tipo })))
    expect(so('pagina', 'produto', 'carrinho', 'checkout', 'compra')).toBe(4)
    expect(so('checkout', 'produto')).toBe(1)
    expect(so('carrinho', 'produto', 'carrinho')).toBe(2)
    expect(so('produto', 'checkout', 'compra')).toBe(1)
    expect(so('pagina')).toBe(0)
  })
})

describe('resumo e série', () => {
  const p = { de: '2026-03-05', ate: '2026-03-05' }
  test('sessão que passa da meia-noite: visita num dia, pedido no outro', () => {
    const t = as('2026-03-05', 23, 50)
    const { sessoes, pedidos } = montarSessoes([ev('pagina', t), ev('compra', t + 15 * MINUTO, { valor: 5000 })])
    expect(resumir(sessoes, pedidos, p)).toMatchObject({ etapas: [1, 0, 0, 0, 0], receita: 0, receitaFora: 0 })
    // No dia seguinte não há sessão que explique o pedido, mas a receita está lá.
    expect(resumir(sessoes, pedidos, { de: '2026-03-06', ate: '2026-03-06' })).toMatchObject({ pedidos: 0, receitaFora: 5000 })
  })
  test('dois pedidos na mesma sessão contam dois pedidos e um funil', () => {
    const t = as('2026-03-05', 9)
    const { sessoes, pedidos } = montarSessoes([ev('produto', t), ev('carrinho', t + 1), ev('checkout', t + 2), ev('compra', t + 3), ev('compra', t + 4)])
    expect(resumir(sessoes, pedidos, p)).toMatchObject({ etapas: [1, 1, 1, 1, 1], pedidos: 2, receita: 2000 })
  })
  test('por canal, as partes somam o todo', () => {
    const t = as('2026-03-05', 9)
    const { sessoes, pedidos } = montarSessoes([
      ev('pagina', t, { midia: 'cpc' }), ev('compra', t + 1, { valor: 300 }), ev('pagina', t, { visitante: 'visitante-2' }), ev('compra', t + 1, { visitante: 'visitante-2', valor: 700 }),
    ])
    const c = resumirPorCanal(sessoes, pedidos, p)
    expect(c.get('Anúncio')!.receita).toBe(300)
    expect(c.get('Direto')!.receita).toBe(700)
  })
  test('dia vazio aparece na série', () => {
    const s = serieDiaria([], [], { de: '2026-02-27', ate: '2026-03-02' })
    expect(s.map((x) => x.dia)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01', '2026-03-02'])
  })
  test('antes e depois da anotação', () => {
    const serie = serieDiaria([], [], { de: '2026-03-01', ate: '2026-03-20' }).map((x) => ({ ...x, receita: x.dia < '2026-03-08' ? 1 : 10 }))
    expect(emVolta(serie, '2026-03-08', '2026-03-14')).toEqual({ pronta: true, antes: 7, depois: 70 })
    expect(emVolta(serie, '2026-03-08', '2026-03-13')).toEqual({ pronta: false, faltam: 1 })
    expect(emVolta(serie, '2026-03-07', '2026-03-20')).toBeNull()
  })
})
