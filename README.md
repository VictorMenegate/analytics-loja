# Analytics de Loja

Funil, recompra e atribuição de uma loja virtual, calculados do evento bruto, com a conta de por que a receita mudou entre dois períodos.

![Receita da semana, o funil sobre o da semana anterior e quanto cada passagem pesou em reais](docs/inicio.png)

A loja, os produtos, as campanhas e as pessoas são fictícios. Os eventos de exemplo são sorteados, e não há integração com loja, mídia ou meio de pagamento reais.

## O que faz

- **Receita**: funil do período sobre o contorno do anterior e a diferença de receita dividida entre sessões, conversão (aberta por etapa) e ticket, também por canal de chegada.
- **Atribuição** por último toque, primeiro toque, linear e decaimento, lado a lado, por canal ou campanha. O que não tem origem conhecida aparece como “sem atribuição”, com o motivo.
- **Recompra**: coortes pelo mês da primeira compra, em janelas de 30 dias contadas de cada cliente.
- **Linha do tempo** com anotações e a receita dos 7 dias antes e depois de cada uma.
- **Loja-teste**: uma loja de mentira que usa o coletor de verdade. Chegue por um anúncio, passe 31 minutos, volte por e-mail, compre ou recuse a coleta, e veja a sessão e a atribuição que saem disso.
- **Coleta**: recebimento em lote com validação e deduplicação, script para incluir na loja, ensaio de evento e exclusão de um visitante.

![Loja-teste: a loja à esquerda e, à direita, as sessões reconstruídas e a atribuição do pedido](docs/loja.png)

## Como rodar

Precisa de Node 22.18 ou mais novo e pnpm.

```sh
pnpm install
pnpm build
pnpm start      # http://localhost:3000
```

Para desenvolver, `pnpm dev` abre a interface em http://localhost:5173 com a API na porta 3000. O banco é um arquivo SQLite (`app.db`), criado com cerca de seis meses de eventos de exemplo na primeira vez. As datas são relativas ao dia da criação; apague o arquivo para gerar de novo.

### Demo no navegador

`pnpm build:demo` gera `dist-demo/`, uma página estática em que a mesma API roda dentro do navegador, sobre SQLite em WebAssembly. Recarregar a página volta aos dados de exemplo.

## Decisões técnicas

**A explicação da receita não depende da ordem.** Receita é sessões × conversão × ticket, e trocar um fator de cada vez dá respostas diferentes conforme quem vai primeiro. `src/core/decomposicao.ts` tira a média de todas as ordens (valor de Shapley). A conversão se abre em etapas do funil com a variante para grupos (valor de Owen), então abrir não muda o total dela. Os centavos são fechados por maiores restos: as parcelas somam a diferença exata. Isso reparte uma conta, não prova causa. A explicação de cada canal é calculada em separado, então a soma dos canais fecha na receita, mas não fator a fator.

**Só dias fechados entram na comparação.** Um dia fecha às 2h do seguinte, no fuso da loja, para a sessão que passou da meia-noite terminar. Hoje aparece só na linha do tempo, pontilhado. A coleta aceita evento com até 48 horas de atraso, porque perder um pedido seria pior: um dia fechado pode mudar um pouco, e a tela de Coleta conta quantos eventos chegaram assim.

**Compra nunca cria sessão.** A sessão é refeita a cada consulta, com 30 minutos de inatividade, e o funil exige a ordem das etapas. Pedido pago horas depois, ou de quem recusou a coleta, fica como “sem sessão”: entra na receita e não infla a conversão.

**Acesso direto não é canal na atribuição.** Quando há outra origem nos 30 dias anteriores, ele é ignorado; sozinho, deixa o pedido sem atribuição. Em todos os modelos, canais mais “sem atribuição” dão a receita, e um teste confere isso em jornadas sorteadas.

**Privacidade por lista do que entra.** Um campo desconhecido derruba o evento, em vez de ser gravado sem ninguém notar. Textos com e-mail, CPF válido ou telefone formatado também. Do que foi recusado, só a contagem fica. O coletor respeita a recusa da pessoa e os sinais GPC e DNT do navegador, e o servidor descarta de novo pelo cabeçalho. O IP não é gravado pelo app. A busca por dado pessoal é por padrão de texto: nome de pessoa num campo de campanha passa.

**Um coletor só.** A função que a loja-teste chama é a mesma servida em `/api/coletor.js`, por `toString()`. O preço é ela não poder usar nada de fora do próprio corpo; um teste executa o arquivo servido para garantir.

### O que não resolve

- Não há login. Só `/api/eventos` e `/api/coletor.js` deveriam ficar públicos; o resto precisa de proteção na frente.
- A compra deveria vir do servidor da loja, mas a rota não exige assinatura: quem conhece o endereço pode inventar pedido.
- A mesma pessoa em dois navegadores são dois visitantes. Só a recompra as une, se a loja mandar o mesmo pseudônimo de cliente.
- A primeira compra é a primeira que está no banco. Clientes anteriores ao começo da coleta parecem novos.
- O fuso é fixo em UTC-3, e os relatórios leem os eventos do período em memória a cada consulta. Serve para loja pequena; volume maior pediria sessões gravadas ao fechar o dia.
- O script foi testado numa página simulada, não numa loja em produção.

## Estrutura

```
src/core/      regras puras: evento, sessão, funil, decomposição, atribuição, recompra
src/coletor/   o script que a loja inclui
src/server/    esquema, dados de exemplo, relatórios e rotas (Hono + SQLite)
src/web/       telas em React
src/demo/      adaptador de banco para o navegador
tests/         regras, coletor e API
```

## Testes

`pnpm check` roda tipos, testes e build. `CHROMIUM=/caminho/do/chromium pnpm captura` refaz as imagens de `docs/` e falha se houver erro no console ou rolagem lateral.

## Licença

MIT
