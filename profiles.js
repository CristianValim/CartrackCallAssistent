/* Cartrack Assistente de Chamada — perfis de lead, guiões e classificação da origem.
   Os guiões aqui são os de origem; podes alterá-los na página de Opções da extensão. */
(() => {
  const CA = (window.CA = window.CA || {});

  // Extensão ainda ligada ao Chrome? (depois de atualizar, o código antigo que ficou na página perde a ligação)
  CA.alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  // Atualizaste a extensão sem recarregar a página: o que o código antigo desenhou já não responde
  // aos cliques. Tira-se tudo e as marcas "já tratado", para a versão nova desenhar de novo.
  if (typeof document !== 'undefined' && location.hostname === 'crm-pt.karooooo.com' && document.querySelector('.ca-ui, [data-ca-call-log], [data-ca-wpp], [data-ca-contact-name]')) {
    document.querySelectorAll('.ca-ui').forEach(e => e.remove());
    for (const attr of ['data-ca-call-log', 'data-ca-wpp', 'data-ca-contact-name', 'data-ca-count', 'data-ca-nav-tag']) {
      document.querySelectorAll('[' + attr + ']').forEach(e => e.removeAttribute(attr));
    }
  }

  CA.norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

  // Lista exatamente como aparece no CRM (sem acentos).
  CA.DISTRITOS = ['Acores', 'Aveiro', 'Beja', 'Braga', 'Braganca', 'Castelo Branco', 'Coimbra', 'Evora', 'Faro',
    'Guarda', 'Leiria', 'Lisboa', 'Madeira', 'Portalegre', 'Porto', 'Santarem', 'Setubal',
    'Viana do Castelo', 'Vila Real', 'Viseu'];

  CA.VEICULOS = ['Mota', 'Carro', 'Carrinha', 'Pesado', 'Máquina', 'Barco', 'Outro'];
  CA.PREOCUPACOES = ['Roubo / furto', 'Saber onde está', 'Controlo de custos', 'Combustível', 'Gestão de motoristas',
    'Segurança da família', 'Exigência do seguro', 'Outro'];
  CA.SOLUCAO_ATUAL = ['Nada', 'Só alarme', 'GPS de outra empresa'];
  CA.INTERESSE = ['Quente', 'Morno', 'Frio'];
  CA.PROXIMO = ['Enviar proposta', 'Ligar de novo', 'Marcar reunião', 'Aguarda decisão', 'Sem interesse'];

  CA.DEFAULT_PROFILES = {
    moto: {
      nome: 'Mota — particular',
      veiculo: 'Mota',
      abertura: 'Olá {nome}, fala o {comercial} da Cartrack. Deixou-nos o contacto porque esteve a ver um GPS para a sua mota — tem um minutinho?',
      perguntas: [
        'Que mota tem? (marca, modelo, cilindrada)',
        'Onde fica a mota à noite — garagem fechada ou rua?',
        'O que o preocupa mais: roubo, saber onde está, ou outra coisa?',
        'Já tem algum alarme ou GPS instalado?',
        'Usa a mota todos os dias ou mais ao fim de semana?'
      ],
      argumentos: [
        'Vê onde está a mota em tempo real na app do telemóvel',
        'Recebe um alerta se a mota se mexer sem ser você',
        'Em caso de roubo, ajudamos a localizar e recuperar a mota',
        'Instalação feita por técnico e de forma discreta',
        'Histórico de percursos sempre disponível'
      ],
      objecoes: [
        'É caro => Compare com o valor da mota e com a franquia do seguro. Por pouco por mês evita perder a mota toda.',
        'Já tenho alarme => O alarme avisa quem está perto. O GPS diz-lhe onde está a mota depois de ela ser levada — são complementares.',
        'Vou pensar => Claro. Para não ficar esquecido, ligo-lhe na [dia] às [hora]? Entretanto envio a proposta por WhatsApp.',
        'Envie por email => Envio já. Só duas perguntas para mandar a proposta certa: que mota é e onde fica à noite?'
      ],
      fecho: 'Posso enviar-lhe já a proposta por WhatsApp ou email, e se fizer sentido marcamos a instalação?'
    },
    ligeiro: {
      nome: 'Carro — particular',
      veiculo: 'Carro',
      abertura: 'Olá {nome}, fala o {comercial} da Cartrack. Pediu informação sobre localização GPS para o seu carro — tem um minutinho?',
      perguntas: [
        'Que carro tem? (marca, modelo, ano)',
        'Onde costuma ficar estacionado?',
        'O que procura sobretudo: proteção contra roubo, saber onde está o carro, ou controlo de quem o usa?',
        'Já tem algum sistema instalado?',
        'O carro é usado por mais alguém da família?'
      ],
      argumentos: [
        'Localização em tempo real na app',
        'Alertas de movimento e de ignição',
        'Apoio na recuperação em caso de roubo',
        'Histórico de viagens — útil se o carro é partilhado',
        'Instalação por técnico'
      ],
      objecoes: [
        'É caro => Compare com o valor do carro e com a franquia do seguro em caso de roubo.',
        'O seguro já cobre => O seguro paga depois; o GPS ajuda a recuperar o carro e evita o transtorno de ficar sem ele.',
        'Vou pensar => Combinamos eu ligar-lhe na [dia]? Envio já a proposta para ver com calma.',
        'Envie por email => Envio já. Diga-me só o modelo e onde fica estacionado para mandar o valor certo.'
      ],
      fecho: 'Envio-lhe a proposta agora por WhatsApp ou email e falamos na [dia] para tirar dúvidas?'
    },
    frota: {
      nome: 'Frota — empresa',
      veiculo: 'Carrinha',
      abertura: 'Olá {nome}, fala o {comercial} da Cartrack. Deixou o contacto a pedir informação sobre gestão de frota — falo consigo sobre as viaturas da empresa?',
      perguntas: [
        'Qual é a atividade da empresa?',
        'Quantas viaturas têm, e de que tipo? (ligeiros, comerciais, pesados)',
        'Como controlam hoje os percursos e as horas dos motoristas?',
        'O que mais vos custa hoje: combustível, horas extra, uso pessoal das viaturas, roubos?',
        'Já trabalham com alguma empresa de GPS? Quando acaba o contrato?',
        'Quem decide este tipo de investimento?'
      ],
      argumentos: [
        'Vê toda a frota num mapa em tempo real',
        'Relatórios de percursos, paragens e horas de trabalho',
        'Ajuda a controlar combustível e uso fora de horas',
        'Alertas configuráveis (velocidade, zonas, horários)',
        'Proteção e apoio na recuperação em caso de roubo'
      ],
      objecoes: [
        'Já temos outro fornecedor => Quando acaba o contrato? Preparo-lhe uma comparação para essa altura.',
        'Os motoristas não vão gostar => O foco é a gestão e a segurança; muitas empresas usam também para proteger o motorista.',
        'Agora não é altura => Percebo. Em que mês faz sentido voltarmos a falar?',
        'É caro => Vamos fazer as contas ao combustível e às horas: normalmente a poupança paga o serviço.'
      ],
      fecho: 'Faz sentido marcarmos uma reunião curta para mostrar a plataforma com as vossas viaturas, ou envio já uma proposta?'
    },
    pesados: {
      nome: 'Pesados / transporte',
      veiculo: 'Pesado',
      abertura: 'Olá {nome}, fala o {comercial} da Cartrack. Pediu informação sobre GPS para pesados — tem um minuto?',
      perguntas: [
        'Quantos pesados têm? Fazem nacional ou internacional?',
        'Que tipo de carga transportam?',
        'Como controlam hoje percursos, paragens e tempos de condução?',
        'Já têm GPS? Com quem, e quando acaba o contrato?',
        'O que gostavam de melhorar: combustível, segurança da carga, planeamento?'
      ],
      argumentos: [
        'Localização e histórico de toda a frota',
        'Controlo de paragens, ralenti e consumos',
        'Alertas de zonas e horários',
        'Segurança da viatura e da carga'
      ],
      objecoes: [
        'Já temos GPS => Quando termina o contrato? Faço uma comparação para essa data.',
        'É caro => Vamos ver quanto gastam em ralenti e combustível por mês — é aí que está a poupança.',
        'Vou pensar => Marcamos já uma data para voltar a falar?'
      ],
      fecho: 'Posso preparar uma proposta para os vossos pesados e marcamos uma conversa para a apresentar?'
    },
    maquinas: {
      nome: 'Máquinas / equipamentos',
      veiculo: 'Máquina',
      abertura: 'Olá {nome}, fala o {comercial} da Cartrack. Pediu informação sobre localização para máquinas — tem um minuto?',
      perguntas: [
        'Que máquinas têm e quantas?',
        'Ficam em obra durante a noite?',
        'Já tiveram roubos ou uso indevido?',
        'Controlam as horas de trabalho de cada máquina?',
        'Têm algum sistema instalado hoje?'
      ],
      argumentos: [
        'Saber onde está cada máquina, mesmo em obra',
        'Alertas de movimento fora de horas',
        'Registo das horas de trabalho',
        'Apoio na recuperação em caso de roubo'
      ],
      objecoes: [
        'As máquinas estão sempre na obra => É precisamente aí, à noite e ao fim de semana, que acontecem os roubos.',
        'É caro => Compare com o valor de uma máquina e o tempo parada sem ela.'
      ],
      fecho: 'Envio-lhe uma proposta para as vossas máquinas e falamos esta semana?'
    },
    generico: {
      nome: 'Genérico',
      veiculo: '',
      abertura: 'Olá {nome}, fala o {comercial} da Cartrack. Deixou-nos o contacto a pedir informação — tem um minutinho?',
      perguntas: [
        'É para uso particular ou para empresa?',
        'Que veículo(s) quer proteger ou controlar? Quantos?',
        'O que o levou a procurar: roubo, saber onde está, controlo de custos?',
        'Já tem algum sistema instalado?'
      ],
      argumentos: [
        'Localização em tempo real na app',
        'Alertas de movimento',
        'Apoio na recuperação em caso de roubo',
        'Instalação por técnico'
      ],
      objecoes: [
        'É caro => Compare com o valor do veículo e com o custo de ficar sem ele.',
        'Vou pensar => Combinamos uma data para eu voltar a ligar? Entretanto envio a proposta.'
      ],
      fecho: 'Posso enviar-lhe a proposta por WhatsApp ou email?'
    }
  };

  /* ---------- PROSPEÇÃO (bases de dados / Prospecting Engine) ----------
     Perguntas no formato "Etiqueta :: pergunta". A etiqueta e a resposta entram no texto de validação. */
  const ABRE = 'Bom dia, falo da {empresa}? O meu nome é {comercial}, da Cartrack. Quem é a pessoa responsável pelas viaturas da empresa?';
  const PROSPECT = {
    p_taxis: {
      alvo: 'algumas empresas de táxi{zona}', objetivo: 'como fazem atualmente o controlo dos turnos, dos quilómetros e da segurança dos táxis e dos motoristas', responsavel: 'gestão dos táxis', realidade: 'a realidade dos vossos táxis',
      nome: 'Prospeção — Táxis', veiculo: 'Carro', re: /taxi/,
      dica: 'Táxis: o dono quer saber km e horas de cada motorista por turno e proteger o carro e o motorista.',
      abertura: ABRE + ' … Trabalhamos com empresas de táxi na localização e controlo dos carros e dos turnos. Posso fazer-lhe três perguntas rápidas?',
      perguntas: [
        'Motoristas :: Os táxis são conduzidos por motoristas contratados, por turnos, ou pelo próprio dono?',
        'Controlo de turnos :: Como controlam hoje os km e as horas de cada motorista?',
        'Central :: Trabalham com alguma central ou plataforma (rádio táxi, apps)?',
        'Praça / zona :: Em que praça ou concelho trabalham?',
        'Segurança :: Já tiveram algum assalto, roubo ou problema com um motorista?'
      ],
      argumentos: [
        'Vê onde está cada táxi em tempo real',
        'Km e horas por motorista e por turno — acertos de contas sem discussão',
        'Ajuda na segurança do motorista e na recuperação do carro em caso de roubo',
        'Histórico de viagens para resolver reclamações de clientes',
        'Saber se o carro anda fora de serviço'
      ],
      objecoes: [
        'Já temos a central / app => A central dá-lhe serviços; não lhe diz os km reais de cada motorista nem protege o carro. São coisas diferentes.',
        'Os meus motoristas são de confiança => Ótimo — com o histórico, a confiança fica provada e os acertos ficam mais fáceis.',
        'Só tenho um ou dois táxis => É precisamente quem mais sente um carro parado ou roubado.',
        'Envie por email => Envio já. Diga-me só quantos táxis tem e se trabalham por turnos, para mandar a proposta certa.'
      ],
      fecho: 'Faz sentido enviar-lhe uma proposta para os seus táxis e falarmos na [dia]?'
    },
    p_tvde: {
      alvo: 'alguns operadores TVDE{zona}', objetivo: 'como fazem atualmente a gestão das viaturas e dos motoristas', responsavel: 'gestão da frota', realidade: 'a realidade da vossa frota TVDE',
      nome: 'Prospeção — TVDE', veiculo: 'Carro', re: /tvde|uber|bolt/,
      dica: 'Operador TVDE: frota de ligeiros com vários motoristas — o tema é controlo de uso, km e proteção do carro.',
      abertura: ABRE + ' … Trabalhamos com operadores TVDE no controlo das viaturas e dos motoristas. Tem um minuto?',
      perguntas: [
        'Motoristas :: Quantos motoristas trabalham com as vossas viaturas?',
        'Uso fora das apps :: Sabem se os carros são usados fora do horário ou das plataformas?',
        'Km e manutenção :: Como controlam os km e as revisões de cada carro?',
        'Combustível / energia :: Os carros são elétricos, híbridos ou a combustão?'
      ],
      argumentos: [
        'Vê cada carro e o motorista ao volante em tempo real',
        'Deteta uso fora de horas ou fora das plataformas',
        'Km reais por carro para manutenção e acertos com o motorista',
        'Recuperação em caso de roubo ou de não devolução'
      ],
      objecoes: [
        'As apps já mostram as viagens => Mostram as viagens das apps; não mostram o que o carro faz no resto do tempo.',
        'É caro => Um carro parado ou desaparecido custa mais num mês do que o serviço num ano.',
        'Vou pensar => Combinamos eu ligar na [dia]? Envio a proposta entretanto.'
      ],
      fecho: 'Preparo-lhe uma proposta para a frota TVDE e falamos esta semana?'
    },
    p_mercadorias: {
      alvo: 'algumas empresas de transporte de mercadorias{zona}', objetivo: 'como fazem atualmente o controlo de consumos, tempos de condução e segurança das viaturas e da carga', responsavel: 'gestão da frota', realidade: 'a realidade da vossa frota',
      nome: 'Prospeção — Transporte de mercadorias', veiculo: 'Pesado', re: /mercador|logistic|camia|frete|carga|transportador/,
      dica: 'Transportes: fala de combustível, ralenti, tempos de condução e de dar ao cliente a hora de chegada.',
      abertura: ABRE + ' … Trabalhamos com transportadoras no controlo de consumos, tempos e segurança da carga. Posso fazer-lhe três perguntas?',
      perguntas: [
        'Tipo de viaturas :: Que viaturas têm: pesados, ligeiros de mercadorias, ou ambos?',
        'Âmbito :: Fazem nacional, ibérico ou internacional?',
        'Tipo de carga :: Que tipo de carga transportam?',
        'Combustível :: Controlam o consumo e o tempo em ralenti de cada camião?',
        'Clientes :: Os vossos clientes pedem hora de chegada ou prova de entrega?'
      ],
      argumentos: [
        'Toda a frota num mapa, com histórico de percursos e paragens',
        'Controlo de ralenti, velocidade e consumos',
        'Dar ao cliente a hora de chegada real',
        'Segurança da viatura e da carga'
      ],
      objecoes: [
        'Já temos GPS / tacógrafo => O tacógrafo é obrigatório e serve a lei; o GPS serve a gestão. Quando acaba o contrato atual?',
        'É caro => Vamos ver quanto gastam em ralenti e desvios por mês — a poupança costuma pagar o serviço.',
        'Agora não => Em que mês faz sentido voltarmos a falar?'
      ],
      fecho: 'Marcamos uma conversa curta para lhe mostrar com as vossas viaturas, ou envio já uma proposta?'
    },
    p_passageiros: {
      alvo: 'algumas empresas de transporte de passageiros{zona}', objetivo: 'como fazem atualmente o controlo de horários, condução e consumos', responsavel: 'gestão da frota', realidade: 'a realidade da vossa frota',
      nome: 'Prospeção — Transporte de passageiros', veiculo: 'Pesado', re: /passageir|autocarro|expresso|turism|shuttle|transfer/,
      dica: 'Passageiros: horários cumpridos, condução segura e consumo.',
      abertura: ABRE + ' … Trabalhamos com empresas de transporte de passageiros no controlo de horários e condução. Tem um minuto?',
      perguntas: [
        'Tipo de serviço :: Fazem carreiras, turismo, transfers ou alugueres?',
        'Viaturas :: Que viaturas têm: autocarros, mini-autocarros, carrinhas?',
        'Horários :: Como controlam se os horários são cumpridos?',
        'Condução :: Têm alguma forma de acompanhar a condução (velocidade, travagens)?'
      ],
      argumentos: ['Localização de toda a frota em tempo real', 'Controlo de horários e paragens', 'Alertas de velocidade e condução', 'Controlo de consumos'],
      objecoes: [
        'Já temos GPS => Com quem, e quando acaba o contrato? Preparo uma comparação para essa altura.',
        'É caro => Vamos às contas do combustível e das horas extra.'
      ],
      fecho: 'Envio-lhe uma proposta e marcamos uma demonstração?'
    },
    p_escolas: {
      alvo: 'algumas escolas de condução{zona}', objetivo: 'como fazem atualmente o controlo das viaturas de instrução, das aulas e dos quilómetros', responsavel: 'gestão das viaturas da escola', realidade: 'a realidade das vossas viaturas de instrução',
      nome: 'Prospeção — Escolas de condução', veiculo: 'Carro', re: /escolas? de cond|conducao|instrucao/,
      dica: 'Escola de condução: controlo das aulas, km por instrutor e uso fora de horas.',
      abertura: ABRE + ' … Trabalhamos com escolas de condução no controlo das viaturas de instrução. Posso fazer-lhe duas ou três perguntas?',
      perguntas: [
        'Viaturas de instrução :: Que viaturas usam nas aulas: carros, motas, pesados?',
        'Instrutores :: Quantos instrutores têm?',
        'Controlo de aulas :: Como confirmam os km e as horas de cada aula?',
        'Uso fora de horas :: Os carros ficam com os instrutores fora de horas?'
      ],
      argumentos: ['Km e horas de cada aula e instrutor', 'Saber se a viatura é usada fora de horas', 'Proteção contra roubo, incluindo motas de instrução', 'Histórico de percursos'],
      objecoes: [
        'Somos uma escola pequena => Com poucas viaturas, cada uma parada pesa muito.',
        'Confio nos instrutores => O histórico serve também para os proteger em caso de dúvida.'
      ],
      fecho: 'Envio-lhe uma proposta para as viaturas da escola?'
    },
    p_rentacar: {
      alvo: 'algumas empresas de aluguer de viaturas{zona}', objetivo: 'como fazem atualmente a localização e a proteção da frota de aluguer', responsavel: 'gestão da frota', realidade: 'a realidade da vossa frota de aluguer',
      nome: 'Prospeção — Rent-a-car / aluguer', veiculo: 'Carro', re: /rent|aluguer|aluga/,
      dica: 'Rent-a-car: localizar viaturas, km reais e proteção contra não devolução.',
      abertura: ABRE + ' … Trabalhamos com rent-a-cars na localização e proteção da frota. Tem um minuto?',
      perguntas: [
        'Frota :: Que tipo de viaturas alugam?',
        'Época :: A frota cresce na época alta?',
        'Não devolução :: Já tiveram viaturas não devolvidas ou roubadas?',
        'Km e zonas :: Controlam os km reais e se o carro sai do país ou da zona permitida?'
      ],
      argumentos: ['Localizar qualquer viatura da frota', 'Km reais para faturação e manutenção', 'Alertas de zona (ex.: saída do país)', 'Recuperação em caso de roubo ou não devolução'],
      objecoes: [
        'O seguro cobre => O seguro paga depois; o GPS ajuda a recuperar a viatura e a pôr o carro a faturar outra vez.',
        'É caro => Compare com uma única viatura perdida.'
      ],
      fecho: 'Preparo-lhe uma proposta para a frota de aluguer?'
    },
    p_criancas: {
      alvo: 'algumas empresas de transporte de crianças{zona}', objetivo: 'como fazem atualmente o acompanhamento de horários e a segurança das viaturas', responsavel: 'gestão das viaturas', realidade: 'a realidade das vossas viaturas',
      nome: 'Prospeção — Transporte de crianças', veiculo: 'Carrinha', re: /crianc|escolar|colegio|\batl\b/,
      dica: 'Transporte de crianças: segurança, horários e tranquilidade para pais e escolas.',
      abertura: ABRE + ' … Trabalhamos com empresas de transporte escolar na segurança e controlo de horários das viaturas. Tem um minuto?',
      perguntas: [
        'Viaturas :: Quantas carrinhas / autocarros fazem o transporte?',
        'Horários :: Os pais ou as escolas perguntam muitas vezes onde está a viatura?',
        'Condução :: Acompanham a velocidade e a condução dos motoristas?'
      ],
      argumentos: ['Saber sempre onde está cada viatura', 'Alertas de velocidade', 'Histórico de horários para responder a pais e escolas', 'Segurança da viatura'],
      objecoes: ['É caro => Quanto vale a confiança dos pais e evitar uma reclamação?', 'Já sabemos onde andam => Com histórico, consegue provar horários quando há dúvidas.'],
      fecho: 'Envio-lhe uma proposta e falamos na [dia]?'
    },
    p_construcao: {
      alvo: 'algumas empresas de construção{zona}', objetivo: 'como fazem atualmente a gestão e a proteção das carrinhas e das máquinas em obra', responsavel: 'gestão das viaturas e máquinas', realidade: 'a realidade das vossas viaturas e máquinas',
      nome: 'Prospeção — Construção / obras', veiculo: 'Máquina', re: /constru|obra|empreit|engenharia civil/,
      dica: 'Construção: roubo de máquinas e carrinhas em obra e horas de máquina.',
      abertura: ABRE + ' … Trabalhamos com empresas de construção na proteção de máquinas e carrinhas em obra. Posso fazer-lhe três perguntas?',
      perguntas: [
        'Viaturas e máquinas :: Quantas carrinhas e quantas máquinas têm?',
        'Obras :: As máquinas ficam em obra à noite e ao fim de semana?',
        'Roubos :: Já tiveram roubos de máquinas, equipamentos ou gasóleo?',
        'Horas de máquina :: Controlam as horas de trabalho de cada máquina?',
        'Uso das carrinhas :: As carrinhas vão para casa com os trabalhadores?'
      ],
      argumentos: ['Saber onde está cada máquina e carrinha', 'Alertas de movimento fora de horas', 'Horas de máquina para faturar e para manutenção', 'Recuperação em caso de roubo'],
      objecoes: ['As máquinas estão seguras => É à noite e ao fim de semana, em obra, que acontecem os roubos.', 'É caro => Compare com o valor de uma máquina e os dias de obra parada.'],
      fecho: 'Envio-lhe uma proposta para as máquinas e carrinhas?'
    },
    p_distribuicao: {
      alvo: 'algumas empresas de distribuição{zona}', objetivo: 'como fazem atualmente a gestão de rotas, entregas e consumos', responsavel: 'gestão da frota', realidade: 'a realidade da vossa frota',
      nome: 'Prospeção — Distribuição / entregas', veiculo: 'Carrinha', re: /distribu|entrega|courier|estafeta|armaz|grossista/,
      dica: 'Distribuição: rotas, horas de entrega e combustível.',
      abertura: ABRE + ' … Trabalhamos com empresas de distribuição no controlo de rotas e entregas. Tem um minuto?',
      perguntas: [
        'Rotas :: Fazem rotas fixas ou variam todos os dias?',
        'Entregas :: Os clientes ligam a perguntar quando chega a entrega?',
        'Combustível :: Controlam o consumo de cada viatura?',
        'Uso pessoal :: As viaturas ficam com os motoristas fora de horas?'
      ],
      argumentos: ['Ver todas as carrinhas e rotas em tempo real', 'Responder ao cliente com a hora de chegada', 'Controlo de combustível e de uso fora de horas', 'Histórico de paragens e entregas'],
      objecoes: ['Já sabemos onde andam => Com histórico, vê também quanto tempo param e onde.', 'Agora não => Em que mês faz sentido voltar a falar?'],
      fecho: 'Marcamos uma demonstração curta ou envio já a proposta?'
    },
    p_servicos: {
      alvo: 'algumas empresas com equipas técnicas no terreno{zona}', objetivo: 'como fazem atualmente a gestão das carrinhas e das equipas', responsavel: 'gestão das viaturas', realidade: 'a realidade das vossas equipas no terreno',
      nome: 'Prospeção — Serviços técnicos', veiculo: 'Carrinha', re: /instala|assist|manuten|eletric|canaliz|climatiz|reparac|tecnic|elevador|limpeza|seguranca|jardin/,
      dica: 'Técnicos no terreno: quem está mais perto, horas reais vs faturadas e uso pessoal da carrinha.',
      abertura: ABRE + ' … Trabalhamos com empresas de serviços técnicos no controlo das equipas no terreno. Posso fazer-lhe três perguntas?',
      perguntas: [
        'Equipas :: Quantos técnicos andam na rua?',
        'Despacho :: Quando entra um pedido urgente, como sabem quem está mais perto?',
        'Horas :: Como confirmam as horas passadas em cada cliente?',
        'Uso pessoal :: As carrinhas vão para casa com os técnicos?'
      ],
      argumentos: ['Saber qual técnico está mais perto de cada pedido', 'Horas reais em cada cliente', 'Controlo de uso fora de horas e combustível', 'Proteção das carrinhas e do material'],
      objecoes: ['Os técnicos não vão gostar => O foco é organização e segurança; serve também para os defender em reclamações.', 'É caro => Uma hora a mais faturada por semana paga o serviço.'],
      fecho: 'Envio-lhe uma proposta para as carrinhas da equipa?'
    },
    p_saude: {
      alvo: 'algumas empresas de transporte de doentes{zona}', objetivo: 'como fazem atualmente a gestão das viaturas e o registo dos serviços', responsavel: 'gestão da frota', realidade: 'a realidade da vossa frota',
      nome: 'Prospeção — Transporte de doentes', veiculo: 'Carrinha', re: /doente|ambulanc|saude|clinic|bombeir/,
      dica: 'Transporte de doentes: tempos de resposta e registos de serviço.',
      abertura: ABRE + ' … Trabalhamos com empresas de transporte de doentes na localização e registo dos serviços. Tem um minuto?',
      perguntas: [
        'Viaturas :: Quantas ambulâncias / viaturas de transporte têm?',
        'Despacho :: Como escolhem a viatura mais perto para cada serviço?',
        'Registos :: Precisam de provar horários e km para faturar os serviços?'
      ],
      argumentos: ['Saber qual a viatura mais perto', 'Registo de horários e km por serviço', 'Alertas de velocidade', 'Proteção das viaturas'],
      objecoes: ['Já temos sistema => Com quem, e quando acaba o contrato?', 'É caro => Vamos ver quantos km não faturados ou mal registados têm por mês.'],
      fecho: 'Envio-lhe uma proposta e falamos na [dia]?'
    },
    p_agricultura: {
      alvo: 'algumas explorações agrícolas{zona}', objetivo: 'como fazem atualmente a gestão e a proteção dos tratores e das máquinas', responsavel: 'gestão das máquinas e viaturas', realidade: 'a realidade das vossas máquinas',
      nome: 'Prospeção — Agricultura', veiculo: 'Máquina', re: /agric|agro|florest|vinic|pecuar/,
      dica: 'Agricultura: tratores e máquinas longe da sede — roubos e horas de trabalho.',
      abertura: ABRE + ' … Trabalhamos com explorações agrícolas na proteção de tratores e máquinas. Tem um minuto?',
      perguntas: [
        'Máquinas :: Quantos tratores e máquinas têm?',
        'Locais :: Ficam em terrenos afastados ou sem vigilância?',
        'Roubos :: Já tiveram roubos de máquinas, equipamentos ou gasóleo?',
        'Horas :: Controlam as horas de trabalho de cada máquina?'
      ],
      argumentos: ['Saber onde está cada trator e máquina', 'Alertas de movimento fora de horas', 'Horas de trabalho por máquina', 'Recuperação em caso de roubo'],
      objecoes: ['Nunca nos roubaram => Ainda bem — é para continuar assim. Quanto custaria ficar sem um trator em plena campanha?'],
      fecho: 'Envio-lhe uma proposta para as máquinas?'
    },
    p_empresa: {
      alvo: 'algumas empresas com frotas próprias{zona}', objetivo: 'como fazem atualmente a gestão das suas viaturas', responsavel: 'gestão da frota', realidade: 'a realidade da vossa frota',
      nome: 'Prospeção — Empresa (genérico)', veiculo: 'Carrinha', re: null,
      dica: 'Prospeção genérica: confirma primeiro a atividade e para que usam as viaturas.',
      abertura: ABRE + ' … Trabalhamos com empresas da área de {setor} na gestão e segurança das viaturas. Posso fazer-lhe três perguntas rápidas?',
      perguntas: [
        'Atividade :: Qual é a atividade principal da empresa?',
        'Uso das viaturas :: Para que usam as viaturas no dia a dia?',
        'Controlo atual :: Como controlam hoje percursos, horas e combustível?',
        'Problemas :: Já tiveram roubos, uso indevido ou excesso de combustível?'
      ],
      argumentos: ['Toda a frota num mapa, em tempo real', 'Relatórios de percursos, horas e paragens', 'Controlo de combustível e uso fora de horas', 'Proteção e recuperação em caso de roubo'],
      objecoes: [
        'Não temos interesse => Percebo. Só por curiosidade: como sabem hoje onde estão as viaturas?',
        'Já temos outro fornecedor => Quando acaba o contrato? Preparo-lhe uma comparação para essa data.',
        'Envie por email => Envio já. Diga-me só quantas viaturas têm e de que tipo.'
      ],
      fecho: 'Faz sentido marcarmos uma conversa curta ou envio já uma proposta?'
    }
  };
  for (const [id, p] of Object.entries(PROSPECT)) CA.DEFAULT_PROFILES[id] = Object.assign({ tipo: 'prospeccao' }, p);

  /* ---------- PITCH (passos). Variáveis: {comercial} {sr} {empresa} {setor} {zona} {alvo} {objetivo}
     {responsavel} {realidade} {produto} ---------- */
  CA.PITCH_PROSPECT = [
    { titulo: '1. Abertura', texto: 'Bom dia, o meu nome é {comercial} e estou a contactar em nome da Cartrack Portugal.\nCom quem tenho o prazer de falar?\nMuito obrigado, {sr}. Como está? Espero que esteja tudo bem consigo.\nAntes de mais, gostaria de informar que esta chamada poderá ser gravada para efeitos de qualidade e acompanhamento do serviço. Tem alguma objeção?' },
    { titulo: '2. Identificação do responsável', texto: 'Muito brevemente, a Cartrack é uma empresa especializada em soluções de gestão, localização e segurança de frotas, ajudando empresas a otimizar a gestão das suas viaturas.\nNeste momento, estamos a contactar {alvo}, com o objetivo de perceber {objetivo} e identificar possíveis oportunidades de melhoria através das nossas soluções.\nNesse sentido, gostaria de confirmar se estou a falar com a pessoa responsável pela {responsavel} da {empresa}?' },
    { titulo: '3. Caso seja o responsável', texto: 'Perfeito, {sr}. Nesse caso, gostaria de lhe colocar algumas questões rápidas para perceber melhor {realidade} e avaliar se existe alguma solução da Cartrack que possa fazer sentido para a {empresa}.' },
    { titulo: '4. Caso não seja o responsável', texto: 'Sem problema. Poderia indicar-me o nome da pessoa responsável pela {responsavel} e qual a melhor forma e altura para a contactar?\nMuito obrigado pela ajuda, {sr}. Desejo-lhe um bom dia de trabalho.' }
  ];
  CA.PITCH_MARKETING = [
    { titulo: '1. Abertura', texto: 'Bom dia, o meu nome é {comercial} e estou a contactar em nome da Cartrack Portugal.\nFalo com {sr}?\nComo está? Espero que esteja tudo bem consigo.\nAntes de mais, gostaria de informar que esta chamada poderá ser gravada para efeitos de qualidade e acompanhamento do serviço. Tem alguma objeção?' },
    { titulo: '2. Motivo do contacto', texto: 'Estou a ligar porque nos deixou o seu contacto a pedir informação sobre {produto}.\nMuito brevemente, a Cartrack é especializada em soluções de localização e segurança de viaturas, com acompanhamento em tempo real através da nossa aplicação.' },
    { titulo: '3. Questões', texto: 'Para lhe apresentar a solução mais adequada, gostaria de lhe colocar algumas questões rápidas. Pode ser?' }
  ];

  /* ---------- CAMPANHA DO LEAD ----------
     Usa o Lead Campaign; se for vago (ex.: "Facebook - B2B"), vai ao Metadata: adname → adsetname → campaignname → formname.
     Devolve { raw, from, key, label } — key/label vêm de CAMP_PRODUTOS. */
  CA.CAMP_PRODUTOS = [
    { key: 'vision', re: /vision|camera|camara|dashcam|\bai\b/, label: 'as câmaras Cartrack Vision', titulo: /vision|c[aâ]mara/i },
    { key: 'mota', re: /mota|moto(?!r)|scooter|motociclo|motorizada/, label: 'a localização GPS para a sua mota', titulo: /mota/i },
    { key: 'pesados', re: /camia|pesado|truck|\btir\b|reboque/, label: 'a gestão de frota para pesados', titulo: /pesad/i },
    { key: 'maquinas', re: /maquina|equipamento|obra|retroescav/, label: 'a localização de máquinas e equipamentos', titulo: /m[aá]quina/i },
    { key: 'frota', re: /frota|fleet|gestao de|telematic/, label: 'a gestão de frota Cartrack', titulo: /frota/i },
    { key: 'gps', re: /gps|locali|rastre|track|roubo|furto|anti|carro|viatura|veiculo/, label: 'a localização GPS Cartrack', titulo: /^NA\s*[—–-]\s*(localiza|gps(?! para mota))/i }
  ];
  // palavras que só dizem o canal / segmento (não dizem o produto)
  const VAGO = /\b(facebook|fb|instagram|ig|meta|google|ads?|adwords|pmax|performance|max|search|pesquisa|display|youtube|yt|linkedin|tiktok|b2b|b2c|leads?|forms?|formulario|website|site|organico|organic|campanha|campaign|pt|portugal|geral|generic[oa]?|cartrack|empresas?|particular(es)?|\d+)\b/g;
  CA.isVagueCampaign = c => CA.norm(c).replace(VAGO, ' ').replace(/[^a-z]+/g, '').length < 3;
  const prodOf = t => CA.CAMP_PRODUTOS.find(p => p.re.test(CA.norm(t))) || null;
  // "AI Vision Camera | Video - AI 03 | 19112026" → "AI Vision Camera"
  const firstPart = s => String(s || '').split('|').map(x => x.trim()).filter(x => x && !/^\d+$/.test(x))[0] || '';

  CA.campaignInfo = (info) => {
    const m = (info && info.meta) || {};
    const camp = ((info && info.campaign) || '').trim();
    const metaKeys = ['adname', 'adsetname', 'campaignname', 'formname'];
    const fromMeta = () => {
      for (const k of metaKeys) {
        if (!m[k]) continue;
        // campaignname às vezes vem com o nome da empresa colado: fica com o que vem depois de "Cartrack |"
        const v = k === 'campaignname' && /cartrack\s*\|/i.test(m[k]) ? m[k].replace(/^.*?cartrack\s*\|/i, '') : m[k];
        const raw = firstPart(v);
        if (raw && !CA.isVagueCampaign(raw)) return { raw, from: k, prod: prodOf(raw) || prodOf(v) };
      }
      return null;
    };
    let r = null;
    if (camp && !CA.isVagueCampaign(camp)) {
      r = { raw: camp, from: 'campaign', prod: prodOf(camp) };
      if (!r.prod) { const mm = fromMeta(); if (mm && mm.prod) r = mm; } // campanha clara mas sem produto: tenta o anúncio
    }
    if (!r) r = fromMeta() || { raw: camp, from: camp ? 'campaign' : '', prod: prodOf(camp) };
    const vague = !r.raw || CA.isVagueCampaign(r.raw);
    return { raw: r.raw, from: r.from, vague, key: r.prod ? r.prod.key : '', label: r.prod ? r.prod.label : (vague ? 'as soluções Cartrack' : r.raw) };
  };

  // índice do modelo de WhatsApp a usar: prospeção → modelo de prospeção; marketing → modelo do produto da campanha
  CA.pickWpp = (list, info, cls) => {
    const prospect = !!(cls && cls.prospect);
    if (!prospect) {
      const ci = CA.campaignInfo(info);
      const p = CA.CAMP_PRODUTOS.find(x => x.key === ci.key);
      if (p) { const i = list.findIndex(t => /^NA\b/i.test(t.titulo) && p.titulo.test(t.titulo)); if (i >= 0) return i; }
    }
    const want = prospect ? 'prospeccao' : 'marketing';
    let i = list.findIndex(t => t.auto === want);
    if (i < 0) i = list.findIndex(t => prospect ? /prospe/i.test(t.titulo) : /pedido|informa/i.test(t.titulo));
    return i < 0 ? 0 : i;
  };

  /* ---------- MENSAGENS DE WHATSAPP. Variáveis: {saudacao} {nome} {empresa} {comercial} {objetivo} {alvo} {campanha} ----------
     Nos leads de marketing, um título "NA — …" com o nome do produto (Vision/câmara, mota, frota, pesados, máquinas, GPS)
     é escolhido quando a campanha do lead é desse produto; senão vai o "NA — pedido de informação" com {campanha}. */
  CA.WPP = [
    { titulo: 'NA — pedido de informação', auto: 'marketing', texto: '{saudacao}, Sr. {nome}!\nEspero que se encontre bem.\n\nO meu nome é Cristian e entro em contacto da Cartrack, na sequência do seu pedido de informações sobre {campanha}.\n\nGostaria de perceber melhor as suas necessidades e apresentar-lhe a solução mais adequada.\n\nTerá disponibilidade para uma breve chamada?\nFico ao dispor. Obrigado!' },
    { titulo: 'NA — Vision (câmaras)', texto: '{saudacao}, Sr. {nome}!\nEspero que se encontre bem.\n\nO meu nome é Cristian e entro em contacto da Cartrack, na sequência do seu pedido de informações sobre a solução Cartrack Vision.\n\nEsta solução permite aumentar a sua segurança através de câmaras no seu veículo.\nGostaria de perceber melhor as suas necessidades e apresentar-lhe a solução mais adequada.\n\nTerá disponibilidade para uma breve chamada?\nFico ao dispor. Obrigado!' },
    { titulo: 'NA — GPS para mota', texto: '{saudacao}, Sr. {nome}!\nEspero que se encontre bem.\n\nO meu nome é Cristian e entro em contacto da Cartrack, na sequência do seu pedido de informações sobre o GPS para a sua mota.\n\nCom a Cartrack vê onde está a mota em tempo real na app e recebe um alerta se ela se mexer sem ser você.\nGostaria de lhe apresentar a solução mais adequada.\n\nTerá disponibilidade para uma breve chamada?\nFico ao dispor. Obrigado!' },
    { titulo: 'NA — gestão de frota', texto: '{saudacao}, Sr. {nome}!\nEspero que se encontre bem.\n\nO meu nome é Cristian e entro em contacto da Cartrack, na sequência do seu pedido de informações sobre gestão de frota.\n\nCom a Cartrack vê todas as viaturas num mapa em tempo real, com relatórios de percursos, horas e combustível.\nGostaria de perceber melhor a vossa frota e apresentar-lhe a solução mais adequada.\n\nTerá disponibilidade para uma breve chamada?\nFico ao dispor. Obrigado!' },
    { titulo: 'NA — prospeção (empresa)', auto: 'prospeccao', texto: '{saudacao}!\nEspero que se encontre bem.\n\nO meu nome é Cristian Silva e entro em contacto da Cartrack Portugal. Tentei falar com a {empresa} por telefone, sem sucesso.\n\nEstamos a contactar {alvo}, com o objetivo de perceber {objetivo}, e apresentar soluções de gestão, localização e segurança de frotas.\n\nTerá disponibilidade para uma breve chamada?\nFico ao dispor. Obrigado!' },
    { titulo: 'Seguimento da proposta', texto: '{saudacao} {nome}! Tudo bem?\n\nEstou a entrar em contacto para saber se já teve oportunidade de analisar a proposta que lhe enviei.\n\nFico disponível para esclarecer qualquer dúvida ou ajustar algum detalhe, caso seja necessário.\n\nFico a aguardar o seu feedback. Obrigado pela atenção!' },
    { titulo: 'Encerrar acompanhamento', texto: 'Olá, {nome}! Tudo bem?\n\nComo não obtivemos resposta às nossas últimas tentativas de contacto, iremos encerrar o acompanhamento do seu processo por enquanto.\n\nCaso continue a ter interesse nos nossos serviços, estaremos disponíveis para retomar o contacto e dar seguimento quando for mais conveniente para si.\n\nAgradecemos a sua atenção.\n\nCom os melhores cumprimentos,\n\nCristian Silva\nCartrack Portugal' }
  ];

  // "Etiqueta :: pergunta" → { label, text }
  CA.splitQ = (q) => {
    const s = String(q || '');
    const i = s.indexOf('::');
    return i < 0 ? { label: s.trim(), text: s.trim() } : { label: s.slice(0, i).trim(), text: s.slice(i + 2).trim() };
  };

  CA.mergeProfiles = (overrides) => {
    const out = {};
    for (const [id, p] of Object.entries(CA.DEFAULT_PROFILES)) out[id] = Object.assign({}, p, (overrides || {})[id] || {});
    return out;
  };

  const DEVICE = { m: 'Telemóvel', c: 'Computador', t: 'Tablet' };
  const MATCH = { e: 'Exata', p: 'Frase', b: 'Ampla' };
  const NETWORK = { g: 'Pesquisa Google', s: 'Parceiros de pesquisa', d: 'Display', ytv: 'YouTube', x: 'Performance Max' };

  /** info = { meta, source, campaign, leadType } */
  CA.isProspect = (info) => /prospe|engine|\bdb\s*[-_]|base de dados|\bimt\b/i.test(`${info.campaign || ''} ${info.source || ''}`);

  CA.classify = (info) => {
    if (CA.isProspect(info)) return CA.classifyProspect(info);
    return CA.classifyMarketing(info);
  };

  CA.classifyProspect = (info) => {
    const camp = (info.campaign || '').trim();
    const parts = camp.split(/\s+[-–|:]\s+/);
    const base = parts.length > 1 ? parts[0].trim() : '';
    let setor = parts.length > 1 ? parts.slice(1).join(' - ').trim() : '';
    if (!setor || /prospe|engine/i.test(setor)) setor = info.industry || '';
    const txt = CA.norm(`${setor} ${info.industry || ''} ${camp}`);
    let profileId = 'p_empresa';
    for (const [id, p] of Object.entries(CA.DEFAULT_PROFILES)) {
      if (p.tipo === 'prospeccao' && p.re && p.re.test(txt)) { profileId = id; break; }
    }
    return {
      prospect: true, segment: 'B2B', profileId, setor: setor || 'Por confirmar', base,
      product: CA.DEFAULT_PROFILES[profileId].nome.replace(/^Prospeção — /, ''),
      intents: [], keyword: '', device: '', match: '', network: '', googleAds: false
    };
  };

  CA.classifyMarketing = (info) => {
    const m = info.meta || {};
    const kw = m.keyword || '';
    const txt = CA.norm([kw, info.campaign, m.remark_campaign, m.pageurl, m.utm_campaign, m.utm_term].join(' '));
    const lt = CA.norm(info.leadType);

    let segment = '?';
    if (/b2c|particular/.test(txt) || lt === 'individual') segment = 'B2C';
    if (/b2b|empresa|frota|fleet/.test(txt) || lt === 'corporate') segment = 'B2B';

    let profileId = 'generico', product = 'Localizador GPS';
    if (/mota|moto(?!r)|scooter|motociclo|motorizada|\bbike/.test(txt)) { profileId = 'moto'; product = 'GPS para mota'; }
    else if (/camia|camioes|pesado|reboque|trator|\btir\b|truck/.test(txt)) { profileId = 'pesados'; product = 'GPS para pesados'; }
    else if (/maquina|equipamento|obra|retroescav|giratoria/.test(txt)) { profileId = 'maquinas'; product = 'GPS para máquinas'; }
    else if (/frota|fleet|gestao de|empresa/.test(txt) || segment === 'B2B') { profileId = 'frota'; product = 'Gestão de frota'; }
    else if (/carro|viatura|automovel|\bauto|veiculo|ligeiro/.test(txt)) { profileId = 'ligeiro'; product = 'GPS para carro'; }
    if (segment === 'B2B' && profileId === 'ligeiro') { profileId = 'frota'; product = 'Gestão de frota'; }

    const intents = [];
    if (/roub|furt|anti/.test(txt)) intents.push('Proteção contra roubo');
    if (/locali|rastre|track|gps|seguir/.test(txt)) intents.push('Localizar o veículo');
    if (/preco|barat|custo|quanto|promo/.test(txt)) intents.push('Está a comparar preços');
    if (/combust|consum/.test(txt)) intents.push('Poupar combustível');

    return {
      segment, profileId, product, intents, keyword: kw,
      device: DEVICE[(m.device || '').toLowerCase()] || (m.device || ''),
      match: MATCH[(m.matchtype || '').toLowerCase()] || (m.matchtype || ''),
      network: NETWORK[(m.network || '').toLowerCase()] || (m.network || ''),
      googleAds: !!(m.gclid || /adwords|google/i.test(info.source || ''))
    };
  };
})();
