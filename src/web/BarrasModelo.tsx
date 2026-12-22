import type { Modelo } from '../core/atribuicao.ts'
import { corDoCanal } from './formatos.ts'
import { dinheiro } from './kit/formato.ts'

export const NOME_MODELO: Record<Modelo, string> = { ultimo: 'Último toque', primeiro: 'Primeiro toque', linear: 'Linear', decaimento: 'Decaimento' }

/** Uma barra por modelo, todas com o mesmo comprimento: o total é sempre a receita. */
export function BarrasModelo({ linhas }: { linhas: { modelo: Modelo; partes: { nome: string; canal: string; valor: number }[]; sem: number }[] }) {
  return (
    <div className="modelos">{linhas.map((l) => {
      const total = l.partes.reduce((s, p) => s + p.valor, l.sem)
      const largura = (v: number) => ({ flexGrow: v, flexBasis: 0 })
      return (
        <div key={l.modelo}>
          <span>{NOME_MODELO[l.modelo]}</span>
          <div className="modelo-barra" role="img" aria-label={`${NOME_MODELO[l.modelo]}: ${[...l.partes.map((p) => `${p.nome} ${dinheiro(p.valor)}`), `sem atribuição ${dinheiro(l.sem)}`].join(', ')}`}>
            {l.partes.filter((p) => p.valor > 0).map((p) => <i key={`${p.canal}${p.nome}`} title={`${p.nome}: ${dinheiro(p.valor)}`} style={{ ...largura(p.valor), background: corDoCanal(p.canal) }}>{p.valor / total > 0.09 && <em>{Math.round((p.valor / total) * 100)}%</em>}</i>)}
            {l.sem > 0 && <i className="hachura" title={`Sem atribuição: ${dinheiro(l.sem)}`} style={largura(l.sem)}>{l.sem / total > 0.09 && <em>{Math.round((l.sem / total) * 100)}%</em>}</i>}
          </div>
        </div>
      )
    })}</div>
  )
}
export const Legenda = ({ canais }: { canais: string[] }) => (
  <p className="legenda">{canais.map((c) => <span key={c} className="canal"><i style={{ background: corDoCanal(c) }} />{c}</span>)}<span className="canal"><i className="hachura" />Sem atribuição</span></p>
)
