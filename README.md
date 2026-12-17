# Agendamento de Recebimento

Aplicação web para um Centro de Distribuição com **20 docas de recebimento**:

- **Página pública** (`/agendar`) — sem login, pensada para celular. Motoristas, transportadoras e fornecedores agendam a entrega em 3 etapas (dados → data/horário/doca → revisão e confirmação), recebem comprovante com protocolo e um **link privado** (`/c/<código>`) para consultar o agendamento.
- **Painel do CD** (`/painel`) — com login (perfis Administrador e Operador), pensado para desktop e utilizável no celular/tablet da doca: grade diária docas × horários, visão semanal, lista, filtros, indicadores, exportação CSV, andamento das entregas, histórico, bloqueios, feriados, configurações e usuários.
- **Confirmação do recebimento** com horário de chegada, início e fim do descarregamento e **nome do conferente obrigatório**, e **ocorrências** (tipo de divergência + descrição + fotos da câmera ou da galeria).
- **E-mails automáticos** de novo agendamento, cancelamento e confirmação do recebimento para uma lista de destinatários editável.
- **Desempenho**: dashboards de pontualidade, tempos, não comparecimento, ocorrências por tipo/dia/fornecedor e base de ocorrências exportável.

Tecnologia: Node.js 18+ · Express · SQLite (arquivo único, persistente) · HTML/CSS/JS sem etapa de build.

---

## 1. Executar localmente

```bash
npm install
npm run criar-admin -- --usuario admin --nome "Seu Nome" --senha "UmaSenhaForte123"
npm start
```

- Página pública: http://localhost:3000/agendar
- Painel do CD: http://localhost:3000/painel

O banco fica em `data/agendamento.db` (criado automaticamente, com as docas 01 a 20 já cadastradas). Para usar outro caminho: `DB_PATH=/caminho/agendamento.db npm start`.

### Dados de demonstração (opcional)
```bash
npm run demo
```
Cria **dados fictícios** (empresas “(fictícia)”/“Demo”) para os próximos 7 dias, um histórico fictício de 30 dias para os dashboards, registros de discrepância fictícios e dois logins de teste: `admin / admin12345` e `operador / operador123`. **Não rode em produção** — ou apague `data/agendamento.db` antes de publicar.

### Testes automatizados
```bash
npm test
```
Sobe dois servidores reais apontando para o mesmo banco temporário e testa: fluxo completo (agendar → comprovante → consulta → localizar no painel → chegada/início/fim), 20 tentativas simultâneas na mesma vaga vindas de dois processos, a trava do banco, reagendamento (com falha preservando o horário original), troca de doca, cancelamento, bloqueios pontuais/recorrentes/manutenção com agendamentos afetados, feriado, doca desativada, antecedência, limite de dias, permissões, mudança da duração das janelas, e-mails (lista de destinatários por evento, fotos em anexo, fila e reenvio, sem duplicidade entre servidores), confirmação com nome obrigatório, ocorrências com fotos e registro de discrepância.

---

## 2. Criar o primeiro administrador

Escolha uma das formas:

1. **Pelo terminal** (recomendado):
   `npm run criar-admin -- --usuario admin --nome "Maria Souza" --senha "SenhaForte123"`
   (sem `--senha`, a senha é pedida de forma oculta). Rodar de novo com o mesmo usuário redefine a senha.
2. **Por variáveis de ambiente** (hospedagens sem terminal): defina `ADMIN_USER`, `ADMIN_PASSWORD` e, opcionalmente, `ADMIN_NAME`. Na primeira inicialização, se ainda não houver administrador, ele é criado. Depois, remova `ADMIN_PASSWORD` das variáveis.

Os demais usuários (administradores e operadores) são criados pelo painel, na aba **Usuários**.

---

## 3. Configurar o horário de operação (primeiro acesso)

Entre no painel como administrador → **Configurações**:

1. **Geral**: nome do CD, **fuso horário** do CD (as datas são exibidas no padrão dd/mm/aaaa) e o **endereço público** do sistema (ex.: `https://agenda.seucd.com.br`) — é ele que vai no link e no QR Code.
2. **Dias e horários de operação**: uma linha por dia da semana, no formato `07:00-17:00` ou várias faixas `06:00-12:00, 13:00-22:00`. Vazio = o CD não opera nesse dia.
3. **Regras de agendamento**: duração da janela (minutos, múltiplo de 5), antecedência mínima (horas), limite de dias futuros e intervalos sem recebimento (ex.: `12:00-13:00`).
4. Em **Docas e bloqueios**: renomeie, ative/desative docas, dê a uma doca um **calendário próprio**, cadastre **feriados** e **bloqueios** (pontual, recorrente por dia da semana, ou manutenção; dia inteiro ou faixa de horário; uma doca ou todas).
5. Clique em **Link público / QR Code** (barra superior) para copiar o link e baixar o QR Code para imprimir na portaria.

