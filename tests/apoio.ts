import type { Evento, Tipo } from '../src/core/evento.ts'
import { inicioDo, MINUTO } from '../src/core/tempo.ts'

let n = 0
/** Horário no fuso da loja. */
export const as = (dia: string, hora: number, minuto = 0) => inicioDo(dia) + (hora * 60 + minuto) * MINUTO
export function ev(tipo: Tipo, em: number, dados: Partial<Evento> = {}): Evento {
  n++
  return {
    id: `evento-${n}`, tipo, visitante: 'visitante-1', em, caminho: '/', fonte: null, midia: null, campanha: null, referencia: null, produto: null,
    pedido: tipo === 'compra' ? `P-${n}` : null, valor: tipo === 'compra' ? 1000 : null, cliente: null, ...dados,
  }
}
export function sorteio(semente: number) {
  let s = semente
  return (ate: number) => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor((s / 2147483648) * ate) }
}
