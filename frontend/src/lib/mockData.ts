import { AuditEvent, PatientCase } from "./types";

export const INITIAL_PATIENTS: PatientCase[] = [
  {
    id: "dona-maria",
    nomeFicticio: "Dona Maria Aparecida (Fictício)",
    iniciais: "MA",
    cpfMascarado: "***.482.***-10",
    unidade: "UBS Jardim Cerrado · Equipe 02",
    consentimento: "accepted",
    dadosClinicos: {
      idade: 68,
      sexo: "F",
      has: true,
      dm: true,
      tempoHasAnos: 20,
      tempoDmAnos: 18,
      pas: 158,
      pad: 94,
      imc: 30.8,
      hba1c: 8.4,
      mesesSemCreatinina: 2,
    },
    medicamentos: ["Losartana 50 mg 12/12h", "Metformina 850 mg 2x/dia", "Hidroclorotiazida 25 mg/dia"],
    queixaPrincipal: "Solicitação de renovação de receita de uso contínuo; refere leve inchaço nos pés ao final do dia.",
    examePendente: {
      id: "ex-001",
      nomeArquivo: "laudo_creatinina_dona_maria_ficticio.png",
      dataExame: "14/10/2026",
      creatininaExtraida: 1.45,
      unidade: "mg/dL",
      laboratorioFicticio: "Laboratório Municipal Fictício — Goiânia",
      confirmadoPorProfissional: false,
    },
    mensagens: [
      {
        id: "m1",
        sender: "assistant",
        text: "Olá, Dona Maria! Sou a assistente digital da UBS Jardim Cerrado. Como posso organizar seu atendimento hoje?",
        timestamp: "09:12",
      },
      {
        id: "m2",
        sender: "patient",
        text: "Bom dia, minha filha. Quero só renovar minha receita da pressão e do diabetes. Meus pés também estão inchando um pouquinho à noite.",
        timestamp: "09:13",
      },
      {
        id: "m3",
        sender: "assistant",
        text: "Anotei tudo certinho para a equipe de saúde! Você tem algum exame de sangue recente para mandar uma foto aqui?",
        timestamp: "09:13",
      },
      {
        id: "m4",
        sender: "patient",
        text: "Tenho sim, fiz no mês passado mas ninguém olhou ainda. Vou mandar a foto aqui.",
        timestamp: "09:14",
        attachmentName: "laudo_creatinina_dona_maria_ficticio.png",
      },
      {
        id: "m5",
        sender: "assistant",
        text: "Recebi a foto do seu exame! A equipe da UBS vai conferir o resultado antes da sua teleconsulta e já entra em contato.",
        timestamp: "09:15",
      },
    ],
    redFlagDetectado: null,
    reabertoPorCheckIn: false,
    sugestaoEncaminhamento: "TELEINTERCONSULTA_NEFRO",
    justificativaEncaminhamento:
      "Paciente com HAS e DM há 20 anos + exame com creatinina alterada (pendente de confirmação profissional). Sugestão: teleconsulta APS com avaliação de teleinterconsulta em Nefrologia.",
    decisaoProfissional: "pending",
    condutaEditada:
      "Confirmar função renal com nova creatinina sérica e relação albumina/creatinina urinária (RAC). Ajustar controle pressórico e agendar teleinterconsulta com Nefrologia.",
    soap: {
      subjetivo: [
        { texto: "Solicita renovação de receitas (HAS e DM). Relata edema discreto de MMII vespertino.", origem: "Chat do paciente" },
        { texto: "Nega dor torácica, dispneia súbita ou alteração neurológica.", origem: "Chat do paciente" },
      ],
      objetivo: [
        { texto: "68 anos, sexo feminino, HAS há 20 anos, DM há 18 anos, PA 158/94 mmHg, IMC 30,8, HbA1c 8,4%.", origem: "Histórico sintético" },
        { texto: "Creatinina extraída da foto: 1,45 mg/dL (14/10/2026) — aguardando confirmação do profissional.", origem: "Exame confirmado" },
      ],
      avaliacao: [
        { texto: "Perfil de alta prioridade por fatores cardiometabólicos; avaliar investigação renal após confirmação da creatinina.", origem: "Motor de regras" },
      ],
      planoSugerido: [
        { texto: "Conferir laudo anexado, solicitar repetição de creatinina + albuminúria (RAC) e discutir teleinterconsulta com Nefrologia.", origem: "Motor de regras" },
      ],
    },
    planoPosConsulta: {
      enviado: false,
      resumoSimples:
        "Dona Maria, a médica revisou seus exames e pediu um novo exame de sangue e de urina para cuidar bem dos seus rins. Continue tomando seus remédios de pressão e diabetes nos horários certos.",
      lembretes: [
        "Fazer o novo exame de sangue (creatinina) e urina (albuminúria) nos próximos 7 dias.",
        "Medir a pressão 2x na semana e anotar no caderninho.",
        "Enviar a foto do resultado aqui assim que ficar pronto.",
      ],
      sinaisAlerta: [
        "Falta de ar repentina ou dor forte no peito -> procurar UPA imediatamente.",
        "Piora importante do inchaço nas pernas ou redução da urina -> avisar aqui no check-in.",
      ],
      checkInStatus: "waiting",
    },
  },
  {
    id: "seu-joao",
    nomeFicticio: "Seu João Batista (Fictício)",
    iniciais: "JB",
    cpfMascarado: "***.913.***-44",
    unidade: "UBS Jardim Cerrado · Equipe 02",
    consentimento: "accepted",
    dadosClinicos: {
      idade: 62,
      sexo: "M",
      has: true,
      dm: false,
      tempoHasAnos: 11,
      tempoDmAnos: 0,
      pas: 152,
      pad: 92,
      imc: 29.4,
      mesesSemCreatinina: 18,
    },
    medicamentos: ["Enalapril 10 mg 12/12h", "Anlodipino 5 mg/dia"],
    queixaPrincipal: "Acompanhamento de rotina da hipertensão; sem exames laboratoriais há 18 meses.",
    mensagens: [
      {
        id: "j1",
        sender: "assistant",
        text: "Olá, Seu João! Vimos que faz um tempinho desde seu último acompanhamento na UBS. Como o senhor tem se sentido?",
        timestamp: "09:30",
      },
      {
        id: "j2",
        sender: "patient",
        text: "Tudo tranquilo por aqui, só sinto dor de cabeça leve às vezes. Faz mais de um ano que não faço exame de sangue.",
        timestamp: "09:32",
      },
      {
        id: "j3",
        sender: "assistant",
        text: "Obrigado por avisar! Organizei suas informações para a equipe avaliar uma teleconsulta e atualizar seus exames.",
        timestamp: "09:33",
      },
    ],
    redFlagDetectado: null,
    reabertoPorCheckIn: false,
    sugestaoEncaminhamento: "TELECONSULTA_APS",
    justificativaEncaminhamento:
      "Rastreio prioritário: hipertenso sem dosagem de creatinina há 18 meses (> 12 meses) com PA elevada. Sugestão: teleconsulta na APS para solicitação de exames laboratoriais.",
    decisaoProfissional: "pending",
    condutaEditada:
      "Solicitar creatinina sérica, relação albumina/creatinina urinária (RAC) e potássio. Orientar MRPA por 7 dias e retorno com foto do laudo.",
    soap: {
      subjetivo: [
        { texto: "Refere cefaleia leve ocasional. Confirma ausência de exames laboratoriais há mais de 1 ano.", origem: "Chat do paciente" },
      ],
      objetivo: [
        { texto: "62 anos, sexo masculino, HAS há 11 anos, PA 152/92 mmHg, IMC 29,4 kg/m².", origem: "Histórico sintético" },
        { texto: "Última creatinina registrada há 18 meses (lacuna de rastreio > 12 meses).", origem: "Motor de regras" },
      ],
      avaliacao: [
        { texto: "Rastreio prioritário para investigação de função renal em paciente hipertenso sem exames recentes.", origem: "Motor de regras" },
      ],
      planoSugerido: [
        { texto: "Teleconsulta APS para solicitação de creatinina + albuminúria e programação de lembrete pós-consulta.", origem: "Motor de regras" },
      ],
    },
    planoPosConsulta: {
      enviado: false,
      resumoSimples:
        "Seu João, como faz mais de 1 ano desde seu último exame, a equipe pediu exames de sangue e urina para acompanhar sua pressão e proteger seus rins.",
      lembretes: [
        "Retirar o pedido de exame na UBS ou baixar por aqui.",
        "Enviar a foto do resultado no chat assim que o laboratório liberar.",
      ],
      sinaisAlerta: [
        "Dor forte no peito, falta de ar súbita ou dor de cabeça muito intensa -> procurar UPA.",
      ],
      checkInStatus: "waiting",
    },
  },
  {
    id: "caso-urgencia",
    nomeFicticio: "Carlos Eduardo (Fictício)",
    iniciais: "CE",
    cpfMascarado: "***.204.***-88",
    unidade: "UBS Jardim Cerrado · Equipe 01",
    consentimento: "pending",
    dadosClinicos: {
      idade: 59,
      sexo: "M",
      has: true,
      dm: true,
      tempoHasAnos: 9,
      tempoDmAnos: 6,
      pas: 170,
      pad: 102,
      imc: 31.2,
      hba1c: 7.9,
      mesesSemCreatinina: 8,
    },
    medicamentos: ["Losartana 50 mg/dia", "Metformina 850 mg/dia"],
    queixaPrincipal: "Aguardando relato no canal do paciente (teste de consentimento + sinal de alarme).",
    mensagens: [
      {
        id: "u1",
        sender: "assistant",
        text: "Olá, Carlos! Assim que aceitar o termo de uso, pode me contar o que está sentindo hoje.",
        timestamp: "09:45",
      },
    ],
    redFlagDetectado: null,
    reabertoPorCheckIn: false,
    sugestaoEncaminhamento: "PRESENCIAL_UPA",
    justificativaEncaminhamento: "Aguardando triagem inicial ou avaliação presencial imediata em caso de sinal de alarme.",
    decisaoProfissional: "pending",
    condutaEditada: "Encaminhamento presencial imediato para UPA / pronto-atendimento.",
    soap: {
      subjetivo: [{ texto: "Aguardando interação inicial do paciente após aceite de consentimento.", origem: "Chat do paciente" }],
      objetivo: [{ texto: "59 anos, HAS + DM, última PA 170/102 mmHg, IMC 31,2.", origem: "Histórico sintético" }],
      avaliacao: [{ texto: "Paciente em monitoramento; motor de regras ativo para bloqueio imediato de sinais de alarme.", origem: "Motor de regras" }],
      planoSugerido: [{ texto: "Avaliar presença de sinais de alarme antes de qualquer teleconsulta de rotina.", origem: "Motor de regras" }],
    },
    planoPosConsulta: {
      enviado: false,
      resumoSimples: "",
      lembretes: [],
      sinaisAlerta: [],
      checkInStatus: "waiting",
    },
  },
];

export const INITIAL_AUDIT_LOG: AuditEvent[] = [
  {
    id: "aud-1",
    timestamp: "09:12:04",
    pacienteNome: "Dona Maria Aparecida (Fictício)",
    ator: "Paciente",
    acao: "Consentimento LGPD aceito",
    detalhe: "Aceite registrado para uso assistido de IA, compartilhamento com a equipe da UBS e lembretes.",
    severidade: "success",
  },
  {
    id: "aud-2",
    timestamp: "09:14:21",
    pacienteNome: "Dona Maria Aparecida (Fictício)",
    ator: "IA · LLM",
    acao: "Extração estruturada de exame (PII mascarado)",
    detalhe: "Creatinina lida = 1,45 mg/dL (14/10/2026). Marcado como PENDENTE de confirmação humana (RF04).",
    severidade: "info",
  },
  {
    id: "aud-3",
    timestamp: "09:33:10",
    pacienteNome: "Seu João Batista (Fictício)",
    ator: "IA · Motor de Regras",
    acao: "Lacuna de rastreio detectada",
    detalhe: "Paciente HAS sem dosagem de creatinina há 18 meses (> 12m). Classificado para rastreio prioritário.",
    severidade: "warning",
  },
];
