# Site Raul Enrique Quiropraxia — guia de configuração

Este arquivo tem todos os passos para o site funcionar 100%. Leia uma vez até o fim antes de subir os arquivos.

## 1. Subir os arquivos no GitHub

Suba **todos** os arquivos desta pasta para a raiz do repositório `RaulEnrique`, substituindo os antigos (incluindo `logo.png`, `logo-icon.png`, `.nojekyll` se ainda não tiver). Espere o deploy do GitHub Pages terminar (aba **Actions**, ícone ✅) antes de testar.

## 2. Firebase Console — passo a passo

Acesse [console.firebase.google.com](https://console.firebase.google.com), abra o projeto **raulenrique-badec**.

### 2.1 Authentication
- **Authentication → Sign-in method** → ative **E-mail/senha**.
- **Authentication → Users → Add user** → crie seu login de administrador (o que você já usa: `RaulEnrique10@gmail.com` / sua senha).

### 2.2 Firestore Database
- **Firestore Database** → crie o banco, se ainda não existir (modo produção).
- Aba **Regras** → apague tudo e cole o conteúdo do arquivo `firestore.rules` → **Publicar**.

### 2.3 Storage (NOVO — necessário para a galeria de fotos/vídeos e os relatórios em PDF)
- Menu lateral → **Storage** → **Get started** (ative, se ainda não tiver ativado).
- Aba **Rules** → apague tudo e cole o conteúdo do arquivo `storage.rules` → **Publicar**.

### 2.4 Conferir o e-mail do admin em 2 lugares
Se algum dia trocar o e-mail de administrador, ele precisa ser alterado em **dois arquivos** (sempre juntos):
- `firebase-config.js` → array `ADMIN_EMAILS`
- `firestore.rules` **e** `storage.rules` → dentro de `isAdmin()`

## 3. Primeiro acesso ao painel — "ligar" os dados do site

Abra `admin.html`, entre com seu login de administrador, e clique **uma vez** em cada botão "Salvar" de cada seção (Agenda, Serviços, Descontos, Promoções, Sobre mim). Isso grava os valores padrão no Firestore. Sem isso, o site usa valores de exemplo só na memória (funciona, mas é melhor você revisar e salvar os seus próprios).

Pontos importantes dentro do painel:

- **Agenda & horários**: clique nos dias do calendário para abrir (verde) ou fechar (cinza) o agendamento. Isso é por **data específica**, não por dia da semana — você controla exatamente quais dias os clientes podem marcar. O campo "Tolerância de atraso" é opcional: se preencher, por exemplo, 40 minutos, a mensagem do WhatsApp do cliente mostra uma janela ("entre 8:00 e 8:40") em vez de um horário fixo.
- **Descontos**: até 3 faixas. Quando o cliente atinge aquele número de sessão (2ª, 3ª, etc.), o desconto aparece sozinho no resumo do cliente e na mensagem do WhatsApp.
- **Galeria & depoimentos**: suba fotos e vídeos de atendimentos com depoimentos — aparecem automaticamente na página de login e no painel do cliente.
- **Financeiro**: totais e um botão **"Gerar relatório da semana"** que cria um PDF com os agendamentos confirmados/finalizados dos últimos 7 dias e guarda na lista de relatórios (filtrável por mês).

## 4. Sobre 3 coisas que foram simplificadas (e por quê)

**a) "Zerar tudo sozinho todo domingo 23:59"**
O plano gratuito do Firebase não permite rodar código agendado automaticamente (isso existe, mas é um recurso pago — Cloud Functions com cron). Por isso, em vez de apagar os dados sozinho, o painel tem o botão **"Gerar relatório da semana"**: você clica quando quiser fechar a semana, ele soma tudo e gera um PDF guardado para sempre (não apaga os agendamentos — eles continuam no histórico de cada cliente). Se no futuro quiser automatizar de verdade, dá para fazer com Firebase em plano pago (Blaze) + Cloud Functions.

**b) "Impedir cópia do site"**
Qualquer site (o seu, o de um banco, o da Amazon) pode ter seu código-fonte visualizado por qualquer pessoa — isso é como a internet funciona, não tem como impedir 100%. O que realmente protege você e seus clientes é proteger os **dados**, não o código: as regras do Firestore e do Storage (`firestore.rules` / `storage.rules`) já garantem que **só você** (logado como admin) consegue ler nomes, e-mails, telefones e fichas dos clientes — mesmo alguém copiando o visual do site inteiro, não consegue acessar nenhum dado real sem seu login. Isso é a proteção que importa contra golpes em nome do seu negócio.

**c) Agente de IA no WhatsApp cobrando o sinal automaticamente**
Isso é possível, mas é um projeto separado (não é só editar um arquivo), porque precisa de 3 peças que esse site não tem hoje:
1. **WhatsApp Business API oficial** (via Meta diretamente ou um provedor pago como Twilio, 360dialog ou Gupshup) — o link `wa.me` que o site já usa abre uma conversa normal, mas não permite um robô responder sozinho.
2. Um **servidor rodando 24h** com a inteligência artificial conectada (ex: usando a API da Anthropic/Claude), lendo e respondendo as mensagens.
3. Um **gateway de pagamento com Pix** (Mercado Pago, PagSeguro, Stripe, etc.) para gerar a cobrança do sinal e confirmar automaticamente quando o cliente paga.
Se quiser, posso te ajudar a planejar essa "fase 2" separadamente — é um projeto de automação, não uma mudança no site atual.

## 5. Instalar o site como aplicativo (PWA)