Padrões de fábrica: seg–sex 07:00–17:00, sáb 07:00–12:00, domingo fechado, intervalo 12:00–13:00, janelas de 60 min, antecedência de 2 h, até 30 dias à frente, fuso America/Sao_Paulo.

---

## 4. Confirmação do recebimento e ocorrências

No painel, abra a entrega e use **✓ Confirmar recebimento** (funciona no computador, tablet ou celular da doca):

1. Informe **chegada ao CD**, **início do descarregamento** e **fim do descarregamento** (botão “Agora” em cada um). Se a chegada ou o início já tiverem sido registrados pelos botões de andamento, eles vêm preenchidos. Os horários são do fuso do CD; o sistema exige a ordem chegada ≤ início ≤ fim e não aceita horário no futuro.
2. **Seu nome (conferente responsável)** — obrigatório. A confirmação não é salva sem ele; o campo nunca vem preenchido, para que cada conferente se identifique.
3. **Houve ocorrência?** — ao marcar “Sim”, aparece o formulário de ocorrência: **barra de tipos de divergência** (ex.: Qualidade não conforme, Discrepância de quantidade), **campo para detalhar o problema** e **fotos** (“Tirar foto” abre a câmera do celular; “Adicionar da galeria” permite escolher várias). É possível incluir mais de uma ocorrência. As fotos são reduzidas no próprio aparelho (máx. 1600 px) antes do envio — até 10 por ocorrência.

Depois de confirmado, ainda é possível **registrar ocorrência** encontrada na conferência (também exige o nome de quem registra), **marcar ocorrências como tratadas** (com a tratativa) e **corrigir** os horários/conferente (exige motivo; fica no histórico). “Concluído” só é alcançado pela confirmação.

As ocorrências ficam no banco de dados (tabelas `occurrences` e `occurrence_photos`) e alimentam a aba **Desempenho**.

## 5. Registro de discrepância

Aba **Registro de discrepância** (operadores e administradores), botão **+ Registrar discrepância**:

| Campo | Situação |
|---|---|
| Agendamento (protocolo) | Opcional — o botão **Buscar** preenche fornecedor, NF e volume a partir do agendamento e vincula o registro ao histórico da entrega |
| Fornecedor | **Obrigatório** |
| NF (número) | **Obrigatório** |
| Pedido | **Obrigatório** |
| Volume (quantidade + unidade) | **Obrigatório** |
| Valor total da NF (R$, aceita `12.345,67`) | **Obrigatório** |
| **Itens com discrepância** — uma linha por item: item recebido, item em NF, quantidade recebida, quantidade em NF | **Obrigatório ao menos 1 item**; todos os campos da linha são obrigatórios |
| Observações | Opcional |
| Nome do colaborador | **Obrigatório** |

O tipo de cada linha é calculado automaticamente: **Falta** (recebido < NF), **Sobra** (recebido > NF) e **Item divergente** (item recebido diferente do item da NF) — uma linha pode ter mais de um tipo. Linhas sem divergência (mesmo item e mesma quantidade) são recusadas.

A tela mostra indicadores (registros, em aberto, valor total das NFs, itens com falta/sobra/troca, fornecedores com mais registros), filtros por período, fornecedor, NF, pedido, item e situação, **exportação CSV** (uma linha por item) e a atualização de cada registro. Os dados ficam nas tabelas `discrepancy_reports` e `discrepancy_items`. (mais `discrepancy_history` para o histórico).

**Atualizar um registro** — clique na linha para abrir o registro:
- **Atualizar situação**: Aberta → **Em tratativa** → **Tratada**, com **responsável** pela tratativa. Marcar como Tratada exige descrever a tratativa; reabrir um registro tratado exige o motivo.
- **Adicionar atualização**: anotações de acompanhamento (ex.: “fornecedor contatado, aguardando NF de devolução”).
- **Editar registro** (permissão “Editar dados”): altera qualquer campo e os itens (incluir, corrigir, remover linhas). Exige o **motivo da alteração**.
- Toda atualização pede o nome de quem a fez (vem preenchido com o usuário logado e pode ser trocado) e entra no **Histórico de atualizações** do registro, com data, hora, usuário e o que mudou (de → para).
- A lista mostra o responsável, a situação e a última atualização, com filtro por responsável e situação; o CSV traz essas colunas também.

## 6. Desempenho (dashboards)

