import { Fragment, useMemo, useState } from 'react'
import { MODELOS } from '../../core/atribuicao.ts'
import type { Laboratorio } from '../../server/laboratorio.ts'
import { BarrasModelo } from '../BarrasModelo.tsx'
import { corDoCanal } from '../formatos.ts'
import { useDados } from '../kit/api.ts'
import { dataHora, dinheiro } from '../kit/formato.ts'
import { Botao, Cartao, Estado, Selo, tentar, Topo } from '../kit/ui.tsx'
import { abrirLoja, CAFES, ENTRADAS, SALTOS, type Cafe } from '../lojaTeste.ts'

type Lugar = { tela: 'fora' } | { tela: 'vitrine' } | { tela: 'produto' | 'carrinho' | 'checkout' | 'pronto'; cafe: Cafe }
const ACAO = { pagina: 'Abriu', produto: 'Viu produto', carrinho: 'Pôs no carrinho', checkout: 'Checkout', compra: 'Comprou' }
const NOMES = ['Visita', 'Produto', 'Carrinho', 'Checkout', 'Compra']
const intervalo = (ms: number) => (ms < 90 * 60_000 ? `${Math.round(ms / 60_000)} min` : `${Math.round(ms / 3_600_000)} h`)

const Pacote = ({ cafe }: { cafe: Cafe }) => (
  <svg viewBox="0 0 60 76" className="pacote" aria-hidden="true"><path d="M9 14h42l4 58H5z" fill={cafe.cor} /><path d="M9 5h42v9H9z" fill={cafe.cor} opacity=".72" /><rect x="15" y="30" width="30" height="24" rx="2" fill="#fffaf0" /><ellipse cx="30" cy="42" rx="5" ry="7.5" fill={cafe.cor} transform="rotate(28 30 42)" /><path d="M27 48c4-3 1-7 6-11" stroke="#fffaf0" strokeWidth="1.4" fill="none" /></svg>
)

function Jornada({ lab, exemplo }: { lab: Laboratorio; exemplo: boolean }) {
  return (
    <div className="jornada">
      <Cartao titulo="Sessões reconstruídas" acao={exemplo && <Selo tom="destaque">Exemplo</Selo>}>
        {lab.sessoes.length === 0 && <p className="mudo">Nenhuma sessão: só existe o pedido.</p>}
        <ol className="sessoes">{lab.sessoes.map((s, n) => {
          const antes = lab.sessoes[n - 1]
          const mesma = antes?.visitante === s.visitante
          return (
            <Fragment key={`${s.visitante}${s.inicio}`}>
              {antes && <li className="intervalo">{mesma ? `${intervalo(s.inicio - antes.eventos.at(-1)!.em)} sem atividade` : 'Outro identificador'}</li>}
              <li>
                <div className="sessao-topo"><b>Sessão {n + 1}</b><time>{dataHora(new Date(s.inicio).toISOString())}</time>{s.toques.map((t) => <span className="canal" key={t.em}><i className={t.origem ? '' : 'hachura'} style={{ background: t.origem ? corDoCanal(t.origem.canal) : undefined }} />{t.origem?.canal ?? 'Direto'}</span>)}</div>
                <div className="trilha" role="img" aria-label={`Chegou até ${NOMES[s.alcance]}`}>{NOMES.map((nome, i) => <span key={nome} className={i <= s.alcance ? 'feito' : ''}>{nome}</span>)}</div>
                <small className="mudo">{s.eventos.map((e) => ACAO[e.tipo]).join(' · ')}</small>
              </li>
            </Fragment>
          )
        })}</ol>
      </Cartao>
      {[...lab.pedidos].reverse().map((p) => (
        <Cartao key={p.pedido} titulo={`Pedido de ${dinheiro(p.valor)}`} acao={!p.temSessao && <Selo tom="aviso">Sem sessão</Selo>}>
          <BarrasModelo linhas={MODELOS.map((m) => ({ modelo: m, sem: p.modelos[m].sem?.valor ?? 0, partes: p.modelos[m].creditos.map((c, i) => ({ nome: `${i + 1}. ${c.origem.canal}`, canal: c.origem.canal, valor: c.valor })) }))} />
        </Cartao>
      ))}
    </div>
  )
}

