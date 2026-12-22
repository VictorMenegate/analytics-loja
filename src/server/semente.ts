import type { Evento, Tipo } from '../core/evento.ts'
import { diaDe, HORA, inicioDo, MINUTO, somarDias } from '../core/tempo.ts'
import type { Db } from './db.ts'
import { gravarEventos } from './eventos.ts'

export const CHAVE_EXEMPLO = 'exemplo'
const HISTORICO = 190
const PRODUTOS = [
  { sku: 'serra-250', preco: 4290 }, { sku: 'vale-250', preco: 4890 }, { sku: 'descaf-250', preco: 5290 },
  { sku: 'micro-lote', preco: 8900 }, { sku: 'moedor', preco: 18900 }, { sku: 'coador', preco: 5900 },
] as const

type Fonte = Partial<Pick<Evento, 'fonte' | 'midia' | 'campanha' | 'referencia'>>
interface Chegada { peso: number; volta: number; conv: number; fonte: Fonte }
/** `peso` vale para gente nova, `volta` para quem já veio; `conv` multiplica a chance de avançar. */
const CHEGADAS: Chegada[] = [
  { peso: 26, volta: 6, conv: 0.92, fonte: { fonte: 'mural', midia: 'cpc', campanha: 'cafe-todo-dia' } },
  { peso: 9, volta: 12, conv: 1.02, fonte: { fonte: 'mural', midia: 'cpc', campanha: 'lembrete' } },
  { peso: 24, volta: 16, conv: 1.06, fonte: { referencia: 'www.busca.example' } },
  { peso: 15, volta: 9, conv: 0.86, fonte: { fonte: 'rede', midia: 'social', campanha: 'receitas' } },
  { peso: 2, volta: 25, conv: 1.15, fonte: { fonte: 'carta', midia: 'email', campanha: 'carta-da-torra' } },
  { peso: 7, volta: 4, conv: 1, fonte: { referencia: 'guiadocafe.example' } },
  { peso: 17, volta: 28, conv: 1.03, fonte: {} },
]

