// Tradução de idioma - SystemStatus
// Este arquivo é gerado automaticamente por translations.js; não modifique manualmente a estrutura externa
window.LANGUAGE_DATA = window.LANGUAGE_DATA || {};
window.LANGUAGE_DATA['pt-BR'] = {
        // Título da página
        title: "Painel de Monitoramento do Sistema",
        appName: "SystemStatus",
        appDesc: "Painel de monitoramento do sistema",
        pageTitle: "Visão geral do sistema",
        connecting: "Conectando…",
        connected: "Conectado",
        disconnected: "Desconectado",

        // Navegação lateral
        navBasic: "Informações básicas",
        navCpu: "Monitoramento de CPU",
        navMemory: "Monitoramento de memória",
        navDisk: "Monitoramento de disco",
        navGpu: "Monitoramento de GPU",
        navNetwork: "Monitoramento de rede",

        // Rótulos gerais
        cpu: "CPU",
        core: "Núcleos (lógicos/físicos)",
        memory: "Memória",
        model: "Modelo",
        freq: "Frequência",
        gpu: "Placa de vídeo",
        network: "Placa de rede",
        day: "d", hour: "h", min: "min",
        uptime: "Tempo de atividade",
        bootTime: "Em execução",
        sysInfo: "Informações do sistema",
        sysOs: "Versão do sistema",
        sysArch: "Arquitetura",
        sysLang: "Idioma/Região",
        sysLoad: "Carga do sistema",
        procCount: "Processos",
        memModel: "Modelo da memória",

        cpuUsage: "Uso da CPU",
        perCore: "Uso por núcleo",
        perCoreFreq: "Frequência por núcleo",
        coreMismatch: "O número de núcleos com uso não corresponde ao número de frequências; não foi possível associá-los e foram recolhidos por padrão",
        coreFreqNone: "Não foi possível ler a frequência por núcleo; recolhido por padrão",
        coreFreqPartial: "Foram detectadas apenas {n} frequências de núcleo, impossível associar a {m} núcleos com uso",
        cpuFreq: "Frequência da CPU",

        memUsage: "Uso de memória",
        memDetail: "Detalhes da memória",
        swap: "Swap / Arquivo de paginação",
        swapFree: "Livre",
        swapSin: "Entrada (swap in)",
        swapSout: "Saída (swap out)",
        swapAuto: "Gerenciado pelo sistema",
        swapNone: "Nenhuma swap / arquivo de paginação detectado",

        nicTraffic: "Tráfego da placa de rede",

        navProcess: "Monitoramento de processos",
        processHint: "Ordenado por uso de CPU em ordem decrescente; mostra apenas os 20 primeiros (somente leitura)",
        procName: "Nome do processo",
        procNet: "Rede ↓↑",

        gpuFreq: "Frequência",
        gpuHint: "Por que muitas informações não podem ser obtidas? Alguns dados de hardware dependem de comandos ou drivers de baixo nível:",
        gpuHintIntel: "Uso/frequência/energia da GPU integrada Intel: requer permissão root e a instalação do intel-gpu-tools (intel_gpu_top). Execute este programa com sudo",
        gpuHintNvidia: "Memória de vídeo/temperatura/energia NVIDIA: requer a instalação do nvidia-ml-py (NVML)",
        gpuHintReadme: "Para mais detalhes sobre permissões e dependências, consulte a seção “Permissões no Linux” do README",

        settingLang: "Idioma",
        settingTheme: "Tema",
        themeAuto: "Seguir o sistema",
        themeLight: "Claro",
        themeDark: "Escuro",
        themeOled: "Escuro (OLED)", themeDarkHc: "Escuro (Alto Contraste)", themeLightHc: "Claro (Alto Contraste)",
        settingBg: "Plano de fundo personalizado",

        read: "Leitura",
        write: "Escrita",
        ioWait: "Espera",

        partitions: "Partições",
        diskIoNone: "Nenhum dado de E/S de disco disponível (podem ser necessárias permissões maiores)",
        diskTotal: "Total",
        total: "Total", used: "Usado", free: "Livre",
        disk: "Disco",

        noGpu: "Nenhuma GPU dedicada disponível detectada (ou o driver não está instalado)",
        usage: "Uso",
        temp: "Temperatura",
        gpuMem: "Memória de vídeo",
        memTotal: "Memória de vídeo total", memUsed: "Memória de vídeo usada",
        power: "Energia", powerLimit: "Limite de energia",

        traffic: "Tráfego em tempo real",
        download: "Download", upload: "Upload",
        interfaces: "Interfaces de rede",

        navSensors: "Sensores de hardware", fans: "Rotação das ventoinhas",
        fansNone: "Nenhum sensor de rotação de ventoinha detectado (no Linux, instale lm-sensors)",
        inodes: "Uso de inodes", inodesNone: "Estatísticas de inode não suportadas",
        tempSensors: "Sensores de temperatura", tempSensorsNone: "Nenhum sensor de temperatura detectado (no Linux, lm-sensors ou permissões maiores são necessários)",

        navDocker: "Contêineres Docker", docker: "Lista de contêineres", dockerName: "Contêiner", dockerStatus: "Status", dockerNet: "Rede ↓↑",
        dockerHint: "Fonte de dados: Docker Engine API (é necessário montar /var/run/docker.sock)",
        dockerNone: "Nenhum contêiner Docker detectado (monte /var/run/docker.sock ou não há contêineres no momento)",

        procConns: "Conexões",
        procNetHint: "A taxa de rede só pode ser obtida quando o processo está em um namespace de rede independente; o número de conexões é a quantidade real de sockets mantidos pelo processo.",
};