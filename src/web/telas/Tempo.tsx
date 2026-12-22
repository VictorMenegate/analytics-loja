import { useState } from 'react'
import type { Anotacao, LinhaDoTempo } from '../../server/relatorios.ts'
import { diaCurto, reais, variacao } from '../formatos.ts'
import { api, useDados } from '../kit/api.ts'
import { dinheiro, numero, pct } from '../kit/formato.ts'
import { Botao, Campo, Cartao, Dialogo, Estado, Selo, Topo, tentar } from '../kit/ui.tsx'
import { useLargura } from '../useLargura.ts'

type Medida = 'receita' | 'sessoes' | 'conversao'
const MEDIDAS: Record<Medida, { nome: string; ver: (n: number) => string; eixo: (n: number) => string }> = {
  receita: { nome: 'Receita', ver: dinheiro, eixo: reais },
  sessoes: { nome: 'Sessões', ver: numero, eixo: numero },
  conversao: { nome: 'Conversão', ver: (n) => pct(n, 1), eixo: (n) => pct(n, 0) },
}
const TIPOS: Record<Anotacao['tipo'], string> = { campanha: 'Campanha', preco: 'Preço', site: 'Site', externo: 'Externo' }
/** Próximo teto redondo, com metade também redonda para o fio do meio. */
function tetoRedondo(v: number) {
  const casa = 10 ** Math.floor(Math.log10(v))
  return casa * [1, 2, 3, 4, 5, 6, 8, 10].find((m) => m * casa >= v)!
}
type Rascunho = Omit<Anotacao, 'id'> & { id?: number }

function Grafico({ t, medida, aoClicar }: { t: LinhaDoTempo; medida: Medida; aoClicar: (dia: string) => void }) {
  const [ref, L] = useLargura<HTMLDivElement>()
  const [i, setI] = useState<number | null>(null)
  const A = 290, TOPO = 34, PE = 24
  const m = MEDIDAS[medida]
  const valores = t.serie.map((p) => (medida === 'conversao' ? (p.sessoes ? p.pedidos / p.sessoes : 0) : p[medida]))
  const max = tetoRedondo(Math.max(medida === 'conversao' ? 0.01 : 1, ...valores))
  const x = (n: number) => 6 + (n * (L - 12)) / Math.max(1, valores.length - 1)
  const y = (v: number) => TOPO + (A - TOPO - PE) * (1 - v / max)
  const fechados = t.serie.filter((p) => p.dia <= t.ultimo).length
  const linha = (de: number, ate: number) => valores.slice(de, ate).map((v, n) => `${n ? 'L' : 'M'}${x(de + n)},${y(v)}`).join('')
  const passo = Math.max(1, Math.ceil(valores.length / Math.max(3, Math.floor(L / 95))))
  const ordem = [...t.anotacoes].reverse()
  const foco = i === null ? null : t.serie[i]
  return (
    <div ref={ref} className="tempo-grafico">
      <p className="tempo-leitura">{foco ? <><b>{m.ver(valores[i!]!)}</b> {diaCurto(foco.dia)}{foco.dia > t.ultimo && ', dia em aberto'}</> : <>{m.nome} por dia</>}</p>
      {L > 0 && <svg width={L} height={A} role="img" aria-label={`${m.nome} por dia com ${ordem.length} anotações`} onPointerLeave={() => setI(null)}
        onPointerMove={(e) => setI(Math.max(0, Math.min(valores.length - 1, Math.round((e.nativeEvent.offsetX - 6) / ((L - 12) / Math.max(1, valores.length - 1))))))}
        onClick={() => foco && aoClicar(foco.dia)}>
        {[0, 0.5, 1].map((f) => <line key={f} className="fio" x1="0" x2={L} y1={y(max * f)} y2={y(max * f)} />)}
        {ordem.map((a, n) => { const pos = t.serie.findIndex((p) => p.dia === a.dia); if (pos < 0) return null; const junto = ordem.slice(0, n).some((b) => Math.abs(x(t.serie.findIndex((p) => p.dia === b.dia)) - x(pos)) < 18); return (
          <g key={a.id} className={`pino pino-${a.tipo}`}><line x1={x(pos)} x2={x(pos)} y1={junto ? 34 : 18} y2={A - PE} /><circle cx={Math.min(L - 10, Math.max(10, x(pos)))} cy={junto ? 30 : 10} r="9" /><text x={Math.min(L - 10, Math.max(10, x(pos)))} y={junto ? 34 : 14} textAnchor="middle">{n + 1}</text></g>
        ) })}
        <path className="curva" d={linha(0, fechados)} />
        {fechados > 0 && <path className="curva aberta" d={linha(fechados - 1, valores.length)} />}
        {t.serie.map((p, n) => (p.dia > t.ultimo ? <circle key={p.dia} className="ponto-aberto" cx={x(n)} cy={y(valores[n]!)} r="4" /> : null))}
        {[0.5, 1].map((f) => <text key={f} className="eixo" x="2" y={y(max * f) + 13}>{m.eixo(max * f)}</text>)}
        {i !== null && <><line className="mira" x1={x(i)} x2={x(i)} y1={TOPO} y2={A - PE} /><circle className="ponto" cx={x(i)} cy={y(valores[i]!)} r="4" /></>}
        {t.serie.map((p, n) => n % passo === 0 && n < valores.length - passo / 2 && <text key={p.dia} x={x(n)} y={A - 6} textAnchor={n === 0 ? 'start' : 'middle'}>{diaCurto(p.dia)}</text>)}
      </svg>}
    </div>
  )
}

