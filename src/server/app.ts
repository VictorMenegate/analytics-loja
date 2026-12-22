import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { z } from 'zod'
import { arquivoDoColetor } from '../coletor/coletor.ts'
import { diaDe, diaValido } from '../core/tempo.ts'
import type { Db } from './db.ts'
import { ErroDeRegra, tratarErros } from './erros.ts'
import { esquecer, receber } from './eventos.ts'
import { laboratorio, limparLaboratorio } from './laboratorio.ts'
import { type Anotacao, atribuicao, coleta, linhaDoTempo, quadroRecompra, resumo } from './relatorios.ts'

const dia = z.string().refine(diaValido, 'data inválida')
const periodo = z.object({ dias: z.enum(['7', '14', '28']).default('7').transform(Number), ate: dia.optional() })
const anotacao = z.strictObject({ dia, tipo: z.enum(['campanha', 'preco', 'site', 'externo']), texto: z.string().trim().min(1, 'escreva o que aconteceu').max(120) })
const lote = z.strictObject({ eventos: z.array(z.unknown()).min(1).max(50) })
const chave = z.string().regex(/^[a-z0-9]{6,16}$/, 'chave inválida')
const id = z.coerce.number().int().positive()

export function createApp(db: Db, agora: () => number = Date.now) {
  const app = new Hono()
  tratarErros(app)

  // A coleta é a única rota aberta a outros domínios.
  app.use('/api/eventos', cors({ origin: '*', allowMethods: ['POST'], allowHeaders: ['content-type'], maxAge: 86400 }))
  app.post('/api/eventos', bodyLimit({ maxSize: 100_000, onError: (c) => c.json({ erro: 'Lote grande demais' }, 413) }), async (c) => {
    // Recusa no cabeçalho vale mesmo que um script antigo tenha enviado assim mesmo.
    if (c.req.header('sec-gpc') === '1' || c.req.header('dnt') === '1') return c.json({ aceitos: 0, repetidos: 0, recusados: [], ignorado: true }, 202)
    const { eventos } = lote.parse(await c.req.json())
    const ensaio = c.req.query('ensaio') === '1'
    return c.json(receber(db, eventos, agora(), ensaio), ensaio ? 200 : 202)
  })
  app.get('/api/coletor.js', (c) => c.body(arquivoDoColetor(), 200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=3600' }))
  app.delete('/api/visitantes/:id', (c) => {
    const r = esquecer(db, c.req.param('id'))
    if (!r.apagados && !r.pedidos) throw new ErroDeRegra('Visitante não encontrado', 404)
    return c.json(r)
  })

  app.get('/api/resumo', (c) => { const q = periodo.parse(c.req.query()); return c.json(resumo(db, agora(), q.dias, q.ate)) })
  app.get('/api/atribuicao', (c) => {
    const q = periodo.extend({ por: z.enum(['canal', 'campanha']).default('canal') }).parse(c.req.query())
    return c.json(atribuicao(db, agora(), q.dias, q.por, q.ate))
  })
  app.get('/api/recompra', (c) => c.json(quadroRecompra(db, agora())))
  app.get('/api/tempo', (c) => {
    const { dias } = z.object({ dias: z.enum(['30', '60', '90']).default('60').transform(Number) }).parse(c.req.query())
    return c.json(linhaDoTempo(db, agora(), dias))
  })
  app.get('/api/coleta', (c) => c.json(coleta(db, agora())))

  const lerAnotacao = async (corpo: Promise<unknown>) => {
    const a = anotacao.parse(await corpo)
    if (a.dia > diaDe(agora())) throw new ErroDeRegra('A anotação é de algo que já aconteceu')
    return a
  }
  app.post('/api/anotacoes', async (c) => {
    const a = await lerAnotacao(c.req.json())
    return c.json({ id: db.run('INSERT INTO anotacao (dia, tipo, texto) VALUES (?, ?, ?)', a.dia, a.tipo, a.texto).id, ...a } satisfies Anotacao, 201)
  })
  app.put('/api/anotacoes/:id', async (c) => {
    const n = id.parse(c.req.param('id'))
    const a = await lerAnotacao(c.req.json())
    if (!db.run('UPDATE anotacao SET dia = ?, tipo = ?, texto = ? WHERE id = ?', a.dia, a.tipo, a.texto, n).mudou) throw new ErroDeRegra('Anotação não encontrada', 404)
    return c.json({ id: n, ...a })
  })
  app.delete('/api/anotacoes/:id', (c) => {
    if (!db.run('DELETE FROM anotacao WHERE id = ?', id.parse(c.req.param('id'))).mudou) throw new ErroDeRegra('Anotação não encontrada', 404)
    return c.body(null, 204)
  })

  app.get('/api/laboratorio/:chave', (c) => c.json(laboratorio(db, chave.parse(c.req.param('chave')))))
  app.delete('/api/laboratorio/:chave', (c) => c.json({ apagados: limparLaboratorio(db, chave.parse(c.req.param('chave'))) }))
  return app
}
