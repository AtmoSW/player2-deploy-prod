const axios = require('axios');
const https = require('https');

axios.interceptors.request.use((config) => {
  config.httpsAgent = new https.Agent({ rejectUnauthorized: false });
  return config;
});
const { orderPlaylist, orderMedias } = require('../utils/playlist/orderPlaylist');
const { insertDataInJson } = require('../utils/playlist/playlistDataConverter');
const { verifyDate } = require('../utils/verifyDate');
const { errorLog, infoLog } = require('../utils/loggers');
const { prioritaryMedias } = require('../utils/playlist/prioritaryMedias');
const { getConfigKey } = require('../../config/getConfigKey');

function isTodayActive(schedule) {
  const today = new Date();

  const dayOfWeek = today.getDay();

  const dayMap = {
      0: 'domingo',
      1: 'segunda',
      2: 'terca',
      3: 'quarta',
      4: 'quinta',
      5: 'sexta',
      6: 'sabado'
  };

  const dayName = dayMap[dayOfWeek];

  return schedule[dayName] === 1;
}

const playlistData = async (hash) => {
  try {
    const playlistEndpoint = await getConfigKey('playlistEndpoint');
    const playlistEndpointWithHash = `${playlistEndpoint}/${hash}`;

    const response = await axios.get(playlistEndpointWithHash);
    const { data } = response;
    const { grade } = data;
    const { prioritario } = data;

    if (prioritario) {
      prioritaryMedias(prioritario);
    }
    await insertDataInJson(data);

    const conteudos = [];
    for (const conteudo of grade) {
      conteudos.push(conteudo);
    }

    var sequence = {
      itens: [],
      contents: 0,
    };
    const noticia = {
      itens: [],
      contents: 0,
    };
    const agendado = {
      itens: [],
      contents: 0,
    };

    conteudos.forEach((conteudo) => {
      const { itens } = data.conteudo[conteudo.nome];

      if (!Array.isArray(itens) || itens.length === 0) return;

      const filteredItens = itens.filter((item) => {
        const isDateInRange = verifyDate(item.inicio, item.fim);
        return isDateInRange && !item.arquivo.includes('.swf') && item.arquivo !== '';
      });

      if (conteudo.id_tipo_conteudo === '1' || conteudo.id_tipo_conteudo === '2') {
        sequence.contents += 1;
        for (const item of sequence.itens) {
          if (item.name === conteudo.nome) {
            item.qtd += 1;
            return;
          }
        }
        sequence.itens.push({
          medias: filteredItens,
          qtd: 1,
          name: conteudo.nome,
        });
      } else if (conteudo.id_tipo_conteudo === '3') {
        agendado.contents += 1;
        for (const item of agendado.itens) {
          if (item.name === conteudo.nome) {
            item.qtd += 1;
            return;
          }
        }

        const filteredItensAgendamento = filteredItens.filter((item) => {
          const isDateInRange = verifyDate(item.periodo.horario_inicio, item.periodo.horario_fim);
          return isDateInRange && isTodayActive(item.periodo.dias) && item.periodo.single_play == 0;
        });

        const filteredItensSinglePlay = filteredItens.filter((item) => {
          const isDateInRange = verifyDate(item.periodo.horario_inicio, item.periodo.horario_fim);
          return isDateInRange && isTodayActive(item.periodo.dias) && item.periodo.single_play == 1;
        });

        agendado.itens.push({
          medias: filteredItensAgendamento,
          qtd: 1,
          name: conteudo.nome,
        });

        sequence.itens.push({
          medias: filteredItensSinglePlay,
          qtd: 1,
          name: conteudo.nome,
        });
      } else if (conteudo.id_tipo_conteudo === '4') {
        noticia.contents += 1;
        for (const item of noticia.itens) {
          if (item.name === conteudo.nome) {
            item.qtd += 1;
            return;
          }
        }
        noticia.itens.push({
          medias: filteredItens,
          qtd: 1,
          name: conteudo.nome,
        });
      }
    });

    if (agendado.itens.length > 0 && agendado.itens[0].medias.length > 0) {
      sequence = agendado;
    }

    // Se tiver apenas noticias na grade, retorna as noticias
    if (sequence.itens.length === 0 && noticia.itens.length > 0) {
      infoLog('Só existem notícias na grade');
      const orderedMedias = orderMedias(noticia);
      return orderedMedias;
    }

    // Se tiver apenas a sequencia na grade, retorna a sequencia
    if (noticia.itens.length === 0 && sequence.itens.length > 0) {
      infoLog('Só existem mídias que rodam em sequencia na grade');
      const orderedMedias = orderMedias(sequence);
      return orderedMedias;
    }

    sequence.itens = orderMedias(sequence);
    noticia.itens = orderMedias(noticia);
    const result = orderPlaylist(sequence, noticia);
    infoLog('Existem mídias que rodam em sequencia e também noticias na grade');
    return result;
  } catch (e) {
    errorLog(`Erro ao tentar recuperar a duração das mídias: ${e.message}`);
    throw new Error(`Erro ao tentar recuperar a duração das mídias: ${e.message}`);
  }
};

module.exports = { playlistData };
