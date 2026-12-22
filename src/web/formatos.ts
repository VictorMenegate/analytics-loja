import { dinheiro, numero } from './kit/formato.ts'

export const comSinal = (centavos: number) => (centavos > 0 ? '+' : '') + dinheiro(centavos).replace('-', '−')
export const reais = (centavos: number) => `R$ ${numero(Math.round(centavos / 100))}`
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const diaCurto = (dia: string) => `${Number(dia.slice(8))} ${MESES[Number(dia.slice(5, 7)) - 1]}`
export const mesCurto = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`
export const faixa = (p: { de: string; ate: string }) =>
  p.de.slice(0, 7) === p.ate.slice(0, 7) ? `${Number(p.de.slice(8))} a ${diaCurto(p.ate)}` : `${diaCurto(p.de)} a ${diaCurto(p.ate)}`
export const variacao = (antes: number, depois: number) =>
  antes === 0 ? null : `${depois >= antes ? '+' : '−'}${Math.abs(((depois - antes) / antes) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`
const CORES: Record<string, string> = { Anúncio: 'anuncio', Busca: 'busca', Redes: 'redes', 'E-mail': 'email', Indicação: 'indicacao', Outros: 'outros' }
export const corDoCanal = (canal: string) => `var(--canal-${CORES[canal] ?? 'outros'})`