/** Sorteio com semente fixa: a mesma data gera sempre os mesmos dados. */
function sorteador(semente: number) {
  let s = semente
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function gerarEventos(agora: number) {
  const r = sorteador(20)
  const escolher = <T,>(itens: readonly T[], peso: (x: T) => number) => {
    let v = r() * itens.reduce((s, x) => s + peso(x), 0)
    for (const x of itens) if ((v -= peso(x)) < 0) return x
    return itens[0]!
  }
  const hoje = diaDe(agora)
  const lote: { evento: Evento; recebidoEm: number }[] = []
  const recentes: { visitante: string; cliente: string | null }[] = []
  const retornos = new Map<number, { visitante: string; cliente: string }[]>()
  let nEvento = 0, nVisitante = 0, nPedido = 1000
  const anotar = (tipo: Tipo, visitante: string | null, em: number, dados: Partial<Evento>) => {
    if (em > agora) return false
    const evento: Evento = { id: `ex-${String(++nEvento).padStart(7, '0')}`, tipo, visitante, em, caminho: null, fonte: null, midia: null, campanha: null, referencia: null, produto: null, pedido: null, valor: null, cliente: null, ...dados }
    const atraso = r() < 0.004 ? 5 * HORA + r() * 24 * HORA : 300 + r() * 4000
    lote.push({ evento, recebidoEm: Math.min(agora, Math.round(em + atraso)) })
    return true
  }
  const valorDaCesta = (ticket: number) => {
    let total = 0
    for (let n = 1 + Math.floor(r() * r() * 4); n > 0; n--) total += escolher(PRODUTOS, (p) => 9000 / p.preco).preco
    return Math.round((total * ticket) / 10) * 10
  }

  for (let d = HISTORICO; d >= 0; d--) {
    const dia = somarDias(hoje, -d)
    const semana = new Date(`${dia}T00:00:00Z`).getUTCDay()
    const recente = d <= 7
    const festival = d >= 74 && d <= 80
    const fora = d === 33
    const volume = 92 * (1 + 0.25 * (1 - d / HISTORICO)) * [1.12, 1.06, 1, 0.98, 0.97, 0.9, 0.97][semana]! * (0.92 + r() * 0.16) * (recente ? 1.17 : 1) * (festival ? 1.45 : 1) * (fora ? 0.45 : 1)
    const ticket = festival ? 0.88 : recente ? 1.09 : 1
    const agenda = (retornos.get(d) ?? []).map((quem) => ({ quem, certo: true }))
    const visitas = [...agenda, ...Array.from({ length: Math.round(volume) }, () => ({ quem: null, certo: false }))]
    for (const v of visitas) {
      const volta = v.quem !== null || (recentes.length > 50 && r() < 0.3)
      const quem = v.quem ?? (volta ? recentes[Math.floor((1 - r() * r()) * (recentes.length - 1))]! : { visitante: `v-${String(++nVisitante).padStart(8, '0')}`, cliente: null })
      const chegada = escolher(CHEGADAS, (c) => (volta ? c.volta : c.peso * (recente && c.fonte.campanha === 'cafe-todo-dia' ? 1.7 : 1)))
      let em = inicioDo(dia) + Math.round((7 + (r() + r()) * 8.4) * HORA)
      const passo = () => (em += Math.round((0.3 + r() * 3.4) * MINUTO))
      const avanca = (p: number) => r() < Math.min(0.96, p * chegada.conv * (volta ? 1.12 : 1) * (v.certo ? 1.9 : 1) * (festival ? 1.06 : 1))
      if (!anotar('pagina', quem.visitante, em, { caminho: '/', ...chegada.fonte })) continue
      if (!volta) recentes.push(quem)
      if (recentes.length > 700) recentes.shift()
      if (r() < 0.35) { passo(); anotar('pagina', quem.visitante, em, { caminho: '/cafes' }) }
      if (!avanca(0.52)) continue
      const { sku } = escolher(PRODUTOS, (p) => 9000 / p.preco)
      passo()
      anotar('produto', quem.visitante, em, { caminho: `/cafes/${sku}`, produto: sku })
      if (!avanca(0.33)) continue
      passo()
      anotar('carrinho', quem.visitante, em, { caminho: `/cafes/${sku}`, produto: sku })
      if (!avanca(recente ? 0.4 : 0.6)) continue
      passo()
      anotar('checkout', quem.visitante, em, { caminho: '/checkout' })
      if (!avanca(0.66)) continue
      passo()
      const cliente = quem.cliente ?? `c-${String(nPedido).padStart(6, '0')}`
      if (!anotar('compra', quem.visitante, em, { pedido: `P${++nPedido}`, valor: valorDaCesta(ticket), cliente })) continue
      quem.cliente = cliente
      const espera = r() < 0.5 ? 18 + Math.floor(r() * 24) : r() < 0.4 ? 42 + Math.floor(r() * 50) : 0
      if (espera) retornos.set(d - espera, [...(retornos.get(d - espera) ?? []), { visitante: quem.visitante, cliente }])
    }
    // Quem recusou a coleta também compra: o pedido chega pela loja, sem visitante.
    for (let n = Math.floor(r() * 2.2); n > 0; n--) anotar('compra', null, inicioDo(dia) + Math.round((8 + r() * 14) * HORA), { pedido: `P${++nPedido}`, valor: valorDaCesta(ticket) })
  }
  return lote
}

function eventosDeExemplo(agora: number) {
  const quem = `teste-${CHAVE_EXEMPLO}-0001`
  const base = agora - 40 * HORA
  let n = 0
  const e = (tipo: Tipo, em: number, dados: Partial<Evento> = {}) => ({
    recebidoEm: agora,
    evento: { id: `exemplo-${++n}`, tipo, visitante: quem, em, caminho: '/', fonte: null, midia: null, campanha: null, referencia: null, produto: null, pedido: null, valor: null, cliente: null, ...dados } satisfies Evento,
  })
  return [
    e('pagina', base, { fonte: 'mural', midia: 'cpc', campanha: 'cafe-todo-dia' }),
    e('produto', base + 2 * MINUTO, { produto: 'serra-250' }),
    e('pagina', base + 14 * HORA, { referencia: 'www.busca.example' }),
    e('pagina', base + 38 * HORA, { fonte: 'carta', midia: 'email', campanha: 'carta-da-torra' }),
    e('produto', base + 38 * HORA + MINUTO, { produto: 'micro-lote' }),
    e('carrinho', base + 38 * HORA + 3 * MINUTO, { produto: 'micro-lote' }),
    e('checkout', base + 38 * HORA + 4 * MINUTO),
    e('compra', base + 38 * HORA + 6 * MINUTO, { caminho: null, pedido: `TESTE-${CHAVE_EXEMPLO}-1`, valor: 8900 }),
  ]
}

/** Dados fictícios de uma torrefação que não existe. Só entra com o banco vazio. */
export function semear(db: Db, agora = Date.now()) {
  if (db.get('SELECT 1 FROM evento LIMIT 1')) return
  const hoje = diaDe(agora)
  const r = sorteador(7)
  db.tx(() => {
    gravarEventos(db, gerarEventos(agora))
    gravarEventos(db, eventosDeExemplo(agora))
    for (let d = 13; d >= 0; d--) {
      for (const [motivo, media] of [['repetido', 9], ['formato', 1.6], ['campo', 1.2], ['pessoal', 0.8], ['relogio', 1]] as const) {
        const total = Math.round(media * r() * 2)
        if (total) db.run('INSERT INTO descarte VALUES (?, ?, ?)', somarDias(hoje, -d), motivo, total)
      }
    }
    for (const [atras, tipo, texto] of [
      [124, 'site', 'Página de produto nova'], [80, 'campanha', 'Semana do café, 12% em tudo'], [47, 'campanha', 'Carta da torra passa a ser semanal'],
      [33, 'site', 'Loja fora do ar das 14h às 19h'], [21, 'externo', 'Reportagem no Guia do Café'],
      [7, 'preco', 'Frete grátis sobe de R$ 120 para R$ 180'], [6, 'campanha', 'Verba do anúncio “café todo dia” sobe 70%'],
    ] as const) db.run('INSERT INTO anotacao (dia, tipo, texto) VALUES (?, ?, ?)', somarDias(hoje, -atras), tipo, texto)
  })
}
