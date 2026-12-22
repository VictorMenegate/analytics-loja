import { type Evento, type Motivo, validarEvento } from '../core/evento.ts'
import { diaDe } from '../core/tempo.ts'
import type { Db, Valor } from './db.ts'

export const COLUNAS = ['id', 'tipo', 'visitante', 'em', 'caminho', 'fonte', 'midia', 'campanha', 'referencia', 'produto', 'pedido', 'valor', 'cliente'] as const
const TODAS = [...COLUNAS, 'recebido_em', 'teste']
const MARCAS = `(${TODAS.map(() => '?').join(',')})`

export const ehTeste = (e: Pick<Evento, 'visitante' | 'pedido'>) => Boolean(e.visitante?.startsWith('teste-') || e.pedido?.startsWith('TESTE-'))

/** Grava em blocos. O que já existe, por id do evento ou número do pedido, é ignorado. Devolve quantos entraram. */
export function gravarEventos(db: Db, lote: { evento: Evento; recebidoEm: number }[]) {
  let gravados = 0
  for (let i = 0; i < lote.length; i += 200) {
    const parte = lote.slice(i, i + 200)
    const valores: Valor[] = parte.flatMap(({ evento, recebidoEm }) => [...COLUNAS.map((c) => evento[c]), recebidoEm, ehTeste(evento) ? 1 : 0])
    gravados += db.run(`INSERT INTO evento (${TODAS.join(',')}) VALUES ${parte.map(() => MARCAS).join(',')} ON CONFLICT DO NOTHING`, ...valores).mudou
  }
  return gravados
}

export interface Recibo { aceitos: number; repetidos: number; recusados: { indice: number; motivo: Motivo; detalhe: string }[] }

/** Cada evento é julgado sozinho: um ruim não derruba o lote. */
export function receber(db: Db, brutos: unknown[], agora: number, ensaio = false): Recibo {
  const recibo: Recibo = { aceitos: 0, repetidos: 0, recusados: [] }
  const contar = (motivo: string) => {
    if (!ensaio) db.run('INSERT INTO descarte (dia, motivo, total) VALUES (?, ?, 1) ON CONFLICT (dia, motivo) DO UPDATE SET total = total + 1', diaDe(agora), motivo)
  }
  db.tx(() => {
    brutos.forEach((bruto, indice) => {
      const v = validarEvento(bruto, agora)
      if (!v.ok) {
        recibo.recusados.push({ indice, motivo: v.motivo, detalhe: v.detalhe })
        return contar(v.motivo)
      }
      const novo = ensaio
        ? !db.get('SELECT 1 FROM evento WHERE id = ? OR pedido = ?', v.evento.id, v.evento.pedido)
        : gravarEventos(db, [{ evento: v.evento, recebidoEm: agora }]) === 1
      if (novo) recibo.aceitos++
      else { recibo.repetidos++; contar('repetido') }
    })
  })
  return recibo
}

export const lerEventos = (db: Db, inicio: number, fim: number) =>
  db.all<Evento>(`SELECT ${COLUNAS.join(',')} FROM evento WHERE teste = 0 AND em >= ? AND em < ? ORDER BY em, seq`, inicio, fim)

/** Apaga a navegação e desliga os pedidos da pessoa. A receita da loja continua a mesma. */
export function esquecer(db: Db, visitante: string) {
  return db.tx(() => ({
    apagados: db.run(`DELETE FROM evento WHERE visitante = ? AND tipo <> 'compra'`, visitante).mudou,
    pedidos: db.run('UPDATE evento SET visitante = NULL, cliente = NULL WHERE visitante = ?', visitante).mudou,
  }))
}
