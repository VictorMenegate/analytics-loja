import { coletor, type Coletor } from '../coletor/coletor.ts'
import type { Recibo } from '../server/eventos.ts'
import { HORA, MINUTO } from '../core/tempo.ts'
import { api } from './kit/api.ts'

export const CAFES = [
  { sku: 'serra-250', nome: 'Serra', nota: 'Caramelo e castanha', preco: 4290, cor: '#8a4b2a' },
  { sku: 'vale-250', nome: 'Vale', nota: 'Frutas amarelas', preco: 4890, cor: '#c98a2b' },
  { sku: 'micro-lote', nome: 'Microlote', nota: 'Jasmim e bergamota', preco: 8900, cor: '#4f6b52' },
]
export type Cafe = (typeof CAFES)[number]
export const ENTRADAS = [
  { nome: 'Anúncio', busca: '?utm_source=mural&utm_medium=cpc&utm_campaign=cafe-todo-dia', de: '' },
  { nome: 'Busca', busca: '', de: 'https://www.busca.example/' },
  { nome: 'E-mail', busca: '?utm_source=carta&utm_medium=email&utm_campaign=carta-da-torra', de: '' },
  { nome: 'Direto', busca: '', de: '' },
]
/** O relógio da loja começa atrás para caber dois dias de visita dentro do atraso que a coleta aceita. */
const ATRASO_INICIAL = 47 * HORA
export const SALTOS = [{ nome: '31 min depois', ms: 31 * MINUTO }, { nome: 'No dia seguinte', ms: 23 * HORA }]

const guarda = {
  getItem: (k: string) => sessionStorage.getItem(`loja:${k}`),
  setItem: (k: string, v: string) => sessionStorage.setItem(`loja:${k}`, v),
  removeItem: (k: string) => sessionStorage.removeItem(`loja:${k}`),
}
const texto = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => (b % 36).toString(36)).join('')

/** Loja de mentira que usa o coletor de verdade. O pedido vai como o servidor da loja mandaria. */
export function abrirLoja() {
  let chave = guarda.getItem('chave') ?? ''
  if (!chave) guarda.setItem('chave', chave = texto(10))
  const local = { pathname: '/', search: '', hostname: 'loja.example.com' }
  const documento = { referrer: '' }
  const atraso = () => Number(guarda.getItem('atraso') ?? ATRASO_INICIAL)
  const agora = () => Date.now() - atraso()
  const c: Coletor = coletor(
    { localStorage: guarda, navigator, location: local, document: documento, crypto },
    { prefixo: `teste-${chave}-`, agora, enviar: (corpo) => api('/api/eventos', 'POST', corpo) },
  )
  const em = (caminho: string, busca = '', de = 'https://loja.example.com/') => { local.pathname = caminho; local.search = busca; documento.referrer = de }
  return {
    chave, agora, atraso,
    bloqueadaPeloNavegador: () => Boolean((navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl) || navigator.doNotTrack === '1',
    coletando: () => c.visitante() !== null,
    saltar: (ms: number) => guarda.setItem('atraso', String(Math.max(0, atraso() - ms))),
    chegar: (e: (typeof ENTRADAS)[number]) => { em('/', e.busca, e.de); return c.registrar('pagina') },
    verProduto: (p: Cafe) => { em(`/cafes/${p.sku}`); return c.registrar('produto', { produto: p.sku }) },
    porNoCarrinho: (p: Cafe) => c.registrar('carrinho', { produto: p.sku }),
    irAoCheckout: () => { em('/checkout'); return c.registrar('checkout') },
    async comprar(p: Cafe) {
      const n = Number(guarda.getItem('pedidos') ?? 0) + 1
      const pedido = `TESTE-${chave}-${n}`
      const r = await api<Recibo>('/api/eventos', 'POST', { eventos: [{ id: `pedido-${chave}-${n}`, tipo: 'compra', em: agora(), visitante: c.visitante(), pedido, valor: p.preco }] })
      if (r.recusados[0]) throw new Error(r.recusados[0].detalhe)
      guarda.setItem('pedidos', String(n))
    },
    async recusar() { const id = c.recusar(); if (id) await api(`/api/visitantes/${id}`, 'DELETE').catch(() => undefined) },
    aceitar: c.aceitar,
    async recomecar() {
      await api(`/api/laboratorio/${chave}`, 'DELETE')
      for (const k of ['chave', 'atraso', 'pedidos', 'coletor:visitante', 'coletor:fila', 'coletor:escolha']) guarda.removeItem(k)
    },
  }
}
