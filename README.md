# Raul Enrique Quiropraxia — Site de Agendamentos

Site completo de agendamento online (cliente) + painel administrativo, pronto para
GitHub Pages (ou qualquer hospedagem estática) com Firebase (Auth + Firestore).

## Arquivos

| Arquivo              | Função |
|-----------------------|--------|
| `index.html`          | Login/cadastro do cliente + agendamento |
| `app.js`              | Lógica do site do cliente |
| `admin.html`          | Painel administrativo |
| `admin.js`            | Lógica do painel administrativo |
| `firebase-config.js`  | Conexão com o Firebase (já preenchida com seu projeto) |
| `style.css`           | Visual (vidro/3D, paleta prata + azul-noturno) |
| `sound.js`            | Efeitos sonoros (gerados por código, sem arquivos de áudio) |
| `ui.js`               | Efeito 3D ao passar o mouse, toasts e modais |
| `firestore.rules`     | Regras de segurança — cole no Console do Firebase |
| `assets/logo.png`     | Sua logo (já está no repositório) |

## Passo a passo para colocar no ar

1. **Suba todos estes arquivos** para a raiz do repositório `RaulEnrique`
   (substituindo os antigos `app.js`, `admin.html`, `admin.js`, `firebase-config.js`,
   `index.html`, `style.css`; os arquivos `sound.js`, `ui.js`, `firestore.rules` e
   `README.md` são novos).

2. **Ative o login por e-mail/senha**
   Firebase Console → *Authentication* → *Sign-in method* → ative **E-mail/senha**.

3. **Crie o Firestore** (se ainda não existir)
   Firebase Console → *Firestore Database* → criar banco (modo produção).

4. **Cole as regras de segurança**
   Firestore → aba *Regras* → cole o conteúdo de `firestore.rules` → *Publicar*.

5. **Crie o seu usuário administrador**
   Authentication → *Users* → *Add user* → cadastre o e-mail/senha que você mesmo
   vai usar para entrar em `admin.html` (esse login é só seu, não é o cadastro
   dos clientes).

6. **Diga ao código qual e-mail é o administrador** — edite em dois lugares:
   - `firebase-config.js` → array `ADMIN_EMAILS`
   - `firestore.rules` → dentro da função `isAdmin()`
   Troque `raulenrique@exemplo.com` pelo e-mail que você cadastrou no passo 5
   (nos dois arquivos, com o mesmo e-mail).

7. **Abra `admin.html` uma vez** e clique em **Salvar agenda**, **Salvar
   serviços** e **Salvar promoções** em cada aba — isso grava no Firestore os
   valores padrão (ou os que você já tiver ajustado), para o site do cliente
   passar a usá-los.

Pronto — `index.html` é a página que você divulga para os pacientes, e
`admin.html` é só sua.

## O que já vem configurado

- **WhatsApp**: mensagens de agendamento vão para `5583981370049`.
- **Avaliação no Google**: botões na página de login, no painel do cliente e no
  rodapé apontam para o seu link do Google Negócio.
- **Serviços padrão**: Avaliação e Ajuste Completo (R$150), Sessão Express de
  Manutenção (R$110) e Protocolo Integrado de Reabilitação (R$220) — ajuste
  nomes, preços e descrições a qualquer momento na aba **Serviços** do painel.
- **Horários padrão**: segunda a sábado, 08:00–17:00 (ajustável na aba
  **Agenda**).

## Como o fluxo funciona

1. Cliente cria conta (nome, altura, peso, idade, e-mail, senha).
2. No primeiro acesso, uma ficha obrigatória de 5 perguntas + observações é
   salva uma única vez (fica disponível para você baixar em PDF).
3. Cliente escolhe serviço → data → horário livre → revisa o resumo → confirma.
4. Ao confirmar, o agendamento é salvo (status "pendente") e abre o WhatsApp
   com uma mensagem pronta, avisando sobre o sinal de 50%.
5. No painel, você acompanha agendamentos, marca como confirmado/cancelado,
   gerencia agenda/serviços/promoções e baixa a ficha em PDF de qualquer
   cliente (sempre atualizada, pois é gerada na hora com os dados mais
   recentes do Firestore).

## Se quiser me pedir ajustes depois

Esse projeto ficou com uma identidade visual própria (vidro escuro + prata +
glint gelo, tipografia serifada na logo + Inter no restante, efeito 3D ao
passar o mouse). Qualquer ajuste de cor, textos, preços, horários ou regras
de negócio pode ser pedido depois — é só descrever o que mudar.
