import { useState } from 'react'
import { MODELOS, SEM_MOTIVOS, type Modelo, type SemMotivo } from '../../core/atribuicao.ts'
import type { Atribuicao as Dados } from '../../server/relatorios.ts'
import { BarrasModelo, Legenda, NOME_MODELO } from '../BarrasModelo.tsx'
import { corDoCanal } from '../formatos.ts'
import { useDados } from '../kit/api.ts'
import { Barras } from '../kit/graficos.tsx'
import { dinheiro, numero, pct } from '../kit/formato.ts'
import { Abas, Cartao, Estado, Tabela } from '../kit/ui.tsx'
import { BarraPeriodo, usePeriodo } from '../Periodo.tsx'

const MOTIVO: Record<SemMotivo, string> = { 'sem-visitante': 'Pedido sem visitante', 'so-direto': 'Só acesso direto', 'fora-da-janela': 'Sem visita em 30 dias' }
interface Linha { chave: string; canal: string | null; valores: Record<Modelo, number>; tipo: 'origem' | 'sem' | 'total' }

export function Atribuicao() {
  const p = usePeriodo()
  const [por, setPor] = useState<'canal' | 'campanha'>('canal')
  const dados = useDados<Dados>(`/api/atribuicao?${p.consulta}&por=${por}`)
  const q = dados.carregando ? undefined : dados.dados
  const sem = q ? SEM_MOTIVOS.reduce((s, m) => s + q.sem[m], 0) : 0
  const igual = (v: number): Record<Modelo, number> => ({ ultimo: v, primeiro: v, linear: v, decaimento: v })
  const linhas: Linha[] = q ? [
    ...q.linhas.map((l) => ({ ...l, tipo: 'origem' as const })),
    ...SEM_MOTIVOS.filter((m) => q.sem[m] > 0).map((m) => ({ chave: MOTIVO[m], canal: null, valores: igual(q.sem[m]), tipo: 'sem' as const })),
    { chave: 'Receita', canal: null, valores: Object.fromEntries(MODELOS.map((m) => [m, q.linhas.reduce((s, l) => s + l.valores[m], sem)])) as Record<Modelo, number>, tipo: 'total' },
  ] : []
  return (
    <>
      <header className="topo"><h1>Atribuição</h1><BarraPeriodo p={p} escolha={q} semBase /></header>
      <Abas itens={[{ id: 'canal', rotulo: 'Por canal' }, { id: 'campanha', rotulo: 'Por campanha' }]} atual={por} aoTrocar={setPor} />
      <Estado {...dados}>{q && (q.total === 0 ? <Cartao><p className="mudo">Nenhum pedido no período.</p></Cartao> : <>
        <Cartao className="principal">
          <div className="manchete"><strong>{dinheiro(q.total)}</strong><span className="mudo">{numero(q.pedidos)} pedidos, {pct(sem / q.total, 0)} da receita sem atribuição</span></div>
          <BarrasModelo linhas={MODELOS.map((m) => ({ modelo: m, sem, partes: q.linhas.map((l) => ({ nome: l.chave, canal: l.canal, valor: l.valores[m] })) }))} />
          <Legenda canais={[...new Set(q.linhas.map((l) => l.canal))]} />
        </Cartao>
        <Cartao>
          <Tabela linhas={linhas} chave={(l) => `${l.canal}${l.chave}`} colunas={[
            { titulo: por === 'canal' ? 'Canal' : 'Campanha', ver: (l) => (l.tipo === 'total' ? <b>{l.chave}</b> : <span className="canal"><i className={l.canal ? '' : 'hachura'} style={{ background: l.canal ? corDoCanal(l.canal) : undefined }} />{l.chave}{por === 'campanha' && l.canal && <small>{l.canal}</small>}</span>) },
            ...MODELOS.map((m) => ({ titulo: NOME_MODELO[m], num: true, ver: (l: Linha) => (l.tipo === 'total' ? <b>{dinheiro(l.valores[m])}</b> : dinheiro(l.valores[m])) })),
          ]} />
        </Cartao>
        <Cartao titulo="Toques conhecidos antes da compra">
          <Barras formato={(n) => `${numero(n)} ${n === 1 ? 'pedido' : 'pedidos'}`} itens={['Nenhum', '1 toque', '2 toques', '3 toques', '4 ou mais'].map((rotulo, i) => ({ rotulo, valor: q.toques[i]! }))} />
        </Cartao>
      </>)}</Estado>
    </>
  )
}
