import { useState } from 'react'
import type { Celula } from '../../core/recompra.ts'
import type { Recompra as Dados } from '../../server/relatorios.ts'
import { mesCurto, reais } from '../formatos.ts'
import { useDados } from '../kit/api.ts'
import { data, numero, pct } from '../kit/formato.ts'
import { Abas, Cartao, Estado, Topo } from '../kit/ui.tsx'

type Medida = 'acumulado' | 'voltaram' | 'receita'
const valor = (c: Celula, m: Medida) => c[m] / c.elegiveis

export function Recompra() {
  const [medida, setMedida] = useState<Medida>('acumulado')
  const dados = useDados<Dados>('/api/recompra')
  const q = dados.dados
  const colunas = q ? Math.max(0, ...q.coortes.map((c) => c.celulas.length)) : 0
  const maior = q ? Math.max(0.0001, ...q.coortes.flatMap((c) => c.celulas.map((x) => valor(x, medida)))) : 1
  const ver = (c: Celula) => (medida === 'receita' ? reais(valor(c, medida)) : pct(valor(c, medida), 0))
  const celula = (c: Celula | undefined, k: number, total: number) => {
    if (!c) return <td key={k} className="calor vazia" aria-label="ainda não fechou" />
    const f = valor(c, medida) / maior
    const parcial = c.elegiveis < total
    return (
      <td key={k} className={`calor ${parcial ? 'parcial' : ''}`} title={`${numero(c.elegiveis)} de ${numero(total)} clientes já completaram a janela`}>
        <div style={{ background: `color-mix(in oklab, var(--marca) ${Math.round(6 + f * 84)}%, var(--face))`, color: f > 0.8 ? '#fff' : undefined }}>{ver(c)}{parcial && <small>{numero(c.elegiveis)} de {numero(total)}</small>}</div>
      </td>
    )
  }
  return (
    <>
      <Topo titulo="Recompra" sub={q && `Dias fechados até ${data(q.ate)}`} />
      <Abas itens={[{ id: 'acumulado', rotulo: 'Já voltaram' }, { id: 'voltaram', rotulo: 'Voltaram na janela' }, { id: 'receita', rotulo: 'Receita por cliente' }]} atual={medida} aoTrocar={setMedida} />
      <Estado {...dados}>{q && (q.clientes === 0 ? <Cartao><p className="mudo">Nenhum cliente identificado ainda.</p></Cartao> : <>
        <Cartao>
          <div className="rolagem coorte"><table>
            <thead><tr><th>1ª compra</th><th className="num">Clientes</th>{Array.from({ length: colunas }, (_, k) => <th key={k} className="num">{medida === 'voltaram' ? `${k * 30 + 1} a ${(k + 1) * 30} d` : `${(k + 1) * 30} dias`}</th>)}</tr></thead>
            <tbody>
              {q.coortes.map((c) => <tr key={c.mes}><td>{mesCurto(c.mes)}</td><td className="num">{numero(c.clientes)}</td>{Array.from({ length: colunas }, (_, k) => celula(c.celulas[k], k, c.clientes))}</tr>)}
              <tr className="media"><td><b>Todos</b></td><td className="num"><b>{numero(q.clientes)}</b></td>{q.media.map((m, k) => <td key={k} className="num"><b>{ver(m)}</b></td>)}</tr>
            </tbody>
          </table></div>
        </Cartao>
        <p className="legenda"><i className="chave-parcial" />Parte dos clientes completou a janela; só eles contam<span>{numero(q.semCliente)} pedidos sem cliente ficaram fora</span></p>
      </>)}</Estado>
    </>
  )
}
