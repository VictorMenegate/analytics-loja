import { z } from 'zod'
import { HORA, MINUTO } from './tempo.ts'

export const TIPOS = ['pagina', 'produto', 'carrinho', 'checkout', 'compra'] as const
export type Tipo = (typeof TIPOS)[number]

export interface Evento {
  id: string
  tipo: Tipo
  /** Nulo só na compra de quem recusou a coleta. */
  visitante: string | null
  em: number
  caminho: string | null
  fonte: string | null
  midia: string | null
  campanha: string | null
  referencia: string | null
  produto: string | null
  pedido: string | null
  valor: number | null
  /** Pseudônimo dado pela loja; só serve para a recompra. */
  cliente: string | null
}

export const ATRASO_MAXIMO = 48 * HORA
export const ADIANTO_MAXIMO = 5 * MINUTO

const opaco = (min: number) => z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${min},64}$`), 'identificador inválido')
const curto = z.string().trim().min(1).max(80)
const host = z.string().trim().toLowerCase().regex(/^[a-z0-9.-]{1,120}$/, 'use só o domínio')
const comum = { id: opaco(8), em: z.number().int() }
const navegacao = {
  ...comum,
  visitante: opaco(8),
  caminho: z.string().startsWith('/').max(300).transform((c) => c.split(/[?#]/)[0]!),
  fonte: curto.optional(), midia: curto.optional(), campanha: curto.optional(), referencia: host.optional(),
}
// strictObject: campo que não está na lista derruba o evento, em vez de ser guardado sem ninguém notar.
const esquema = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('pagina'), ...navegacao }),
  z.strictObject({ tipo: z.literal('produto'), ...navegacao, produto: curto }),
  z.strictObject({ tipo: z.literal('carrinho'), ...navegacao, produto: curto }),
  z.strictObject({ tipo: z.literal('checkout'), ...navegacao }),
  z.strictObject({
    tipo: z.literal('compra'), ...comum, visitante: opaco(8).nullish(), cliente: opaco(6).nullish(),
    pedido: opaco(3), valor: z.number().int().positive().max(100_000_000),
  }),
])

function cpfValido(digitos: string) {
  if (/^(\d)\1+$/.test(digitos)) return false
  const dv = (n: number) => {
    let soma = 0
    for (let i = 0; i < n; i++) soma += Number(digitos[i]) * (n + 1 - i)
    return ((soma * 10) % 11) % 10
  }
  return dv(9) === Number(digitos[9]) && dv(10) === Number(digitos[10])
}

/** Procura e-mail, CPF e telefone formatado. Número solto só conta como CPF se o dígito verificador fechar. */
export function temDadoPessoal(texto: string) {
  if (/[^\s@/]+(@|%40)[^\s@/]+\.[^\s@/]+/i.test(texto)) return true
  if (/(\+55[\s-]?\d{2}|\(\d{2}\))[\s-]?9?\d{4}[\s-]?\d{4}/.test(texto)) return true
  for (const m of texto.matchAll(/(?<![\w-])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\w-])/g)) if (cpfValido(m[0].replace(/\D/g, ''))) return true
  return false
}

export const MOTIVOS = ['formato', 'campo', 'pessoal', 'relogio'] as const
export type Motivo = (typeof MOTIVOS)[number]
export type Validacao = { ok: true; evento: Evento } | { ok: false; motivo: Motivo; detalhe: string }

export function validarEvento(bruto: unknown, agora: number): Validacao {
  const r = esquema.safeParse(bruto)
  if (!r.success) {
    const i = r.error.issues[0]!
    if (i.code === 'unrecognized_keys') return { ok: false, motivo: 'campo', detalhe: `Campo não aceito: ${i.keys.join(', ')}` }
    const onde = i.path.join('.')
    return { ok: false, motivo: 'formato', detalhe: onde ? `Campo inválido ou ausente: ${onde}` : 'Não é um evento' }
  }
  const e = r.data
  for (const [campo, v] of Object.entries(e)) {
    if (typeof v === 'string' && temDadoPessoal(v)) return { ok: false, motivo: 'pessoal', detalhe: `Dado pessoal em ${campo}` }
  }
  if (e.em > agora + ADIANTO_MAXIMO) return { ok: false, motivo: 'relogio', detalhe: 'Horário no futuro' }
  if (e.em < agora - ATRASO_MAXIMO) return { ok: false, motivo: 'relogio', detalhe: 'Mais de 48 horas de atraso' }
  const vazio = { visitante: null, caminho: null, fonte: null, midia: null, campanha: null, referencia: null, produto: null, pedido: null, valor: null, cliente: null }
  const limpo = Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined))
  return { ok: true, evento: { ...vazio, ...limpo } as Evento }
}
