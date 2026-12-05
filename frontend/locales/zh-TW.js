// 語言翻譯 - SystemStatus
// 此檔案由 translations.js 自動聚合，請勿手動修改外層結構
window.LANGUAGE_DATA = window.LANGUAGE_DATA || {};
window.LANGUAGE_DATA['zh-TW'] = {
        // 頁面標題
        title: "系統監控面板",
        appName: "SystemStatus",
        appDesc: "系統監控面板",
        pageTitle: "系統概覽",
        connecting: "連線中…",
        connected: "已連線",
        disconnected: "連線中斷",

        // 側邊欄導航
        navBasic: "基礎資訊",
        navCpu: "CPU 監控",
        navMemory: "記憶體監控",
        navDisk: "硬碟監控",
        navGpu: "GPU 監控",
        navNetwork: "網路監控",

        // 通用標籤
        cpu: "CPU",
        core: "核心（邏輯/實體）",
        memory: "記憶體",
        model: "型號",
        freq: "頻率",
        gpu: "顯示卡",
        network: "網路卡",
        day: "天", hour: "時", min: "分",
        uptime: "執行時長",
        bootTime: "已執行",
        sysInfo: "系統資訊",
        sysOs: "系統版本",
        sysArch: "架構",
        sysLang: "語言/區域",
        sysLoad: "系統負載",
        procCount: "處理程序數",
        memModel: "記憶體型號",

        cpuUsage: "CPU 使用率",
        perCore: "每核心使用率",
        perCoreFreq: "每核心頻率",
        coreMismatch: "核心使用率數量與頻率數量不一致，無法一一對應，已預設收合",
        coreFreqNone: "無法讀取每核心頻率，已預設收合",
        coreFreqPartial: "僅偵測到 {n} 個核心頻率，無法與 {m} 個使用率核心一一對應",
        cpuFreq: "CPU 頻率",

        memUsage: "記憶體使用率",
        memDetail: "記憶體詳情",
        swap: "交換分區 / 分頁檔",
        swapFree: "空閒",
        swapSin: "換入",
        swapSout: "換出",
        swapAuto: "系統管理",
        swapNone: "未偵測到交換分區 / 分頁檔",

        nicTraffic: "網路卡流量",

        navProcess: "處理程序監測",
        processHint: "依 CPU 使用率降序排列，僅顯示前 20 個（唯讀）",
        procName: "處理程序名稱",
        procNet: "網路 ↓↑",

        gpuFreq: "頻率",
        gpuHint: "為什麼許多資訊無法取得？部分硬體資料依賴底層指令或驅動程式：",
        gpuHintIntel: "Intel 內顯使用率/頻率/功耗：需 root 權限並安裝 intel-gpu-tools（intel_gpu_top），請使用 sudo 執行本程式",
        gpuHintNvidia: "NVIDIA 顯示記憶體/溫度/功耗：需安裝 nvidia-ml-py（NVML）",
        gpuHintReadme: "更多權限與依賴說明請對照 README「Linux 權限說明」章節",

        settingLang: "語言",
        settingTheme: "主題",
        themeAuto: "跟隨系統",
        themeLight: "淺色",
        themeDark: "深色",
        themeOled: "深色 (OLED)", themeDarkHc: "深色 (高對比度)", themeLightHc: "淺色 (高對比度)",
        settingBg: "自訂背景",

        read: "讀取",
        write: "寫入",
        ioWait: "等待",

        partitions: "分割區",
        diskIoNone: "暫無磁碟 IO 資料（可能需要更高權限）",
        diskTotal: "合計",
        total: "總計", used: "已用", free: "可用",
        disk: "磁碟",

        noGpu: "未偵測到可用的獨立顯示卡（或驅動程式未安裝）",
        usage: "使用率",
        temp: "溫度",
        gpuMem: "顯示記憶體",
        memTotal: "顯示記憶體總計", memUsed: "顯示記憶體已用",
        power: "功耗", powerLimit: "功耗限制",

        traffic: "即時流量",
        download: "下載", upload: "上傳",
        interfaces: "網路介面",

        navSensors: "硬體感測器", fans: "風扇轉速",
        fansNone: "未偵測到風扇轉速感測器（Linux 需安裝 lm-sensors）",
        inodes: "inode 使用率", inodesNone: "不支援 inode 統計",
        tempSensors: "溫度感測器", tempSensorsNone: "未偵測到溫度感測器（Linux 需 lm-sensors 或更高權限）",

        navDocker: "Docker 容器", docker: "容器列表", dockerName: "容器", dockerStatus: "狀態", dockerNet: "網路 ↓↑",
        dockerHint: "資料來源：Docker Engine API（需掛載 /var/run/docker.sock）",
        dockerNone: "未偵測到 Docker 容器（需掛載 /var/run/docker.sock 或目前無容器）",

        procConns: "連線數",
        procNetHint: "網路速率僅在處理程序處於獨立網路命名空間時可取得；連線數為該處理程序實際持有的 socket 數量。",
};