import { Casca, Vazio } from './kit/ui.tsx'
import { useRota } from './kit/rota.ts'
import { Atribuicao } from './telas/Atribuicao.tsx'
import { Coleta } from './telas/Coleta.tsx'
import { Inicio } from './telas/Inicio.tsx'
import { Loja } from './telas/Loja.tsx'
import { Recompra } from './telas/Recompra.tsx'
import { Tempo } from './telas/Tempo.tsx'

const TELAS = [
  { para: '/', rotulo: 'Receita', ver: Inicio },
  { para: '/atribuicao', rotulo: 'Atribuição', ver: Atribuicao },
  { para: '/recompra', rotulo: 'Recompra', ver: Recompra },
  { para: '/tempo', rotulo: 'Linha do tempo', ver: Tempo },
  { para: '/loja', rotulo: 'Loja-teste', ver: Loja },
  { para: '/coleta', rotulo: 'Coleta', ver: Coleta },
]

export function App() {
  const { caminho } = useRota()
  const Tela = TELAS.find((t) => t.para === caminho)?.ver
  return <Casca nome="Analytics de Loja" itens={TELAS} rodape="Torra Clara, loja fictícia">{Tela ? <Tela /> : <><h1>Página não encontrada</h1><Vazio><a href="#/">Voltar ao início</a></Vazio></>}</Casca>
}