export function Loja() {
  const [vez, setVez] = useState(0)
  const loja = useMemo(() => (void vez, abrirLoja()), [vez])
  const [lugar, setLugar] = useState<Lugar>({ tela: 'fora' })
  const [ocupada, setOcupada] = useState(false)
  const meu = useDados<Laboratorio>(`/api/laboratorio/${loja.chave}`)
  const modelo = useDados<Laboratorio>('/api/laboratorio/exemplo')
  const vazio = meu.dados && !meu.dados.sessoes.length && !meu.dados.pedidos.length
  const lab = vazio ? modelo : meu
  const fazer = async (acao: () => unknown, depois?: Lugar) => {
    setOcupada(true)
    if (await tentar(async () => { await acao() }) && depois) setLugar(depois)
    await meu.recarregar()
    setOcupada(false)
  }
  const coletando = loja.coletando()
  return (
    <>
      <Topo titulo="Loja-teste" sub="Navegue como cliente e veja o que as regras entendem. Fica fora dos relatórios.">
        <Botao disabled={ocupada} onClick={() => fazer(async () => { await loja.recomecar(); setVez((v) => v + 1) }, { tela: 'fora' })}>Recomeçar</Botao>
      </Topo>
      <div className="loja-e-regras">
        <div className="coluna-loja">
          <section className="vitrine" aria-label="Loja Torra Clara">
            <header><b>Torra Clara</b><time>{dataHora(new Date(loja.agora()).toISOString())}</time></header>
            <div className="vitrine-corpo">
              {lugar.tela === 'fora' && <><h2>Chegar por</h2><div className="entradas">{ENTRADAS.map((e) => <Botao key={e.nome} disabled={ocupada} onClick={() => fazer(() => loja.chegar(e), { tela: 'vitrine' })}><span className="canal"><i className={e.nome === 'Direto' ? 'hachura' : ''} style={{ background: e.nome === 'Direto' ? undefined : corDoCanal(e.nome) }} />{e.nome}</span></Botao>)}</div></>}
              {lugar.tela === 'vitrine' && <div className="cafes">{CAFES.map((c) => <button type="button" key={c.sku} disabled={ocupada} onClick={() => fazer(() => loja.verProduto(c), { tela: 'produto', cafe: c })}><Pacote cafe={c} /><b>{c.nome}</b><small>{c.nota}</small><span>{dinheiro(c.preco)}</span></button>)}</div>}
              {'cafe' in lugar && <div className="cafe-aberto"><Pacote cafe={lugar.cafe} /><div>
                <h2>{lugar.tela === 'pronto' ? 'Pedido feito' : lugar.cafe.nome}</h2><p className="mudo">{lugar.cafe.nota}, 250 g</p><strong>{dinheiro(lugar.cafe.preco)}</strong>
                <div className="linha-flex">
                  {lugar.tela === 'produto' && <Botao tipo="primario" disabled={ocupada} onClick={() => fazer(() => loja.porNoCarrinho(lugar.cafe), { tela: 'carrinho', cafe: lugar.cafe })}>Pôr no carrinho</Botao>}
                  {lugar.tela === 'carrinho' && <Botao tipo="primario" disabled={ocupada} onClick={() => fazer(loja.irAoCheckout, { tela: 'checkout', cafe: lugar.cafe })}>Ir ao checkout</Botao>}
                  {lugar.tela === 'checkout' && <Botao tipo="primario" disabled={ocupada} onClick={() => fazer(() => loja.comprar(lugar.cafe), { tela: 'pronto', cafe: lugar.cafe })}>Pagar</Botao>}
                  <Botao tipo="fantasma" disabled={ocupada} onClick={() => setLugar({ tela: 'vitrine' })}>Vitrine</Botao>
                </div>
              </div></div>}
            </div>
            <footer>{loja.bloqueadaPeloNavegador() ? <span>Seu navegador pede para não ser rastreado: nada é enviado.</span> : coletando
              ? <><span>Medimos a visita sem saber quem você é.</span><Botao pequeno disabled={ocupada} onClick={() => fazer(loja.recusar)}>Recusar e apagar</Botao></>
              : <><span>Coleta recusada. Só um pedido chega ao analytics.</span><Botao pequeno disabled={ocupada} onClick={() => fazer(loja.aceitar)}>Aceitar</Botao></>}</footer>
          </section>
          <Cartao titulo="Passar o tempo">
            <div className="linha-flex">
              {SALTOS.map((s) => <Botao key={s.nome} disabled={ocupada || loja.atraso() < s.ms} onClick={() => fazer(() => loja.saltar(s.ms), { tela: 'fora' })}>{s.nome}</Botao>)}
              <Botao disabled={ocupada || lugar.tela === 'fora'} onClick={() => setLugar({ tela: 'fora' })}>Sair e voltar já</Botao>
            </div>
          </Cartao>
        </div>
        <Estado carregando={!lab.dados && !lab.erro} erro={lab.erro}>{lab.dados && <Jornada lab={lab.dados} exemplo={Boolean(vazio)} />}</Estado>
      </div>
    </>
  )
}
