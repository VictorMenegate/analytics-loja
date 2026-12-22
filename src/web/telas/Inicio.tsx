import { useState } from 'react'
import { causas, type Causa, type Decomposicao } from '../../core/decomposicao.ts'
import type { Resumo } from '../../server/relatorios.ts'
import { comSinal, corDoCanal, diaCurto, variacao } from '../formatos.ts'
import { useDados } from '../kit/api.ts'
import { dinheiro, numero, pct } from '../kit/formato.ts'
import { Botao, Cartao, Estado, Tabela } from '../kit/ui.tsx'
import { BarraPeriodo, usePeriodo } from '../Periodo.tsx'
import { useLargura } from '../useLargura.ts'

const NOMES: Record<Causa, string> = { sessoes: 'Sessões', conversao: 'Conversão', ticket: 'Ticket', fora: 'Sem sessão' }
const PASSOS = ['Produto', 'Carrinho', 'Checkout', 'Compra', 'Fora da ordem']

function Leitura({ d }: { d: Decomposicao }) {
  const { principal, contrapeso } = causas(d)
  if (!principal) return <p className="leitura">Nada mudou entre os dois períodos.</p>
  const passos = d.etapas?.map((v, i) => ({ v: v * Math.sign(d.conversao), nome: PASSOS[i]! })).sort((a, b) => b.v - a.v)
  return (
    <p className="leitura">
      Pesou mais: <b>{NOMES[principal].toLowerCase()}</b> ({comSinal(d[principal])}){principal === 'conversao' && passos?.[0] ? <>, sobretudo na passagem para <b>{passos[0].nome.toLowerCase()}</b></> : null}.
      {contrapeso && <> Do outro lado, {NOMES[contrapeso].toLowerCase()} ({comSinal(d[contrapeso])}).</>}
    </p>
  )
}

const tomDe = (v: number) => (v > 0 ? 'tom-bom' : v < 0 ? 'tom-ruim' : 'mudo')

function Funil({ r }: { r: Resumo }) {
  const [ref, largura] = useLargura<HTMLDivElement>()
  const H = 190
  const topo = Math.max(1, r.antes.etapas[0], r.depois.etapas[0])
  const col = largura / 5
  const contorno = (e: number[]) => {
    const y = (n: number) => Math.max(1.5, (e[n]! / topo) * H) / 2
    const lado = (s: 1 | -1, indices: number[]) => indices.map((n, i) => {
      const x0 = n * col + col * 0.2, x1 = n * col + col * 0.8
      const [de, ate] = s === 1 ? [x0, x1] : [x1, x0]
      const v = H / 2 - s * y(n)
      const antes = indices[i - 1]
      const xa = antes === undefined ? (s === 1 ? 0 : largura) : s === 1 ? antes * col + col * 0.8 : antes * col + col * 0.2
      const va = antes === undefined ? v : H / 2 - s * y(antes)
      const meio = (xa + de) / 2
      return `${i === 0 ? (s === 1 ? 'M' : 'L') + `${xa},${v}` : ''}C${meio},${va} ${meio},${v} ${de},${v}L${ate},${v}`
    }).join('')
    return `${lado(1, [0, 1, 2, 3, 4])}L${largura},${H / 2 - y(4)}${lado(-1, [4, 3, 2, 1, 0])}L0,${H / 2 + y(0)}Z`
  }
  const d = r.porque
  const taxa = (e: number[], i: number) => (e[i - 1] ? e[i]! / e[i - 1]! : null)
  return (
    <div className="funil">
      <div className="funil-topo">{['Sessões', 'Produto', 'Carrinho', 'Checkout', 'Compra'].map((nome, i) => (
        <div key={nome}><span>{nome}</span><b>{numero(r.depois.etapas[i]!)}</b><small>{variacao(r.antes.etapas[i]!, r.depois.etapas[i]!) ?? 'sem base'}</small></div>
      ))}</div>
      <div ref={ref} className="funil-corpo" style={{ height: H }}>
        {largura > 0 && <svg width={largura} height={H} role="img" aria-label={`Funil: ${r.depois.etapas.join(', ')}. Antes: ${r.antes.etapas.join(', ')}`}>
          <path className="funil-agora" d={contorno(r.depois.etapas)} />
          <path className="funil-halo" d={contorno(r.antes.etapas)} />
          <path className="funil-antes" d={contorno(r.antes.etapas)} />
        </svg>}
      </div>
      <div className="funil-pe">{[0, 1, 2, 3, 4].map((i) => {
        const agora = taxa(r.depois.etapas, i), antes = taxa(r.antes.etapas, i)
        const v = i === 0 ? d.sessoes : d.etapas?.[i - 1]
        return (
          <div key={i}>
            {i === 0 ? <span>chegadas</span> : <span>{agora === null ? 'sem base' : pct(agora, 0)}<small> era {antes === null ? '?' : pct(antes, 0)}</small></span>}
            {v !== undefined && <b className={tomDe(v)}>{comSinal(v)}</b>}
          </div>
        )
      })}</div>
      <p className="legenda"><i className="chave-agora" />Este período<i className="chave-antes" />Anterior<span>Em reais: efeito de cada passagem na receita</span></p>
    </div>
  )
}

