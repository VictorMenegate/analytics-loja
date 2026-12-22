import { expect, test } from 'vitest'
import { arquivoDoColetor, coletor, type Janela } from '../src/coletor/coletor.ts'

function janela(extra: Partial<Janela['navigator']> = {}) {
  const m = new Map<string, string>()
  return {
    m, crypto,
    localStorage: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) },
    navigator: { ...extra },
    location: { pathname: '/cafes', search: '?utm_source=carta&utm_medium=email&email=ana@example.com', hostname: 'loja.example.com' },
    document: { referrer: 'https://www.busca.example/pagina?q=cafe' },
  }
}
type Enviado = Record<string, unknown> & { id: string }

test('manda só o necessário: sem busca do endereço e sem página de referência', async () => {
  const lotes: Enviado[][] = []
  const c = coletor(janela(), { agora: () => 5, enviar: async (x) => { lotes.push(x.eventos as Enviado[]) } })
  await c.registrar('produto', { produto: 'serra-250' })
  expect(lotes).toHaveLength(1)
  expect(Object.keys(lotes[0]![0]!).sort()).toEqual(['caminho', 'em', 'fonte', 'id', 'midia', 'produto', 'referencia', 'tipo', 'visitante'])
  expect(lotes[0]![0]).toMatchObject({ caminho: '/cafes', fonte: 'carta', referencia: 'www.busca.example', em: 5 })
})

test('falha de rede guarda na fila e o reenvio repete o mesmo id', async () => {
  const j = janela()
  const ids: string[] = []
  let cai = true
  const c = coletor(j, { enviar: async (x) => { ids.push(...(x.eventos as Enviado[]).map((e) => e.id)); if (cai) throw new Error('rede') } })
  await c.registrar('pagina')
  expect(JSON.parse(j.m.get('coletor:fila')!)).toHaveLength(1)
  cai = false
  await c.enviarFila()
  expect(ids[0]).toBe(ids[1])
  expect(JSON.parse(j.m.get('coletor:fila')!)).toHaveLength(0)
})

test('evento registrado durante um envio não se perde', async () => {
  const j = janela()
  const lotes: number[] = []
  let soltar = () => {}
  const c = coletor(j, { enviar: (x) => { lotes.push(x.eventos.length); return lotes.length === 1 ? new Promise<void>((ok) => { soltar = ok }) : Promise.resolve() } })
  const primeiro = c.registrar('pagina')
  await c.registrar('checkout')
  soltar()
  await primeiro
  expect(lotes).toEqual([1, 1])
  expect(JSON.parse(j.m.get('coletor:fila')!)).toHaveLength(0)
})

test('recusar para tudo e esquece o identificador', async () => {
  const j = janela()
  let envios = 0
  const c = coletor(j, { enviar: async () => { envios++ } })
  await c.registrar('pagina')
  const antigo = c.visitante()
  expect(c.recusar()).toBe(antigo)
  await c.registrar('pagina')
  expect(envios).toBe(1)
  expect(c.visitante()).toBeNull()
  expect([...j.m.keys()]).toEqual(['coletor:escolha'])
  c.aceitar()
  expect(c.visitante()).not.toBe(antigo)
})

test.each([[{ globalPrivacyControl: true }], [{ doNotTrack: '1' }]])('o pedido do navegador vence até o aceite: %o', async (nav) => {
  const j = janela(nav)
  const c = coletor(j, { enviar: async () => { throw new Error('não devia enviar') } })
  c.aceitar()
  await c.registrar('pagina')
  expect(c.visitante()).toBeNull()
  expect(j.m.has('coletor:fila')).toBe(false)
})

test('com aceite exigido, nada antes dele', () => {
  const c = coletor(janela(), { exigirAceite: true, enviar: async () => undefined })
  expect(c.visitante()).toBeNull()
  c.aceitar()
  expect(c.visitante()).not.toBeNull()
})

test('o arquivo servido roda sozinho numa página', async () => {
  const j = janela()
  const pedidos: { url: string; corpo: { eventos: Enviado[] } }[] = []
  const janelaDaPagina = { ...j, addEventListener: () => undefined } as Record<string, unknown>
  const documento = { ...j.document, currentScript: { src: 'https://analytics.example.com/api/coletor.js', dataset: {} } }
  const buscar = async (url: string, init: { body: string }) => { pedidos.push({ url, corpo: JSON.parse(init.body) }); return { status: 202 } }
  new Function('window', 'document', 'fetch', arquivoDoColetor())(janelaDaPagina, documento, buscar)
  await Promise.resolve()
  expect(pedidos[0]!.url).toBe('https://analytics.example.com/api/eventos')
  expect(pedidos[0]!.corpo.eventos[0]).toMatchObject({ tipo: 'pagina' })
  expect(typeof (janelaDaPagina.coletor as { recusar: unknown }).recusar).toBe('function')
})
