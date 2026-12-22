import type { Evento } from './evento.ts'

export const CANAIS = ['Anúncio', 'Busca', 'Redes', 'E-mail', 'Indicação', 'Outros'] as const
export type Canal = (typeof CANAIS)[number]
export interface Origem { canal: Canal; campanha: string }

const BUSCADORES = /(^|\.)(google|bing|duckduckgo|ecosia|yahoo|busca)\./
const REDES = /(^|\.)(instagram|facebook|tiktok|pinterest|youtube|rede)\./

/** De onde veio a visita. Nulo quer dizer "não sabemos" (acesso direto), nunca um canal. */
export function origemDe(e: Pick<Evento, 'fonte' | 'midia' | 'campanha' | 'referencia'>): Origem | null {
  const midia = e.midia?.toLowerCase() ?? ''
  if (e.fonte || e.midia || e.campanha) {
    const campanha = e.campanha ?? e.fonte ?? e.midia!
    if (/^(cpc|ppc|cpm|ads?|paid.*|display)$/.test(midia)) return { canal: 'Anúncio', campanha }
    if (/^(e-?mail|newsletter)$/.test(midia)) return { canal: 'E-mail', campanha }
    if (/^(social|post|stories)/.test(midia)) return { canal: 'Redes', campanha }
    if (midia === 'organic') return { canal: 'Busca', campanha }
    if (/^(referral|afiliado|parceiro)$/.test(midia)) return { canal: 'Indicação', campanha }
    return { canal: 'Outros', campanha }
  }
  if (!e.referencia) return null
  const h = `${e.referencia}.`
  return { canal: BUSCADORES.test(h) ? 'Busca' : REDES.test(h) ? 'Redes' : 'Indicação', campanha: e.referencia }
}