Aba **Desempenho**, com filtro de período, doca e fornecedor/transportadora:
- Indicadores: recebimentos concluídos, **pontualidade na chegada** (tolerância configurável), atraso médio dos atrasados, espera até descarregar, tempo de descarga, permanência no CD, não comparecimento, cancelamentos, **% de entregas com ocorrência** e ocorrências em aberto, volume recebido.
- Gráficos: ocorrências por tipo de divergência, recebimentos e ocorrências por dia, tempo médio de descarga por doca.
- Tabela de **desempenho por fornecedor/transportadora** (entregas, pontualidade, não comparecimento, ocorrências, descarga média).
- **Base de ocorrências** com fotos, filtro por tipo e situação, e **exportação CSV**. O CSV de agendamentos também traz o conferente e a quantidade de ocorrências.

## 7. E-mails automáticos

Aba **Notificações** (administrador):
- **Destinatários**: inclua, altere, desative ou exclua pessoas. Para cada uma, marque quais avisos recebe: **novo agendamento**, **cancelamento** e **confirmação do recebimento**.
- **Servidor de e-mail (SMTP)**: servidor, porta, usuário, senha e remetente do seu provedor (Microsoft 365: `smtp.office365.com`, porta 587; Google Workspace: `smtp.gmail.com`, porta 587 com senha de app; ou SendGrid, Amazon SES etc.). Botão **Enviar teste** para validar.
- **Últimos e-mails**: situação de cada envio (enviado, na fila, falhou) e botão **Reenviar**.

O e-mail de confirmação traz horários, tempos, conferente e as ocorrências, com as **fotos em anexo**. Os e-mails entram numa fila e são enviados em segundo plano: se o servidor de e-mail estiver fora, o agendamento/confirmação acontece normalmente e o envio é repetido automaticamente (até 6 tentativas). Correções de uma confirmação não geram novo e-mail. Para o botão “Abrir no painel” aparecer no e-mail, preencha o endereço público em Configurações.

Em vez da tela, o SMTP pode vir de variáveis de ambiente (têm prioridade): `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` (`true` para 465), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Prefira as variáveis em produção para não guardar a senha no banco.

## 8. Campos do formulário

| Campo | Situação |
|---|---|
| Nome completo do motorista (nome e sobrenome) | **Obrigatório** |
| Telefone/WhatsApp (DDD + número) | **Obrigatório** |
| Transportadora **ou** fornecedor | **Obrigatório ao menos um**; ambos podem ser informados |
| Placa do veículo (padrão antigo ou Mercosul) | **Obrigatório** |
| Nota(s) fiscal(is) — uma ou mais, separadas por vírgula | **Obrigatório** |
| Quantidade e unidade de volume | **Obrigatório** |
| CNPJ (com validação dos dígitos) | Configurável: obrigatório / opcional (padrão) / oculto |
| E-mail de contato | Configurável: obrigatório / opcional (padrão) / oculto |
| Placa da carreta | Configurável: obrigatório / opcional (padrão) / oculto |
| Observações | Configurável: obrigatório / opcional (padrão) / oculto |

As **unidades de volume** (padrão: Paletes, Caixas, Volumes) também são configuráveis.

## 9. O que o administrador pode mudar

- Nome do CD, fuso horário e endereço público (link/QR Code).
- Dias de operação, horários de funcionamento (por dia da semana), intervalos e duração das janelas.
- Antecedência mínima e limite de dias futuros para agendamento.
- Docas: nome, ativa/inativa e calendário próprio.
- Feriados e bloqueios (pontuais, recorrentes, manutenção).
- Campos opcionais do formulário e unidades de volume.
- **Tipos de divergência** das ocorrências e **tolerância de atraso** usada na pontualidade.
- **Destinatários dos e-mails** (e quais avisos cada um recebe) e o servidor de e-mail.
- Usuários: criar, mudar perfil, desativar, redefinir senha.
- **Permissões do perfil Operador**: criar agendamento manual, editar dados, reagendar, trocar doca, cancelar, criar/remover bloqueios e exportar CSV. O operador sempre pode ver a agenda e registrar chegada, início e fim do recebimento.

---

## 10. Regras de disponibilidade e garantia contra conflitos