function Cascata({ d }: { d: Decomposicao }) {
  const [aberta, setAberta] = useState(false)
  const passos = [
    { nome: 'Sessões', v: d.sessoes },
    ...(aberta && d.etapas ? d.etapas.map((v, i) => ({ nome: PASSOS[i]!, v, parte: true })).filter((p, i) => i < 4 || p.v !== 0) : [{ nome: 'Conversão', v: d.conversao }]),
    { nome: 'Ticket', v: d.ticket },
    { nome: 'Sem sessão', v: d.fora },
  ]
  let corrido = d.antes
  const barras = passos.map((p) => { const de = corrido; corrido += p.v; return { ...p, de, ate: corrido } })
  const pontos = [d.antes, d.depois, ...barras.map((b) => b.ate)]
  const max = Math.max(1, ...pontos), min = Math.min(...pontos)
  // Com variação pequena perto do total, o eixo começa acima do zero e as colunas cheias levam um corte.
  const piso = min > max * 0.5 ? Math.max(0, min - (max - min) * 0.9) : Math.min(0, min)
  const y = (v: number) => ((v - piso) / (max - piso || 1)) * 100
  const cheia = (nome: string, v: number, classe: string) => (
    <div className="queda-col" key={nome}><b>{dinheiro(v)}</b><div className="queda-area"><i className={`cheia ${classe} ${piso > 0 ? 'cortada' : ''}`} style={{ height: `${y(v)}%` }} /></div><span>{nome}</span></div>
  )
  return (
    <Cartao titulo="Por que a receita mudou" acao={d.etapas && <Botao pequeno aria-expanded={aberta} onClick={() => setAberta(!aberta)}>{aberta ? 'Juntar conversão' : 'Abrir conversão'}</Botao>}>
      <div className="rolagem"><div className="queda" style={{ minWidth: aberta ? 760 : 540 }}>
        {cheia('Anterior', d.antes, 'antes')}
        {barras.map((b) => (
          <div className={`queda-col ${'parte' in b ? 'parte' : ''}`} key={b.nome}>
            <b className={tomDe(b.v)}>{comSinal(b.v)}</b>
            <div className="queda-area"><i className={b.v < 0 ? 'desce' : 'sobe'} style={{ bottom: `${y(Math.min(b.de, b.ate))}%`, height: `${Math.max(0.6, Math.abs(y(b.ate) - y(b.de)))}%` }} /><u style={{ bottom: `${y(b.ate)}%` }} /></div>
            <span>{b.nome}</span>
          </div>
        ))}
        {cheia('Este período', d.depois, 'agora')}
      </div></div>
    </Cartao>
  )
}

export function Inicio() {
  const p = usePeriodo()
  const dados = useDados<Resumo>(`/api/resumo?${p.consulta}`)
  const r = dados.carregando ? undefined : dados.dados
  return (
    <>
      <header className="topo"><h1>Receita</h1><BarraPeriodo p={p} escolha={r} /></header>
      <Estado {...dados}>{r && <>
        <Cartao className="principal">
          <div className="manchete">
            <strong>{dinheiro(r.porque.depois)}</strong>
            <span className={tomDe(r.porque.delta)}>{comSinal(r.porque.delta)}{r.porque.antes > 0 && <> ({variacao(r.porque.antes, r.porque.depois)})</>}</span>
            <Leitura d={r.porque} />
          </div>
          <Funil r={r} />
        </Cartao>
        <Cascata d={r.porque} />
        <div className="lado-a-lado">
          <Cartao titulo="Onde mudou, por canal de chegada">
            <Tabela
              chave={(c) => c.canal}
              linhas={[
                ...r.canais.map((c) => ({ canal: c.canal, visitas: c.visitas, antes: c.antes, depois: c.depois, delta: c.delta, causa: causas(c).principal })),
                { canal: 'Sem sessão', visitas: null, antes: r.semSessao.antes, depois: r.semSessao.depois, delta: r.semSessao.delta, causa: null },
                { canal: 'Total', visitas: [r.antes.etapas[0], r.depois.etapas[0]], antes: r.porque.antes, depois: r.porque.depois, delta: r.porque.delta, causa: causas(r.porque).principal },
              ]}
              colunas={[
                { titulo: 'Canal', ver: (c) => (c.canal === 'Total' ? <b>Total</b> : <span className="canal"><i className={c.canal === 'Direto' || c.canal === 'Sem sessão' ? 'hachura' : ''} style={{ background: c.canal === 'Direto' || c.canal === 'Sem sessão' ? undefined : corDoCanal(c.canal) }} />{c.canal}</span>) },
                { titulo: 'Sessões', num: true, ver: (c) => (c.visitas ? <>{numero(c.visitas[1]!)}<small>eram {numero(c.visitas[0]!)}</small></> : '') },
                { titulo: 'Receita', num: true, ver: (c) => <>{dinheiro(c.depois)}<small>era {dinheiro(c.antes)}</small></> },
                { titulo: 'Diferença', num: true, ver: (c) => <b className={tomDe(c.delta)}>{comSinal(c.delta)}</b> },
                { titulo: 'Pesou mais', ver: (c) => (c.causa ? NOMES[c.causa] : '') },
              ]}
            />
          </Cartao>
          <Cartao titulo="Anotado nesses dias" acao={<a href="#/tempo">Ver todas</a>}>
            {r.anotacoes.length ? <ul className="notas">{r.anotacoes.map((a) => <li key={a.id}><time>{diaCurto(a.dia)}</time><span>{a.texto}</span></li>)}</ul> : <p className="mudo">Nada anotado.</p>}
          </Cartao>
        </div>
      </>}</Estado>
    </>
  )
}
