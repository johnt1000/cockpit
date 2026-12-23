# Filosofia

Para que o cockpit existe, e como saber se algo cabe nele. Em inglês: [PHILOSOPHY.md](PHILOSOPHY.md).

## Para que existe

O cockpit torna visível o que fica escondido no seu trabalho com o Claude Code, para você **não perder tempo nem cota**.

1. **Cota e tokens.** Vai durar? O que está gastando, e o que disso dá para evitar?
2. **Trabalho oculto.** Sessões, segundo plano, agentes em paralelo, workflows e shells: cada um pelo nome, há quanto tempo e em que estado.
3. **O que precisa de você.** O que espera resposta, o que falhou e o que terminou, em qualquer sessão desta máquina.

## O que não é

- Não controla nada: só informa, em uma faixa acima do prompt e algumas linhas abaixo dela.
- Não refaz uma tela que o Claude Code, a web ou o aplicativo de desktop já têm. Diz o que elas não dizem, ou diz a tempo.
- Não fala de dinheiro.
- O que você escreve nunca chega a outra sessão.

## Como se apresenta

- Parado fica em cinza, vivo fica aceso, e o que precisa de você ganha a única cor.
- Só se move o que está vivo.
- Uma cor sem nada a fazer a respeito tira a única que existe do que está vivo. E nada que precise ser visto é mais apagado do que os rótulos.
- Cada símbolo e cada efeito tem um único significado, o mesmo em todo lugar.
- Nenhum efeito informa sozinho: com as animações desligadas, sem cor ou por um leitor de tela, o mesmo é dito.
- O silêncio é para o que está em repouso. Nunca é motivo para apagar o que está vivo.

## O que diz

- Um número é ao vivo, ou diz que é estimativa (`~`). O que não se sabe não aparece como se fosse certo.
- O que acabou sai, e o que está rodando está ali. Uma linha atrasada ou errada é pior do que nenhuma.
- Cada painel responde a uma pergunta, começa pelo que precisa de você e não repete o que a faixa mostra logo acima.

## Antes de acrescentar algo

1. A qual dos três serve?
2. O que a pessoa vai fazer de diferente por ter visto isso?
3. O Claude Code já mostra, de um jeito mais fácil?
4. O que sai para isso entrar?

O que não tem uma boa resposta para cada uma fica de fora, por mais bem-feito que seja.

## Antes de mudar o visual

Ponha as mesmas cenas lado a lado, como estão publicadas e como ficariam. Nada do que a faixa ou os painéis dizem some sem que isso tenha sido decidido e esteja no changelog. O `cockpit/hooks/promises.test.tsx` guarda o que eles devem dizer.
