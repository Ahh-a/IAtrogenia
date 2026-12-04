import { AuditEvent, PatientCase } from "./types";

export const INITIAL_PATIENTS: PatientCase[] = [
  {
    id: "dona-maria",
    nomeFicticio: "Maria Aparecida da Silva (Sintético)",
    perfilSocial: "Aposentada · mora sozinha na periferia · dificuldade de locomoção até a UBS",
    iniciais: "MA",
    cpfMascarado: "***.482.***-10",
    unidade: "CSF Modelo (Fictício) — Goiânia/GO",
    consentimento: "accepted",
    dadosClinicos: {
      idade: 68,
      sexo: "F",
      has: true,
      dm: true,
      tempoHasAnos: 20,
      tempoDmAnos: 14,
      pas: 158,
      pad: 96,
      imc: 29.4,
      hba1c: 8.6,
      tabagista: "nao",
      comorbidadesExtras: ["Osteoartrite de joelho", "Sem CID de DRC registrado no PEC"],
      mesesSemCreatinina: 10,
      creatininaAnterior: {
        valorMgDl: 1.5,
        mesesAtras: 10,
        dataLabel: "Há 10 meses (no PEC, sem conduta)",
      },
      usoAine: "Ibuprofeno 600 mg (uso frequente por conta própria)",
    },
    medicamentos: [
      "Losartana 50 mg (12/12h)",
      "Hidroclorotiazida 25 mg (1x/dia)",
      "Metformina 850 mg (3x/dia)",
      "Sinvastatina 20 mg (noite)",
      "Ibuprofeno 600 mg (automedicação p/ joelho)",
    ],
    queixaPrincipal:
      "Renovação de receita (HAS/DM) + dor no joelho em uso de ibuprofeno por conta própria + exame de sangue recente não avaliado.",
    examePendente: {
      id: "ex-maria-001",
      nomeArquivo: "laudo_dona_maria_ficticio.jpg",
      imageUrl: "/laudo-dona-maria.jpg",
      dataExame: "18/10/2026",
      creatininaExtraida: 1.9,
      ureiaMgDl: 74,
      potassioMEqL: 5.3,
      glicemiaJejumMgDl: 188,
      hba1cPct: 8.6,
      unidade: "mg/dL",
      laboratorioFicticio: "Laboratório Escola Fictício",
      ubsSolicitante: "CSF Modelo (fictício) — Goiânia/GO",
      confirmadoPorProfissional: false,
    },
    mensagens: [
      {
        id: "m1",
        sender: "assistant",
        text: "Olá, Dona Maria! Sou o canal digital do CSF Modelo. Como posso ajudar a organizar seu atendimento hoje?",
        timestamp: "09:12",
        viaChannel: "whatsapp_waha",
      },
      {
        id: "m2",
        sender: "patient",
        text: "Oi, boa tarde. Meu remédio de pressão e de diabetes tá acabando e eu tô com dor no joelho, difícil ir aí no posto. Tem como renovar a receita? Tô tomando um ibuprofeno que a vizinha deu. E peguei esse exame de sangue no posto mês passado, não consegui mostrar pro doutor ainda.",
        timestamp: "09:14",
        attachmentName: "laudo_dona_maria_ficticio.jpg",
        attachmentImageUrl: "/laudo-dona-maria.jpg",
        viaChannel: "whatsapp_waha",
      },
      {
        id: "m3",
        sender: "assistant",
        text: "Recebi sua mensagem e a foto do seu exame, Dona Maria! Já encaminhei tudo organizado para a equipe de saúde conferir o resultado antes da teleconsulta. Logo o médico entra em contato com a senhora.",
        timestamp: "09:15",
        viaChannel: "whatsapp_waha",
      },
    ],
    redFlagDetectado: null,
    reabertoPorCheckIn: false,
    sugestaoEncaminhamento: "TELEINTERCONSULTA_NEFRO",
    justificativaEncaminhamento:
      "Critério formal MS/PCDT para TFGe < 30 mL/min/1,73m² (Estágio G4) + progressão rápida (> 5 mL/min/ano) + 2 alertas de segurança farmacológica (suspender Ibuprofeno e revisar/suspender Metformina).",
    examesSugeridos: [
      "Repetir Creatinina sérica e Potássio (controle pós-suspensão de AINE)",
      "Relação Albumina/Creatinina urinária (RAC — amostra isolada)",
      "Gasometria/Bicarbonato sérico e Hemograma (estágio G4)",
    ],
    decisaoProfissional: "pending",
    condutaEditada:
      "Suspender Ibuprofeno imediatamente (AINE nefrotóxico). Suspender Metformina 850 mg (contraindicada em TFGe < 30 por risco de acidose lática) e ajustar esquema glicêmico/pressórico. Acionar Teleinterconsulta com Nefrologia (PCDT MS) e solicitar RAC + repetição de Creatinina e Potássio.",
    soap: {
      subjetivo: [
        {
          texto: "Solicita renovação de receitas (HAS/DM). Refere dor em joelho com dificuldade de locomoção até a UBS.",
          origem: "Chat / WhatsApp",
        },
        {
          texto: "Relata automedicação frequente com Ibuprofeno 600 mg para dor articular.",
          origem: "Chat / WhatsApp",
        },
      ],
      objetivo: [
        {
          texto: "68 anos, F, HAS (20a), DM2 (14a), osteoartrite. PA 158x96 mmHg, IMC 29,4 kg/m², HbA1c 8,6%.",
          origem: "Histórico PEC (sintético)",
        },
        {
          texto: "Creatinina anterior (há 10 meses no PEC, sem conduta): 1,50 mg/dL → TFGe = 37,7 mL/min/1,73m² (G3b).",
          origem: "Histórico PEC (sintético)",
        },
        {
          texto: "Foto do laudo (18/10/2026): Creatinina 1,90 mg/dL, Ureia 74 mg/dL, Potássio 5,3 mEq/L, Glicemia 188 mg/dL.",
          origem: "Exame confirmado",
        },
      ],
      avaliacao: [
        {
          texto: "Suspeita de progressão rápida de doença renal (TFGe 37,7 → 28,4 em 10 meses; Estágio G4; cronicidade > 3 meses) agravada por AINE.",
          origem: "Motor de regras",
        },
        {
          texto: "Alertas farmacológicos críticos: Metformina contraindicada (TFGe < 30) e Ibuprofeno nefrotóxico.",
          origem: "Motor de regras",
        },
      ],
      planoSugerido: [
        {
          texto: "Teleconsulta APS prioritária + Teleinterconsulta com Nefrologia (PCDT MS) + revisão imediata de Metformina e suspensão de Ibuprofeno.",
          origem: "Motor de regras",
        },
      ],
    },
    planoPosConsulta: {
      enviado: false,
      resumoSimples:
        "Dona Maria, o médico conferiu seu exame de sangue e viu que seus rins precisam de cuidado especial agora. Por isso, vamos ajustar seus remédios e acompanhar de perto com especialista.",
      lembretes: [
        "PARE imediatamente de tomar o Ibuprofeno (ele sobrecarrega os rins).",
        "Suspenda a Metformina conforme orientado na teleconsulta e siga a nova receita enviada.",
        "Faça os novos exames de sangue (creatinina e potássio) e urina (RAC) e mande a foto aqui.",
        "Confirme a data da teleinterconsulta com a Nefrologia pela UBS.",
      ],
      sinaisAlerta: [
        "Falta de ar, dor forte no peito ou diminuição importante da urina → procure a UPA imediatamente ou ligue 192.",
        "Inchaço piorando nas pernas, enjoo forte ou cansaço extremo → avise agora no check-in abaixo.",
      ],
      checkInStatus: "waiting",
    },
  },
  {
    id: "seu-joao",
    nomeFicticio: "João Batista Ferreira (Sintético)",
    perfilSocial: "Motorista de aplicativo · trabalha em horário comercial · dificuldade para ir à UBS",
    iniciais: "JB",
    cpfMascarado: "***.913.***-44",
    unidade: "CSF Modelo (Fictício) — Goiânia/GO",
    consentimento: "accepted",
    dadosClinicos: {
      idade: 59,
      sexo: "M",
      has: true,
      dm: true,
      tempoHasAnos: 11,
      tempoDmAnos: 6,
      pas: 154,
      pad: 94,
      imc: 31.2,
      tabagista: "leve",
      comorbidadesExtras: ["Obesidade grau I", "Tabagista leve"],
      mesesSemCreatinina: 22,
      creatininaAnterior: {
        valorMgDl: 1.0,
        mesesAtras: 22,
        dataLabel: "Há 22 meses (sem exame recente)",
      },
    },
    medicamentos: ["Losartana 50 mg (12/12h)", "Metformina 850 mg (2x/dia)"],
    queixaPrincipal: "Pedido de renovação de receita (HAS e DM2) sem sintomas; sem creatinina nem albuminúria há 22 meses.",
    mensagens: [
      {
        id: "j1",
        sender: "assistant",
        text: "Olá, Seu João! Tudo bem? Como o canal da UBS pode ajudar o senhor hoje?",
        timestamp: "09:30",
        viaChannel: "whatsapp_waha",
      },
      {
        id: "j2",
        sender: "patient",
        text: "Boa tarde, trabalho o dia todo dirigindo e não dá pra ir no posto. Só queria renovar a receita do meu remédio de pressão e diabetes, não tô sentindo nada não.",
        timestamp: "09:32",
        viaChannel: "whatsapp_waha",
      },
      {
        id: "j3",
        sender: "assistant",
        text: "Entendi, Seu João! Como faz mais de 1 ano desde seus últimos exames de sangue e urina, organizei seu caso para uma teleconsulta rápida com o médico da UBS antes da renovação.",
        timestamp: "09:33",
        viaChannel: "whatsapp_waha",
      },
    ],
    redFlagDetectado: null,
    reabertoPorCheckIn: false,
    sugestaoEncaminhamento: "TELECONSULTA_APS",
    justificativaEncaminhamento:
      "Não aprovar renovação cega: paciente com HAS + DM2 + PA descompensada + obesidade sem creatinina sérica e sem RAC há 22 meses (> 12m). Direcionar para Teleconsulta APS de rastreio prioritário.",
    examesSugeridos: [
      "Creatinina sérica (cálculo TFGe)",
      "Relação Albumina/Creatinina urinária (RAC — amostra isolada)",
      "Hemoglobina Glicada (HbA1c)",
      "Potássio sérico e Perfil Lipídico",
      "Aferição residencial da PA (MRPA — 7 dias)",
    ],
    decisaoProfissional: "pending",
    condutaEditada:
      "Realizar Teleconsulta APS (não renovar cegamente). Solicitar Creatinina sérica, RAC (amostra isolada de urina), HbA1c, Potássio e Perfil Lipídico + MRPA por 7 dias. Ativar lembrete automático em 15 dias cobrando a foto do laudo.",
    soap: {
      subjetivo: [
        {
          texto: "Motorista de aplicativo; solicita renovação de Losartana e Metformina. Refere estar assintomático.",
          origem: "Chat / WhatsApp",
        },
      ],
      objetivo: [
        {
          texto: "59 anos, M, HAS (11a), DM2 (6a), IMC 31,2 kg/m², tabagista leve. Última consulta há 15 meses (PA 154x94 mmHg).",
          origem: "Histórico PEC (sintético)",
        },
        {
          texto: "Última creatinina registrada há 22 meses: 1,0 mg/dL (TFGe = 86,7 mL/min/1,73m² · G2). Nenhuma creatinina nem RAC nos últimos 12 meses.",
          origem: "Motor de regras",
        },
      ],
      avaliacao: [
        {
          texto: "Rastreio prioritário: lacuna > 12 meses em paciente com múltiplos fatores cardiometabólicos (HAS + DM2 + PA elevada + obesidade).",
          origem: "Motor de regras",
        },
      ],
      planoSugerido: [
        {
          texto: "Teleconsulta APS + solicitação de Creatinina, RAC, HbA1c, Potássio e Perfil Lipídico + lembrete automático em 15 dias.",
          origem: "Motor de regras",
        },
      ],
    },
    planoPosConsulta: {
      enviado: false,
      resumoSimples:
        "Seu João, mesmo sem sentir sintomas, quem tem pressão alta e diabetes precisa acompanhar os rins todo ano. O médico emitiu o pedido dos seus exames para fazer perto de casa e depois continuar sua receita com segurança.",
      lembretes: [
        "Fazer exame de sangue (Creatinina, HbA1c, Potássio e Colesterol) e exame de urina (RAC).",
        "Anotar sua pressão em casa por 7 dias (manhã e noite).",
        "Lembrete automático ativado: em 15 dias vamos te perguntar aqui no WhatsApp pela foto do resultado!",
      ],
      sinaisAlerta: [
        "Dor ou aperto no peito, falta de ar súbita ou dor de cabeça muito forte → procurar UPA imediatamente.",
      ],
      checkInStatus: "waiting",
    },
  },
  {
    id: "caso-urgencia",
    nomeFicticio: "Carlos Eduardo Mendes (Sintético)",
    perfilSocial: "63 anos · uso irregular de medicações · cenário de consentimento + Red Flag cardiovascular",
    iniciais: "CE",
    cpfMascarado: "***.204.***-88",
    unidade: "CSF Modelo (Fictício) — Goiânia/GO",
    consentimento: "pending",
    dadosClinicos: {
      idade: 63,
      sexo: "M",
      has: true,
      dm: false,
      tempoHasAnos: 15,
      tempoDmAnos: 0,
      pas: 168,
      pad: 100,
      imc: 28.9,
      tabagista: "ex-tabagista",
      comorbidadesExtras: ["Dislipidemia", "Ex-tabagista", "Uso irregular de medicações"],
      mesesSemCreatinina: 9,
    },
    medicamentos: ["Enalapril 10 mg (uso irregular)", "Sinvastatina 20 mg (uso irregular)"],
    queixaPrincipal: "Aguardando relato no canal do paciente (teste de consentimento bloqueante + Red Flag cardiovascular).",
    mensagens: [
      {
        id: "u1",
        sender: "assistant",
        text: "Olá, Carlos! Assim que aceitar o termo de consentimento, pode me contar o que está sentindo hoje.",
        timestamp: "09:45",
        viaChannel: "web",
      },
    ],
    redFlagDetectado: null,
    reabertoPorCheckIn: false,
    sugestaoEncaminhamento: "PRESENCIAL_UPA",
    justificativaEncaminhamento:
      "Motor determinístico monitora sinais de alarme cardiovasculares/respiratórios/neurológicos com precedência absoluta (RN03).",
    decisaoProfissional: "pending",
    condutaEditada:
      "Atendimento presencial de emergência (UPA / SAMU 192) orientado automaticamente. Agendar busca ativa da equipe da UBS após alta hospitalar.",
    soap: {
      subjetivo: [{ texto: "Aguardando relato do paciente após aceite do termo LGPD.", origem: "Chat / WhatsApp" }],
      objetivo: [
        {
          texto: "63 anos, M, HAS (15a), dislipidemia, ex-tabagista, uso irregular de Enalapril 10 mg e Sinvastatina 20 mg.",
          origem: "Histórico PEC (sintético)",
        },
      ],
      avaliacao: [
        {
          texto: "Motor determinístico de Red Flags ativo (bloqueio imediato para dor torácica / dispneia aguda).",
          origem: "Motor de regras",
        },
      ],
      planoSugerido: [
        {
          texto: "Se sinal de alarme: bloquear teleconsulta, orientar UPA/SAMU 192 e registrar alerta para acompanhamento pós-emergência na UBS.",
          origem: "Motor de regras",
        },
      ],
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
    pacienteNome: "Maria Aparecida da Silva (Sintético)",
    ator: "Paciente",
    acao: "Consentimento LGPD aceito",
    detalhe: "Aceite registrado para uso assistido de IA, compartilhamento com a equipe da UBS e lembretes.",
    severidade: "success",
  },
  {
    id: "aud-2",
    timestamp: "09:14:21",
    pacienteNome: "Maria Aparecida da Silva (Sintético)",
    ator: "IA · LLM",
    acao: "Extração multimodal de exame (PII mascarado)",
    detalhe:
      "Foto do laudo processada: Cr 1,90 mg/dL, Ureia 74 mg/dL, K+ 5,3 mEq/L, Glicemia 188 mg/dL. Aguardando confirmação humana (RF04).",
    severidade: "info",
  },
  {
    id: "aud-3",
    timestamp: "09:33:10",
    pacienteNome: "João Batista Ferreira (Sintético)",
    ator: "IA · Motor de Regras",
    acao: "Lacuna de rastreio detectada (RF06)",
    detalhe: "Paciente HAS + DM2 sem creatinina sérica ou RAC há 22 meses (> 12m). Marcado como Rastreio Prioritário.",
    ruleCode: "LACUNA_RASTREIO_12M",
    severidade: "warning",
  },
];