Tanto a página do cliente quanto o painel admin podem ser "instalados":
- **Celular (Android/Chrome)**: abra o site → menu (⋮) → "Adicionar à tela inicial" ou "Instalar app".
- **iPhone (Safari)**: abra o site → ícone de compartilhar → "Adicionar à Tela de Início".
- **Computador (Chrome/Edge)**: ícone de instalação (⊕) que aparece na barra de endereço.

Funciona para `index.html` e para `admin.html` separadamente (cada um gera seu próprio ícone/atalho).

## 5.1 Novidades desta atualização

- **Anamnese com opções rápidas**: "onde dói" e "maior dificuldade" agora são botões de seleção (pode marcar mais de um), sem o cliente digitar nada — a ficha em PDF já sai com termos técnicos padronizados.
- **Cliente pode editar a anamnese depois**: botão "Editar minhas respostas" no painel do cliente, reabre o mesmo formulário preenchido.
- **Altura aceita qualquer formato**: "1,70", "1.70" ou "170" — o sistema converte sozinho para centímetros.
- **Horários por dia da semana**: na Agenda, escolha o dia (aba) e cadastre horários só daquele dia — segunda pode ter horários diferentes de sábado, por exemplo.
- **Cancelamento libera o horário**: ao cancelar ou excluir um agendamento futuro, o horário volta a ficar disponível na agenda automaticamente (não libera se o horário já passou).
- **Exclusão de cliente agora bloqueia o acesso de verdade**: o login para de funcionar na hora. Se quiser liberar o **mesmo e-mail** para um novo cadastro, é preciso também remover o usuário em **Firebase Console → Authentication → Users** (sem isso, ele só consegue se cadastrar de novo com outro e-mail — isso é uma limitação do Firebase, não dá pra apagar o login de outra pessoa só pelo site, por segurança).
- **Descontos**: agora aceitam também a 1ª sessão (desconto de primeira consulta), além de manutenção.
- **Serviços com sessão mínima**: cada serviço pode exigir um número mínimo de sessões já concluídas para aparecer liberado ao cliente (ex: só libera "Reabilitação" depois de 2 sessões).
- **Desconto visível no próprio serviço**: quando há desconto aplicável, aparece um selo verde direto no card do serviço.
- **Notificações**: nova seção no painel para escrever um aviso e enviar para todos os clientes — aparece como uma faixa no topo do painel deles.
- **Foto de perfil no "Sobre mim"**: envie uma foto redonda sua pelo painel.
- **Travas de zoom/arrasto**: o site agora fica fixo no celular (sem dar zoom sozinho nem arrastar a tela ao mexer no controle de intensidade da dor).

### Não quer ativar o Storage (plano Blaze) agora? Tem alternativa manual
O Firebase passou a exigir o plano **Blaze** (com cartão cadastrado, mas com cota gratuita generosa) para usar o Storage. Se você não quer fazer isso agora, dá pra continuar sem ele:

- **Galeria**: na aba "Galeria & depoimentos" do painel, agora tem um segundo bloco chamado **"Adicionar sem usar o Storage"**. O jeito de usar: suba a foto/vídeo direto no GitHub (igual você fez com a logo), dentro de uma pasta chamada `gallery-photos` — ao subir, digite o nome assim: `gallery-photos/foto1.jpg`. Depois, no painel, escolha o tipo (foto/vídeo), cole esse mesmo caminho (`gallery-photos/foto1.jpg`) e clique em "+ Adicionar à galeria". Pronto, aparece no site sem precisar do Storage.
- **Foto do "Sobre mim"**: mesma lógica — suba a foto na raiz do repositório (ex: `minha-foto.jpg`) e escreva esse nome no campo "Ou, sem usar o Storage..." antes de clicar em Salvar.
- Quando quiser automatizar o upload depois (direto pelo celular, sem precisar mexer no GitHub), é só ativar o Storage (Blaze) e usar o campo de "envio direto" de cada seção — os dois jeitos convivem, pode usar um ou outro a qualquer momento.

⚠️ Importante: o GitHub tem limite de ~25MB por arquivo no upload pelo site (vídeos muito grandes podem não subir — se acontecer, comprima o vídeo antes ou ative o Storage, que aceita até 60MB).

### Sobre o upload na Galeria não funcionar (quando usando o Storage)
Se o upload de foto/vídeo não está indo, confira estes 2 pontos no Firebase Console (é o mais comum):
1. **Storage está realmente ativado?** Menu lateral → Storage → se aparecer "Get started", ative.
2. **As regras do `storage.rules` foram publicadas?** Storage → aba Rules → cole o conteúdo do arquivo `storage.rules` deste pacote → Publicar.
Se os dois já estiverem certos e mesmo assim der erro, me mande a mensagem de erro exata que aparece (o toast vermelho) que eu te ajudo a identificar.

## 6. Arquivos deste pacote

| Arquivo | Função |
|---|---|
| `index.html` / `app.js` | Site do cliente (login, cadastro, anamnese, agendamento, histórico, galeria) |
| `admin.html` / `admin.js` | Painel administrativo completo |
| `style.css` | Visual (vidro 3D, paleta prata/azul-noturno) |
| `sound.js` | Efeitos sonoros |
| `ui.js` | Tilt 3D, toasts, modais, olho de mostrar/ocultar senha |
| `firebase-config.js` | Conexão com o Firebase (Auth + Firestore + Storage) |
| `firestore.rules` / `storage.rules` | Segurança dos dados (colar no Firebase Console) |
| `manifest.json` / `manifest-admin.json` / `sw.js` | Instalação como app (PWA) |
| `logo.png` / `logo-icon.png` | Sua logo, já tratada com fundo transparente |