- A página pública mostra **apenas** janelas futuras, dentro do horário de funcionamento, respeitando antecedência mínima e limite de dias, sem feriado, sem bloqueio, em docas ativas e sem reserva ativa — exibindo só horários e números de docas, nunca dados de outras entregas.
- Na confirmação, o servidor **valida tudo de novo** dentro de uma transação.
- **Garantia no banco**: cada reserva ativa ocupa “unidades” de 5 minutos da doca na tabela `booking_units`, cuja chave primária é `(doca, data, unidade)`. Duas reservas que se sobreponham na mesma doca são **impossíveis no próprio banco**, mesmo com vários processos/servidores gravando ao mesmo tempo e mesmo que a duração das janelas mude depois. Quem perde a disputa recebe “Esta vaga acabou de ser preenchida”.
- Se a vaga for ocupada enquanto o motorista revisa, a página **mantém os dados digitados**, atualiza a disponibilidade e pede outra vaga (a revisão também é revalidada a cada 20 s).
- **Reagendar / trocar doca**: libera a vaga antiga, valida e ocupa a nova numa **única transação**. Se falhar, nada muda — o horário original é preservado. Motivo obrigatório.
- **Cancelar** (motivo obrigatório) e **Não compareceu** liberam a janela; ela volta à oferta se ainda estiver dentro das regras.
- **Novo bloqueio, feriado ou desativação de doca** que atinja entregas marcadas: o painel lista os agendamentos afetados **antes** de aplicar; a equipe pode tratá-los (reagendar, trocar doca, cancelar) e verificar de novo, ou aplicar mantendo-os (ficam marcados com ⚠ na grade).
- Histórico de alterações com usuário, data, hora e motivo: criação, edição, reagendamento, troca de doca, cancelamento, andamento e bloqueios.
- Status: Agendado → Chegou ao CD → Em recebimento → Concluído (Concluído só pela confirmação do recebimento; correções exigem motivo), além de Cancelado e Não compareceu. Os horários de chegada, início e fim calculam atraso na chegada, espera até a descarga e tempo de recebimento (aparecem no detalhe, nos indicadores e no CSV).

---

## 11. Publicar

O app é um único processo Node com um arquivo SQLite. O essencial em qualquer hospedagem é **disco persistente** para a pasta `data/` e **HTTPS**.

### Opção A — Docker (VPS ou servidor próprio)
```bash
docker build -t agendamento-recebimento .
docker run -d --name agendamento -p 3000:3000 \
  -v agendamento_dados:/app/data \
  -e ADMIN_USER=admin -e ADMIN_PASSWORD='SenhaForte123' \
  --restart unless-stopped agendamento-recebimento
```
Coloque um proxy com HTTPS na frente (Caddy, Nginx, Traefik). Exemplo com Caddy (`Caddyfile`):
```
agenda.seucd.com.br {
  reverse_proxy localhost:3000
}
```

### Opção B — Render, Railway, Fly.io ou similar
1. Suba este projeto para um repositório Git.
2. Crie um serviço web Node (ou Docker, usando o `Dockerfile`). Comando de build: `npm install`; comando de start: `npm start`.
3. **Adicione um disco/volume persistente** montado em `/app/data` (ou defina `DB_PATH` apontando para o volume). Sem isso, os dados somem a cada deploy.
4. Variáveis: `ADMIN_USER`, `ADMIN_PASSWORD` (só no primeiro deploy) e, se quiser, `PORT`.
5. Depois do primeiro acesso, informe o endereço público em **Configurações → Geral**.

### Opção C — Servidor Linux sem Docker
```bash
npm ci --omit=dev
npm run criar-admin -- --usuario admin --nome "Admin" 
npx pm2 start src/server.js --name agendamento && npx pm2 save
```

### Backup
Copie o arquivo `data/agendamento.db` (com o app parado) ou use `sqlite3 data/agendamento.db ".backup backup.db"` com o app rodando.

### Variáveis de ambiente
| Variável | Padrão | Uso |
|---|---|---|
| `PORT` | 3000 | Porta HTTP |
| `DB_PATH` | `data/agendamento.db` | Caminho do banco |
| `ADMIN_USER`, `ADMIN_PASSWORD`, `ADMIN_NAME` | — | Cria o 1º administrador se não existir nenhum |
| `PUBLIC_RATE_LIMIT` | 30 | Agendamentos públicos por hora por IP |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | — | Servidor de e-mail (substitui o configurado na tela) |

---

## 12. Visual

Interface clara com cartões arredondados, menu com ícones, avatar do usuário, blocos da agenda em tons pastel com faixa colorida por status (sempre com o rótulo escrito), linha vermelha do horário atual, botão flutuante “+” para novo agendamento, zoom da grade (+/−) e filtros recolhidos no botão de funil. A fonte Plus Jakarta Sans (licença OFL) é servida pelo próprio app em `public/fonts`, sem depender de serviços externos.

## 13. Estrutura
```
src/db.js            esquema SQLite, trava de sobreposição, configurações padrão, docas 01–20
src/time.js          datas no fuso do CD
src/availability.js  janelas, bloqueios, feriados, antecedência, grade e ocupação
src/bookings.js      criar, editar, reagendar/trocar doca, cancelar, andamento, filtros, indicadores, CSV
src/occurrences.js   confirmação do recebimento, ocorrências/fotos e indicadores de desempenho
src/discrepancies.js registro de discrepância (NF + itens divergentes)
src/mailer.js        e-mails automáticos (fila com reenvio)
src/server.js        API pública, login/sessões, API do painel, link e QR Code
public/              página pública, consulta privada e painel
scripts/             criar-admin e dados de demonstração
test/                testes de ponta a ponta
```
