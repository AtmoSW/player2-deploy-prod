const axios = require('../http/axiosConfig');
const { getConfigKey } = require('../../config/getConfigKey');
const { getHash } = require('../globalState');
const { infoLog, errorLog } = require('./loggers');
const home = require('os').homedir();
const fs = require('fs');
const path = require('path');

// Buffer em memória dos logs de play
let playLogBuffer = [];

// Caminho do buffer persistente (para sobreviver a reinícios)
const bufferFilePath = path.join(home, '.playerv2', 'outros', 'playlog_buffer.json');

/**
 * Carrega logs pendentes do arquivo de buffer (caso o player tenha reiniciado)
 */
const loadBufferFromDisk = () => {
  try {
    if (fs.existsSync(bufferFilePath)) {
      const data = fs.readFileSync(bufferFilePath, 'utf8');
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) {
        playLogBuffer = [...parsed, ...playLogBuffer];
        infoLog(`PlayLog: ${parsed.length} logs pendentes carregados do disco`);
      }
    }
  } catch (err) {
    errorLog(`PlayLog: Erro ao carregar buffer do disco: ${err.message}`);
  }
};

/**
 * Salva buffer atual no disco (para persistência)
 */
const saveBufferToDisk = () => {
  try {
    const dir = path.dirname(bufferFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(bufferFilePath, JSON.stringify(playLogBuffer), 'utf8');
  } catch (err) {
    errorLog(`PlayLog: Erro ao salvar buffer no disco: ${err.message}`);
  }
};

/**
 * Registra um log de play no buffer
 * @param {object} media - objeto de mídia reproduzida
 */
const logPlay = (media) => {
  try {
    // media.id vem de $pub->id_pub na API (é o ID da publicação)
    // media.nome contém o nome legível do material/template
    const filename = media.nome || 'unknown';

    const logEntry = {
      id_publicacao: media.id || null,
      media_id: null, // id_material não está disponível diretamente na playlist
      media_filename: filename,
      duracao_exibicao: media.duracao || 0,
      played_at: new Date().toISOString().replace('T', ' ').substring(0, 19),
    };

    playLogBuffer.push(logEntry);

    // Salva no disco a cada 10 logs para segurança
    if (playLogBuffer.length % 10 === 0) {
      saveBufferToDisk();
    }
  } catch (err) {
    errorLog(`PlayLog: Erro ao registrar log: ${err.message}`);
  }
};

/**
 * Envia batch dos logs acumulados para a API
 */
const flushLogs = async () => {
  if (playLogBuffer.length === 0) {
    return;
  }

  const hash = getHash();
  if (!hash) {
    infoLog('PlayLog: Sem hash configurado, mantendo logs no buffer');
    return;
  }

  try {
    const playLogEndpoint = await getConfigKey('playLogEndpoint');
    if (!playLogEndpoint) {
      errorLog('PlayLog: Endpoint não configurado');
      return;
    }

    const endpointWithHash = `${playLogEndpoint}/${hash}`;
    const logsToSend = [...playLogBuffer];

    infoLog(`PlayLog: Enviando ${logsToSend.length} logs para a API...`);

    await axios.post(endpointWithHash, { logs: logsToSend });

    // Limpa apenas os logs que foram enviados com sucesso
    playLogBuffer = playLogBuffer.slice(logsToSend.length);

    // Limpa o arquivo de buffer no disco
    saveBufferToDisk();

    infoLog(`PlayLog: ${logsToSend.length} logs enviados com sucesso`);
  } catch (err) {
    // Mantém os logs no buffer para tentar novamente
    errorLog(`PlayLog: Erro ao enviar logs (mantendo no buffer): ${err.message}`);
    saveBufferToDisk();
  }
};

/**
 * Retorna o tamanho atual do buffer (para debug)
 */
const getBufferSize = () => playLogBuffer.length;

// Carrega buffer pendente do disco ao inicializar
loadBufferFromDisk();

module.exports = {
  logPlay,
  flushLogs,
  getBufferSize,
};