function Editor({ inicial, hoje, aoFechar, aoSalvar }: { inicial: Rascunho; hoje: string; aoFechar: () => void; aoSalvar: () => void }) {
  const [r, setR] = useState(inicial)
  const salvar = async () => {
    const corpo = { dia: r.dia, tipo: r.tipo, texto: r.texto }
    if (await tentar(() => (r.id ? api(`/api/anotacoes/${r.id}`, 'PUT', corpo) : api('/api/anotacoes', 'POST', corpo)), 'Anotação salva')) aoSalvar()
  }
  const apagar = async () => { if (await tentar(() => api(`/api/anotacoes/${r.id}`, 'DELETE'), 'Anotação apagada')) aoSalvar() }
  return (
    <Dialogo titulo={r.id ? 'Editar anotação' : 'Nova anotação'} aoFechar={aoFechar} pe={<>{r.id && <Botao tipo="perigo" onClick={apagar}>Apagar</Botao>}<Botao tipo="primario" disabled={!r.texto.trim() || !r.dia} onClick={salvar}>Salvar</Botao></>}>
      <Campo rotulo="O que aconteceu">{(id) => <input id={id} autoFocus maxLength={120} value={r.texto} onChange={(e) => setR({ ...r, texto: e.target.value })} />}</Campo>
      <div className="grade g2">
        <Campo rotulo="Dia">{(id) => <input id={id} type="date" max={hoje} value={r.dia} onChange={(e) => setR({ ...r, dia: e.target.value })} />}</Campo>
        <Campo rotulo="Tipo">{(id) => <select id={id} value={r.tipo} onChange={(e) => setR({ ...r, tipo: e.target.value as Anotacao['tipo'] })}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Campo>
      </div>
    </Dialogo>
  )
}

export function Tempo() {
  const [dias, setDias] = useState(60)
  const [medida, setMedida] = useState<Medida>('receita')
  const [editando, setEditando] = useState<Rascunho | null>(null)
  const dados = useDados<LinhaDoTempo>(`/api/tempo?dias=${dias}`)
  const t = dados.carregando ? undefined : dados.dados
  const nova = (dia: string) => setEditando({ dia, tipo: 'campanha', texto: '' })
  return (
    <>
      <Topo titulo="Linha do tempo">
        <div className="segmento" role="group" aria-label="Dias">{[30, 60, 90].map((d) => <button type="button" key={d} aria-pressed={d === dias} onClick={() => setDias(d)}>{d} dias</button>)}</div>
        <Botao tipo="primario" disabled={!t} onClick={() => nova(t!.ultimo)}>Anotar</Botao>
      </Topo>
      <Estado {...dados}>{t && <>
        <Cartao>
          <div className="segmento" role="group" aria-label="Medida">{(Object.keys(MEDIDAS) as Medida[]).map((m) => <button type="button" key={m} aria-pressed={m === medida} onClick={() => setMedida(m)}>{MEDIDAS[m].nome}</button>)}</div>
          <Grafico t={t} medida={medida} aoClicar={nova} />
          <p className="legenda"><i className="chave-aberta" />Hoje, ainda em aberto<span>Clique num dia para anotar</span></p>
        </Cartao>
        <Cartao titulo="Anotações" acao={<small className="mudo">Receita, 7 dias antes e depois</small>}>
          {t.anotacoes.length === 0 ? <p className="mudo">Nada anotado nesses dias.</p> : <ol className="anotacoes">{t.anotacoes.map((a, n) => (
            <li key={a.id}>
              <i className={`numero numero-${a.tipo}`}>{t.anotacoes.length - n}</i>
              <button type="button" onClick={() => setEditando(a)}><b>{a.texto}</b><small>{diaCurto(a.dia)}, {TIPOS[a.tipo].toLowerCase()}</small></button>
              <div>{a.emVolta === null ? <span className="mudo">sem base</span> : a.emVolta.pronta
                ? <><b className={a.emVolta.depois >= a.emVolta.antes ? 'tom-bom' : 'tom-ruim'}>{variacao(a.emVolta.antes, a.emVolta.depois) ?? 'sem base'}</b><small>{reais(a.emVolta.antes)} → {reais(a.emVolta.depois)}</small></>
                : <Selo>{a.emVolta.faltam === 1 ? 'Falta 1 dia' : `Faltam ${a.emVolta.faltam} dias`}</Selo>}</div>
            </li>
          ))}</ol>}
        </Cartao>
        {editando && <Editor inicial={editando} hoje={t.hoje} aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); void dados.recarregar() }} />}
      </>}</Estado>
    </>
  )
}
